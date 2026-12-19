import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { Counter } from '../models/counter.model.js';
import { ClientDetails } from '../models/client-details.model.js';
import { PasswordResetToken } from '../models/password-reset-token.model.js';
import { RefreshSession } from '../models/refresh-session.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { clientName, getOrCreateClientDetails } from '../services/client-details.service.js';
import { dispatchClientInvitation } from '../services/client-quote-delivery.service.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
const clientSchema = z.object({
  name: z.string().trim().min(2).max(160),
  company: z.string().trim().min(1).max(160),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128).optional(),
  phone: z.string().trim().max(40).optional().default(''),
  service: z.string().trim().max(160).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
  status: z.enum(['Active', 'Inactive']).optional(),
});
const clientProfileSchema = z.object({
  name: z.string().trim().min(2).max(160),
  company: z.string().trim().min(1).max(160),
  phone: z.string().trim().max(40).default(''),
}).strict();

function formatClient(user, clientDetails = null) {
  return {
    id: String(user._id),
    clientId: user.employeeId,
    name: clientDetails?.name || clientName(user),
    email: user.email,
    ...(clientDetails?.details || user.clientProfile || {}),
    status: user.isActive ? 'Active' : 'Inactive',
    ...(user.clientInvite?.status && { invitationStatus: user.clientInvite.status }),
    ...(user.clientInvite && user.clientInvite.passwordMode !== 'direct' && { legacyInvitation: true }),
  };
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
    const [firstName, ...lastParts] = input.name.split(/\s+/);
    const user = request.clientAccount;
    user.firstName = firstName;
    user.lastName = lastParts.join(' ') || firstName;
    user.clientProfile = { ...user.clientProfile, company: input.company, phone: input.phone };
    await user.save();
    const details = await ClientDetails.findOneAndUpdate(
      { userId: user._id },
      { $set: { clientId: user.employeeId, email: user.email, name: clientName(user), details: user.clientProfile } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean();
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
  await ClientDetails.deleteMany({ userId }, { session });
  await PasswordResetToken.deleteMany({ userId }, { session });
  await RefreshSession.deleteMany({ userId }, { session });
}

async function releasePreviouslyDeletedClientEmail(email, roleId) {
  const existing = await User.findOne({ email }).select('roles isActive deletedAt employeeId').lean();
  if (!existing) return;
  if (existing.isActive || !existing.deletedAt || existing.roles.length !== 1 || !existing.roles[0].equals(roleId)) {
    throw new HttpError(409, 'CLIENT_EXISTS', 'An account already exists with that email.');
  }

  await User.db.transaction(async (session) => {
    const removed = await User.deleteOne({
      _id: existing._id, email, roles: [roleId], isActive: false, deletedAt: existing.deletedAt,
    }, { session });
    if (!removed.deletedCount) return;
    const previousNumber = Number(/^CLI-(\d+)$/.exec(existing.employeeId)?.[1]);
    if (Number.isSafeInteger(previousNumber)) {
      await Counter.updateOne({ _id: 'client' }, { $max: { value: previousNumber } }, { session, upsert: true });
    }
    await removeClientAccountData(existing._id, session);
  });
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

router.post('/', requireClientRegistrationAccess, async (request, response, next) => {
  try {
    const { sendInvitation, ...input } = clientSchema.extend({ sendInvitation: z.boolean().default(false) }).parse(request.body);
    if (!sendInvitation && !input.password) throw new HttpError(422, 'PASSWORD_REQUIRED', 'Set a client password of at least 12 characters.');
    const role = await Role.findOne({ name: 'Client' }).select('_id').lean();
    if (!role) throw new HttpError(503, 'ROLES_NOT_READY', 'Run the database seed command before creating client accounts.');
    const email = input.email.toLowerCase();
    await releasePreviouslyDeletedClientEmail(email, role._id);
    const [firstName, ...lastParts] = input.name.split(/\s+/);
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
      clientProfile: { company: input.company, phone: input.phone, service: input.service, notes: input.notes },
    });
    const details = await ClientDetails.create({
      userId: user._id,
      clientId: user.employeeId,
      email: user.email,
      name: input.name,
      details: { company: input.company, phone: input.phone, service: input.service, notes: input.notes },
    }).catch(async (error) => {
      await User.deleteOne({ _id: user._id });
      throw error;
    });
    const invitation = sendInvitation ? { invitationStatus: await dispatchClientInvitation(user._id, 1) } : {};
    response.status(201).json({ ok: true, data: { client: { ...formatClient(user, details), ...invitation }, ...invitation } });
  } catch (error) {
    if (error?.code === 11000 && error.keyPattern?.email) return next(new HttpError(409, 'CLIENT_EXISTS', 'An account already exists with that email.'));
    if (error?.code === 11000 && error.keyPattern?.employeeId) return next(new HttpError(409, 'CLIENT_ID_COLLISION', 'A Client ID could not be assigned. Please try again.'));
    next(error);
  }
});

router.use(requirePermission('clients.manage'));

router.get('/', async (_request, response) => {
  const role = await Role.findOne({ name: 'Client' }).select('_id').lean();
  const users = role ? await User.find({ roles: role._id, deletedAt: null }).select('+clientInvite').sort({ createdAt: -1 }).lean() : [];
  const clients = await Promise.all(users.map(async (user) => formatClient(user, await getOrCreateClientDetails(user))));
  response.json({ ok: true, data: { clients } });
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

router.patch('/:id', async (request, response, next) => {
  try {
    const input = clientSchema.partial().parse(request.body);
    const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
    const user = await User.findOne({ _id: request.params.id, deletedAt: null, ...(clientRole ? { roles: clientRole._id } : {}) }).select('+passwordHash');
    if (!user) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client account was not found.');
    if (input.name) {
      const [firstName, ...lastParts] = input.name.split(/\s+/);
      user.firstName = firstName;
      user.lastName = lastParts.join(' ') || firstName;
    }
    if (input.email) user.email = input.email;
    if (input.password) {
      user.passwordHash = await bcrypt.hash(input.password, 12);
      user.clientInvitePasswordPending = false;
    }
    if (input.status) user.isActive = input.status === 'Active';
    const { company, phone, service, notes } = input;
    user.clientProfile = { ...user.clientProfile, ...(company !== undefined ? { company } : {}), ...(phone !== undefined ? { phone } : {}), ...(service !== undefined ? { service } : {}), ...(notes !== undefined ? { notes } : {}) };
    await user.save();
    const details = await ClientDetails.findOneAndUpdate(
      { userId: user._id },
      { $set: { clientId: user.employeeId, email: user.email, name: clientName(user), details: user.clientProfile } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean();
    response.json({ ok: true, data: { client: formatClient(user, details) } });
  } catch (error) {
    if (error?.code === 11000) return next(new HttpError(409, 'CLIENT_EXISTS', 'An account already exists with that email.'));
    next(error);
  }
});

router.delete('/:id', async (request, response) => {
  const id = z.string().regex(/^[a-f\d]{24}$/i).parse(request.params.id);
  const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
  if (!clientRole) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client account was not found.');
  await User.db.transaction(async (session) => {
    const removed = await User.deleteOne({
      _id: id, roles: clientRole._id, deletedAt: null, 'clientInvite.status': { $ne: 'Sending' },
    }, { session });
    if (!removed.deletedCount) {
      const sending = await User.exists({ _id: id, roles: clientRole._id, deletedAt: null, 'clientInvite.status': 'Sending' }).session(session);
      if (sending) throw new HttpError(409, 'CLIENT_EMAIL_IN_PROGRESS', 'Wait for the setup email to finish before deleting this client.');
      throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client account was not found.');
    }
    await removeClientAccountData(id, session);
  });
  response.json({ ok: true, data: { deleted: true } });
});

export default router;
