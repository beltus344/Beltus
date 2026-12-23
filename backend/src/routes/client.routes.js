import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { upload, verifyFileSignatures } from '../middleware/upload.js';
import { logger } from '../config/logger.js';
import { directoryFormBody, removeDirectoryPhotos, withDirectoryPhoto } from '../services/directory-photo.service.js';
import { Counter } from '../models/counter.model.js';
import { ClientDetails } from '../models/client-details.model.js';
import { PasswordResetToken } from '../models/password-reset-token.model.js';
import { RefreshSession } from '../models/refresh-session.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { saveAccountChanges } from '../services/account-access.service.js';
import { clientName, getOrCreateClientDetails } from '../services/client-details.service.js';
import { dispatchClientInvitation } from '../services/client-quote-delivery.service.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
const clientSchema = z.object({
  name: z.string().trim().min(2).max(160),
  company: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128).optional(),
  phone: z.string().trim().max(40).optional(),
  billingAddress: z.string().trim().max(360).optional(),
  service: z.string().trim().max(160).optional(),
  notes: z.string().trim().max(1000).optional(),
  status: z.enum(['Active', 'Inactive']).optional(),
});
const clientProfileSchema = clientSchema.pick({ name: true, company: true, phone: true, billingAddress: true }).strict();

function formatClient(user, clientDetails, directory = false) {
  return {
    id: String(user._id),
    clientId: user.employeeId,
    name: clientDetails?.name || clientName(user),
    email: user.email,
    ...(clientDetails?.details || user.clientProfile || {}),
    registeredAt: user.createdAt,
    ...(directory && clientDetails?.directoryPhoto?.secureUrl && {
      profileImage: { secureUrl: clientDetails.directoryPhoto.secureUrl },
    }),
    status: user.isActive ? 'Active' : 'Inactive',
    ...(user.clientInvite?.status && { invitationStatus: user.clientInvite.status }),
    ...(user.clientInvite && user.clientInvite.passwordMode !== 'direct' && { legacyInvitation: true }),
  };
}

async function saveClientProfile(user, input, { directoryPhoto, session = null } = {}) {
  // Only mirror submitted fields. An access or password change should leave the profile untouched.
  const changes = {};
  if (input.name !== undefined) {
    const [firstName, ...lastParts] = input.name.split(/\s+/);
    user.firstName = firstName;
    user.lastName = lastParts.join(' ') || firstName;
    changes.name = input.name;
  }
  if (input.email !== undefined) {
    user.email = input.email;
    changes.email = user.email;
  }
  for (const key of ['company', 'phone', 'billingAddress', 'service', 'notes']) {
    if (input[key] === undefined) continue;
    user.set(`clientProfile.${key}`, input[key]);
    changes[`details.${key}`] = input[key];
  }
  if (directoryPhoto !== undefined) changes.directoryPhoto = directoryPhoto;
  await saveAccountChanges(user, session);
  if (!Object.keys(changes).length) return getOrCreateClientDetails(user);
  const details = await ClientDetails.findOneAndUpdate(
    { userId: user._id }, { $set: changes }, { returnDocument: 'after', session },
  ).lean();
  return details || getOrCreateClientDetails(user, input.name);
}

async function requireClientAccount(request, _response, next) {
  try {
    const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
    const user = await User.findOne({ _id: request.user.id, isActive: true, deletedAt: null }).populate('roles', 'name').exec();
    if (!user || !clientRole || !user.roles.some((role) => role.name === 'Client')) {
      throw new HttpError(403, 'CLIENT_ACCOUNT_REQUIRED', 'A client account is required to access this profile.');
    }
    request.clientAccount = user;
    request.clientDetails = await getOrCreateClientDetails(user);
    next();
  } catch (error) { next(error); }
}

router.get('/me', authenticate, requireClientAccount, (request, response) => {
  response.json({ ok: true, data: { client: formatClient(request.clientAccount, request.clientDetails) } });
});

router.patch('/me', authenticate, requireClientAccount, async (request, response, next) => {
  try {
    const input = clientProfileSchema.parse(request.body);
    const user = request.clientAccount;
    const details = await saveClientProfile(user, input);
    response.json({ ok: true, data: { client: formatClient(user, details) } });
  } catch (error) { next(error); }
});

async function requireClientRegistrationAccess(request, _response, next) {
  const allowed = await Role.exists({
    _id: { $in: request.user.roleIds },
    $or: [{ name: { $in: ['Employee', 'Super Admin'] } }, { permissions: 'clients.manage' }],
  });
  if (!allowed) throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to register client accounts.');
  next();
}

router.use(authenticate);

async function removeClientAccountData(userId, session) {
  const details = await ClientDetails.findOneAndDelete({ userId }, { session }).select('directoryPhoto').lean();
  await PasswordResetToken.deleteMany({ userId }, { session });
  await RefreshSession.deleteMany({ userId }, { session });
  return details?.directoryPhoto?.publicId;
}

async function releasePreviouslyDeletedClientEmail(email, roleId) {
  const existing = await User.findOne({ email }).select('roles isActive deletedAt employeeId').lean();
  if (!existing) return;
  if (existing.isActive || !existing.deletedAt || existing.roles.length !== 1 || !existing.roles[0].equals(roleId)) {
    throw new HttpError(409, 'CLIENT_EXISTS', 'An account already exists with that email.');
  }

  const photos = await User.db.transaction(async (session) => {
    const removed = await User.findOneAndDelete({
      _id: existing._id, email, roles: [roleId], isActive: false, deletedAt: existing.deletedAt,
    }, { session }).select('profileImage').lean();
    if (!removed) return [];
    const previousNumber = Number(/^CLI-(\d+)$/.exec(existing.employeeId)?.[1]);
    if (Number.isSafeInteger(previousNumber)) {
      await Counter.updateOne({ _id: 'client' }, { $max: { value: previousNumber } }, { session, upsert: true });
    }
    return [removed.profileImage?.publicId, await removeClientAccountData(existing._id, session)];
  });
  if (!await removeDirectoryPhotos(photos)) logger.warn('Could not remove an old client photo.');
}

async function createClientUser(input) {
  const allocate = async () => {
    const counter = await Counter.findOneAndUpdate({ _id: 'client' }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
    return User.create({ ...input, employeeId: `CLI-${String(counter.value).padStart(4, '0')}` });
  };

  try {
    return await allocate();
  } catch (error) {
    if (error?.code !== 11000 || !error.keyPattern?.employeeId) throw error;
    const [highest] = await User.aggregate([
      { $match: { employeeId: /^CLI-\d+$/ } },
      { $project: { number: { $convert: { input: { $substrBytes: ['$employeeId', 4, 28] }, to: 'long', onError: 0 } } } },
      { $group: { _id: null, number: { $max: '$number' } } },
    ]);
    if (highest) await Counter.updateOne({ _id: 'client' }, { $max: { value: Number(highest.number) } });
    return allocate();
  }
}

// Employees can still register clients using the existing JSON form. Directory photos are admin-managed.
const manageClients = requirePermission('clients.manage', { page: 'clients' });
function requirePhotoAccess(request, response, next) {
  if (request.is('multipart/form-data')) return manageClients(request, response, next);
  next();
}
const clientUpload = [upload.single('profileImage'), verifyFileSignatures];

router.post('/', requireClientRegistrationAccess, requirePhotoAccess, ...clientUpload, async (request, response, next) => {
  try {
    const { sendInvitation, ...input } = clientSchema.extend({ sendInvitation: z.boolean().default(false) }).parse(directoryFormBody(request));
    if (!sendInvitation && !input.password) throw new HttpError(422, 'PASSWORD_REQUIRED', 'Set a client password of at least 12 characters.');
    const role = await Role.findOne({ name: 'Client' }).select('_id').lean();
    if (!role) throw new HttpError(503, 'ROLES_NOT_READY', 'Run the database seed command before creating client accounts.');
    const email = input.email.toLowerCase();
    await releasePreviouslyDeletedClientEmail(email, role._id);
    const [firstName, ...lastParts] = input.name.split(/\s+/);
    const profile = { company: input.company, phone: input.phone ?? '', ...(input.billingAddress && { billingAddress: input.billingAddress }), service: input.service ?? '', notes: input.notes ?? '' };
    const { user, details } = await withDirectoryPhoto(request.file, 'client', async (directoryPhoto) => {
      const user = await createClientUser({
        email,
        passwordHash: await bcrypt.hash(sendInvitation ? randomBytes(32).toString('hex') : input.password, 12),
        ...(sendInvitation && {
          clientInvite: { status: 'Pending', attempt: 1, updatedAt: new Date(), passwordMode: 'direct' },
          clientInvitePasswordPending: true,
        }),
        firstName,
        lastName: lastParts.join(' ') || firstName,
        roles: [role._id],
        clientProfile: profile,
      });
      const details = await ClientDetails.create({
        userId: user._id,
        clientId: user.employeeId,
        email: user.email,
        name: input.name,
        details: profile,
        directoryPhoto,
      }).catch(async (error) => {
        await User.deleteOne({ _id: user._id });
        throw error;
      });
      return { user, details };
    });
    const invitation = sendInvitation ? { invitationStatus: await dispatchClientInvitation(user._id, 1) } : {};
    response.status(201).json({ ok: true, data: { client: { ...formatClient(user, details, true), ...invitation }, ...invitation } });
  } catch (error) {
    if (error?.code === 11000 && error.keyPattern?.email) return next(new HttpError(409, 'CLIENT_EXISTS', 'An account already exists with that email.'));
    if (error?.code === 11000 && error.keyPattern?.employeeId) return next(new HttpError(409, 'CLIENT_ID_COLLISION', 'A Client ID could not be assigned. Please try again.'));
    next(error);
  }
});

router.use(manageClients);

router.get('/', async (_request, response) => {
  const role = await Role.findOne({ name: 'Client' }).select('_id').lean();
  const users = role ? await User.find({ roles: role._id, deletedAt: null }).select('+clientInvite').sort({ createdAt: -1 }).lean() : [];
  const records = await ClientDetails.find({ userId: { $in: users.map((user) => user._id) } }).lean();
  const recordsByUser = new Map(records.map((record) => [String(record.userId), record]));
  const clients = await Promise.all(users.map(async (user) =>
    formatClient(user, recordsByUser.get(String(user._id)) || await getOrCreateClientDetails(user), true)));
  response.set('Cache-Control', 'private, no-store').json({ ok: true, data: { clients } });
});

router.post('/:id/retry-invitation', async (request, response) => {
  const id = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
  const role = await Role.findOne({ name: 'Client' }).select('_id').lean();
  if (!role) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client account was not found.');
  const filter = { _id: id, roles: role._id, isActive: true, deletedAt: null };
  const client = await User.findOne(filter).select('+clientInvite').lean();
  if (!client) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Active client account was not found.');
  const { status, attempt, passwordMode } = client.clientInvite || {};
  const legacy = Boolean(status) && passwordMode !== 'direct';
  const reissue = legacy && request.body?.replaceLegacyPassword === true && ['Sent', 'Failed'].includes(status);
  if (status === 'Pending') {
    const invitationStatus = await dispatchClientInvitation(id, attempt);
    return response.json({ ok: true, data: { invitationStatus, legacyInvitation: legacy } });
  }
  if (!reissue && (legacy || status !== 'Failed')) {
    throw new HttpError(409, 'INVITATION_NOT_RETRYABLE', 'This sign-in email cannot be retried. Older invitations require confirmation to send a replacement password.');
  }
  const updated = await User.updateOne(
    { ...filter, 'clientInvite.status': status, 'clientInvite.attempt': attempt, 'clientInvite.passwordMode': passwordMode || { $exists: false } },
    {
      $set: {
        'clientInvite.status': 'Pending', 'clientInvite.attempt': attempt + 1, 'clientInvite.updatedAt': new Date(),
        ...(reissue && { 'clientInvite.passwordMode': 'direct', clientInvitePasswordPending: true }),
      },
      $unset: { 'clientInvite.reason': '' },
    },
  );
  if (!updated.matchedCount) throw new HttpError(409, 'INVITATION_CHANGED', 'The email status changed. Refresh the client list.');
  const invitationStatus = await dispatchClientInvitation(id, attempt + 1);
  response.json({ ok: true, data: { invitationStatus, legacyInvitation: false } });
});

router.patch('/:id', ...clientUpload, async (request, response, next) => {
  try {
    const id = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
    const { removeProfileImage, ...input } = clientSchema.partial().extend({
      removeProfileImage: z.boolean().optional(),
    }).parse(directoryFormBody(request));
    if (request.file && removeProfileImage) throw new HttpError(422, 'PHOTO_CONFLICT', 'Choose a new photo or remove the current one.');
    const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
    const passwordHash = input.password ? await bcrypt.hash(input.password, 12) : null;
    const { client, previous } = await withDirectoryPhoto(request.file, 'client', async (upload) => {
      const directoryPhoto = removeProfileImage ? null : upload;
      const save = async (session = null) => {
        const user = clientRole && await User.findOne({ _id: id, deletedAt: null, roles: clientRole._id })
          .select('+clientInvite').session(session);
        if (!user) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client account was not found.');
        const existing = directoryPhoto !== undefined ? await getOrCreateClientDetails(user, clientName(user), session) : null;
        if (passwordHash) {
          user.passwordHash = passwordHash;
          user.clientInvitePasswordPending = false;
          if (user.clientInvite?.status && user.clientInvite.status !== 'Sent') {
            user.clientInvite = { ...user.clientInvite, status: 'Cancelled', updatedAt: new Date() };
          }
        }
        if (input.status) user.isActive = input.status === 'Active';
        const details = await saveClientProfile(user, input, { directoryPhoto, session });
        return { client: formatClient(user, details, true), previous: existing?.directoryPhoto?.publicId };
      };
      return directoryPhoto !== undefined ? User.db.transaction(save) : save();
    });
    if (previous && !await removeDirectoryPhotos([previous])) logger.warn('Could not remove a previous client photo.');
    response.json({ ok: true, data: { client } });
  } catch (error) {
    if (error?.code === 11000) return next(new HttpError(409, 'CLIENT_EXISTS', 'An account already exists with that email.'));
    next(error);
  }
});

router.delete('/:id', async (request, response) => {
  const id = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
  const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
  if (!clientRole) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client account was not found.');
  const photos = await User.db.transaction(async (session) => {
    const removed = await User.findOneAndDelete({
      _id: id, roles: clientRole._id, deletedAt: null, 'clientInvite.status': { $ne: 'Sending' },
    }, { session }).select('profileImage').lean();
    if (!removed) {
      const sending = await User.exists({ _id: id, roles: clientRole._id, deletedAt: null, 'clientInvite.status': 'Sending' }).session(session);
      if (sending) throw new HttpError(409, 'CLIENT_EMAIL_IN_PROGRESS', 'Wait for the setup email to finish before deleting this client.');
      throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client account was not found.');
    }
    return [removed.profileImage?.publicId, await removeClientAccountData(id, session)];
  });
  if (!await removeDirectoryPhotos(photos)) logger.warn('Could not remove a deleted client photo.');
  response.json({ ok: true, data: { deleted: true } });
});

export default router;
