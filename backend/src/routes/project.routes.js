import { Router } from 'express';
import { z } from 'zod';
import { lockAccountForWrite } from '../services/account-access.service.js';
import { employeeAccess } from '../services/page-access.service.js';
import { authenticate } from '../middleware/authenticate.js';
import { ClientDetails } from '../models/client-details.model.js';
import { EmployeeDetails } from '../models/employee-details.model.js';
import { Project } from '../models/project.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const projectFields = {
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(10000).default(''),
  serviceType: z.enum(['Web Development', 'Digital Marketing', 'Other']),
  clientId: objectId.nullable().optional().default(null),
  clientName: z.string().trim().min(2).max(160),
  clientCompany: z.string().trim().max(160).default(''),
  clientEmail: z.string().trim().email().max(254).or(z.literal('')).default(''),
  estimatedValue: z.coerce.number().min(0).max(1000000000).default(0),
  dueDate: z.coerce.date(),
};
const createSchema = z.object(projectFields).strict();
const assignmentSchema = z.object({
  employeeId: objectId,
  serviceType: z.enum(['Web Development', 'Digital Marketing']).optional(),
}).strict();
const statusSchema = z.object({
  status: z.enum(['In Progress', 'Revision Requested', 'Completed', 'Declined']),
  message: z.string().trim().max(2000).default(''),
}).strict();
const submissionSchema = z.object({
  notes: z.string().trim().min(2).max(5000),
  deliverableUrl: z.string().trim().max(2000).default(''),
}).strict();
const progressSchema = z.object({ message: z.string().trim().min(2).max(2000) }).strict();

function nameOf(user) {
  return `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email;
}

async function getActor(request) {
  const user = await User.findOne({ _id: request.user.id, isActive: true, deletedAt: null }).populate('roles', 'name').lean();
  if (!user) throw new HttpError(401, 'INVALID_SESSION', 'Please sign in again.');
  const roleNames = (user.roles || []).map((role) => role.name);
  const isAdmin = roleNames.includes('Super Admin');
  const pipeline = (await employeeAccess(request.user, user.roles)).pages.leads;
  const isEmployee = roleNames.includes('Employee');
  if (!isAdmin && !isEmployee) throw new HttpError(403, 'PROJECT_ACCESS_DENIED', 'Only admin and employee accounts can access project workflow.');
  const employeeDetails = isEmployee ? await EmployeeDetails.findOne({ userId: user._id }).select('details employeeId').lean() : null;
  const profile = employeeDetails?.details || user.employeeProfile || {};
  const designation = String(profile.designation || '').trim();
  return {
    user,
    isAdmin: isAdmin || pipeline === 'manage',
    readAll: isAdmin || Boolean(pipeline),
    isEmployee,
    isSales: /sales/i.test(designation),
    designation,
    snapshot: { userId: user._id, name: isAdmin ? 'Admin' : nameOf(user), employeeId: employeeDetails?.employeeId || user.employeeId || '', email: user.email, phone: String(profile.phone || ''), role: isAdmin ? 'Admin' : designation || 'Employee', department: String(profile.department || '') },
  };
}

function event(action, message, actor) { return { action, message, actor, createdAt: new Date() }; }
function employeeMatchesService(profile, serviceType) {
  const team = `${profile.designation || ''} ${profile.department || ''}`.toLowerCase();
  const webTeam = /web|developer|development|engineering|frontend|backend|software/.test(team);
  const marketingTeam = /digital marketing|marketing|seo|sem|social media|content/.test(team);
  if (serviceType === 'Web Development') return webTeam;
  if (serviceType === 'Digital Marketing') return marketingTeam;
  if (serviceType === 'Other') return webTeam || marketingTeam;
  return false;
}
function indiaDate(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

async function activeProjectEmployee(employeeId, serviceType) {
  const employeeRole = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  if (!employeeRole) throw new HttpError(503, 'PROJECT_ROLES_NOT_READY', 'Employee roles are not configured.');
  const user = await User.findOne({ _id: employeeId, isActive: true, deletedAt: null, roles: employeeRole._id }).lean();
  if (!user) throw new HttpError(404, 'PROJECT_EMPLOYEE_NOT_FOUND', 'Select an active employee account.');
  const record = await EmployeeDetails.findOne({ userId: user._id }).select('details name employeeId').lean();
  const profile = record?.details || user.employeeProfile || {};
  if (!employeeMatchesService(profile, serviceType)) {
    throw new HttpError(422, 'PROJECT_TEAM_MISMATCH', `The selected employee is not in the ${serviceType} team.`);
  }
  const designation = String(profile.designation || '').trim();
  return { user, snapshot: { userId: user._id, name: record?.name || nameOf(user), employeeId: record?.employeeId || user.employeeId || '', email: user.email, phone: String(profile.phone || ''), role: designation || 'Employee', department: String(profile.department || '') } };
}

router.use(authenticate);

// Assignment needs the active team's names and skills, never their HR files.
router.get('/assignees', async (request, response) => {
  if (!(await getActor(request)).isAdmin) throw new HttpError(403, 'ADMIN_REQUIRED', 'Project management access is required.');
  const role = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  const users = role ? await User.find({ roles: role._id, isActive: true, deletedAt: null })
    .select('employeeId firstName lastName email employeeProfile.designation employeeProfile.department').lean() : [];
  const records = await EmployeeDetails.find({ userId: { $in: users.map((item) => item._id) } })
    .select('userId name details.designation details.department').lean();
  const byId = new Map(records.map((record) => [String(record.userId), record]));
  const employees = users.map((user) => {
    const id = String(user._id);
    const record = byId.get(id);
    const { designation, department } = record?.details || user.employeeProfile || {};
    return { id, name: record?.name || nameOf(user), email: user.email, employeeId: user.employeeId, designation, department, status: 'Active' };
  });
  response.set('Cache-Control', 'private, no-store').json({ ok: true, data: { employees } });
});

router.get('/clients', async (request, response) => {
  await getActor(request);
  const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
  if (!clientRole) return response.json({ ok: true, data: { clients: [] } });
  const users = await User.find({ roles: clientRole._id, isActive: true, deletedAt: null })
    .select('_id clientId employeeId email firstName lastName clientProfile').sort({ firstName: 1, lastName: 1 }).lean();
  if (!users.length) return response.json({ ok: true, data: { clients: [] } });
  const details = await ClientDetails.find({ userId: { $in: users.map((user) => user._id) } }).select('userId name details').lean();
  const detailsByUserId = new Map(details.map((item) => [String(item.userId), item]));
  const clients = users.map((user) => {
    const record = detailsByUserId.get(String(user._id));
    return {
      id: String(user._id),
      clientId: user.clientId || user.employeeId,
      name: record?.name || nameOf(user),
      company: record?.details?.company || user.clientProfile?.company || '',
      email: user.email,
    };
  });
  response.json({ ok: true, data: { clients } });
});

router.get('/', async (request, response) => {
  const actor = await getActor(request);
  const filter = actor.readAll
    ? {}
    : actor.isSales
      ? { $or: [{ 'createdBy.userId': actor.user._id }, { 'assignedTo.userId': actor.user._id }] }
      : { 'assignedTo.userId': actor.user._id };
  const projects = await Project.find(filter).sort({ updatedAt: -1, createdAt: -1 }).limit(500).lean();
  response.json({ ok: true, data: { projects } });
});

router.post('/', async (request, response, next) => {
  try {
    const actor = await getActor(request);
    if (!actor.isAdmin && !actor.isSales) throw new HttpError(403, 'SALES_ROLE_REQUIRED', 'Only admin or an employee designated Sales Team can submit new projects.');
    const input = createSchema.parse(request.body);
    if (indiaDate(input.dueDate) < indiaDate(new Date())) throw new HttpError(422, 'PROJECT_DUE_DATE_INVALID', 'Choose today or a future due date.');
    let clientId = null;
    if (input.clientId) {
      const clientRole = await Role.findOne({ name: 'Client' }).select('_id').lean();
      const client = await User.findOne({ _id: input.clientId, isActive: true, deletedAt: null, ...(clientRole ? { roles: clientRole._id } : {}) }).select('_id email firstName lastName clientProfile').lean();
      if (!client) throw new HttpError(404, 'PROJECT_CLIENT_NOT_FOUND', 'The selected client account is not active.');
      clientId = client._id;
      const clientDetails = await ClientDetails.findOne({ userId: client._id }).select('name details').lean();
      input.clientName = clientDetails?.name || nameOf(client);
      input.clientCompany = clientDetails?.details?.company || client.clientProfile?.company || '';
      input.clientEmail = client.email;
    }
    const project = await Project.db.transaction(async (session) => {
      if (clientId) await lockAccountForWrite(clientId, session);
      if (actor.isEmployee) await lockAccountForWrite(actor.user._id, session);
      return new Project({
        ...input,
        clientId,
        status: 'Pending Review',
        createdBy: actor.snapshot,
        events: [event(actor.isAdmin ? 'created' : 'submitted', actor.isAdmin ? 'Project created by admin.' : 'Sales team submitted this client project for admin review.', actor.snapshot)],
      }).save({ session });
    });
    response.status(201).json({ ok: true, data: { project } });
  } catch (error) { next(error); }
});

router.delete('/:id', async (request, response) => {
  const actor = await getActor(request);
  if (!actor.isAdmin) throw new HttpError(403, 'ADMIN_REQUIRED', 'Only an admin can delete a project.');
  const id = objectId.parse(request.params.id);
  const { deletedCount } = await Project.deleteOne({ _id: id });
  if (!deletedCount) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'This project no longer exists.');
  response.json({ ok: true, data: { id } });
});

router.patch('/:id/assign', async (request, response, next) => {
  try {
    const actor = await getActor(request);
    if (!actor.isAdmin) throw new HttpError(403, 'ADMIN_REQUIRED', 'Only an admin can assign a project.');
    const id = objectId.parse(request.params.id);
    const { employeeId, serviceType } = assignmentSchema.parse(request.body);
    const project = await Project.findById(id);
    if (!project) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project was not found.');
    if (['Submitted', 'Completed', 'Declined'].includes(project.status)) throw new HttpError(409, 'PROJECT_CLOSED', 'Review or reopen this project before assigning it again.');
    const assignedServiceType = serviceType || project.serviceType;
    const assigned = await activeProjectEmployee(employeeId, assignedServiceType);
    const previousServiceType = project.serviceType;
    project.serviceType = assignedServiceType;
    project.assignedTo = assigned.snapshot;
    project.assignedAt = new Date();
    project.status = 'Assigned';
    const teamChange = previousServiceType === assignedServiceType ? '' : ` Delivery team changed from ${previousServiceType} to ${assignedServiceType}.`;
    project.events.push({
      ...event('assigned', `Assigned to ${assigned.snapshot.name} in ${assignedServiceType}.${teamChange}`, actor.snapshot),
      assignedUserId: assigned.user._id,
    });
    await Project.db.transaction(async (session) => {
      await lockAccountForWrite(assigned.user._id, session);
      await project.save({ session });
    });
    response.json({ ok: true, data: { project } });
  } catch (error) { next(error); }
});

router.patch('/:id/submit', async (request, response, next) => {
  try {
    const actor = await getActor(request);
    if (!actor.isEmployee) throw new HttpError(403, 'EMPLOYEE_REQUIRED', 'Only the assigned employee can submit project work.');
    const id = objectId.parse(request.params.id);
    const input = submissionSchema.parse(request.body);
    const project = await Project.findOne({ _id: id, 'assignedTo.userId': actor.user._id });
    if (!project) throw new HttpError(404, 'PROJECT_NOT_ASSIGNED', 'This project is not assigned to your account.');
    if (!['In Progress', 'Revision Requested'].includes(project.status)) throw new HttpError(409, 'PROJECT_NOT_READY', 'Start the project or address the requested revisions before submitting it.');
    project.status = 'Submitted';
    project.submission = { ...input, submittedAt: new Date(), submittedBy: actor.snapshot };
    project.events.push(event('submitted_for_review', input.notes, actor.snapshot));
    await project.save();
    response.json({ ok: true, data: { project } });
  } catch (error) { next(error); }
});

router.patch('/:id/progress', async (request, response, next) => {
  try {
    const actor = await getActor(request);
    if (!actor.isEmployee) throw new HttpError(403, 'EMPLOYEE_REQUIRED', 'Only the assigned employee can post a progress update.');
    const id = objectId.parse(request.params.id);
    const { message } = progressSchema.parse(request.body);
    const project = await Project.findOne({ _id: id, 'assignedTo.userId': actor.user._id, status: 'In Progress' });
    if (!project) throw new HttpError(404, 'PROJECT_NOT_IN_PROGRESS', 'Progress updates are available for projects assigned to you that are in progress.');
    project.events.push(event('progress_update', message, actor.snapshot));
    await project.save();
    response.json({ ok: true, data: { project } });
  } catch (error) { next(error); }
});

router.patch('/:id/status', async (request, response, next) => {
  try {
    const actor = await getActor(request);
    const id = objectId.parse(request.params.id);
    const input = statusSchema.parse(request.body);
    const project = await Project.findById(id);
    if (!project) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project was not found.');
    if (actor.isAdmin && !(actor.isEmployee && input.status === 'In Progress')) {
      if (input.status === 'In Progress') throw new HttpError(422, 'ASSIGNMENT_REQUIRED', 'Assign the project to an employee before work starts.');
      if (input.status === 'Revision Requested' && project.status !== 'Submitted') throw new HttpError(409, 'PROJECT_NOT_SUBMITTED', 'Revision requests are available after an employee submits work.');
      if (input.status === 'Completed' && project.status !== 'Submitted') throw new HttpError(409, 'PROJECT_NOT_SUBMITTED', 'Complete the project after reviewing an employee submission.');
      if (input.status === 'Declined' && project.status !== 'Pending Review') throw new HttpError(409, 'PROJECT_NOT_PENDING', 'Only a sales submission awaiting review can be declined.');
    } else {
      if (!actor.isEmployee || !project.assignedTo?.userId || String(project.assignedTo.userId) !== String(actor.user._id)) throw new HttpError(403, 'PROJECT_NOT_ASSIGNED', 'Only the assigned employee can update this project.');
      if (!['Assigned', 'Revision Requested'].includes(project.status) || input.status !== 'In Progress') throw new HttpError(403, 'ADMIN_ACTION_REQUIRED', 'Employees can start assigned work; admin approval is required for other status changes.');
    }
    project.status = input.status;
    project.events.push(event(input.status.toLowerCase().replaceAll(' ', '_'), input.message || `Project status changed to ${input.status}.`, actor.snapshot));
    await project.save();
    response.json({ ok: true, data: { project } });
  } catch (error) { next(error); }
});

export default router;
