import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { mailer } from '../config/email.js';
import { AttendanceSettings, AttendanceRecord, AttendanceAudit } from '../models/attendance.model.js';
import { applies, dayOff, keyOf, planningSchema, scheduleFor } from '../services/attendance-calendar.js';
import { attendanceDate, shiftDate } from '../services/attendance-policy.js';
import { eligibleEmployees, monthBounds, readAttendancePolicy } from '../services/attendance.service.js';
import { HttpError } from '../utils/http-error.js';

const send = (res, data) => res.json({ ok: true, data });
const conflict = (message) => new HttpError(409, 'CALENDAR_CONFLICT', message);
const dateRange = (entry) => entry.start === entry.end ? entry.start : entry.start + ' to ' + entry.end;
const yearField = z.string().regex(/^[1-9]\d{3}$/);

export async function notifyChanges(employees, before, after, deliver = mailer) {
  const changes = new Map();
  for (const entry of before) changes.set(entry.id, { old: entry });
  for (const entry of after) changes.set(entry.id, { ...changes.get(entry.id), next: entry });
  const updates = [...changes.values()].filter(({ old, next }) => !old || !next ||
    Object.keys(next).some((key) => next[key] !== old[key]));
  const result = { sent: 0, failed: 0 };
  async function deliverTo(employee) {
    const lines = updates.flatMap(({ old, next }) => {
      const team = employee.department;
      if (next && applies(next, team)) {
        return [next.name + ' · ' + dateRange(next) + ' · ' + (next.paid ? 'Paid' : 'Unpaid') + '\n' + next.description];
      }
      return old && applies(old, team) ? ['Removed · ' + old.name + ' · ' + dateRange(old)] : [];
    });
    if (!lines.length) return;
    try {
      await deliver.sendMail({ to: employee.email, subject: 'Beltus | Holiday calendar updated',
        text: 'Hello ' + employee.name + ',\n\nYour holiday calendar has changed.\n\n' + lines.join('\n\n') +
          '\n\nOpen My Attendance in the employee portal for your current calendar.\n\nBeltus India Private Limited' });
      result.sent++;
    } catch { result.failed++; }
  }
  // Keep deliveries independent and bound simultaneous requests to the provider.
  const recipients = employees.values();
  await Promise.all(Array.from({ length: Math.min(5, employees.length) }, async () => {
    for (const employee of recipients) await deliverTo(employee);
  }));
  return result;
}

function holidayPdf(res, year, events, policy, team) {
  const pdf = new PDFDocument({ size: 'A4', margin: 42 });
  res.attachment('Beltus-holidays-' + year + '.pdf').type('application/pdf');
  pdf.pipe(res);
  let y;
  function header() {
    pdf.rect(0, 0, 596, 126).fill('#123c40');
    pdf.fillColor('#a9efda').font('Helvetica-Bold').fontSize(11).text('BELTUS INDIA PRIVATE LIMITED', 40, 30);
    pdf.fillColor('white').fontSize(25).text('Holiday calendar  /  ' + year, 40, 53);
    pdf.font('Helvetica').fontSize(10).text((team || 'All departments') + '    |    ' + policy.timezone, 40, 95);
    y = 151;
  }
  header();
  function line(title, description) {
    const height = 27 + pdf.font('Helvetica-Bold').fontSize(12).heightOfString(title, { width: 479 }) +
      pdf.font('Helvetica').fontSize(10).heightOfString(description, { width: 479 });
    if (y + height > 785) { pdf.addPage(); header(); }
    pdf.roundedRect(40, y, 514, height - 5, 6).fill('#f1f6f5');
    pdf.rect(40, y + 7, 3, height - 19).fill('#dc622b');
    pdf.font('Helvetica-Bold').fontSize(12).fillColor('#123c40').text(title, 54, y + 8, { width: 479 });
    pdf.font('Helvetica').fontSize(10).fillColor('#48646b').text(description, 54, pdf.y + 4, { width: 479 });
    y += height;
  }
  const weekly = policy.planning.weekly;
  const rules = team ? [weekly.find((r) => r.department && applies(r, team)) || weekly.find((r) => !r.department)].filter(Boolean) : weekly;
  const labels = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  if (!rules.some((rule) => !team ? !rule.department : true)) {
    line('Weekly off', labels.filter((_, i) => !policy.workingDays.includes(i)).join(', ') || 'None');
  }
  for (const rule of rules) line('Weekly off · ' + (rule.department || 'Default'), [
    ...rule.days.map((day) => labels[day]), ...(rule.alternate ? ['Second and fourth Saturday'] : []),
  ].join(', ') || 'None');
  for (const entry of events) line(entry.name + '   /   ' + dateRange(entry),
    [entry.type, entry.department || 'All departments', entry.paid ? 'Paid' : 'Unpaid', entry.description].filter(Boolean).join('   |   '));
  if (!events.length) line('No holidays scheduled', 'Check the portal for updates.');
  pdf.end();
}

export function planningRoutes(router, writes) {
  router.get('/admin/planning', async (_req, res) => {
    const policy = await readAttendancePolicy();
    const people = await eligibleEmployees(policy, true);
    const teams = [...new Set([...policy.planning.teams, 'Information Technology', ...people.map((item) => item.department).filter(Boolean)])];
    send(res, { plan: policy.planning, teams, workingDays: policy.workingDays, mailEnabled: Boolean(mailer) });
  });
  router.put('/admin/planning', writes, async (req, res) => {
    const { plan, notify } = z.strictObject({ plan: planningSchema, notify: z.boolean().default(false) }).parse(req.body);
    const actor = req.attendance;
    const previous = await AttendanceSettings.db.transaction(async (session) => {
      const policy = await readAttendancePolicy(session);
      const before = policy.planning;
      if (before.revision !== plan.revision) throw conflict('Another admin changed the calendar. Refresh and review the latest settings.');
      const removed = before.teams.filter((name) => !plan.teams.some((team) => keyOf(team) === keyOf(name)));
      if (removed.length && await AttendanceRecord.exists({ open: true, department: { $in: removed } }).session(session)) {
        throw conflict('Close active attendance sessions before disabling a department.');
      }
      const { revision, ...planning } = plan;
      await AttendanceSettings.updateOne({ _id: 'workspace' }, {
        $set: { planning, 'policy.holidays': [] }, $inc: { revision: 1 },
      }, { upsert: true, session });
      await AttendanceAudit.create([{
        actorId: actor.employee.userId, actorName: actor.employee.name, actorRoles: actor.actorRoles, userId: actor.employee.userId,
        action: 'calendar-updated', before, after: { ...planning, revision: revision + 1 },
        reason: 'Updated attendance calendar or office rules', occurredAt: new Date(),
      }], { session });
      return before.events;
    });
    const delivery = notify ? await notifyChanges(await eligibleEmployees(null, true), previous, plan.events) : null;
    send(res, { delivery, revision: plan.revision + 1 });
  });
  router.get('/schedule', async (req, res) => {
    const { employee, policy } = req.attendance;
    if (!policy) throw new HttpError(403, 'EMPLOYEE_REQUIRED', 'Employee account required.');
    const now = new Date();
    const businessDate = attendanceDate(now, policy);
    const month = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/).optional().parse(req.query.month);
    const { from, to } = monthBounds(month, now, policy);
    const rows = [];
    for (let date = to; date >= from; date = shiftDate(date, -1)) {
      const off = dayOff(date, policy, employee.department);
      rows.push({ date, off, status: off ? off.type === 'Weekly off' ? 'Weekly off' : 'Holiday' : 'Working day' });
    }
    send(res, { businessDate, rows, schedule: scheduleFor(policy, employee.department, businessDate) });
  });
  for (const path of ['/admin/holidays.pdf', '/schedule/holidays.pdf']) {
    router.get(path, async (req, res) => {
      const admin = path.startsWith('/admin');
      const policy = admin ? await readAttendancePolicy() : req.attendance.policy;
      if (!policy) throw new HttpError(403, 'EMPLOYEE_REQUIRED', 'Employee account required.');
      const team = admin ? null : req.attendance.employee.department || 'Unassigned';
      const year = yearField.parse(req.query.year);
      const events = policy.planning.events.filter((event) => (!team || applies(event, team)) &&
        event.start.slice(0, 4) <= year && event.end.slice(0, 4) >= year).sort((a, b) => a.start.localeCompare(b.start));
      holidayPdf(res, year, events, policy, team);
    });
  }
}
