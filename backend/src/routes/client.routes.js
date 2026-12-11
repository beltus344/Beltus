import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { Counter } from '../models/counter.model.js';
import { ClientDetails } from '../models/client-details.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { clientName, getOrCreateClientDetails } from '../services/client-details.service.js';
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
    $or: [{ name: 'Employee' }, { permissions: 'clients.manage' }],
  });
  if (!allowed) throw new HttpError(403, 'FORBIDDEN', 'You do not have permission to register client accounts.');
  next();
}

router.use(authenticate);

router.post('/', requireClientRegistrationAccess, async (request, response, next) => {
  try {
    const input = clientSchema.parse(request.body);
    if (!input.password) throw new HttpError(422, 'PASSWORD_REQUIRED', 'Set a client password of at least 12 characters.');
    const role = await Role.findOne({ name: 'Client' }).select('_id').lean();
    if (!role) throw new HttpError(503, 'ROLES_NOT_READY', 'Run the database seed command before creating client accounts.');
    const counter = await Counter.findOneAndUpdate({ _id: 'client' }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
    const clientId = `CLI-${String(counter.value).padStart(4, '0')}`;
    const [firstName, ...lastParts] = input.name.split(/\s+/);
    const user = await User.create({
      employeeId: clientId,
      email: input.email,
      passwordHash: await bcrypt.hash(input.password, 12),
      firstName,
      lastName: lastParts.join(' ') || firstName,
      roles: [role._id],
      clientProfile: { company: input.company, phone: input.phone, service: input.service, notes: input.notes },
    });
    const details = await ClientDetails.create({
      userId: user._id,
      clientId,
      email: user.email,
      name: input.name,
      details: { company: input.company, phone: input.phone, service: input.service, notes: input.notes },
    }).catch(async (error) => {
      await User.deleteOne({ _id: user._id });
      throw error;
    });
    response.status(201).json({ ok: true, data: { client: formatClient(user, details) } });
  } catch (error) {
    if (error?.code === 11000) return next(new HttpError(409, 'CLIENT_EXISTS', 'An account already exists with that email or client ID.'));
    next(error);
  }
});

router.use(requirePermission('clients.manage'));

router.get('/', async (_request, response) => {
  const role = await Role.findOne({ name: 'Client' }).select('_id').lean();
  const users = role ? await User.find({ roles: role._id, deletedAt: null }).sort({ createdAt: -1 }).lean() : [];
  const clients = await Promise.all(users.map(async (user) => formatClient(user, await getOrCreateClientDetails(user))));
  response.json({ ok: true, data: { clients } });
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
    if (input.password) user.passwordHash = await bcrypt.hash(input.password, 12);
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

router.delete('/:id', async (request, response, next) => {
  try {
    const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
    const user = await User.findOne({ _id: request.params.id, deletedAt: null, ...(clientRole ? { roles: clientRole._id } : {}) });
    if (!user) throw new HttpError(404, 'CLIENT_NOT_FOUND', 'Client account was not found.');
    user.isActive = false;
    user.deletedAt = new Date();
    await user.save();
    response.json({ ok: true, data: { deleted: true } });
  } catch (error) { next(error); }
});

export default router;
