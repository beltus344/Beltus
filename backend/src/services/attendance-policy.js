import { dayOff, isHalf } from './attendance-calendar.js';
import { z } from 'zod';
import { DateTime } from 'luxon';

export const attendanceDepartment = 'Sales and Marketing';
export const noticeVersion = 'attendance-2';
export const isEligibleDepartment = (value) => typeof value === 'string' && value.trim().toLowerCase() === attendanceDepartment.toLowerCase();

export const defaultAttendancePolicy = {
  timezone: 'Asia/Kolkata',
  start: '10:30',
  end: '19:00',
  graceMinutes: 0,
  breakMinutes: 0,
  minimumMinutes: 0,
  workingDays: [1, 2, 3, 4, 5, 6],
  holidays: [],
  exceptionsEnabled: true,
  locationRetentionDays: 30,
};
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const policySchema = z.strictObject({
  timezone: z.string().max(80).refine((value) => {
    try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
  }, 'Enter a valid timezone such as Asia/Kolkata.'),
  start: clockTime,
  end: clockTime,
  graceMinutes: z.number().int().min(0).max(180),
  breakMinutes: z.number().int().min(0).max(480),
  minimumMinutes: z.number().int().min(0).max(1440),
  workingDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  holidays: z.array(z.iso.date()).max(366),
  exceptionsEnabled: z.boolean(),
  locationRetentionDays: z.number().int().min(1).max(365),
}).refine(({ start, end }) => start !== end, { message: 'Start and end times must differ.', path: ['end'] });

export const pointSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().positive().max(100000),
  capturedAt: z.iso.datetime(),
});

export function localParts(instant, timezone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant);
  const { year, month, day, hour, minute } = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return { date: `${year}-${month}-${day}`, minutes: Number(hour) * 60 + Number(minute) };
}

export function shiftDate(date, offset) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

export function timeMinutes(value) {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function attendanceDate(now, policy) {
  // Midnight starts a fresh attendance day, including during an overnight schedule.
  return localParts(now, policy.timezone).date;
}

export function nextAttendanceMidnight(checkInAt, timezone) {
  const midnight = DateTime.fromJSDate(checkInAt, { zone: timezone }).plus({ days: 1 }).startOf('day');
  if (!midnight.isValid) throw new Error('Invalid attendance date or timezone.');
  return midnight.toJSDate();
}

function shiftMinutes(instant, date, timezone) {
  const local = localParts(instant, timezone);
  return (Date.parse(local.date) - Date.parse(date)) / 60000 + local.minutes;
}

export function workDuration(checkInAt, checkOutAt, breakMinutes) {
  return Math.max(0, Math.floor((checkOutAt - checkInAt) / 60000) - breakMinutes);
}

function shiftEnd(schedule) {
  return timeMinutes(schedule.end) + (schedule.end < schedule.start ? 1440 : 0);
}

export function attendanceFlags(record, now) {
  const { checkInAt, checkOutAt, attendanceDate: date, timezone, schedule } = record;
  const start = timeMinutes(schedule.start);
  const login = shiftMinutes(checkInAt, date, timezone);
  const overnightMorning = schedule.end < schedule.start && login < timeMinutes(schedule.end);
  const end = overnightMorning ? timeMinutes(schedule.end) : shiftEnd(schedule);
  return {
    late: login > start + schedule.graceMinutes,
    early: Boolean(checkOutAt && record.checkOutMethod !== 'automatic-midnight' && shiftMinutes(checkOutAt, date, timezone) < end),
    missingCheckout: Boolean(!checkOutAt && shiftMinutes(now, date, timezone) > end),
    belowMinimum: Boolean(checkOutAt && record.workingDurationMinutes < schedule.minimumMinutes),
  };
}

export function calendarDay(date, policy, today, { record, leave, joined, now, off = dayOff(date, policy) } = {}) {
  if (!off && isHalf(leave)) return 'Half day';
  if (record) return !record.checkOutAt ? 'Pending Checkout' : record.late ? 'Late' : 'Present';
  if (joined && date < joined) return '—';
  if (off) return off.type === 'Weekly off' ? 'Weekly off' : 'Holiday';
  if (leave) return 'On Leave';
  if (date > today) return '—';
  if (now) return shiftMinutes(now, date, policy.timezone) >= shiftEnd(policy) ? 'Absent' : '—';
  return date < today ? 'Absent' : '—';
}
