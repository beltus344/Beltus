import { ActivityLog } from '../models/activity-log.model.js';
import { AttendanceAudit, AttendanceException, AttendanceLocation, AttendanceRecord } from '../models/attendance.model.js';
import { EmployeeDetails, EmployeePreviousSalarySlip } from '../models/employee-details.model.js';
import { Invoice } from '../models/invoice.model.js';
import { PasswordResetToken } from '../models/password-reset-token.model.js';
import { PayrollAdvance, PayrollAudit, PayrollEmailVerification, PayrollEntry, PayrollItem, PayrollPeriodLock, PayrollSalary } from '../models/payroll.model.js';
import { Project } from '../models/project.model.js';
import { Quote } from '../models/quote.model.js';
import { RefreshSession } from '../models/refresh-session.model.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { deleteCloudinaryAsset } from './cloudinary.service.js';
import { payrollId } from './payroll.service.js';

const formerEmployee = { name: 'Former employee', role: 'Employee' };

// Client work belongs to the client. Replace only this employee's embedded identity.
async function updateProjects(user, session, deleting) {
  const belongsToUser = (actor) => String(actor?.userId) === String(user._id);
  const actor = (current) => deleting ? formerEmployee : { ...current, employeeId: user.employeeId };
  const filters = ['createdBy', 'assignedTo', 'submission.submittedBy', 'events.actor']
    .map((path) => ({ [`${path}.userId`]: user._id }));
  const email = user.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (deleting) filters.push({ 'events.message': new RegExp(`^Assigned to .*\\(${email}\\) in `, 'i') });
  const projects = await Project.find({ $or: filters })
    .select('createdBy assignedTo submission.submittedBy events status').session(session).lean();
  for (const project of projects) {
    const changes = {};
    if (belongsToUser(project.createdBy)) changes.createdBy = actor(project.createdBy);
    if (belongsToUser(project.submission?.submittedBy)) changes['submission.submittedBy'] = actor(project.submission.submittedBy);
    if (belongsToUser(project.assignedTo)) {
      changes.assignedTo = deleting ? null : actor(project.assignedTo);
      if (deleting) {
        changes.assignedAt = null;
        if (!['Completed', 'Declined'].includes(project.status)) changes.status = 'Pending Review';
      }
    }
    changes.events = (project.events || []).map((event) => {
      if (belongsToUser(event.actor)) event.actor = actor(event.actor);
      if (deleting && event.action === 'assigned' && event.message?.toLowerCase().includes(`(${user.email})`)) {
        event.message = 'Assigned to a former employee.';
      }
      return event;
    });
    await Project.updateOne({ _id: project._id }, { $set: changes }, { session, timestamps: false });
  }
}

export async function syncEmployeeId(user, session) {
  const options = { session, timestamps: false };
  await AttendanceRecord.updateMany({ userId: user._id }, { $set: { employeeId: user.employeeId } }, options);
  // Issued payslips keep the identity printed on their PDF.
  await PayrollItem.updateMany({ employee: user._id, status: { $in: ['Draft', 'Pending Approval'] } },
    { $set: { 'snapshot.employeeId': user.employeeId } }, options);
  await updateProjects(user, session, false);
}

async function removePayroll(employee, session) {
  const recordIds = [String(employee)];
  const locks = new Set();
  for (const model of [PayrollItem, PayrollEntry, PayrollSalary, PayrollAdvance]) {
    const records = await model.find({ employee }).select('_id period schedule.period').session(session).lean();
    for (const record of records) {
      recordIds.push(String(record._id));
      if (record.period) locks.add(payrollId(employee, record.period));
      for (const entry of record.schedule || []) locks.add(payrollId(employee, entry.period));
    }
    await model.deleteMany({ employee }, { session });
  }
  await PayrollEmailVerification.deleteOne({ _id: employee }, { session });
  await PayrollPeriodLock.deleteMany({ _id: { $in: [...locks] } }, { session });
  await PayrollAudit.deleteMany({ record: { $in: recordIds } }, { session });
  // Preserve other employees' records when this employee was the approver.
  await PayrollAudit.updateMany({ 'actor.id': String(employee) }, { $set: { actor: formerEmployee } }, { session, timestamps: false });
  for (const [model, fields] of [[PayrollItem, ['submittedBy', 'approvedBy']], [PayrollEntry, ['createdBy', 'decidedBy']], [PayrollAdvance, ['createdBy', 'decidedBy']]]) {
    for (const field of fields) {
      await model.updateMany({ [field]: employee }, { $unset: { [field]: '' } }, { session, timestamps: false });
    }
  }
  await PayrollItem.updateMany({ 'payment.recordedBy': String(employee) }, { $unset: { 'payment.recordedBy': '' } }, { session, timestamps: false });
}

export async function removeEmployeeRecords({ id, roleId, deletedAt = null }, session) {
  const user = await User.findOneAndDelete({
    _id: id, deletedAt, ...(deletedAt ? { roles: [roleId], isActive: false } : { roles: roleId }),
  }, { session }).select('email profileImage employeeProfile.qualifications').lean();
  if (!user) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee account was not found.');
  const userId = user._id;
  const profile = await EmployeeDetails.findOneAndDelete({ userId }, { session }).select('details.qualifications').lean();
  for (const model of [EmployeePreviousSalarySlip, PasswordResetToken, RefreshSession, AttendanceRecord, AttendanceLocation, AttendanceException]) {
    await model.deleteMany({ userId }, { session });
  }
  await AttendanceAudit.deleteMany({ $or: [{ userId }, { actorId: userId }] }, { session });
  await AttendanceException.updateMany({ reviewerId: userId }, { $unset: { reviewerId: '' } }, { session, timestamps: false });
  await ActivityLog.deleteMany({ $or: [{ actorId: userId }, { entityType: /^(user|employee)$/i, entityId: String(userId) }] }, { session });
  await removePayroll(userId, session);
  await updateProjects(user, session, true);
  const options = { session, timestamps: false };
  await Quote.updateMany({ createdById: userId },
    { $set: { createdById: null, createdByName: formerEmployee.name, createdByEmail: '' } }, options);
  for (const model of [Quote, Invoice]) {
    await model.updateMany({ sentByRole: 'Employee', sentByEmail: user.email },
      { $set: { sentByName: formerEmployee.name, sentByEmail: '' } }, options);
  }
  return {
    image: user.profileImage?.publicId,
    documents: [...(profile?.details?.qualifications || []), ...(user.employeeProfile?.qualifications || [])]
      .map((qualification) => qualification.documentPublicId).filter(Boolean),
  };
}

// Finish a legacy deletion only on actual reuse of the unique email or full sign-in ID.
export async function removeDeletedEmployeeConflicts({ roleId, employeeId, email }, session) {
  const keys = [...(employeeId ? [{ employeeId }] : []), ...(email ? [{ email }] : [])];
  if (!keys.length) return [];
  const deleted = await User.find({ roles: [roleId], isActive: false, deletedAt: { $type: 'date' }, $or: keys })
    .select('deletedAt').session(session).lean();
  const files = [];
  for (const { _id: id, deletedAt } of deleted) {
    files.push(await removeEmployeeRecords({ id, roleId, deletedAt }, session));
  }
  return files;
}

// Storage requests must happen after commit so a transaction retry cannot delete a live file.
export async function removeEmployeeFiles(assets) {
  const files = [...new Set(assets.flatMap(({ documents }) => documents))].map(async (publicId) => {
    if (!/^beltuz-crm\/private-documents\/[\w.-]+$/.test(publicId)) return false;
    if (await EmployeeDetails.exists({ 'details.qualifications.documentPublicId': publicId })
      || await User.exists({ 'employeeProfile.qualifications.documentPublicId': publicId })) return true;
    return deleteCloudinaryAsset(publicId, { resourceType: 'raw', visibility: 'authenticated' });
  });
  for (const { image } of assets) {
    if (!image) continue;
    files.push((async () => {
      if (!/^beltuz-crm\/profile-images\/[\w.-]+$/.test(image)) return false;
      if (await User.exists({ 'profileImage.publicId': image })) return true;
      return deleteCloudinaryAsset(image);
    })());
  }
  const results = await Promise.allSettled(files);
  return results.every((result) => result.status === 'fulfilled' && result.value);
}
