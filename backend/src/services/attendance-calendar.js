import { z } from 'zod';
import { HttpError } from '../utils/http-error.js';
import { AttendanceException, AttendanceRecord } from '../models/attendance.model.js';

export const sales = 'Sales and Marketing';
const department = z.string().trim().min(1).max(100);
const id = z.string().regex(/^[a-zA-Z0-9-]{1,64}$/);
const label = z.string().trim().min(1).max(100).regex(/^[^\r\n]+$/);
export const leaveTypes = ['Paid', 'Casual', 'Sick', 'Unpaid', 'Emergency', 'Half day', 'Unpaid half day', 'Compensatory'];
export const isHalf = (type) => type === 'Half day' || type === 'Unpaid half day';
export const paidUnits = (type) => ['Unpaid', 'Unpaid half day', 'Compensatory'].includes(type) ? 0 : isHalf(type) ? .5 : 1;
export const keyOf = (value) => (value || '').trim().toLowerCase();
export const applies = (entry, team) => !entry.department || keyOf(entry.department) === keyOf(team);
export const initialPlan = {
  events: [], weekly: [], offices: [], restricted: [], enabled: false,
  teams: [sales], allowance: null, weeklyPaid: true, deductAbsence: false,
};
export function planFor(saved) {
  const legacy = [...new Set(saved?.policy?.holidays || [])].map((date) => ({
    id: 'legacy-' + date, name: 'Public holiday', start: date, end: date, type: 'National',
    department: '', paid: true, description: '',
  }));
  return { ...initialPlan, ...saved?.planning, events: [...legacy, ...(saved?.planning?.events || [])], revision: saved?.revision || 0 };
}
export const planningSchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  events: z.array(z.strictObject({
    id, name: label, start: z.iso.date(), end: z.iso.date(), department: department.or(z.literal('')),
    type: z.enum(['National', 'Festival', 'Company', 'Emergency', 'Weekly off']), paid: z.boolean(),
    description: z.string().trim().max(500),
  })).max(3000),
  weekly: z.array(z.strictObject({
    department: department.or(z.literal('')), days: z.array(z.number().int().min(0).max(6)).max(6),
    alternate: z.boolean(),
  })).max(100),
  teams: z.array(department).min(1).max(100),
  allowance: z.number().int().min(0).max(366).nullable(), weeklyPaid: z.boolean(), deductAbsence: z.boolean(),
  enabled: z.boolean(), restricted: z.array(department).max(100),
  offices: z.array(z.strictObject({ id, name: label, address: z.string().trim().min(1).max(300),
    latitude: z.number().min(-85).max(85), longitude: z.number().min(-180).max(180),
    radius: z.number().int().min(10).max(50000), department: department.or(z.literal('')),
  })).max(100),
}).superRefine((plan, ctx) => {
  const error = (message) => ctx.addIssue({ code: 'custom', message });
  for (const list of [plan.events, plan.offices, plan.weekly]) {
    if (new Set(list.map((item) => item.id || keyOf(item.department))).size !== list.length) {
      error('Keep one weekly schedule per department and unique entries.'); return;
    }
  }
  const sorted = [...plan.events].sort((a, b) => a.start.localeCompare(b.start));
  for (const [i, event] of sorted.entries()) {
    if (event.start > event.end || Date.parse(event.end) - Date.parse(event.start) > 365 * 86400000) {
      error('Choose an ordered date range of up to 366 days for ' + event.name); return;
    }
    for (let j = i + 1; j < sorted.length && sorted[j].start <= event.end; j++) {
      if (applies(event, sorted[j].department) || !sorted[j].department) {
        error('Overlapping holidays for the same employees. Check ' + event.name + ' and ' + sorted[j].name + '.'); return;
      }
    }
  }
  if (plan.enabled && (!plan.offices.length || !plan.restricted.length ||
    plan.restricted.some((team) => !plan.offices.some((office) => applies(office, team))))) {
    error('Choose at least one office-only department and assign an office to every restricted department.');
  }
});

export function dayOff(date, policy, department) {
  const plan = policy.planning || initialPlan;
  const holiday = plan.events.find((item) => date >= item.start && date <= item.end && applies(item, department));
  if (holiday) return holiday;
  if (policy.holidays?.includes(date)) return { name: 'Public holiday', paid: true, type: 'National' };
  const rule = plan.weekly.find((item) => item.department && applies(item, department)) || plan.weekly.find((item) => !item.department);
  const weekday = new Date(date).getUTCDay();
  const off = rule ? rule.days.includes(weekday) || (rule.alternate && weekday === 6 && [2, 4].includes(Math.ceil(Number(date.slice(-2)) / 7)))
    : !policy.workingDays.includes(weekday);
  return off ? { name: 'Weekly off', type: 'Weekly off', paid: plan.weeklyPaid } : null;
}

export function scheduleFor(policy, team, today) {
  const events = policy.planning.events.filter((event) => applies(event, team)).sort((a, b) => a.start.localeCompare(b.start));
  const upcoming = events.filter((event) => event.end >= today);
  let nextWork = null;
  for (let i = 1; i <= 370; i++) {
    const date = new Date(Date.parse(today) + i * 86400000).toISOString().slice(0, 10);
    if (!dayOff(date, policy, team)) { nextWork = date; break; }
  }
  return { events, upcoming: upcoming.slice(0, 5), todayOff: dayOff(today, policy, team), nextWork,
    officeOnly: policy.planning.enabled && policy.planning.restricted.some((d) => keyOf(d) === keyOf(team)) };
}

export function officeCheck(plan, team, point, enforce = true) {
  if (!plan?.enabled) return null;
  const restricted = plan.restricted.some((value) => keyOf(value) === keyOf(team));
  const rad = Math.PI / 180;
  const offices = plan.offices.filter((item) => applies(item, team)).map((office) => {
    const a = Math.sin((office.latitude - point.latitude) * rad / 2) ** 2 +
      Math.cos(office.latitude * rad) * Math.cos(point.latitude * rad) * Math.sin((office.longitude - point.longitude) * rad / 2) ** 2;
    const distance = 12742000 * Math.asin(Math.sqrt(Math.min(1, a)));
    return { office: office.name, distance: Math.round(distance), radius: office.radius, inside: distance <= office.radius, restricted };
  }).sort((a, b) => Number(b.inside) - Number(a.inside) || a.distance - b.distance);
  const match = offices[0];
  if (restricted && enforce && (!match?.inside || point.accuracy > match.radius)) {
    throw new HttpError(422, 'OFFICE_REQUIRED', !match ? 'Contact your admin to assign an office.' :
      'Your GPS position is ' + match.distance + ' m from ' + match.office + ' (±' + Math.ceil(point.accuracy) +
      ' m). Move within ' + match.radius + ' m and retry with precise GPS.');
  }
  return match || null;
}

export async function leaveBalance(employee, policy, year, session) {
  const filter = { userId: employee.userId, attendanceDate: { $gte: year + '-01-01', $lte: year + '-12-31' } };
  const leave = await AttendanceException.find({ ...filter, kind: 'leave', status: 'approved' })
    .select('attendanceDate leaveType creditDate').session(session || null).lean();
  const worked = await AttendanceRecord.find({ ...filter, open: false, workingDurationMinutes: { $gt: 0 } })
    .select('attendanceDate').session(session || null).lean();
  const used = leave.reduce((sum, item) => sum + (dayOff(item.attendanceDate, policy, employee.department) ? 0 : paidUnits(item.leaveType)), 0);
  const credits = worked.map((record) => record.attendanceDate).filter((date) =>
    dayOff(date, policy, employee.department) && !leave.some((item) => item.creditDate === date));
  const allowance = policy.planning.allowance;
  return { allowance, used, remaining: allowance == null ? null : Math.max(0, allowance - used), credits, year };
}

export function payrollDays(rows, plan) {
  let loss = 0, sick = 0, casual = 0, holidays = 0, weekly = 0, absent = 0, beforeJoining = 0;
  for (const { date, joined, off, status, leaveType, record } of rows) {
    if (joined && date < joined && !record) { beforeJoining++; continue; }
    if (off) {
      if (off.type === 'Weekly off') weekly++; else holidays++;
      if (!off.paid && !record) loss++;
    } else if (leaveType === 'Unpaid') loss++;
    else if (leaveType === 'Unpaid half day') loss += .5;
    else if (leaveType === 'Casual') casual++;
    else if (leaveType === 'Sick') sick++;
    else if (status === 'Absent') { absent++; if (plan.deductAbsence) loss++; }
  }
  return { loss, sick, casual, holidays, weekly, beforeJoining, absent, deductAbsence: plan.deductAbsence, paid: rows.length - loss - beforeJoining };
}
