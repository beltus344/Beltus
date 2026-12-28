import { eligibleEmployees, monthBounds, readAttendancePolicy, readAttendanceReport } from '../services/attendance.service.js';
import { payrollDays } from '../services/attendance-calendar.js';
import { hasFile, readFileBytes } from '../services/private-file.service.js';
import express from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { PayrollAudit, PayrollEmailVerification, PayrollItem, PayrollSalary, PayrollSettings } from '../models/payroll.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { objectId, period, date, money, salaryStructure, pageInput } from '../services/payroll-calculation.js';
import { actorFor, audit, buildDraft, employeeDirectory, finalized, issuePayslip, lockPayrollPeriod, ownEmployee, payrollAccess, payrollError, payrollId,
  payrollPermissions, payrollRoles, permit, salaryAt, transaction, transitionPayroll } from '../services/payroll.service.js';
import { requestPayrollCode, verifyPayrollCode } from '../services/payroll-delivery.service.js';
import { payslipPdf } from '../services/payroll-pdf.service.js';
import { payrollEntries } from './payroll-entries.routes.js';
import { payrollReports } from './payroll-reports.routes.js';
import { HttpError } from '../utils/http-error.js';

const router = express.Router();
const itemId = z.string().regex(/^[a-f0-9]{64}$/);
const reason = z.string().trim().min(1).max(500);
const paymentFields = { date, method: z.string().trim().min(1).max(80), reference: z.string().trim().min(1).max(100) };
const success = (response, data) => response.json({ ok: true, data });
const superOnly = (request, _response, next) => {
  if (!request.payroll.superAdmin) throw payrollError(403, 'Only Super Admin can manage payroll access.');
  next();
};

router.use(authenticate, (request, _response, next) => {
  if (request.cookies?.beltuzAccessToken && !['GET', 'HEAD'].includes(request.method) && request.get('x-beltus-payroll') !== '1') {
    throw payrollError(403, 'Open the Beltus payroll workspace to make changes.');
  }
  next();
}, payrollAccess);
router.get('/access', (request, response) => success(response, request.payroll));
router.get('/employees', permit('read', 'salary', 'prepare', 'approve', 'pay', 'report', 'email'), async (_request, response) => success(response, await employeeDirectory()));
const days = z.number().min(0).max(366).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, 'Enter up to two decimal places.');
const leaveDays = z.object({ opening: days, availed: days, balance: days }).partial().optional();
const optionalText = (max) => z.string().trim().max(max).default('');
const templatePayslip = z.object({
  slipNumber: optionalText(48),
  designation: optionalText(100),
  pfNumber: optionalText(40),
  uan: optionalText(20),
  esicNumber: optionalText(24),
  pan: z.string().trim().regex(/^(?:[A-Z]{5}[0-9]{4}[A-Z])?$/i, 'Enter a valid PAN.').transform((value) => value.toUpperCase()).default(''),
  bankName: optionalText(60),
  bankAccount: z.string().trim().regex(/^(?:[0-9]{4,30})?$/, 'Enter the account number using digits only.').default(''),
  daysPaid: days.optional(),
  arrearsDaysPaid: days.optional(),
  leave: z.object({ sick: leaveDays, casual: leaveDays, lossOfPay: leaveDays }).optional(),
  specialAllowance: money.optional(),
  employeePf: money.optional(),
  professionalTax: money.optional(),
});
const issueInput = z.object({
  employee: objectId,
  period,
  structure: salaryStructure,
  bonus: money.default(0),
  payslip: templatePayslip.optional(),
  payment: z.object({ date, reference: z.string().trim().max(100).optional() }).optional(),
}).superRefine(({ payslip, structure }, context) => {
  if (!payslip) return;
  if (structure.currency !== 'INR') {
    context.addIssue({ code: 'custom', path: ['structure', 'currency'], message: 'The Beltus payslip template uses Indian rupees.' });
  }
});
const deliverySummary = (item) => ({
  id: item.id, period: item.period, status: item.status, name: item.snapshot.name,
  employeeId: item.snapshot.employeeId, emailStatus: item.delivery?.status,
});

function issueAccess(request, _response, next) {
  if (!request.payroll.superAdmin && request.payroll.page !== 'manage') throw payrollError(403, 'Payslip management access is required.');
  next();
}

router.get('/attendance/:employee', issueAccess, async (request, response) => {
  const id = objectId.parse(request.params.employee);
  const month = period.parse(request.query.period);
  const policy = await readAttendancePolicy();
  const employee = (await eligibleEmployees(policy)).find((item) => item.userId === id);
  if (!employee) return success(response, { enabled: false });
  const rows = await readAttendanceReport({ employees: [employee], ...monthBounds(month, new Date(), policy), policy, includeLocations: false });
  success(response, { enabled: true, ...payrollDays(rows, policy.planning) });
});

router.post('/payslips', issueAccess, async (request, response) => {
  const input = issueInput.parse(request.body);
  if (!request.payroll.superAdmin && input.employee.toLowerCase() === request.user.id) throw payrollError(403, 'You cannot issue your own salary slip.');
  if (input.payment && input.payment.date > new Date().toISOString().slice(0, 10)) {
    throw payrollError(422, 'Enter the date the payment was actually made.');
  }
  const actor = await actorFor(request);
  const item = await transaction((session, store) => issuePayslip(input, actor, session, store));
  success(response, deliverySummary(item));
});

router.get('/payslips', permit('read'), async (request, response) => {
  const { page, limit } = pageInput.parse(request.query);
  const filter = { status: { $in: finalized } };
  const [items, total] = await Promise.all([
    PayrollItem.find(filter).select('period status snapshot.name snapshot.employeeId snapshot.payable snapshot.currency')
      .sort({ period: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    PayrollItem.countDocuments(filter),
  ]);
  success(response, { items, total });
});

router.get('/payslips/:id', issueAccess, async (request, response) => {
  const item = await PayrollItem.findOne({ _id: itemId.parse(request.params.id), status: { $in: finalized } });
  if (!item) throw payrollError(404, 'Payslip not found.');
  success(response, deliverySummary(item));
});

router.get('/salary/:employee', permit('salary', 'read'), async (request, response) => {
  const employee = objectId.parse(request.params.employee);
  success(response, await PayrollSalary.find({ employee }).sort({ effective: -1, revision: -1 }).limit(100).lean());
});
router.post('/salary/:employee', permit('salary'), async (request, response) => {
  const employee = objectId.parse(request.params.employee);
  const { effective, structure } = z.object({ effective: date, structure: salaryStructure }).parse(request.body);
  if (structure.basic + structure.allowances.reduce((sum, item) => sum + item.amount, 0) < structure.deductions.reduce((sum, item) => sum + item.amount, 0)) {
    throw payrollError(422, 'Salary deductions cannot exceed basic pay and allowances.');
  }
  const actor = await actorFor(request);
  const result = await transaction(async (session) => {
    if (!(await employeeDirectory([employee], session)).length) throw payrollError(404, 'Active employee not found.');
    const previous = await PayrollSalary.findOne({ employee, effective }).sort({ revision: -1 }).session(session).lean();
    const oldSalary = previous || await salaryAt(employee, effective, session);
    const revision = (previous?.revision || 0) + 1;
    const record = await new PayrollSalary({ employee, effective, revision, structure }).save({ session });
    await audit(actor, oldSalary ? 'salary.revised' : 'salary.created', record.id, oldSalary?.structure, { effective, revision, structure }, session);
    return record;
  });
  success(response, result);
});
router.post('/generate', permit('prepare'), async (request, response) => {
  const input = z.object({ period, dueDate: date, employees: z.array(objectId).min(1).max(500).optional(), department: z.string().max(160).optional(), refresh: z.boolean().default(false) }).parse(request.body);
  const actor = await actorFor(request);
  const employees = (await employeeDirectory(input.employees)).filter((person) => !input.department || person.department === input.department);
  const result = { created: 0, refreshed: 0, skipped: 0, missingSalary: [], errors: [] };
  for (const person of employees) {
    try {
      const status = await transaction(async (session) => {
        const id = payrollId(person.id, input.period);
        const existing = await PayrollItem.findById(id).session(session);
        if (existing && (!input.refresh || existing.status !== 'Draft')) return 'skipped';
        await lockPayrollPeriod(person.id, input.period, session);
        const previous = existing?.snapshot;
        const snapshot = await buildDraft(person, input.period, input.dueDate, session, existing);
        if (!snapshot) return 'missingSalary';
        await audit(actor, existing ? 'payroll.refreshed' : 'payroll.generated', id, previous, { period: input.period, snapshot }, session);
        return existing ? 'refreshed' : 'created';
      });
      if (status === 'missingSalary') result.missingSalary.push(person.employeeId);
      else result[status] += 1;
    } catch (error) {
      if (error.code === 11000 && await PayrollItem.exists({ _id: payrollId(person.id, input.period) })) result.skipped += 1;
      else if (error instanceof HttpError && error.statusCode < 500) result.errors.push({ employeeId: person.employeeId, message: error.message });
      else throw error;
    }
  }
  success(response, result);
});

const actionPermissions = { submit: 'prepare', reject: 'approve', approve: 'approve', queue: 'pay', fail: 'pay', pay: 'pay', reverse: 'pay' };
const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['submit', 'approve', 'queue']) }),
  z.object({ action: z.enum(['reject', 'fail']), reason }),
  z.object({ action: z.literal('pay'), ...paymentFields }),
  z.object({ action: z.literal('reverse'), date, reference: paymentFields.reference, reason }),
]);
router.post('/items/batch-action', async (request, response) => {
  const detail = z.object({ action: z.enum(['submit', 'approve', 'reject']), ids: z.array(itemId).min(1).max(100), reason: reason.optional() }).parse(request.body);
  if (detail.action === 'reject' && !detail.reason) throw payrollError(422, 'Enter a reason for rejecting payroll.');
  if (!request.payroll.permissions.includes(`payroll.${actionPermissions[detail.action]}`)) {
    throw payrollError(403, 'You do not have permission for this payroll action.');
  }
  const actor = await actorFor(request);
  const result = { updated: 0, errors: [] };
  for (const id of new Set(detail.ids)) {
    try {
      await transaction((session, store) => transitionPayroll({ id, action: detail.action, detail, actor, session, store }));
      result.updated += 1;
    } catch (error) {
      if (!(error instanceof HttpError) || error.statusCode >= 500) throw error;
      result.errors.push({ id, message: error.message });
    }
  }
  success(response, result);
});
router.post('/items/:id/action', async (request, response) => {
  const detail = actionSchema.parse(request.body);
  if (!request.payroll.permissions.includes(`payroll.${actionPermissions[detail.action]}`)) throw payrollError(403, 'You do not have permission for this payroll action.');
  const id = itemId.parse(request.params.id);
  const actor = await actorFor(request);
  const result = await transaction((session, store) => transitionPayroll({ id, action: detail.action, detail, actor, session, store }));
  success(response, { id, status: result.status });
});
router.post('/items/:id/retry-email', permit('email'), async (request, response) => {
  const id = itemId.parse(request.params.id);
  const { confirmed } = z.object({ confirmed: z.boolean().optional() }).parse(request.body || {});
  const actor = await actorFor(request);
  await transaction(async (session) => {
    const allowed = ['Failed', 'Unverified', ...(confirmed ? ['Needs review'] : [])];
    const item = await PayrollItem.findOneAndUpdate({ _id: id, status: { $ne: 'Reversed' }, 'delivery.status': { $in: allowed } },
      { $set: { 'delivery.status': 'Pending', 'delivery.updatedAt': new Date() }, $inc: { 'delivery.attempt': 1 } }, { session });
    if (!item) throw payrollError(409, 'This delivery cannot be retried. Confirm uncertain outcomes with the provider first.');
    await audit(actor, 'payslip.email.retry', id, { status: item.delivery.status }, { status: 'Pending' }, session);
  });
  success(response, { status: 'Pending' });
});

async function sendPayslip(request, response, employee) {
  const item = await PayrollItem.findOne({ _id: itemId.parse(request.params.id), status: { $in: finalized }, ...(employee && { employee }) }).select('+pdf +pdfFile');
  if (!hasFile(item, 'pdf')) throw payrollError(404, 'Payslip not found.');
  const pdf = item.snapshot.payslipTemplate || item.status === 'Approved' || item.snapshot.issuedStatus === item.status
    ? await readFileBytes(item, 'pdf') : await payslipPdf(item, item.snapshot.companyDetails);
  response.type('pdf').set('Content-Disposition', `${request.query.download === '1' ? 'attachment' : 'inline'}; filename="Beltus-Payslip-${item.period}.pdf"`).send(pdf);
}
router.get('/items/:id/payslip', permit('read'), (request, response) => sendPayslip(request, response));
router.get('/me', async (request, response) => {
  const employee = await ownEmployee(request);
  const { page, limit } = pageInput.parse(request.query);
  const filter = { employee, status: { $in: finalized } };
  const [salary, items, total, verification] = await Promise.all([
    salaryAt(employee, new Date().toISOString().slice(0, 10)),
    PayrollItem.find(filter).select('-delivery -submittedBy -approvedBy -snapshot.issueRequestHash').sort({ period: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    PayrollItem.countDocuments(filter),
    PayrollEmailVerification.exists({ _id: employee, address: request.user.email, verifiedAt: { $ne: null } }),
  ]);
  success(response, { salary, items, total, emailVerified: Boolean(verification), address: request.user.email });
});
router.get('/me/:id/payslip', async (request, response) => sendPayslip(request, response, await ownEmployee(request)));
router.post('/me/request-code', async (request, response) => {
  const employee = await ownEmployee(request);
  if (!(await PayrollEmailVerification.exists({ _id: employee, address: request.user.email, verifiedAt: { $ne: null } }))) {
    await requestPayrollCode(employee, request.user.email);
  }
  success(response, {});
});
router.post('/me/verify-code', async (request, response) => {
  const employee = await ownEmployee(request);
  const { code } = z.object({ code: z.string().regex(/^\d{6}$/) }).parse(request.body);
  await verifyPayrollCode(employee, request.user.email, code);
  success(response, {});
});

router.get('/audit', permit('audit'), async (request, response) => {
  const { page, limit } = pageInput.parse(request.query);
  const [items, total] = await Promise.all([PayrollAudit.find().sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), PayrollAudit.countDocuments()]);
  success(response, { items, total });
});
router.get('/settings', superOnly, async (_request, response) => {
  const [settings, roles, employees] = await Promise.all([
    PayrollSettings.findById('payroll').lean(),
    Role.find({ name: { $in: payrollRoles } }).select('name permissions').lean(),
    employeeDirectory(),
  ]);
  const users = await User.find({ _id: { $in: employees.map(({ id }) => id) } }).select('roles').lean();
  const rolesByUser = new Map(users.map((user) => [String(user._id), new Set(user.roles.map(String))]));
  success(response, {
    settings, permissions: payrollPermissions,
    roles: payrollRoles.slice(1).map((name) => ({ name, permissions: roles.find((role) => role.name === name)?.permissions.filter((permission) => payrollPermissions.includes(permission)) || [] })),
    employees: employees.map((employee) => ({ ...employee, roles: roles.filter((role) => rolesByUser.get(employee.id)?.has(String(role._id))).map((role) => role.name) })),
  });
});
router.put('/settings', superOnly, async (request, response) => {
  const settings = z.object({ separateApprover: z.boolean(), companyDetails: z.string().trim().max(500) }).parse(request.body);
  const actor = await actorFor(request);
  await transaction(async (session) => {
    const previous = await PayrollSettings.findOneAndUpdate({ _id: 'payroll' }, settings, { upsert: true, session }).lean();
    await audit(actor, 'payroll.settings', 'payroll', previous, settings, session);
  });
  success(response, {});
});
const assignableRole = z.enum(payrollRoles.slice(1));
router.put('/settings/roles', superOnly, async (request, response) => {
  const { name, permissions } = z.object({ name: assignableRole, permissions: z.array(z.enum(payrollPermissions)).max(payrollPermissions.length) }).parse(request.body);
  const actor = await actorFor(request);
  await transaction(async (session) => {
    const role = await Role.findOne({ name }).session(session);
    const previous = role?.permissions || [];
    const updated = [...new Set([...previous.filter((permission) => !payrollPermissions.includes(permission)), ...permissions])];
    await Role.updateOne({ name }, { $set: { permissions: updated } }, { upsert: true, session });
    await audit(actor, 'payroll.role.permissions', name, previous, updated, session);
  });
  success(response, {});
});
router.put('/settings/employee-roles', superOnly, async (request, response) => {
  const { employee, names } = z.object({ employee: objectId, names: z.array(assignableRole).max(payrollRoles.length) }).parse(request.body);
  const actor = await actorFor(request);
  await transaction(async (session) => {
    if (!(await employeeDirectory([employee], session)).length) throw payrollError(404, 'Active employee not found.');
    const roles = await Role.find({ name: { $in: payrollRoles.slice(1) } }).session(session).select('name').lean();
    if (names.some((name) => !roles.some((role) => role.name === name))) throw payrollError(409, 'Save the role permissions before assigning that role.');
    const user = await User.findById(employee).session(session);
    const previous = user.roles.map(String);
    user.roles = [...user.roles.filter((id) => !roles.some((role) => role._id.equals(id))), ...roles.filter((role) => names.includes(role.name)).map((role) => role._id)];
    await user.save({ session });
    await audit(actor, 'payroll.role.assignment', employee, previous, user.roles.map(String), session);
  });
  success(response, {});
});

router.use(payrollEntries, payrollReports);
router.use((error, _request, _response, next) => {
  if (error.code === 11000) return next(payrollError(409, 'This payroll record was already saved. Refresh and try again.'));
  if (error instanceof HttpError || error instanceof z.ZodError || error.name === 'MulterError') return next(error);
  return next(payrollError(500, 'The payroll operation could not be completed.'));
});

export default router;
