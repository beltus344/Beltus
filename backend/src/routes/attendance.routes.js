import { planningRoutes } from './attendance-planning.js';
import { dayOff, isHalf, keyOf, leaveBalance, leaveTypes, officeCheck, scheduleFor } from '../services/attendance-calendar.js';
import { readFileBytes } from '../services/private-file.service.js';
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import jwt from 'jsonwebtoken';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { env } from '../config/env.js';
import { redis } from '../config/redis.js';
import { employeeAccess, permits } from '../services/page-access.service.js';
import { authenticate } from '../middleware/authenticate.js';
import { AttendanceAudit, AttendanceException, AttendanceRecord, AttendanceSettings } from '../models/attendance.model.js';
import { HttpError } from '../utils/http-error.js';
import { attendanceDate, localParts, noticeVersion, pointSchema, policySchema, shiftDate } from '../services/attendance-policy.js';
import {
  attendanceAccess, attendanceDayRange, attendanceResetVersion, closeDueAttendance, correctAttendance, deleteAttendance, eligibleEmployees, ensureAttendanceIndexes, markAttendance,
  monthBounds, publicRecord, readAttendancePolicy, readAttendanceReport, summarizeAttendance,
} from '../services/attendance.service.js';
import { addressLookupEnabled, attachAttendanceLocations, lookupAttendancePlace, resolveAttendanceLocation } from '../services/attendance-location.service.js';

const router = Router();
const actionType = z.enum(['check-in', 'check-out']);
const exceptionType = z.enum(['check-in', 'check-out', 'leave']);
const objectId = z.string().regex(/^[a-f0-9]{24}$/i);
const reasonField = z.string().trim().min(3).max(300);
const monthField = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/).optional();
const audience = 'beltus-attendance-capture';
const pageField = z.coerce.number().int().min(1).max(10000).default(1);
const statuses = ['Attended', 'Present', 'Half day', 'Weekly off', 'Late', 'Absent', 'On Leave', 'Holiday', 'Pending Checkout', 'Missing Checkout', 'Automatic logout', 'Early Departure', 'Below Minimum'];
const send = (response, data) => response.json({ ok: true, data });
const forbidden = () => new HttpError(403, 'ATTENDANCE_FORBIDDEN', 'You do not have access to this attendance function.');
const conflict = (message) => new HttpError(409, 'ATTENDANCE_CONFLICT', message);

router.use(authenticate, async (request, response, next) => {
  response.set('Cache-Control', 'private, no-store');
  request.attendance = await attendanceAccess(request.user.id, request.user.roleIds);
  next();
});

const writes = rateLimit({
  windowMs: 15 * 60000, limit: 40, keyGenerator: (request) => request.user.id,
  standardHeaders: 'draft-8', legacyHeaders: false,
  ...(redis && { store: new RedisStore({ sendCommand: (...args) => redis.call(...args), prefix: 'beltuz:ratelimit:attendance:' }) }),
  handler: (_request, response) => response.status(429).json({ ok: false, error: { code: 'ATTENDANCE_RATE_LIMIT', message: 'Too many attempts. Try again in a few minutes.' } }),
});

function employeeOnly(request, _response, next) {
  if (!request.attendance.canMark) throw forbidden();
  next();
}

async function managerOnly(request, _response, next) {
  if (!request.attendance.canManage) {
    const { pages } = await employeeAccess(request.user);
    if (!permits(pages, 'attendance-management', request.method)) throw forbidden();
  }
  next();
}

function requireJson(request, _response, next) {
  if (!request.is('application/json')) throw new HttpError(415, 'ATTENDANCE_JSON_REQUIRED', 'Send attendance changes as JSON.');
  next();
}

router.get('/access', (request, response) => {
  const { canMark, canManage, policy, employee } = request.attendance;
  const today = policy && attendanceDate(new Date(), policy);
  const next = policy && scheduleFor(policy, employee.department, today).upcoming[0];
  send(response, { canMark, canManage, calendar: Boolean(policy), next });
});

router.use('/me', employeeOnly);
router.use('/admin', managerOnly);

const failureWindow = () => `beltuz:attendance:failed:${Math.floor(Date.now() / 3600000)}`;

router.post(['/me/capture', '/me/check-in', '/me/check-out'], (request, response, next) => {
  if (redis) {
    response.once('finish', () => {
      if (response.statusCode !== 422) return;
      const key = failureWindow();
      void redis.multi().hincrby(key, request.user.id, 1).expire(key, 7200).exec().catch(() => {});
    });
  }
  next();
});

router.use((request, response, next) => {
  if (['POST', 'PATCH', 'PUT'].includes(request.method)) return requireJson(request, response, next);
  next();
});

planningRoutes(router, writes);
const basicPolicy = ({ planning, ...settings }) => settings;

router.get('/me', async (request, response) => {
  const now = new Date();
  const { employee } = request.attendance;
  const month = monthField.parse(request.query.month);
  const policy = await readAttendancePolicy();
  const rows = await readAttendanceReport({ employees: [employee], ...monthBounds(month, now, policy), policy, now });
  const businessDate = attendanceDate(now, policy);
  const [active, todayRecord, requests, balance, leaveToday] = await Promise.all([
    AttendanceRecord.findOne({ userId: employee.userId, open: true }).lean(),
    AttendanceRecord.findOne({ userId: employee.userId, attendanceDate: attendanceDate(now, policy) }).lean(),
    AttendanceException.find({ userId: employee.userId }).sort({ createdAt: -1 }).limit(40).lean(),
    leaveBalance(employee, policy, businessDate.slice(0, 4)),
    AttendanceException.findOne({ userId: employee.userId, attendanceDate: businessDate, status: 'approved', kind: 'leave' }).select('leaveType').lean(),
  ]);
  const [activeRecord, businessDayRecord] = await attachAttendanceLocations(
    [active, todayRecord].map((record) => record ? publicRecord(record, now) : null), now,
  );
  send(response, {
    policy: basicPolicy(policy), noticeVersion, addressLookupEnabled, rows, summary: summarizeAttendance(rows), businessDate,
    leaveToday: leaveToday && !dayOff(businessDate, policy, employee.department) ? leaveToday.leaveType || 'Paid' : null,
    balance, schedule: scheduleFor(policy, employee.department, businessDate),
    active: activeRecord, today: businessDayRecord, requests,
  });
});

router.post('/me/capture', writes, async (request, response) => {
  const { action } = z.strictObject({ action: actionType }).parse(request.body);
  const employee = request.attendance.employee;
  const now = new Date();
  await closeDueAttendance(now, employee.userId);
  const resetVersion = await attendanceResetVersion(employee.userId);
  const policy = await readAttendancePolicy();
  const date = attendanceDate(now, policy);
  const active = await AttendanceRecord.findOne({ userId: employee.userId, open: true }).select('_id').lean();
  if (action === 'check-out' && !active) throw conflict('Check in before checking out.');
  if (action === 'check-in' && (active || await AttendanceRecord.exists({ userId: employee.userId, attendanceDate: date }))) {
    throw conflict('An attendance session is already open or has been recorded for this day.');
  }
  const token = jwt.sign({ action, date, resetVersion, ...(active && { record: String(active._id) }) }, env.JWT_ACCESS_SECRET, {
    subject: employee.userId, audience, issuer: 'beltuz-crm-api', jwtid: randomUUID(), expiresIn: '5m',
  });
  send(response, { token });
});

const captureSchema = z.strictObject({
  token: z.string().max(4096),
  noticeVersion: z.literal(noticeVersion),
  faceDetected: z.literal(true),
  location: pointSchema,
});

function verifyCapture(input, employee, action, now) {
  let challenge;
  try {
    challenge = jwt.verify(input.token, env.JWT_ACCESS_SECRET, {
      subject: employee.userId, audience, issuer: 'beltuz-crm-api', algorithms: ['HS256'],
    });
    if (challenge.action !== action || !challenge.jti || (action === 'check-out' && !challenge.record)) throw Error();
  } catch {
    throw new HttpError(422, 'ATTENDANCE_CAPTURE_EXPIRED', 'Start a fresh attendance capture and try again.');
  }
  const capturedAt = new Date(input.location.capturedAt);
  if (+now - +capturedAt > 120000 || +capturedAt - +now > 15000 || +capturedAt < challenge.iat * 1000 - 15000) {
    throw new HttpError(422, 'ATTENDANCE_LOCATION_STALE', 'Get a fresh GPS position. Check your device clock if this keeps happening.');
  }
  return { challenge, location: { ...input.location, capturedAt } };
}

router.post('/me/location-preview', writes, async (request, response) => {
  const input = captureSchema.extend({ action: actionType }).parse(request.body);
  const { employee } = request.attendance;
  const { challenge, location } = verifyCapture(input, employee, input.action, new Date());
  if ((challenge.resetVersion ?? 0) !== await attendanceResetVersion(employee.userId)) {
    throw conflict('An administrator reset your attendance. Start a fresh capture.');
  }
  const fence = officeCheck(request.attendance.policy.planning, employee.department, location);
  const place = await lookupAttendancePlace(location);
  if (input.action === 'check-out') return send(response, { address: null, ...place, fence });
  if (!place?.address) {
    throw new HttpError(422, 'ATTENDANCE_LOCATION_UNAVAILABLE',
      'We couldn’t match your position to a place. Check precise location access and retry GPS, or request attendance review.');
  }
  // Re-sign the original challenge with the exact point shown to the employee.
  // Keep its original expiry, request ID and reset version. No preview is stored.
  const reviewToken = jwt.sign({ ...challenge, preview: { ...input.location, ...place } }, env.JWT_ACCESS_SECRET);
  send(response, { ...place, reviewToken, fence });
});

for (const action of actionType.options) {
  const schema = action === 'check-in'
    ? captureSchema.extend({ photo: z.base64({ error: 'Capture a new login photo.' }).max(900000) })
    : captureSchema;
  router.post(`/me/${action}`, writes, async (request, response) => {
    const input = schema.parse(request.body);
    const { employee } = request.attendance;
    const now = new Date();
    const { challenge, location } = verifyCapture(input, employee, action, now);
    if (action === 'check-in') {
      const preview = challenge.preview;
      if (!preview?.address || preview.latitude !== location.latitude || preview.longitude !== location.longitude
        || preview.accuracy !== location.accuracy || preview.capturedAt !== input.location.capturedAt) {
        throw new HttpError(422, 'ATTENDANCE_PREVIEW_REQUIRED', 'Refresh GPS and review your current location before logging in.');
      }
      location.address = preview.address;
      location.placeDistanceMetres = preview.placeDistanceMetres;
    }
    const record = await markAttendance({ employee, action, challenge, now, location, photo: input.photo });
    if (action === 'check-out') {
      await resolveAttendanceLocation({ recordId: record.id, userId: employee.userId, action }).catch(() => null);
    }
    const [saved] = await attachAttendanceLocations([record], new Date()).catch(() => [record]);
    send(response, { record: saved });
  });
}

for (const scope of ['me', 'admin']) {
  router.get(`/${scope}/records/:id/photo`, async (request, response) => {
    const field = request.query.size === 'thumbnail' ? 'checkInThumbnail' : 'checkInPhoto';
    const record = await AttendanceRecord.findOne({
      _id: objectId.parse(request.params.id),
      ...(scope === 'me' && { userId: request.user.id }),
    }).select('_id +' + field + ' +' + field + 'File');
    const bytes = await readFileBytes(record, field);
    if (!bytes) throw new HttpError(404, 'ATTENDANCE_PHOTO_NOT_FOUND', 'Login photo unavailable.');
    response.set('Cache-Control', 'private, no-store').type('image/jpeg').send(bytes);
  });

  router.post(`/${scope}/records/:id/location`, writes, async (request, response) => {
    const recordId = objectId.parse(request.params.id);
    const { action } = z.strictObject({ action: actionType }).parse(request.body);
    const location = await resolveAttendanceLocation({
      recordId, action, ...(scope === 'me' && { userId: request.user.id }),
    });
    if (!location) throw new HttpError(404, 'ATTENDANCE_LOCATION_NOT_FOUND', 'The recorded location is unavailable.');
    send(response, { location });
  });
}

router.post('/me/exceptions', writes, async (request, response) => {
  const input = z.strictObject({ attendanceDate: z.iso.date(), kind: exceptionType, leaveType: z.enum(leaveTypes).optional(), reason: reasonField }).parse(request.body);
  const policy = await readAttendancePolicy();
  if (!policy.exceptionsEnabled) throw forbidden();
  const today = localParts(new Date(), policy.timezone).date;
  if (input.kind === 'leave') {
    input.leaveType ||= 'Paid';
    const person = request.attendance.employee;
    if (dayOff(input.attendanceDate, policy, person.department) || (person.joined && input.attendanceDate < person.joined)) {
      throw conflict('Choose a scheduled working day after joining.');
    }
    if (!isHalf(input.leaveType) && await AttendanceRecord.exists({ userId: request.user.id, attendanceDate: input.attendanceDate })) {
      throw conflict('You already have attendance for that day. Use a half-day request if needed.');
    }
    if (await AttendanceException.exists({ userId: request.user.id, attendanceDate: input.attendanceDate, kind: 'leave', status: 'approved' })) {
      throw conflict('You already have approved leave on this date.');
    }
  } else delete input.leaveType;
  if (input.kind !== 'leave' && input.attendanceDate > today) throw new HttpError(422, 'ATTENDANCE_EXCEPTION_DATE', 'Choose today or a past date.');
  await ensureAttendanceIndexes();
  try {
    const exception = await AttendanceException.create({ ...input, userId: request.user.id });
    response.status(201).json({ ok: true, data: { exception } });
  } catch (error) {
    if (error.code === 11000) throw conflict('There is already a pending request for this date and action.');
    throw error;
  }
});

const reportFields = z.object({
  from: z.iso.date().optional(), to: z.iso.date().optional(), employee: objectId.optional(),
  department: z.string().trim().max(100).optional(), status: z.enum(statuses).optional(),
  search: z.string().trim().max(160).optional(), page: pageField,
});

async function adminReport(query) {
  const input = reportFields.parse(query);
  const policy = await readAttendancePolicy();
  const now = new Date();
  const today = localParts(now, policy.timezone).date;
  const from = input.from ?? input.to ?? today;
  const to = input.to ?? input.from ?? today;
  attendanceDayRange(from, to);
  const employees = await eligibleEmployees(policy);
  const search = input.search?.toLowerCase();
  const selected = employees.filter((employee) =>
    (!input.department || keyOf(employee.department) === keyOf(input.department)) && (!input.employee || employee.userId === input.employee)
    && (!search || [employee.name, employee.employeeId, employee.email].some((value) => value.toLowerCase().includes(search))));
  const rows = (await readAttendanceReport({ employees: selected, from, to, policy, now })).filter((row) => {
    if (!input.status) return true;
    if (input.status === 'Attended') return Boolean(row.record);
    if (input.status === 'On Leave') return ['On Leave', 'Half day'].includes(row.status);
    if (input.status === 'Pending Checkout') return row.record?.open;
    if (input.status === 'Missing Checkout') return row.record?.missingCheckout;
    if (input.status === 'Automatic logout') return row.record?.checkOutMethod === 'automatic-midnight';
    if (input.status === 'Early Departure') return row.record?.early;
    if (input.status === 'Below Minimum') return row.record?.belowMinimum;
    return row.status === input.status || (input.status === 'Late' && row.record?.late);
  });
  return { rows, policy, employees, page: input.page, from, to };
}

router.get('/admin/overview', async (_request, response) => {
  const report = await adminReport({});
  const userIds = report.employees.map(({ userId }) => userId);
  const now = new Date();
  const [open, pendingExceptions, automaticYesterday, failures] = await Promise.all([
    AttendanceRecord.find({ open: true, userId: { $in: userIds } }).lean(),
    AttendanceException.countDocuments({ userId: { $in: userIds }, status: 'pending' }),
    AttendanceRecord.countDocuments({ userId: { $in: userIds }, attendanceDate: shiftDate(report.from, -1), checkOutMethod: 'automatic-midnight' }),
    redis && userIds.length ? redis.hmget(failureWindow(), ...userIds).catch(() => []) : [],
  ]);
  const summary = summarizeAttendance(report.rows);
  send(response, { ...summary, active: open.length, missing: open.filter((row) => publicRecord(row, now).missingCheckout).length,
    timezone: report.policy.timezone, automaticYesterday, upcomingCount: report.policy.planning.events.filter((e) => e.end >= report.from).length,
    upcoming: report.policy.planning.events.filter((e) => e.end >= report.from).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 5),
    teams: report.policy.planning.teams, total: report.employees.length, today: report.from, pendingExceptions,
    repeatedFailures: failures.filter((count) => Number(count) >= 3).length });
});

router.get('/admin/month', async (request, response) => {
  const policy = await readAttendancePolicy();
  const now = new Date();
  const month = monthField.parse(request.query.month);
  const employee = objectId.optional().parse(request.query.employee);
  const employees = await eligibleEmployees(policy);
  const selected = employee ? employees.filter((item) => item.userId === employee) : employees;
  const bounds = monthBounds(month, now, policy);
  const rows = await readAttendanceReport({ employees: selected, ...bounds, policy, now, includeLocations: false });
  const days = attendanceDayRange(bounds.from, bounds.to).map((date) => {
    const day = rows.filter((row) => row.date === date);
    return { date, ...summarizeAttendance(day), off: [...new Set(day.map((row) => row.off?.name).filter(Boolean))] };
  });
  send(response, { days, employees, summary: summarizeAttendance(rows), rows: employee ? rows : [], ...bounds });
});

router.get('/admin/records', async (request, response) => {
  const { rows, policy, employees, from, to, page } = await adminReport(request.query);
  send(response, { rows: rows.slice((page - 1) * 25, page * 25), count: rows.length, page,
    policy: basicPolicy(policy), employees, from, to, addressLookupEnabled, canDelete: request.attendance.canDelete, summary: summarizeAttendance(rows) });
});

router.get('/admin/employee/:id', async (request, response) => {
  const userId = objectId.parse(request.params.id);
  const employee = (await eligibleEmployees()).find((entry) => entry.userId === userId);
  if (!employee) throw new HttpError(404, 'ATTENDANCE_EMPLOYEE_NOT_FOUND', 'Eligible employee was not found.');
  const policy = await readAttendancePolicy();
  const now = new Date();
  const rows = await readAttendanceReport({ employees: [employee], ...monthBounds(monthField.parse(request.query.month), now, policy),
    policy, now, includeLocations: false });
  send(response, { rows, summary: summarizeAttendance(rows) });
});

const exportHeaders = ['Date', 'Employee ID', 'Employee', 'Department', 'Status', 'Check-in UTC', 'Check-out UTC', 'Working minutes',
  'Check-in latitude', 'Check-in longitude', 'Check-in accuracy (m)', 'Check-out latitude', 'Check-out longitude', 'Check-out accuracy (m)',
  'Late', 'Early departure', 'Missing checkout', 'Below minimum', 'Automatic logout', 'Holiday', 'Leave type', 'Login office', 'Office distance (m)'];
function exportRow({ date, employeeId, name, department, status, record, off, leaveType }) {
  const inPoint = record?.checkInLocation;
  const outPoint = record?.checkOutLocation;
  return [date, employeeId, name, department, status, record?.checkInAt?.toISOString(), record?.checkOutAt?.toISOString(),
    record?.workingDurationMinutes, inPoint?.latitude, inPoint?.longitude, inPoint?.accuracy,
    outPoint?.latitude, outPoint?.longitude, outPoint?.accuracy,
    record?.late ? 'Yes' : '', record?.early ? 'Yes' : '', record?.missingCheckout ? 'Yes' : '', record?.belowMinimum ? 'Yes' : '',
    record?.checkOutMethod === 'automatic-midnight' ? 'Yes' : '', off?.name, leaveType, inPoint?.fence?.office, inPoint?.fence?.distance];
}

const csvCell = (value) => {
  const text = String(value ?? '');
  const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
};

function csv(response, filename, rows) {
  response.attachment(filename).type('text/csv').send('\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n'));
}

router.get('/admin/export', async (request, response) => {
  const { rows, from, to } = await adminReport(request.query);
  const values = [exportHeaders, ...rows.map(exportRow)];
  if (request.query.format === 'excel') return send(response, { filename: `attendance-${from}-${to}.xlsx`, values });
  csv(response, `attendance-${from}-${to}.csv`, values);
});

router.get('/me/export', async (request, response) => {
  const now = new Date();
  const policy = await readAttendancePolicy();
  const bounds = monthBounds(monthField.parse(request.query.month), now, policy);
  const rows = await readAttendanceReport({ employees: [request.attendance.employee], ...bounds, policy, now });
  const filename = `my-attendance-${bounds.from.slice(0, 7)}`;
  if (request.query.format !== 'pdf') return csv(response, filename + '.csv', [exportHeaders, ...rows.map(exportRow)]);
  const summary = summarizeAttendance(rows);
  const pdf = new PDFDocument({ size: 'A4', margin: 42 });
  response.attachment(filename + '.pdf').type('application/pdf');
  pdf.pipe(response);
  pdf.fillColor('#b6532a').fontSize(21).text('Beltus | Attendance report').moveDown(0.5);
  pdf.fillColor('#262522').fontSize(11).text(`${request.attendance.employee.name} | ${request.attendance.employee.employeeId}`);
  pdf.text(`${bounds.from} to ${bounds.to}  |  ${policy.timezone}`);
  pdf.text(`Present: ${summary.present}  |  Absent: ${summary.absent}  |  Leave: ${summary.leave}  |  Work minutes: ${summary.minutes}`).moveDown();
  for (const { date, status, record } of rows) {
    const localTime = (time) => time ? new Intl.DateTimeFormat('en-GB', {
      timeZone: record?.timezone || policy.timezone, hour: '2-digit', minute: '2-digit',
    }).format(time) : '-';
    const automatic = record?.checkOutMethod === 'automatic-midnight' ? ' (automatic)' : '';
    pdf.text(`${date}  |  ${status === '—' ? '-' : status}  |  In: ${localTime(record?.checkInAt)}  Out: ${localTime(record?.checkOutAt)}${automatic}  |  ${record?.workingDurationMinutes ?? '-'} min`);
  }
  pdf.end();
});

router.get('/admin/settings', async (_request, response) => send(response, basicPolicy(await readAttendancePolicy())));
router.put('/admin/settings', writes, async (request, response) => {
  const policy = policySchema.parse(request.body);
  const reason = 'Updated the workspace attendance policy';
  const actor = request.attendance;
  await ensureAttendanceIndexes();
  await AttendanceSettings.db.transaction(async (session) => {
    const saved = await readAttendancePolicy(session);
    const before = basicPolicy(saved);
    if (policy.holidays.length && saved.planning.revision) throw conflict('Manage holiday dates in Holidays.');
    if (!policy.holidays.length) policy.holidays = before.holidays;
    await AttendanceSettings.updateOne({ _id: 'workspace' }, { $set: { policy } }, { upsert: true, session });
    await AttendanceAudit.create([{
      actorId: actor.employee.userId, actorName: actor.employee.name, actorRoles: actor.actorRoles, userId: actor.employee.userId,
      action: 'settings-updated', before, after: policy, reason, occurredAt: new Date(),
    }], { session });
  });
  send(response, policy);
});

router.get('/admin/exceptions', async (_request, response) => {
  await closeDueAttendance();
  const employees = await eligibleEmployees();
  const pending = await AttendanceException.find({ userId: { $in: employees.map(({ userId }) => userId) }, status: 'pending' })
    .sort({ createdAt: 1 }).limit(100).lean();
  const byId = new Map(employees.map((employee) => [employee.userId, employee]));
  const match = pending.map(({ userId, attendanceDate }) => ({ userId, attendanceDate }));
  const records = match.length ? await AttendanceRecord.find({ $or: match }).lean() : [];
  const now = new Date();
  const byDate = new Map(records.map((record) => [`${record.userId}:${record.attendanceDate}`, publicRecord(record, now)]));
  send(response, { requests: pending.map(({ userId, ...item }) => ({
    ...item, employee: byId.get(String(userId)), record: byDate.get(`${userId}:${item.attendanceDate}`),
  })) });
});

router.get('/admin/audit', async (request, response) => {
  const employee = objectId.optional().parse(request.query.employee);
  await closeDueAttendance(new Date(), employee);
  const page = pageField.parse(request.query.page);
  const audit = await AttendanceAudit.find(employee ? { userId: employee } : {}).sort({ occurredAt: -1 })
    .skip((page - 1) * 25).limit(25).lean();
  send(response, { audit, page });
});

router.post('/admin/corrections', writes, async (request, response) => {
  const input = z.strictObject({
    userId: objectId, date: z.iso.date(), checkInAt: z.iso.datetime().optional(),
    checkOutAt: z.iso.datetime().optional(), reason: reasonField, exceptionId: objectId.optional(), reject: z.boolean().optional(),
  }).parse(request.body);
  if (!request.attendance.canManage && input.userId.toLowerCase() === request.user.id) {
    throw new HttpError(403, 'ATTENDANCE_SELF_REVIEW', 'Ask another manager to review your own attendance.');
  }
  const employee = (await eligibleEmployees()).find(({ userId }) => userId === input.userId);
  if (!employee) throw new HttpError(404, 'ATTENDANCE_EMPLOYEE_NOT_FOUND', 'Eligible employee was not found.');
  const record = await correctAttendance({
    ...input, actor: request.attendance, target: employee,
    checkInAt: input.checkInAt ? new Date(input.checkInAt) : null,
    checkOutAt: input.checkOutAt ? new Date(input.checkOutAt) : null,
  });
  send(response, { record });
});

router.delete('/admin/records/:id', requireJson, (request, _response, next) => {
  if (!request.attendance.canDelete) throw forbidden();
  next();
}, writes, async (request, response) => {
  await deleteAttendance({ actor: request.attendance, recordId: objectId.parse(request.params.id) });
  send(response, {});
});

export default router;
