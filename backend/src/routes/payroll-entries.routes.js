import { readFileBytes } from '../services/private-file.service.js';
import { lockAccountForWrite } from '../services/account-access.service.js';
import { createHash } from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { PayrollAdvance, PayrollEntry, PayrollItem } from '../models/payroll.model.js';
import { upload, verifyFileSignatures } from '../middleware/upload.js';
import { currency, date, money, objectId, period, pageInput } from '../services/payroll-calculation.js';
import { actorFor, audit, employeeDirectory, lockPayrollPeriod, ownEmployee, payrollError, permit, transaction } from '../services/payroll.service.js';

export const payrollEntries = express.Router();
const description = z.string().trim().min(1).max(500);
const kind = z.enum(['bonus', 'deduction', 'reimbursement']);
const type = z.string().trim().min(1).max(80);
const sourceId = z.string().regex(/^[a-f0-9]{64}$/);
const input = z.object({ kind, type, amount: money.positive(), currency, description, period,
  method: z.enum(['Payroll', 'Separate']).default('Payroll'), expenseDate: date.optional(), category: type.optional(), sourcePayrollId: sourceId.optional() });
const fileHandler = [upload.single('receipt'), verifyFileSignatures];
const ok = (response, data) => response.json({ ok: true, data });
const allowedExpense = (entry) => typeof entry.expenseDate === 'string';

async function createEntry(request, response, employee, self) {
  const entry = input.parse({ ...request.body, amount: request.is('multipart/form-data') ? Number(request.body.amount) : request.body.amount });
  if (self && entry.kind !== 'reimbursement') throw payrollError(403, 'Employees can submit expense reimbursements.');
  if (entry.kind === 'reimbursement' && (!allowedExpense(entry) || !entry.category || !request.file)) throw payrollError(422, 'Enter the expense date and upload a receipt.');
  if (entry.expenseDate > new Date().toISOString().slice(0, 10)) throw payrollError(422, 'Expense date cannot be in the future.');
  if (entry.sourcePayrollId && entry.kind === 'reimbursement') throw payrollError(422, 'Use a bonus or deduction to make a payroll correction.');
  if (entry.kind !== 'reimbursement' && (entry.method === 'Separate' || request.file || entry.expenseDate)) throw payrollError(422, 'Only reimbursements can include a receipt or be paid separately.');
  const actor = await actorFor(request);
  const id = await transaction(async (session, store) => {
    if (!self && !(await employeeDirectory([employee], session)).length) throw payrollError(404, 'Active employee not found.');
    if (entry.sourcePayrollId) {
      const original = await PayrollItem.findOne({ _id: entry.sourcePayrollId, employee, period: { $lt: entry.period },
        status: { $in: ['Approved', 'Pending Payment', 'Paid', 'Failed', 'Reversed'] }, 'snapshot.currency': entry.currency }).session(session);
      if (!original) throw payrollError(422, 'Reference an earlier finalized payroll for this employee and currency.');
    }
    const receiptId = request.file && createHash('sha256')
      .update(JSON.stringify([employee, entry.expenseDate, entry.amount, entry.currency]))
      .update(request.file.buffer).digest('hex').slice(0, 24);
    if (receiptId && await PayrollEntry.exists({ _id: receiptId }).session(session)) {
      throw payrollError(409, 'A reimbursement already exists for this receipt, date and amount.');
    }
    const receiptFile = request.file && await store('receipt', request.file.buffer);
    await lockAccountForWrite(employee, session);
    const record = await new PayrollEntry({ ...entry, employee, ...(receiptId && { _id: receiptId }), status: 'Pending Approval', createdBy: actor.id,
      ...(request.file && { receiptFile, receiptType: request.file.mimetype }),
    }).save({ session });
    await audit(actor, `${entry.kind}.created`, record.id, null, { ...entry, employee, status: record.status }, session);
    return record.id;
  });
  ok(response, { id });
}

payrollEntries.post('/entries', permit('prepare'), ...fileHandler, (request, response) =>
  createEntry(request, response, objectId.parse(request.body.employee), false));
payrollEntries.post('/me/expenses', async (request, _response, next) => {
  request.payrollEmployee = await ownEmployee(request);
  next();
}, ...fileHandler, (request, response) => createEntry(request, response, request.payrollEmployee, true));

const entryQuery = pageInput.extend({ employee: objectId.optional(), period: period.optional(), kind: kind.optional() });
async function listEntries(request, response, employee) {
  const { page, limit, ...filter } = entryQuery.parse(request.query);
  if (employee) Object.assign(filter, { employee, kind: 'reimbursement' });
  const [items, total] = await Promise.all([
    PayrollEntry.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    PayrollEntry.countDocuments(filter),
  ]);
  const payroll = await PayrollItem.find({ _id: { $in: items.map((item) => item.payrollId).filter(Boolean) } }).select('status payment.date').lean();
  const byId = new Map(payroll.map((item) => [item._id, item]));
  ok(response, { items: items.map((item) => {
    const payroll = byId.get(item.payrollId);
    return { ...item, ...(payroll && { payrollStatus: payroll.status, payrollPaymentDate: payroll.payment?.date }) };
  }), total });
}
payrollEntries.get('/entries', permit('read', 'prepare', 'approve', 'pay'), (request, response) => listEntries(request, response));
payrollEntries.get('/me/expenses', async (request, response) => listEntries(request, response, await ownEmployee(request)));

async function receipt(request, response, employee) {
  const entry = await PayrollEntry.findOne({ _id: objectId.parse(request.params.id), ...(employee && { employee }) }).select('receiptType +receipt +receiptFile');
  const bytes = await readFileBytes(entry, 'receipt');
  if (!bytes) throw payrollError(404, 'Receipt not found.');
  const extension = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png',
    'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }[entry.receiptType];
  response.type(entry.receiptType).set('Content-Disposition', `attachment; filename="expense-receipt.${extension}"`).send(bytes);
}
payrollEntries.get('/entries/:id/receipt', permit('read', 'approve'), (request, response) => receipt(request, response));
payrollEntries.get('/me/expenses/:id/receipt', async (request, response) => receipt(request, response, await ownEmployee(request)));
payrollEntries.post('/entries/:id/decision', permit('approve'), async (request, response) => {
  const id = objectId.parse(request.params.id);
  const { approve, reason } = z.object({ approve: z.boolean(), reason: description.optional() }).parse(request.body);
  if (!approve && !reason) throw payrollError(422, 'Enter a reason for rejecting this request.');
  const actor = await actorFor(request);
  await transaction(async (session) => {
    const entry = await PayrollEntry.findById(id).session(session);
    if (!entry || entry.status !== 'Pending Approval') throw payrollError(409, 'This request is no longer pending approval.');
    const status = approve ? 'Approved' : 'Rejected';
    if (approve && entry.method === 'Payroll') {
      await lockPayrollPeriod(entry.employee, entry.period, session);
      const existing = await PayrollItem.findOne({ employee: entry.employee, period: entry.period, status: { $ne: 'Draft' } }).session(session);
      if (existing) throw payrollError(409, 'This payroll has been submitted. Return it to draft or use an adjustment in a later period.');
    }
    entry.status = status;
    entry.decidedBy = actor.id;
    await entry.save({ session });
    await audit(actor, `${entry.kind}.${status.toLowerCase()}`, id, { status: 'Pending Approval' }, { status, reason }, session);
  });
  ok(response, {});
});

payrollEntries.post('/entries/:id/pay', permit('pay'), async (request, response) => {
  const id = objectId.parse(request.params.id);
  const payment = z.object({ date, reference: type, method: type }).parse(request.body);
  if (payment.date > new Date().toISOString().slice(0, 10)) throw payrollError(422, 'Record a reimbursement only after it has been paid.');
  const actor = await actorFor(request);
  await transaction(async (session) => {
    const entry = await PayrollEntry.findOne({ _id: id, kind: 'reimbursement', method: 'Separate', payrollId: null }).session(session);
    if (!entry) throw payrollError(404, 'Separate reimbursement not found.');
    if (entry.status === 'Paid' && ['date', 'reference', 'method'].every((key) => entry.payment[key] === payment[key])) return;
    if (entry.status !== 'Approved') throw payrollError(409, 'Only an approved reimbursement can be recorded as paid.');
    entry.payment = payment;
    entry.status = 'Paid';
    await entry.save({ session });
    await audit(actor, 'reimbursement.paid', id, { status: 'Approved' }, { status: 'Paid', payment }, session);
  });
  ok(response, {});
});

const advanceInput = z.object({
  employee: objectId, kind: z.enum(['Salary advance', 'Employee loan']), amount: money.positive(),
  currency, description, schedule: z.array(z.object({ amount: money.positive(), period })).min(1).max(60),
}).refine(({ schedule, amount }) => new Set(schedule.map((item) => item.period)).size === schedule.length &&
    schedule.reduce((sum, installment) => sum + installment.amount, 0) === amount,
'Repayments must have separate periods and total the approved amount.');

payrollEntries.post('/advances', permit('prepare'), async (request, response) => {
  const data = advanceInput.parse(request.body);
  const actor = await actorFor(request);
  const id = await transaction(async (session, store) => {
    if (!(await employeeDirectory([data.employee], session)).length) throw payrollError(404, 'Active employee not found.');
    const record = await new PayrollAdvance({ ...data, createdBy: actor.id, status: 'Pending Approval' }).save({ session });
    await audit(actor, 'advance.created', record.id, null, data, session);
    return record.id;
  });
  ok(response, { id });
});
payrollEntries.post('/advances/:id/decision', permit('approve'), async (request, response) => {
  const id = objectId.parse(request.params.id);
  const { approve, reason } = z.object({ approve: z.boolean(), reason: description.optional() }).parse(request.body);
  if (!approve && !reason) throw payrollError(422, 'Enter a reason for rejecting this advance.');
  const actor = await actorFor(request);
  await transaction(async (session) => {
    const advance = await PayrollAdvance.findById(id).session(session);
    if (!advance || advance.status !== 'Pending Approval') throw payrollError(409, 'This advance is no longer pending approval.');
    if (approve) {
      for (const period of advance.schedule.map((item) => item.period).sort()) await lockPayrollPeriod(advance.employee, period, session);
      const prior = await PayrollItem.exists({ employee: advance.employee, period: { $in: advance.schedule.map((item) => item.period) }, status: { $ne: 'Draft' } }).session(session);
      if (prior) throw payrollError(409, 'A scheduled repayment period has already been submitted for payroll.');
      await PayrollEntry.insertMany(advance.schedule.map((item) => ({
        ...item, employee: advance.employee, currency: advance.currency, type: advance.kind, kind: 'deduction',
        description: advance.description, method: 'Payroll', status: 'Approved', advanceId: id, createdBy: advance.createdBy, decidedBy: actor.id,
      })), { session });
    }
    advance.status = approve ? 'Approved' : 'Rejected';
    advance.decidedBy = actor.id;
    await advance.save({ session });
    await audit(actor, `advance.${advance.status.toLowerCase()}`, id, { status: 'Pending Approval' }, { status: advance.status, reason }, session);
  });
  ok(response, {});
});

export async function advanceBalances(advances) {
  const repayments = await PayrollEntry.find({ advanceId: { $in: advances.map((item) => item._id) } })
    .select('advanceId payrollId period amount').sort({ period: 1 }).lean();
  const payments = await PayrollItem.find({ _id: { $in: repayments.map((entry) => entry.payrollId).filter(Boolean) } }).select('status payment.date').lean();
  const byPayment = new Map(payments.map((item) => [item._id, item]));
  const byAdvance = new Map();
  for (const repayment of repayments) {
    const id = String(repayment.advanceId);
    const list = byAdvance.get(id) || [];
    const payment = byPayment.get(repayment.payrollId);
    list.push({ period: repayment.period, amount: repayment.amount, status: payment?.status || 'Scheduled', date: payment?.payment?.date });
    byAdvance.set(id, list);
  }
  return advances.map((advance) => {
    const history = byAdvance.get(String(advance._id)) || [];
    const balance = advance.amount - history.filter((item) => item.status === 'Paid').reduce((sum, item) => sum + item.amount, 0);
    return { ...advance, history, balance: advance.status === 'Approved' ? balance : null, status: advance.status === 'Approved' && !balance ? 'Completed' : advance.status };
  });
}
payrollEntries.get('/advances', permit('read', 'prepare', 'approve'), async (request, response) => {
  const { page, limit, employee } = pageInput.extend({ employee: objectId.optional() }).parse(request.query);
  const filter = employee ? { employee } : {};
  const [items, total] = await Promise.all([PayrollAdvance.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), PayrollAdvance.countDocuments(filter)]);
  ok(response, { items: await advanceBalances(items), total });
});
