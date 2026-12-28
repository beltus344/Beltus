import { dayOff, isHalf, keyOf, leaveBalance, officeCheck, paidUnits, planFor } from './attendance-calendar.js';
import { cleanFiles, queueFileCleanup, withPrivateFiles } from './private-file.service.js';
import { lockAccountForWrite } from './account-access.service.js';
import sharp from 'sharp';
import { AttendanceAudit, AttendanceException, AttendanceLocation, AttendanceRecord, AttendanceSettings } from '../models/attendance.model.js';
import { EmployeeDetails } from '../models/employee-details.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';
import {
  attendanceDate, attendanceFlags, calendarDay, defaultAttendancePolicy,
  localParts, nextAttendanceMidnight, noticeVersion, shiftDate, workDuration,
} from './attendance-policy.js';

let indexes;
export function ensureAttendanceIndexes() {
  indexes ??= Promise.all([AttendanceRecord, AttendanceLocation, AttendanceAudit, AttendanceException]
    .map((model) => model.createIndexes())).catch((error) => {
    indexes = undefined;
    throw error;
  });
  return indexes;
}

export async function attendanceAccess(userId, roleIds) {
  const roles = await Role.find({ _id: { $in: roleIds } }).select('name permissions').lean();
  if (roles.some(({ name }) => name === 'Client')) return { canMark: false, canManage: false };
  const canManage = roles.some(({ name, permissions }) => name === 'Super Admin' || permissions.includes('attendance.manage')
    || (name === 'Admin' && permissions.includes('employees.manage')));
  const user = await User.findOne({ _id: userId, isActive: true, deletedAt: null })
    .select('employeeId firstName lastName email employeeProfile.department employeeProfile.joiningDate').lean();
  if (!user) return { canMark: false, canManage: false };
  const name = `${user.firstName} ${user.lastName}`.trim();
  const profile = roles.some((role) => role.name === 'Employee')
    ? await EmployeeDetails.findOne({ userId }).select('details.department details.joiningDate').lean() : null;
  const employee = { userId, employeeId: user.employeeId, name, email: user.email,
    department: profile ? profile.details?.department : user.employeeProfile?.department,
    joined: profile ? profile.details?.joiningDate : user.employeeProfile?.joiningDate };
  const actorRoles = roles.map(({ name }) => name);
  const policy = actorRoles.includes('Employee') ? await readAttendancePolicy() : null;
  const team = policy?.planning.teams.find((value) => keyOf(value) === keyOf(employee.department));
  if (team) employee.department = team;
  return { canMark: Boolean(team), policy,
    canManage, canDelete: canManage && (actorRoles.includes('Admin') || actorRoles.includes('Super Admin')), employee, actorRoles };
}

export async function eligibleEmployees(policy, all = false) {
  policy ||= await readAttendancePolicy();
  const role = await Role.findOne({ name: 'Employee' }).select('_id').lean();
  if (!role) return [];
  const users = await User.find({ roles: role._id, isActive: true, deletedAt: null })
    .select('firstName lastName employeeId email employeeProfile.department employeeProfile.joiningDate').sort({ firstName: 1, _id: 1 }).lean();
  const profiles = await EmployeeDetails.find({ userId: { $in: users.map((user) => user._id) } })
    .select('userId details.department details.joiningDate').lean();
  const profilesById = new Map(profiles.map((profile) => [String(profile.userId), profile.details || {}]));
  return users.flatMap((user) => {
    const userId = String(user._id);
    const details = profilesById.get(userId) ?? user.employeeProfile;
    const team = policy.planning.teams.find((value) => keyOf(value) === keyOf(details?.department));
    if (!team && !all) return [];
    return [{ userId, employeeId: user.employeeId, email: user.email, name: `${user.firstName} ${user.lastName}`.trim(),
      department: team || details?.department?.trim() || '', joined: details?.joiningDate }];
  });
}

export async function readAttendancePolicy(session) {
  const saved = await AttendanceSettings.findById('workspace').session(session || null).lean();
  return { ...defaultAttendancePolicy, ...saved?.policy, planning: planFor(saved) };
}

export function attendanceDayRange(from, to) {
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  if (days < 1 || days > 93) throw new HttpError(422, 'ATTENDANCE_RANGE', 'Choose an attendance range of 1 to 93 days.');
  return Array.from({ length: days }, (_, index) => shiftDate(from, index));
}

export function monthBounds(month, now, policy) {
  const value = month || localParts(now, policy.timezone).date.slice(0, 7);
  const end = new Date(`${value}-01T00:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return { from: `${value}-01`, to: end.toISOString().slice(0, 10) };
}

export function publicRecord(record, now) {
  return {
    id: String(record._id), userId: String(record.userId), attendanceDate: record.attendanceDate,
    timezone: record.timezone, checkInAt: record.checkInAt, checkOutAt: record.checkOutAt, checkInPhotoAt: record.checkInPhotoAt,
    ...(record.open && { autoLogoutAt: record.autoLogoutAt }),
    workingDurationMinutes: record.workingDurationMinutes, open: record.open,
    checkInMethod: record.checkInMethod, checkOutMethod: record.checkOutMethod, ...attendanceFlags(record, now),
  };
}

// Run at startup, on the server clock, and before attendance reads/writes. Recheck
// the open record in the same transaction as the audit so concurrent runs are safe.
export async function closeDueAttendance(now = new Date(), userId) {
  const open = { open: true, checkOutAt: null, ...(userId && { userId }) };
  const candidates = await AttendanceRecord.find({
    ...open, $or: [{ autoLogoutAt: { $lte: now } }, { autoLogoutAt: null }],
  }).select('_id').lean();
  for (const { _id } of candidates) {
    await AttendanceRecord.db.transaction(async (session) => {
      const record = await AttendanceRecord.findOne({ _id, ...open }).session(session);
      if (!record) return;
      // Older open records have no deadline. Use the original login and timezone,
      // even if this process was offline for several nights or the policy changed.
      const midnight = nextAttendanceMidnight(record.checkInAt, record.timezone);
      if (midnight > now) {
        record.autoLogoutAt = midnight;
        await record.save({ session });
        return;
      }
      const before = publicRecord(record, midnight);
      record.set({
        open: false, checkOutAt: midnight, autoLogoutAt: undefined, checkOutMethod: 'automatic-midnight',
        workingDurationMinutes: workDuration(record.checkInAt, midnight, record.schedule.breakMinutes),
      });
      await record.save({ session });
      await AttendanceAudit.create([{
        actorName: 'System', actorRoles: ['System'], userId: record.userId, recordId: _id,
        action: 'automatic-logout', before, after: publicRecord(record, midnight),
        reason: 'Automatic logout at 12:00 AM. No location was captured.', occurredAt: now,
      }], { session });
    });
  }
}

export async function readAttendanceReport({ employees, from, to, policy, now = new Date(), includeLocations = true }) {
  const dates = attendanceDayRange(from, to);
  if (employees.length * dates.length > 30000) {
    throw new HttpError(422, 'ATTENDANCE_REPORT_LIMIT', 'Choose a shorter date range or one employee.');
  }
  const userId = { $in: employees.map((employee) => employee.userId) };
  await closeDueAttendance(now, userId);
  const attendanceDate = { $gte: from, $lte: to };
  const [records, leave] = await Promise.all([
    AttendanceRecord.find({ userId, attendanceDate }).lean(),
    AttendanceException.find({ userId, attendanceDate, kind: 'leave', status: 'approved' }).select('userId attendanceDate leaveType').lean(),
  ]);
  const locations = includeLocations && records.length ? await AttendanceLocation.find({
    recordId: { $in: records.map((record) => record._id) }, expiresAt: { $gt: now },
  }).select('recordId action point').lean() : [];
  const byRecord = new Map(locations.map(({ recordId, action, point }) => [`${recordId}:${action}`, point]));
  const byDay = new Map(records.map((record) => [`${record.userId}:${record.attendanceDate}`, publicRecord(record, now)]));
  const onLeave = new Map(leave.map(({ userId, attendanceDate, leaveType }) => [`${userId}:${attendanceDate}`, leaveType || 'Paid']));
  const today = localParts(now, policy.timezone).date;
  return dates.slice().reverse().flatMap((date) => employees.map((employee) => {
    const key = `${employee.userId}:${date}`;
    const record = byDay.get(key);
    const off = dayOff(date, policy, employee.department);
    const leaveType = onLeave.get(key);
    return { ...employee, date, off, leaveType, status: calendarDay(date, policy, today, {
      record, leave: leaveType, off, joined: employee.joined, now,
    }), record: record ? {
      ...record,
      checkInLocation: byRecord.get(`${record.id}:check-in`),
      checkOutLocation: byRecord.get(`${record.id}:check-out`),
    } : null };
  }));
}

export function summarizeAttendance(rows) {
  const attended = rows.filter(({ record }) => record);
  const complete = attended.filter(({ record }) => !record.open);
  const absent = rows.filter(({ status }) => status === 'Absent').length;
  const minutes = complete.reduce((sum, { record }) => sum + record.workingDurationMinutes, 0);
  return {
    present: attended.length, absent, leave: rows.filter(({ status }) => ['On Leave', 'Half day'].includes(status)).length,
    automatic: complete.filter(({ record }) => record.checkOutMethod === 'automatic-midnight').length,
    complete: complete.length, active: attended.length - complete.length,
    late: attended.filter(({ record }) => record.late).length,
    early: complete.filter(({ record }) => record.early).length,
    missing: attended.filter(({ record }) => record.missingCheckout).length,
    minutes, average: complete.length ? Math.round(minutes / complete.length) : 0,
    percentage: attended.length + absent ? Math.round(100 * attended.length / (attended.length + absent)) : null,
  };
}

function scheduleOf(policy) {
  const { start, end, graceMinutes, breakMinutes, minimumMinutes } = policy;
  return { start, end, graceMinutes, breakMinutes, minimumMinutes };
}

const conflict = (message) => new HttpError(409, 'ATTENDANCE_CONFLICT', message);

async function lockAttendanceEmployee(userId, session) {
  return AttendanceSettings.findOneAndUpdate(
    { _id: `employee:${userId}` },
    { $inc: { revision: 1 } },
    { session, upsert: true, returnDocument: 'after' },
  ).lean();
}

export async function attendanceResetVersion(userId) {
  const state = await AttendanceSettings.findById(`employee:${userId}`).select('resetVersion').lean();
  return state?.resetVersion ?? 0;
}

export async function deleteAttendance({ actor, recordId }) {
  await ensureAttendanceIndexes();
  const target = await AttendanceRecord.findById(recordId).select('userId').lean();
  if (!target) return;
  const removed = await AttendanceRecord.db.transaction(async (session) => {
    const state = await lockAttendanceEmployee(target.userId, session);
    const record = await AttendanceRecord.findOneAndDelete({ _id: recordId, userId: target.userId }, { session })
      .select('+checkInPhotoFile +checkInThumbnailFile').lean();
    if (!record) return [];
    const ids = [record.checkInPhotoFile?.publicId, record.checkInThumbnailFile?.publicId];
    await queueFileCleanup(ids, session);
    const now = new Date();
    await AttendanceLocation.deleteMany({ recordId }, { session });
    await AttendanceSettings.updateOne({ _id: state._id }, { $inc: { resetVersion: 1 } }, { session });
    await AttendanceAudit.create([{
      actorId: actor.employee.userId, actorName: actor.employee.name, actorRoles: actor.actorRoles,
      userId: record.userId, recordId, action: 'deleted', before: publicRecord(record, now),
      after: null, reason: 'Admin deleted the attendance record', occurredAt: now,
    }], { session });
    return ids;
  });
  await cleanFiles(removed);
}

async function prepareCheckInPhoto(encoded) {
  const invalid = new HttpError(422, 'ATTENDANCE_PHOTO_INVALID', 'Retake your photo. A 720 × 720 JPEG is required.');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw invalid;
  try {
    const image = sharp(bytes, { limitInputPixels: 720 * 720 });
    const { format, width, height } = await image.metadata();
    if (format !== 'jpeg' || width !== 720 || height !== 720) throw invalid;
    // Re-encode the frame without device metadata. Reports never load either binary field.
    const [checkInPhoto, checkInThumbnail] = await Promise.all([
      image.clone().jpeg({ quality: 90 }).toBuffer(),
      image.resize(160, 160).jpeg({ quality: 80 }).toBuffer(),
    ]);
    return { checkInPhoto, checkInThumbnail };
  } catch {
    throw invalid;
  }
}

export async function markAttendance({ employee, action, challenge, location, photo, now }) {
  await ensureAttendanceIndexes();
  await closeDueAttendance(now, employee.userId);
  const images = action === 'check-in' ? await prepareCheckInPhoto(photo) : null;
  try {
    return await withPrivateFiles(async (store) => {
      const saved = {};
      if (images) {
        const results = await Promise.allSettled(Object.entries(images).map(async ([field, buffer]) => {
          saved[field + 'File'] = await store(field, buffer);
        }));
        for (const result of results) if (result.status === 'rejected') throw result.reason;
      }
      return AttendanceRecord.db.transaction(async (session) => {
        await lockAccountForWrite(employee.userId, session);
        const state = await lockAttendanceEmployee(employee.userId, session);
        if ((state.resetVersion ?? 0) !== (challenge.resetVersion ?? 0)) {
          throw conflict('An administrator reset your attendance. Start a fresh capture.');
        }
        const requestField = action === 'check-in' ? 'checkInRequest' : 'checkOutRequest';
        const existing = await AttendanceRecord.findOne({ userId: employee.userId, [requestField]: challenge.jti }).session(session).lean();
        if (existing) return publicRecord(existing, now);
        const policy = await readAttendancePolicy(session);
        location.fence = officeCheck(policy.planning, employee.department, location);
        let record;
        if (action === 'check-in') {
          const date = attendanceDate(now, policy);
          if (date !== challenge.date) throw conflict('The attendance date changed. Start a new capture.');
          const approvedLeave = await AttendanceException.exists({
            userId: employee.userId, attendanceDate: date, kind: 'leave', status: 'approved', leaveType: { $nin: ['Half day', 'Unpaid half day'] },
          }).session(session);
          if (approvedLeave && !dayOff(date, policy, employee.department)) throw conflict('Approved leave is already recorded for this date.');
          [record] = await AttendanceRecord.create([{
            userId: employee.userId, employeeId: employee.employeeId, department: employee.department,
            attendanceDate: date, timezone: policy.timezone, schedule: scheduleOf(policy), open: true,
            checkInAt: now, autoLogoutAt: nextAttendanceMidnight(now, policy.timezone), checkInPhotoAt: now, ...saved,
            checkInRequest: challenge.jti, checkInMethod: 'browser-face-detection', noticeVersion,
          }], { session });
        } else {
          const active = await AttendanceRecord.findOne({ _id: challenge.record, userId: employee.userId, open: true }).session(session);
          if (!active || now >= nextAttendanceMidnight(active.checkInAt, active.timezone)) {
            throw conflict('This attendance session has ended. Refresh attendance to start a new login.');
          }
          if (now < active.checkInAt) throw conflict('The check-out time is earlier than the check-in.');
          active.set({ checkOutAt: now, open: false, autoLogoutAt: undefined, checkOutRequest: challenge.jti, checkOutMethod: 'browser-face-detection',
            workingDurationMinutes: workDuration(active.checkInAt, now, active.schedule.breakMinutes) });
          record = await active.save({ session });
        }
        await AttendanceLocation.create([{
          recordId: record.id, userId: employee.userId, action, point: location,
          expiresAt: new Date(+now + policy.locationRetentionDays * 86400000),
        }], { session });
        return publicRecord(record, now);
      });
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    throw conflict('Attendance already exists for this date or an earlier session is still open.');
  }
}

export async function correctAttendance({ actor, target, date, checkInAt, checkOutAt, reason, exceptionId, reject }) {
  await ensureAttendanceIndexes();
  await closeDueAttendance(new Date(), target.userId);
  try {
    return await AttendanceRecord.db.transaction(async (session) => {
      await lockAttendanceEmployee(target.userId, session);
      const now = new Date();
      const policy = await readAttendancePolicy(session);
      const exception = exceptionId ? await AttendanceException.findOne({ _id: exceptionId, userId: target.userId, status: 'pending' }).session(session) : null;
      if (exceptionId && !exception) throw conflict('This request has already been reviewed or is unavailable.');
      if (exception && exception.attendanceDate !== date) throw conflict('The correction date must match the request.');
      let before = null;
      let after = null;
      let id;
      const current = await AttendanceRecord.findOne({ userId: target.userId, attendanceDate: date }).session(session);
      if (reject || exception?.kind === 'leave') {
        if (!exception) throw conflict('An exception is required.');
        if (!reject) {
          if (current && !isHalf(exception.leaveType)) throw conflict('Attendance has already been recorded for this date.');
          if (dayOff(date, policy, target.department) || (target.joined && date < target.joined)) throw conflict('Choose a working day after joining.');
          if (await AttendanceException.exists({ userId: target.userId, attendanceDate: date, kind: 'leave', status: 'approved' }).session(session)) {
            throw conflict('Leave is already approved for this date.');
          }
          const balance = await leaveBalance(target, policy, date.slice(0, 4), session);
          if (exception.leaveType === 'Compensatory') {
            exception.creditDate = balance.credits.sort().find((day) => day < date);
            if (!exception.creditDate) throw conflict('No unused holiday work credit is available before this date.');
          }
          if (balance.remaining != null && balance.remaining < paidUnits(exception.leaveType)) throw conflict('Insufficient paid leave for this year.');
        }
        before = { status: exception.status, kind: exception.kind, date, leaveType: exception.leaveType };
        after = { ...before, status: reject ? 'rejected' : 'approved' };
      } else {
        if (!checkInAt || checkInAt > now || (checkOutAt && (checkOutAt < checkInAt || checkOutAt > now))) {
          throw new HttpError(422, 'ATTENDANCE_CORRECTION_TIME', 'Enter valid past check-in and check-out times in order.');
        }
        if (exception?.kind === 'check-out' && !checkOutAt) throw new HttpError(422, 'ATTENDANCE_CORRECTION_TIME', 'Enter a check-out time for this request.');
        const schedule = current?.schedule || scheduleOf(policy);
        const timezone = current?.timezone || policy.timezone;
        // Preserve the assigned day for historical overnight records when editing only the logout.
        const checkInChanged = !current || +current.checkInAt !== +checkInAt;
        if (checkInChanged && attendanceDate(checkInAt, { timezone }) !== date) {
          throw new HttpError(422, 'ATTENDANCE_CORRECTION_DATE', 'Check-in must belong to the selected attendance date.');
        }
        const midnight = nextAttendanceMidnight(checkInAt, timezone);
        const automatic = !checkOutAt && midnight <= now;
        const logout = automatic ? midnight : checkOutAt;
        const leave = await AttendanceException.exists({ userId: target.userId, attendanceDate: date, kind: 'leave', status: 'approved', leaveType: { $nin: ['Half day', 'Unpaid half day'] } }).session(session);
        if (leave && !dayOff(date, policy, target.department)) throw conflict('Approved leave is already recorded for this date.');
        const overlapping = await AttendanceRecord.exists({
          userId: target.userId, attendanceDate: { $ne: date }, checkInAt: { $lt: logout || now },
          $or: [{ checkOutAt: { $gt: checkInAt } }, { open: true }],
        }).session(session);
        if (overlapping) throw conflict('The corrected times overlap another attendance session.');
        before = current ? publicRecord(current, now) : null;
        const checkOutChanged = (current?.checkOutAt?.getTime() ?? null) !== (logout?.getTime() ?? null);
        const logoutMethod = automatic ? 'automatic-midnight' : checkOutChanged ? 'approved-exception' : current?.checkOutMethod;
        const record = current || new AttendanceRecord({
          userId: target.userId, employeeId: target.employeeId, department: target.department,
          attendanceDate: date, timezone, schedule,
        });
        record.set({ checkInAt, checkOutAt: logout ?? null, open: !logout, autoLogoutAt: logout ? undefined : midnight,
          checkInMethod: checkInChanged ? 'approved-exception' : current.checkInMethod,
          checkOutMethod: logout ? logoutMethod : undefined,
          workingDurationMinutes: logout ? workDuration(checkInAt, logout, schedule.breakMinutes) : undefined,
        });
        await record.save({ session });
        const changedActions = [checkInChanged && 'check-in', (automatic || checkOutChanged) && 'check-out'].filter(Boolean);
        if (changedActions.length) await AttendanceLocation.deleteMany({ recordId: record.id, action: { $in: changedActions } }, { session });
        id = record.id;
        after = publicRecord(record, now);
      }
      if (exception) {
        exception.set({ decision: reason, status: reject ? 'rejected' : 'approved', reviewerId: actor.employee.userId, reviewedAt: now });
        await exception.save({ session });
      }
      await AttendanceAudit.create([{
        actorId: actor.employee.userId, actorName: actor.employee.name, actorRoles: actor.actorRoles,
        userId: target.userId, recordId: id, action: reject ? 'exception-rejected' : exception?.kind === 'leave' ? 'leave-approved' : 'corrected',
        before, after, reason, occurredAt: now,
      }], { session });
      return after;
    });
  } catch (error) {
    if (error.code === 11000) throw conflict('The correction conflicts with an existing attendance session.');
    throw error;
  }
}
