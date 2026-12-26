import { lockAccountForWrite } from './account-access.service.js';
import { withPrivateFiles } from './private-file.service.js';
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import { calculatePayslip } from '../config/payslip-calculation.mjs';
import { employeeAccess } from './page-access.service.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { EmployeeDetails } from '../models/employee-details.model.js';
import { PayrollAudit, PayrollEntry, PayrollItem, PayrollPeriodLock, PayrollSalary, PayrollSettings } from '../models/payroll.model.js';
import { HttpError } from '../utils/http-error.js';
import { calculatePayroll } from './payroll-calculation.js';
import { payslipPdf } from './payroll-pdf.service.js';
import { renderPayslipTemplate } from './payslip-template.service.js';

export const payrollRoles = [
  'Super Admin', 'HR', 'Senior Software Developer', 'Marketing', 'Digital Marketing Executive',
  'Software Developer', 'Senior Digital Marketing Executive', 'Technical Team Lead', 'Marketing Team Lead',
  'Marketing Manager', 'Project Manager', 'Human Resources',
];
export const payrollPermissions = ['read', 'salary', 'prepare', 'approve', 'pay', 'report', 'email', 'audit'].map((name) => `payroll.${name}`);
export const finalized = ['Approved', 'Pending Payment', 'Paid', 'Failed', 'Reversed'];

export function payrollError(status, message) {
  return new HttpError(status, 'PAYROLL_REQUEST', message);
}

export function accessFromRoles(roles) {
  const superAdmin = roles.some((role) => role.name === 'Super Admin');
  const permissions = superAdmin ? payrollPermissions : payrollPermissions.filter((permission) =>
    roles.some((role) => payrollRoles.includes(role.name) && role.permissions.includes(permission)));
  return { superAdmin, permissions, employee: roles.some((role) => role.name === 'Employee'), roles: roles.map((role) => role.name) };
}

export async function payrollAccess(request, response, next) {
  response.set('Cache-Control', 'private, no-store');
  const roles = await Role.find({ _id: { $in: request.user.roleIds } }).select('name permissions').lean();
  request.payroll = accessFromRoles(roles);
  const level = (await employeeAccess(request.user, roles)).pages.payroll;
  if (level) {
    request.payroll.page = level;
    const grants = level === 'manage' ? ['payroll.read', 'payroll.email'] : ['payroll.read'];
    request.payroll.permissions = [...new Set([...request.payroll.permissions, ...grants])];
  }
  next();
}

export function permit(...permissions) {
  return (request, _response, next) => {
    if (!permissions.some((permission) => request.payroll.permissions.includes(`payroll.${permission}`))) {
      throw payrollError(403, 'You do not have permission to access this payroll operation.');
    }
    next();
  };
}

export async function employeeDirectory(ids, session) {
  const employeeRole = await Role.findOne({ name: 'Employee' }).session(session || null).select('_id').lean();
  if (!employeeRole) return [];
  const users = await User.find({ ...(ids?.length && { _id: { $in: ids } }), roles: employeeRole._id, isActive: true, deletedAt: null })
    .session(session || null).select('employeeId firstName lastName employeeProfile.department employeeProfile.designation').sort({ firstName: 1, lastName: 1 }).lean();
  const profiles = await EmployeeDetails.find({ userId: { $in: users.map((user) => user._id) } })
    .session(session || null).select('userId details.department details.designation').lean();
  const byUser = new Map(profiles.map((profile) => [String(profile.userId), profile.details]));
  return users.map((user) => {
    const details = byUser.get(String(user._id)) || user.employeeProfile;
    return {
      id: String(user._id), employeeId: user.employeeId, name: `${user.firstName} ${user.lastName}`,
      department: details?.department || '', designation: details?.designation || '',
    };
  });
}

export function ownEmployee(request) {
  if (!request.payroll.employee) throw payrollError(403, 'An active employee account is required.');
  return request.user.id;
}

export function transaction(work) {
  return withPrivateFiles((store) => mongoose.connection.transaction((session) => work(session, store)));
}

export async function actorFor(request) {
  const user = await User.findById(request.user.id).select('firstName lastName').lean();
  return { id: request.user.id, name: `${user.firstName} ${user.lastName}`, roles: request.payroll.roles };
}

export async function audit(actor, action, record, previous, updated, session) {
  await new PayrollAudit({ actor, action, record: String(record), previous, updated }).save({ session });
}

export function payrollId(employee, period) {
  return createHash('sha256').update(`${employee}/${period}`).digest('hex');
}

export async function lockPayrollPeriod(employee, period, session) {
  await PayrollPeriodLock.updateOne({ _id: payrollId(employee, period) }, { $inc: { sequence: 1 } }, { upsert: true, session });
}

export async function salaryAt(employee, date, session) {
  return PayrollSalary.findOne({ employee, effective: { $lte: date } })
    .sort({ effective: -1, revision: -1 }).session(session || null).lean();
}

export async function issuePayslip(input, actor, session, store) {
  const { employee, period, structure, bonus, payment, payslip } = input;
  const id = payrollId(employee, period);
  await lockPayrollPeriod(employee, period, session);

  const mask = (value) => value && `•••• ${value.slice(-4)}`;
  const template = payslip && { ...payslip, pan: mask(payslip.pan), bankAccount: mask(payslip.bankAccount) };
  const requestHash = createHash('sha256').update(JSON.stringify(template ? { ...input, payslip: template } : input)).digest('hex');
  const existing = await PayrollItem.findById(id).session(session);
  if (existing) {
    if (existing.snapshot.issueRequestHash === requestHash) return existing;
    throw payrollError(409, 'A payroll record already exists for this employee and month.');
  }

  const [person] = await employeeDirectory([employee], session);
  if (!person) throw payrollError(404, 'Active employee not found.');

  const settings = await PayrollSettings.findById('payroll').session(session).lean();
  const adjusted = template && calculatePayslip(period, structure.basic, template);
  if (adjusted?.error) throw payrollError(422, adjusted.error);
  const salary = template ? {
    ...structure,
    basic: adjusted.basic,
    currency: 'INR',
    allowances: template.specialAllowance == null ? [] : [{ label: 'Special Allowance', amount: adjusted.specialAllowance }],
    deductions: [
      { label: 'PF - Employee (Ceiling)', amount: template.employeePf },
      { label: 'Professional Tax', amount: template.professionalTax },
    ].filter(({ amount }) => amount != null),
  } : structure;
  const calculation = calculatePayroll(salary, !template && bonus ? [{ kind: 'bonus', type: 'Bonus', amount: bonus }] : []);
  if (calculation.net < 0) throw payrollError(422, 'Deductions cannot exceed gross salary.');
  const status = payment ? 'Paid' : 'Approved';
  const snapshot = {
    ...person, ...calculation,
    companyDetails: settings?.companyDetails || 'Beltus India Private Limited\n26 Chittaranjan Avenue, Kolkata 700012\nbeltus.in',
    issueRequestHash: requestHash, issuedStatus: status, dueDate: payment?.date || null,
    ...(template && {
      designation: template.designation || person.designation, payslipTemplate: 'beltus-png-v1',
      attendance: {
        daysInMonth: adjusted.attendance.daysInMonth, daysPaid: adjusted.attendance.paid,
        arrearsDaysPaid: adjusted.attendance.arrears, payableDays: adjusted.attendance.payableDays,
        monthlyBasic: structure.basic, monthlyAllowance: template.specialAllowance,
        unpaidAmount: adjusted.unpaidAmount, arrearsAmount: adjusted.arrearsAmount,
      },
    }),
  };
  const item = new PayrollItem({
    _id: id, employee, period, status, snapshot, approvedBy: actor.id,
    ...(payment && { payment: { ...payment, method: structure.method, recordedBy: actor.id } }),
    delivery: { status: 'Pending', attempt: 1, updatedAt: new Date() },
  });
  const pdf = template ? await renderPayslipTemplate(item, {
    ...template, daysInMonth: adjusted.attendance.daysInMonth,
    daysPaid: template.leave?.lossOfPay?.availed != null ? adjusted.attendance.paid : template.daysPaid,
  }) : await payslipPdf(item, snapshot.companyDetails);
  item.pdfFile = await store('pdf', pdf);
  await lockAccountForWrite(employee, session);
  await item.save({ session });
  await audit(actor, 'payslip.issued', id, null, { period, status, snapshot, payment }, session);
  return item;
}

export async function buildDraft(person, period, dueDate, session, existing) {
  const nextMonth = new Date(`${period}-01T00:00:00Z`);
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const end = new Date(nextMonth.getTime() - 1).toISOString().slice(0, 10);
  const salary = await salaryAt(person.id, end, session);
  if (!salary) return null;
  const id = payrollId(person.id, period);
  const eligible = {
    employee: person.id, period, status: 'Approved', method: { $ne: 'Separate' },
    $or: [{ payrollId: null }, { payrollId: id }],
  };
  const entries = await PayrollEntry.find(eligible).sort({ _id: 1 }).limit(251).session(session).lean();
  if (entries.length > 250) throw payrollError(422, 'A payroll record supports at most 250 approved components per employee and period.');
  if (entries.some((entry) => entry.currency !== salary.structure.currency)) {
    throw payrollError(409, 'An approved payroll component uses a different currency from the salary structure.');
  }
  const calculation = calculatePayroll(salary.structure, entries);
  if (calculation.net < 0) throw payrollError(409, 'Deductions exceed gross salary. Review the approved deductions.');
  const settings = await PayrollSettings.findById('payroll').session(session).lean();
  const snapshot = { ...person, ...calculation, dueDate, companyDetails: settings?.companyDetails || '', salaryRevision: String(salary._id), effective: salary.effective };
  if (existing) {
    existing.snapshot = snapshot;
    await existing.save({ session });
  } else {
    await new PayrollItem({ _id: id, employee: person.id, period, status: 'Draft', snapshot }).save({ session });
  }
  await PayrollEntry.updateMany({ _id: { $in: entries.map((entry) => entry._id) } }, { $set: { payrollId: id } }, { session });
  return snapshot;
}

export async function transitionPayroll({ id, action, detail, actor, session, store }) {
  const item = await PayrollItem.findById(id).session(session);
  if (!item) throw payrollError(404, 'Payroll record not found.');
  const previous = { status: item.status, payment: item.payment };
  if (action === 'approve' && finalized.includes(item.status) && item.approvedBy) return item;
  if (['pay', 'reverse'].includes(action) && detail.date > new Date().toISOString().slice(0, 10)) {
    throw payrollError(422, 'Record a payment or reversal only after it has occurred.');
  }
  if (action === 'reverse' && item.status === 'Reversed' && item.payment.reversal.reference === detail.reference &&
      item.payment.reversal.date === detail.date && item.payment.reversal.reason === detail.reason) return item;
  if (action === 'pay' && item.status === 'Paid' && item.payment.reference === detail.reference &&
      item.payment.date === detail.date && item.payment.method === detail.method) return item;
  switch (action) {
    case 'submit':
      if (item.status !== 'Draft') break;
      await lockPayrollPeriod(item.employee, item.period, session);
      const unclaimed = await PayrollEntry.exists({
        employee: item.employee, period: item.period, status: 'Approved', method: 'Payroll', payrollId: null,
      }).session(session);
      if (unclaimed) throw payrollError(409, 'Approved components have changed. Refresh the draft before submitting.');
      item.status = 'Pending Approval';
      item.submittedBy = actor.id;
      break;
    case 'reject':
    case 'approve': {
      if (item.status !== 'Pending Approval') break;
      const settings = await PayrollSettings.findById('payroll').session(session).lean();
      if (settings?.separateApprover && String(item.submittedBy) === actor.id) {
        throw payrollError(409, 'A different authorized user must review this payroll.');
      }
      if (action === 'approve' && !item.snapshot.companyDetails) {
        throw payrollError(409, 'Enter the company details in Payroll Settings and refresh this draft before approval.');
      }
      item.status = action === 'approve' ? 'Approved' : 'Draft';
      if (action === 'approve') {
        item.approvedBy = actor.id;
        item.pdfFile = await store('pdf', await payslipPdf(item, item.snapshot.companyDetails));
        item.delivery = { status: 'Pending', attempt: 1, updatedAt: new Date() };
        await audit(actor, 'payslip.generated', id, null, { period: item.period }, session);
      }
      break;
    }
    case 'queue':
      if (['Approved', 'Failed'].includes(item.status)) item.status = 'Pending Payment';
      break;
    case 'fail':
      if (['Approved', 'Pending Payment'].includes(item.status)) item.status = 'Failed';
      break;
    case 'pay':
      if (!['Approved', 'Pending Payment', 'Failed'].includes(item.status)) break;
      item.status = 'Paid';
      item.payment = { date: detail.date, method: detail.method, reference: detail.reference, recordedBy: actor.id };
      break;
    case 'reverse':
      if (item.status !== 'Paid') break;
      if (detail.date < item.payment.date) throw payrollError(422, 'A reversal cannot predate the recorded payment.');
      item.status = 'Reversed';
      if (item.delivery && ['Pending', 'Unverified', 'Failed'].includes(item.delivery.status)) {
        item.delivery = { ...item.delivery, status: 'Cancelled', reason: 'Payment reversed before delivery.', updatedAt: new Date() };
      }
      item.payment = { ...item.payment, reversal: { reason: detail.reason, reference: detail.reference, date: detail.date, actor: actor.id } };
      break;
  }
  if (item.status === previous.status) throw payrollError(409, 'This payroll action is unavailable in the current status.');
  await item.save({ session });
  await audit(actor, `payroll.${action}`, id, previous, { status: item.status, payment: item.payment, reason: detail.reason }, session);
  return item;
}
