import { Router } from 'express';
import { z } from 'zod';
import { designationKey, pageLevels } from '../config/page-access.mjs';
import { authenticate, requirePermission } from '../middleware/authenticate.js';
import { PageAccess, SharedList } from '../models/page-access.model.js';
import { ActivityLog } from '../models/activity-log.model.js';
import { Project } from '../models/project.model.js';
import { Role } from '../models/role.model.js';
import { designationDirectory, employeeAccess, permits } from '../services/page-access.service.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
const admin = requirePermission('employees.manage', { roleName: 'Super Admin' });
const revision = z.number().int().nonnegative();
const pages = z.strictObject(Object.fromEntries(Object.entries(pageLevels).map(([id, levels]) =>
  [id, z.enum(levels).optional()])));
const text = z.string().max(512);
const lists = {
  contacts: z.array(z.object({
    id: text.min(1), name: text.trim().min(1), company: text, phone: text.optional(), email: text,
    status: text, source: text, initials: text, color: text,
  })),
  tasks: z.array(z.object({
    id: text.min(1), title: text.trim().min(1), related: text, date: text, done: z.boolean(),
    priority: z.enum(['Low', 'Normal', 'High']),
  })),
};
const changes = z.strictObject({
  designation: z.string().trim().min(1).max(100), revision, pages,
  share: z.strictObject({ contacts: lists.contacts.optional(), tasks: lists.tasks.optional() }).default({}),
});
const conflict = () => new HttpError(409, 'ACCESS_CHANGED', 'Another session made changes. Reload the latest version and try again.');
const forbidden = () => new HttpError(403, 'FORBIDDEN', 'You do not have access to this page.');
const send = (response, data) => response.json({ ok: true, data });

router.use(authenticate, (request, response, next) => {
  response.set('Cache-Control', 'private, no-store');
  if (request.method === 'PUT' && !request.is('application/json')) throw forbidden();
  next();
});

router.get('/me', async (request, response) => send(response, await employeeAccess(request.user)));

router.get('/', admin, async (_request, response) => {
  const [designations, shared] = await Promise.all([designationDirectory(), SharedList.distinct('_id')]);
  send(response, { designations, shared });
});

router.put('/', admin, async (request, response) => {
  const input = changes.parse(request.body);
  const key = designationKey(input.designation);
  const entry = (await designationDirectory()).find(({ name }) => designationKey(name) === key);
  if (!entry) throw new HttpError(422, 'UNKNOWN_DESIGNATION', 'Select a saved designation.');
  if (entry.revision !== input.revision) throw conflict();
  try {
    await PageAccess.db.transaction(async (session) => {
      for (const id of Object.keys(lists)) {
        if (!input.pages[id] && !input.pages['admin-overview']) continue;
        if (await SharedList.exists({ _id: id }).session(session)) continue;
        if (!input.share[id]) throw new HttpError(409, 'SHARE_REQUIRED', 'Confirm sharing the local records first.');
        await SharedList.create([{ _id: id, rows: input.share[id] }], { session });
      }
      const policy = await PageAccess.findOneAndUpdate({ _id: key, revision: input.revision }, {
        $set: { designation: entry.name, pages: input.pages, updatedBy: request.user.id },
        $inc: { revision: 1 },
      }, { upsert: input.revision === 0, session, returnDocument: 'after' });
      if (!policy) throw conflict();
      await ActivityLog.create([{
        actorId: request.user.id, action: 'designation.access.updated', entityType: 'designation',
        entityId: key.slice(0, 80), metadata: { designation: entry.name, before: entry.pages, after: input.pages },
      }], { session });
    });
  } catch (error) {
    if (error.code === 11000) throw conflict();
    throw error;
  }
  send(response, { designation: { ...entry, pages: input.pages, revision: input.revision + 1 } });
});

router.get('/overview', async (request, response) => {
  const { pages } = await employeeAccess(request.user);
  if (!pages['admin-overview']) throw forbidden();
  const projects = await Project.find().sort({ updatedAt: -1, createdAt: -1 }).limit(500)
    .select('title clientName clientCompany dueDate status estimatedValue').lean();
  const records = await SharedList.find().lean();
  const rows = (id) => records.find((record) => record._id === id)?.rows ?? [];
  const contacts = rows('contacts').map(({ id, status, name, initials, company, email }, index) =>
    index < 4 ? { id, status, name, initials, company, email } : { status });
  send(response, { projects, tasks: rows('tasks'), contacts });
});

async function workspaceAccess(request) {
  const roles = await Role.find({ _id: { $in: request.user.roleIds } }).select('name').lean();
  if (roles.some(({ name }) => name === 'Super Admin')) return { contacts: 'manage', tasks: 'manage' };
  return (await employeeAccess(request.user, roles)).pages;
}

router.get('/workspace', async (request, response) => {
  const allowed = await workspaceAccess(request);
  const keys = Object.keys(lists).filter((id) => permits(allowed, id, 'GET'));
  if (!keys.length) throw forbidden();
  const records = await SharedList.find({ _id: { $in: keys } }).lean();
  send(response, Object.fromEntries(records.map(({ _id, rows, revision }) => [_id, { rows, revision }])));
});

router.put('/workspace/:id', async (request, response) => {
  const id = z.enum(['contacts', 'tasks']).parse(request.params.id);
  if (!permits(await workspaceAccess(request), id, 'PUT')) throw forbidden();
  const input = z.strictObject({ rows: lists[id], revision }).parse(request.body);
  const result = await SharedList.findOneAndUpdate({ _id: id, revision: input.revision },
    { $set: { rows: input.rows }, $inc: { revision: 1 } }, { returnDocument: 'after' }).lean();
  if (!result) throw conflict();
  send(response, { rows: result.rows, revision: result.revision });
});

export default router;
