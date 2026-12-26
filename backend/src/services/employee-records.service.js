import { removeAccountAccess } from './account-access.service.js';
import { AttendanceAudit, AttendanceException, AttendanceLocation, AttendanceRecord } from '../models/attendance.model.js';
import { EmployeeDetails, EmployeePreviousSalarySlip } from '../models/employee-details.model.js';
import { Invoice } from '../models/invoice.model.js';
import { PayrollAdvance, PayrollAudit, PayrollEmailVerification, PayrollEntry, PayrollItem, PayrollPeriodLock, PayrollSalary } from '../models/payroll.model.js';
import { Project } from '../models/project.model.js';
import { Quote } from '../models/quote.model.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import { abandonedUploads, cleanFiles, documentIds, queueFileCleanup } from './private-file.service.js';
import { payrollId } from './payroll.service.js';

const formerEmployee = { name: 'Former employee', role: 'Employee' };

// Client work belongs to the client. Replace only this employee's embedded identity.
async function updateProjects(user, session, deleting) {
  const belongsToUser = (actor) => String(actor?.userId) === String(user._id);
  const actor = (current) => deleting ? formerEmployee : { ...current, employeeId: user.employeeId };
  const filters = ['createdBy', 'assignedTo', 'submission.submittedBy', 'events.actor']
    .map((path) => ({ [`${path}.userId`]: user._id }));
  if (deleting) filters.push({ 'events.assignedUserId': user._id });
  const email = user.email?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (deleting && email) filters.push({ 'events.message': new RegExp(`^Assigned to .*\\(${email}\\) in `, 'i') });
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
    // Old assignment messages have only the email. A missing account's address may now belong
    // to another person, so only use the address from this project's matching assignee.
    const addresses = [user.email, belongsToUser(project.assignedTo) && project.assignedTo.email].filter(Boolean);
    changes.events = (project.events || []).map((event) => {
      if (belongsToUser(event.actor)) event.actor = actor(event.actor);
      if (deleting && event.action === 'assigned' && (event.assignedUserId
        ? String(event.assignedUserId) === String(user._id)
        : addresses.some((address) => event.message?.toLowerCase().includes(`(${address.toLowerCase()})`)))) {
        delete event.assignedUserId;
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

// Until sender IDs were stored, the email was the only key for an employee who sent someone else's quote.
export async function linkLegacySender(user, session) {
  for (const model of [Quote, Invoice]) {
    await model.updateMany({ sentById: null, sentByRole: 'Employee', sentByEmail: user.email },
      { $set: { sentById: user._id } }, { session, timestamps: false });
  }
}

async function removePayroll(employee, session, documents) {
  const recordIds = [String(employee)];
  const locks = new Set();
  for (const model of [PayrollItem, PayrollEntry, PayrollSalary, PayrollAdvance]) {
    const fields = model === PayrollItem ? ' +pdfFile' : model === PayrollEntry ? ' +receiptFile' : '';
    const records = await model.find({ employee }).select('_id period schedule.period' + fields).session(session).lean();
    for (const record of records) {
      const file = record.pdfFile || record.receiptFile;
      if (file) documents.push(file.publicId);
      recordIds.push(String(record._id));
      if (record.period) locks.add(payrollId(employee, record.period));
      for (const entry of record.schedule || []) locks.add(payrollId(employee, entry.period));
    }
    await model.deleteMany({ employee }, { session });
  }
  await PayrollEmailVerification.deleteOne({ _id: employee }, { session });
  await PayrollPeriodLock.deleteMany({ _id: { $in: [...locks] } }, { session });
  const identity = { $in: [employee, String(employee)] };
  await PayrollAudit.deleteMany({ $or: [
    { record: { $in: recordIds } }, { 'updated.employee': identity }, { 'previous.employee': identity },
    { 'updated.snapshot.id': identity }, { 'previous.snapshot.id': identity },
  ] }, { session });
  // Preserve other employees' records when this employee was the approver.
  await PayrollAudit.updateMany({ 'actor.id': identity }, { $set: { actor: formerEmployee } }, { session, timestamps: false });
  for (const [model, fields] of [[PayrollItem, ['submittedBy', 'approvedBy']], [PayrollEntry, ['createdBy', 'decidedBy']], [PayrollAdvance, ['createdBy', 'decidedBy']]]) {
    for (const field of fields) {
      await model.updateMany({ [field]: employee }, { $unset: { [field]: '' } }, { session, timestamps: false });
    }
  }
  for (const [model, prefixes] of [[PayrollItem, ['payment']], [PayrollEntry, ['payment']], [PayrollAudit, ['previous.payment', 'updated.payment']]]) {
    for (const prefix of prefixes) {
      for (const key of ['recordedBy', 'reversal.actor']) {
        const path = `${prefix}.${key}`;
        await model.updateMany({ [path]: identity }, { $unset: { [path]: '' } }, { session, timestamps: false });
      }
    }
  }
}

export async function removeEmployeeRecords({ id, roleId, deletedAt = null }, session) {
  const user = await User.findOneAndDelete({
    _id: id, deletedAt, ...(deletedAt ? { roles: [roleId], isActive: false } : { roles: roleId }),
  }, { session }).select('email profileImage employeeProfile.qualifications').lean();
  if (!user) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', 'Employee account was not found.');
  return removeEmployeeData(user, session);
}

// For reviewed legacy records only. Never infer ownership from a reused email or employee number.
export async function removeOrphanEmployeeRecords(userId, session) {
  if (!session?.inTransaction() || !userId || await User.exists({ _id: userId }).session(session)) {
    throw new Error('Orphan cleanup requires a missing user and an active transaction.');
  }
  return removeEmployeeData({ _id: userId }, session);
}

async function removeEmployeeData(user, session) {
  const userId = user._id;
  const profiles = await EmployeeDetails.find({ userId }).select('details.qualifications directoryPhoto +offerLetterPdfFile +previousSalarySlipFile').session(session).lean();
  const images = [user.profileImage?.publicId, ...profiles.map((profile) => profile.directoryPhoto?.publicId)].filter(Boolean);
  const documents = documentIds([...profiles.flatMap((p) => p.details?.qualifications || []), ...(user.employeeProfile?.qualifications || [])]);
  documents.push(...await abandonedUploads(userId, session));
  for (const profile of profiles) {
    documents.push(profile.offerLetterPdfFile?.publicId, profile.previousSalarySlipFile?.publicId);
  }
  const slips = await EmployeePreviousSalarySlip.find({ userId }).select('_id +contentFile').session(session).lean();
  const attendance = await AttendanceRecord.find({ userId }).select('_id +checkInPhotoFile +checkInThumbnailFile').session(session).lean();
  for (const slip of slips) documents.push(slip.contentFile?.publicId);
  for (const row of attendance) documents.push(row.checkInPhotoFile?.publicId, row.checkInThumbnailFile?.publicId);
  await EmployeeDetails.deleteMany({ userId }, { session });
  await removeAccountAccess(userId, 'employee', session);
  for (const model of [EmployeePreviousSalarySlip, AttendanceRecord, AttendanceLocation, AttendanceException]) {
    await model.deleteMany({ userId }, { session });
  }
  await AttendanceAudit.deleteMany({ $or: [{ userId }, { actorId: userId }] }, { session });
  await AttendanceException.updateMany({ reviewerId: userId }, { $unset: { reviewerId: '' } }, { session, timestamps: false });
  await removePayroll(userId, session, documents);
  await updateProjects(user, session, true);
  const options = { session, timestamps: false };
  await Quote.updateMany({ createdById: userId },
    { $set: { createdById: null, createdByName: formerEmployee.name, createdByEmail: '' } }, options);
  const sender = [{ sentById: userId }];
  if (user.email) sender.push({ sentById: null, sentByRole: 'Employee', sentByEmail: user.email });
  for (const model of [Quote, Invoice]) {
    await model.updateMany({ $or: sender },
      { $set: { sentById: null, sentByName: formerEmployee.name, sentByEmail: '' } }, options);
  }
  await queueFileCleanup([...images, ...documents], session);
  return { images, documents: documents.filter(Boolean) };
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
  return cleanFiles(assets.flatMap(({ documents = [], images = [] }) => [...documents, ...images]));
}
