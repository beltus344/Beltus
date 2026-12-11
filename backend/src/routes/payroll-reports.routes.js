import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { PayrollAdvance, PayrollEntry, PayrollItem } from '../models/payroll.model.js';
import { date, formatPayrollMoney, objectId, pageInput, period, statuses } from '../services/payroll-calculation.js';
import { employeeDirectory, payrollError, permit } from '../services/payroll.service.js';
import { payrollPdf } from '../services/payroll-pdf.service.js';
import { advanceBalances } from './payroll-entries.routes.js';

export const payrollReports = express.Router();
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const query = pageInput.extend({
  period: period.optional(), year: z.string().regex(/^20\d{2}$/).optional(), employee: objectId.optional(),
  department: z.string().max(160).optional(), status: z.enum(statuses).optional(),
  search: z.string().trim().max(100).optional(), from: date.optional(), to: date.optional(),
  sort: z.enum(['period', 'name', 'payable', 'paymentDate']).default('period'),
  order: z.enum(['asc', 'desc']).default('desc'),
});
function itemFilter(input, { trend = false } = {}) {
  const filter = {};
  if (!trend && input.period) filter.period = input.period;
  else if (input.year || input.period) {
    const year = input.year || input.period.slice(0, 4);
    filter.period = { $gte: `${year}-01`, $lte: `${year}-12` };
  }
  if (input.employee) filter.employee = new mongoose.Types.ObjectId(input.employee);
  if (input.department) filter['snapshot.department'] = input.department;
  if (input.status) filter.status = input.status;
  if (input.search) {
    const regex = new RegExp(escapeRegex(input.search), 'i');
    filter.$or = [{ 'snapshot.name': regex }, { 'snapshot.employeeId': regex }, { 'payment.reference': regex }];
  }
  if (input.from || input.to) filter['payment.date'] = { ...(input.from && { $gte: input.from }), ...(input.to && { $lte: input.to }) };
  return filter;
}
const sumIf = (statuses, field) => ({ $sum: { $cond: [{ $in: ['$status', statuses] }, field, 0] } });
const pending = ['Approved', 'Pending Payment', 'Failed'];
const totals = {
  count: { $sum: 1 },
  payroll: { $sum: '$snapshot.payable' },
  paid: sumIf(['Paid'], '$snapshot.payable'),
  pending: sumIf(pending, '$snapshot.payable'),
  pendingCount: sumIf(pending, 1),
  reversed: sumIf(['Reversed'], '$snapshot.payable'),
  deductions: { $sum: '$snapshot.totalDeductions' },
  bonuses: { $sum: '$snapshot.totalBonuses' },
};
const currencyGroup = { currency: '$snapshot.currency' };

payrollReports.get('/items', permit('read'), async (request, response) => {
  const input = query.parse(request.query);
  const filter = itemFilter(input);
  const sortFields = { period: 'period', name: 'snapshot.name', payable: 'snapshot.payable', paymentDate: 'payment.date' };
  const direction = input.order === 'asc' ? 1 : -1;
  const protectedDelivery = request.payroll.permissions.includes('payroll.email') ? '' : '-delivery.address';
  const [items, total] = await Promise.all([
    PayrollItem.find(filter).select(protectedDelivery).sort({ [sortFields[input.sort]]: direction, _id: direction })
      .skip((input.page - 1) * input.limit).limit(input.limit).lean(), PayrollItem.countDocuments(filter),
  ]);
  response.json({ ok: true, data: { items, total } });
});

payrollReports.get('/overview', permit('read'), async (request, response) => {
  const input = query.parse(request.query);
  const filter = itemFilter(input);
  const today = new Date().toISOString().slice(0, 10);
  const [people, [overview], trend] = await Promise.all([
    employeeDirectory(input.employee ? [input.employee] : undefined),
    PayrollItem.aggregate([{ $match: filter }, { $facet: {
      totals: [{ $group: { _id: currencyGroup, ...totals } }],
      departments: [{ $group: { _id: { ...currencyGroup, department: '$snapshot.department' }, ...totals } }, { $sort: { '_id.department': 1 } }],
      statuses: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
      recent: [{ $match: { payment: { $exists: true } } }, { $sort: { 'payment.date': -1, _id: -1 } }, { $limit: 8 },
        { $project: { period: 1, status: 1, 'snapshot.name': 1, 'snapshot.payable': 1, 'snapshot.currency': 1, 'payment.date': 1 } }],
      upcoming: [{ $match: { status: { $in: pending }, 'snapshot.dueDate': { $gte: today } } }, { $sort: { 'snapshot.dueDate': 1, _id: 1 } },
        { $limit: 8 }, { $project: { 'snapshot.name': 1, 'snapshot.dueDate': 1, 'snapshot.payable': 1, 'snapshot.currency': 1 } }],
      alerts: [{ $match: { $or: [{ status: 'Failed' }, { status: { $in: pending }, 'snapshot.dueDate': { $lt: today } },
        { 'delivery.status': { $in: ['Failed', 'Unverified', 'Needs review'] } }] } },
        { $sort: { updatedAt: -1 } }, { $limit: 8 }, { $project: { period: 1, status: 1, 'snapshot.name': 1, 'snapshot.dueDate': 1, 'delivery.status': 1 } }],
      upcomingCount: [{ $match: { status: { $in: pending }, 'snapshot.dueDate': { $gte: today } } }, { $count: 'count' }],
    } }]),
    PayrollItem.aggregate([{ $match: itemFilter(input, { trend: true }) },
      { $group: { _id: { ...currencyGroup, period: '$period' }, payroll: { $sum: '$snapshot.payable' } } },
      { $sort: { '_id.period': -1 } }, { $limit: 120 }]),
  ]);
  response.json({ ok: true, data: { totalEmployees: people.filter((person) => !input.department || person.department === input.department).length,
    ...overview, trend: trend.reverse(), upcomingCount: overview.upcomingCount[0]?.count || 0 } });
});

const reports = ['Monthly payroll', 'Annual payroll', 'Employee salary', 'Department payroll', 'Paid salary',
  'Pending salary', 'Bonuses', 'Deductions', 'Reimbursements', 'Advances and loans'];
const entryKinds = { Bonuses: 'bonus', Deductions: 'deduction', Reimbursements: 'reimbursement' };
const xml = (value) => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[<>&"']/g, (char) =>
  ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]);
const excel = (rows) => `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Payroll"><Table>${rows.map((row) => `<Row>${row.map((cell) => `<Cell><Data ss:Type="String">${xml(cell)}</Data></Cell>`).join('')}</Row>`).join('')}</Table></Worksheet></Workbook>`;

payrollReports.get('/reports', permit('report'), async (request, response) => {
  const input = query.extend({ report: z.enum(reports), format: z.enum(['pdf', 'excel']) }).parse(request.query);
  const { report, format } = input;
  const departmentPeople = input.department ? await employeeDirectory(input.employee ? [input.employee] : undefined) : [];
  const personFilter = input.department ? { employee: { $in: departmentPeople.filter((person) => person.department === input.department).map(({ id }) => id) } } :
    input.employee ? { employee: input.employee } : {};
  let rows;
  if (report === 'Advances and loans') {
    const dateFilter = input.period ? { 'schedule.period': input.period } : input.year ? { 'schedule.period': { $regex: `^${input.year}-` } } : {};
    const records = await PayrollAdvance.find({ ...personFilter, ...dateFilter }).sort({ createdAt: -1 }).limit(1001).lean();
    const people = await employeeDirectory(records.map((item) => String(item.employee)));
    const names = new Map(people.map((person) => [person.id, person.name]));
    rows = [['Employee', 'Type', 'Amount', 'Outstanding', 'Status', 'Scheduled periods'], ...(await advanceBalances(records)).map((item) => [
      names.get(String(item.employee)) || String(item.employee), item.kind, formatPayrollMoney(item.amount, item.currency),
      item.balance === null ? '' : formatPayrollMoney(item.balance, item.currency), item.status, item.schedule.map(({ period }) => period).join(', '),
    ])];
  } else if (entryKinds[report]) {
    const dateFilter = input.period ? { period: input.period } : input.year ? { period: { $regex: `^${input.year}-` } } : {};
    const records = await PayrollEntry.find({ kind: entryKinds[report], ...personFilter, ...dateFilter }).sort({ period: -1 }).limit(1001).lean();
    const people = await employeeDirectory(records.map((item) => String(item.employee)));
    const names = new Map(people.map((person) => [person.id, person.name]));
    rows = [['Employee', 'Period', 'Type', 'Amount', 'Method', 'Status', 'Description'], ...records.map((entry) => [
      names.get(String(entry.employee)) || String(entry.employee), entry.period, entry.type, formatPayrollMoney(entry.amount, entry.currency), entry.method, entry.status, entry.description,
    ])];
  } else {
    const effective = report === 'Annual payroll' ? { ...input, year: input.year || input.period?.slice(0, 4) || String(new Date().getUTCFullYear()), period: undefined } : input;
    const filter = itemFilter(effective);
    if (report === 'Paid salary') filter.status = { $in: input.status && input.status !== 'Paid' ? [] : ['Paid'] };
    if (report === 'Pending salary') filter.status = { $in: input.status ? pending.filter((status) => status === input.status) : pending };
    if (report === 'Department payroll') {
      const departments = await PayrollItem.aggregate([{ $match: filter }, { $group: { _id: { ...currencyGroup, department: '$snapshot.department' }, ...totals } },
        { $sort: { '_id.department': 1 } }, { $limit: 1001 }]);
      rows = [['Department', 'Records', 'Payroll', 'Paid', 'Pending', 'Deductions', 'Bonuses'], ...departments.map((item) => {
        const amounts = ['payroll', 'paid', 'pending', 'deductions', 'bonuses'].map((field) => formatPayrollMoney(item[field], item._id.currency));
        return [item._id.department || 'Unassigned', item.count, ...amounts];
      })];
    } else {
      const records = await PayrollItem.find(filter).select('period snapshot status payment').sort({ period: -1, 'snapshot.name': 1 }).limit(1001).lean();
      rows = [['Employee', 'ID', 'Department', 'Period', 'Gross', 'Deductions', 'Net', 'Payable', 'Payment date', 'Status'], ...records.map(({ snapshot, period, payment, status }) => [
        snapshot.name, snapshot.employeeId, snapshot.department, period,
        ...['gross', 'totalDeductions', 'net', 'payable'].map((key) => formatPayrollMoney(snapshot[key], snapshot.currency)), payment?.date, status,
      ])];
    }
  }
  if (rows.length > 1001) throw payrollError(422, 'Narrow the report filters to export 1,000 records or fewer.');
  if (format === 'excel') return response.type('application/xml').attachment('beltus-payroll.xml').type('application/xml').send(excel(rows));
  const pdf = await payrollPdf(report, (doc) => {
    const headers = rows[0];
    if (rows.length === 1) doc.text('No payroll records match the filters.');
    for (const row of rows.slice(1)) {
      doc.fillColor('#242120').text(row.map((cell, index) => `${headers[index]}: ${cell || '—'}`).join('   |   '));
      doc.moveDown();
    }
  });
  response.attachment('beltus-payroll.pdf').type('pdf').send(pdf);
});
