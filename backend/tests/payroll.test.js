import { privateStorage, storageEnv } from './private-storage.fixture.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import PDFDocument from 'pdfkit';
import { renderPayslipTemplate } from '../src/services/payslip-template.service.js';
import { calculatePayslip } from '../src/config/payslip-calculation.mjs';
import { calculatePayroll, salaryStructure } from '../src/services/payroll-calculation.js';
import { payslipPdf } from '../src/services/payroll-pdf.service.js';

function checkPayslipTemplate(pdf) {
  const letterhead = readFileSync(new URL('../src/templates/QuotationBill.png', import.meta.url));
  const chunk = letterhead.indexOf('IDAT');
  assert.ok(chunk > 0);
  const size = letterhead.readUInt32BE(chunk - 4);
  assert.ok(pdf.includes(letterhead.subarray(chunk + 4, chunk + 4 + size)), 'Missing QuotationBill letterhead');
}

const salary = {
  basic: 100000, currency: 'USD', method: 'Recorded transfer',
  allowances: [{ label: 'Transport', amount: 5000 }],
  deductions: [{ label: 'Tax', amount: 10000 }],
};

test('payroll calculations separate gross, deductions, bonuses and reimbursement payable', async () => {
  assert.throws(() => salaryStructure.parse({ ...salary, basic: 0.1 }));
  assert.throws(() => salaryStructure.parse({ ...salary, currency: 'ZZZ' }));
  assert.throws(() => salaryStructure.parse({ ...salary, basic: -1 }));
  const entries = [
    { _id: 1, kind: 'bonus', type: 'Performance', amount: 8000 },
    { _id: 2, kind: 'deduction', type: 'Leave', amount: 2000 },
    { _id: 3, kind: 'reimbursement', type: 'Travel', amount: 3000 },
  ];
  const result = calculatePayroll(salary, entries);
  assert.deepEqual([result.gross, result.totalDeductions, result.net, result.payable, result.totalBonuses],
    [113000, 12000, 101000, 104000, 8000]);
  const pdf = await payslipPdf({ snapshot: { ...result, name: 'Test Fixture', employeeId: 'TEST' }, period: '2026-01', status: 'Approved' });
  assert.ok(Buffer.isBuffer(pdf));
  checkPayslipTemplate(pdf);
  assert.match(pdf.subarray(0, 12).toString(), /^%PDF-/);
});

test('attendance prorates monthly pay, includes arrears and keeps fixed deductions', () => {
  const inputs = { specialAllowance: 60000, employeePf: 12000, professionalTax: 2000 };
  const pay = (changes = {}) => calculatePayslip('2026-04', 240000, { ...inputs, ...changes });
  assert.equal(pay().net, 286000);
  assert.equal(pay({ daysPaid: 0, employeePf: 0, professionalTax: 0 }).net, 0);
  const leave = { sick: { availed: 2 }, casual: { availed: 1 }, lossOfPay: { availed: 2 } };
  const result = pay({ daysPaid: 28, arrearsDaysPaid: 1, leave });
  assert.equal(result.attendance.payableDays, 29);
  assert.equal(result.basic, 232000);
  assert.equal(result.specialAllowance, 58000);
  assert.equal(result.unpaidAmount, 20000);
  assert.equal(result.arrearsAmount, 10000);
  assert.equal(result.net, 276000);
  assert.deepEqual(pay({ leave, arrearsDaysPaid: 1 }), result);
  assert.equal(pay({ leave: { sick: { availed: 2 }, casual: { availed: 1 } } }).net, pay().net);
  assert.match(pay({ daysPaid: 29, leave }).error, /loss of pay/i);
  assert.match(pay({ leave: { lossOfPay: { availed: 31 } } }).error, /loss of pay/i);
  assert.equal(pay({ daysPaid: 29.5, arrearsDaysPaid: 1 }).gross, 305000);
  assert.equal(calculatePayslip('2024-02', 290000, { daysPaid: 14.5 }).net, 145000);
  assert.equal(calculatePayslip('2025-02', 280000, { daysPaid: 14.5 }).net, 145000);
  const rounded = calculatePayslip('2026-03', 10001, { daysPaid: 13.33, specialAllowance: 2333 });
  assert.equal(rounded.gross, Math.round(12334 * 1333 / 3100));
  assert.equal(rounded.gross, rounded.basic + rounded.specialAllowance);
});

test('payslip leaves out empty sections while preserving a deliberately entered zero', async (t) => {
  const draw = t.mock.method(PDFDocument.prototype, 'text');
  const snapshot = {
    ...calculatePayroll({ ...salary, currency: 'INR', allowances: [], deductions: [] }),
    name: 'Test Employee', employeeId: 'TEST', designation: 'Profile designation',
  };
  const item = { period: '2026-04', status: 'Approved', snapshot };
  await renderPayslipTemplate(item, { designation: '', daysInMonth: 30 });
  const labels = () => draw.mock.calls.map(({ arguments: args }) => args[0]);
  const minimal = labels();
  assert.ok(minimal.includes('Basic salary'));
  assert.ok(minimal.includes('NET PAY'));
  for (const field of ['DESIGNATION', 'DEPARTMENT', 'BANK NAME', 'ACCOUNT NUMBER', 'PAN', 'PF NUMBER', 'UAN',
    'ESIC NUMBER', 'Days in month', 'Days paid', 'Arrears days paid', 'Leave summary', 'Special Allowance',
    'Deductions', 'Total deductions', '—']) assert.ok(!minimal.includes(field), field);
  draw.mock.resetCalls();
  await renderPayslipTemplate(item, {
    bankName: 'Test bank', daysInMonth: 30, daysPaid: 30, arrearsDaysPaid: 0, leave: { casual: { availed: 0 } },
  });
  const partial = labels();
  for (const field of ['BANK NAME', 'Days paid', 'Arrears days paid', 'Casual leave', 'Availed']) assert.ok(partial.includes(field), field);
  assert.equal(partial.filter((value) => value === '0').length, 2);
  for (const field of ['ACCOUNT NUMBER', 'Opening', 'Balance', 'Sick leave', 'Loss of pay']) assert.ok(!partial.includes(field), field);
});

const uri = process.env.PAYROLL_TEST_MONGO_URI;
if (uri && !/^mongodb:\/\/127\.0\.0\.1:\d+\/\?replicaSet=[a-zA-Z0-9-]+$/.test(uri)) {
  throw new Error('Use a disposable loopback MongoDB replica set.');
}

test('payroll approval, secure portal, delivery retries, filters, and manual confirmation use real transactions', { skip: !uri }, async (t) => {
  Object.assign(process.env, {
    ...storageEnv, NODE_ENV: 'test', MONGODB_URI: uri, REDIS_URL: '', FRONTEND_ORIGIN: 'http://localhost:3000',
    JWT_ACCESS_SECRET: 'isolated-test-jwt-credential-32-character-minimum',
    JWT_REFRESH_SECRET: 'isolated-test-refresh-credential-32-character-minimum',
    BREVO_API_KEY: 'test-only', BREVO_SENDER_EMAIL: 'payroll@example.invalid',
  });
  const { default: mongoose } = await import('mongoose');
  const { default: jwt } = await import('jsonwebtoken');
  const { app } = await import('../src/app.js');
  const { Role } = await import('../src/models/role.model.js');
  const { User } = await import('../src/models/user.model.js');
  const { EmployeeDetails } = await import('../src/models/employee-details.model.js');
  const { PayrollItem, PayrollEntry, PayrollAudit, PayrollSalary } = await import('../src/models/payroll.model.js');
  const { createEmailProcessor } = await import('../src/jobs/processors/email.processor.js');
  const networkFetch = globalThis.fetch;
  let verificationCode;
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
    const body = JSON.parse(options.body);
    assert.equal(body.to[0].email, 'E01@example.invalid'.toLowerCase());
    verificationCode = body.textContent.match(/\b\d{6}\b/)[0];
    return new Response('{}', { status: 201 });
  };
  const files = await privateStorage(t);
  await mongoose.connect(uri, { dbName: `payroll_test_${randomUUID().replaceAll('-', '')}` });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await Promise.all([PayrollItem.init(), PayrollAudit.init(), PayrollSalary.init(), Role.init(), User.init(), EmployeeDetails.init()]);
    const [adminRole, employeeRole, hrRole, excludedRole] = await Role.create([
      { name: 'Super Admin' }, { name: 'Employee' }, { name: 'HR', permissions: ['payroll.read', 'payroll.prepare'] },
      { name: 'Unlisted role', permissions: ['payroll.read'] },
    ]);
    const createUser = async (id, roles) => User.create({
      firstName: id, lastName: 'Test Fixture', email: `${id}@example.invalid`, employeeId: id, passwordHash: 'test',
      roles: roles.map((role) => role._id),
    });
    const [admin, employee, other, hr, excluded] = await Promise.all([
      createUser('ADMIN', [adminRole]), createUser('E01', [employeeRole]), createUser('E02', [employeeRole]),
      createUser('HR1', [employeeRole, hrRole]), createUser('EXT', [excludedRole]),
    ]);
    await EmployeeDetails.create([employee, other].map((user, index) => ({
      userId: user._id, employeeId: user.employeeId, name: user.firstName, email: user.email,
      details: { department: index ? 'Sales' : 'IT', designation: 'Software Developer' },
    })));
    const request = (who, path, method = 'GET', body, cookie = false) => {
      const token = who && jwt.sign({}, process.env.JWT_ACCESS_SECRET, { subject: who.id, issuer: 'beltuz-crm-api', audience: 'beltuz-crm' });
      const headers = { 'content-type': 'application/json',
        ...(who && (cookie ? { cookie: `beltuzAccessToken=${token}` } : { authorization: `Bearer ${token}` })),
      };
      return networkFetch(`http://127.0.0.1:${server.address().port}/api/v1/payroll${path}`, {
        method, headers: body instanceof FormData ? Object.fromEntries(Object.entries(headers).filter(([key]) => key !== 'content-type')) : headers,
        body: body instanceof FormData ? body : JSON.stringify(body),
      });
    };
    const expect = async (who, path, method, body, status = 200) => {
      const response = await request(who, path, method, body);
      const payload = await response.json();
      assert.equal(response.status, status, JSON.stringify(payload));
      return payload.data;
    };
    await expect(null, '/items', 'GET', undefined, 401);
    await expect(employee, '/items', 'GET', undefined, 403);
    await expect(excluded, '/items', 'GET', undefined, 403);
    assert.equal((await request(admin, '/settings', 'PUT', { separateApprover: true }, true)).status, 403);
    await expect(admin, '/settings', 'PUT', { separateApprover: true, companyDetails: 'Beltus payroll test' });
    await expect(admin, `/salary/${employee.id}`, 'POST', { effective: '2026-01-01', structure: salary });
    await expect(admin, `/salary/${employee.id}`, 'POST', { effective: '2026-02-01', structure: { ...salary, basic: 200000 } });
    const expense = new FormData();
    for (const [key, value] of Object.entries({ kind: 'reimbursement', type: 'Travel to site', category: 'Travel', period: '2026-01',
      currency: 'USD', amount: '2500', description: 'Work travel', expenseDate: '2026-01-04', method: 'Separate', employee: other.id })) expense.set(key, value);
    expense.set('receipt', new Blob(['%PDF-1.7\nreceipt'], { type: 'application/pdf' }), 'receipt.pdf');
    const { id: entryId } = await expect(employee, '/me/expenses', 'POST', expense);
    const receipt = await PayrollEntry.findById(entryId).select('+receipt +receiptFile');
    assert.equal(receipt.receipt, undefined);
    assert.ok(files.has(receipt.receiptFile.publicId));
    expense.set('method', 'Payroll');
    await expect(employee, '/me/expenses', 'POST', expense, 409);
    assert.equal((await request(other, `/me/expenses/${entryId}/receipt`)).status, 404);
    assert.equal((await request(employee, `/me/expenses/${entryId}/receipt`)).status, 200);
    await expect(admin, `/entries/${entryId}/decision`, 'POST', { approve: true });
    const bonus = await expect(hr, '/entries', 'POST', { employee: employee.id, period: '2026-01', kind: 'bonus',
      type: 'Performance', description: 'Approved incentive', currency: 'USD', amount: 8000 });
    const generation = { period: '2026-01', dueDate: '2026-01-31', department: 'IT', employees: [employee.id] };
    const generated = await Promise.all([expect(hr, '/generate', 'POST', generation), expect(hr, '/generate', 'POST', generation)]);
    assert.equal(generated.reduce((sum, result) => sum + result.created, 0), 1);
    const overview = await expect(admin, '/overview?period=2026-01&department=IT');
    assert.equal(overview.totalEmployees, 1);
    assert.equal(overview.totals[0].payroll, 95000);
    assert.equal((await expect(admin, '/items?period=2026-02')).total, 0);
    const { items: [item] } = await expect(admin, '/items?period=2026-01&search=E01');
    assert.equal(item.snapshot.net, 95000);
    assert.equal(item.pdf, undefined);
    assert.equal((await expect(employee, '/me')).total, 0);
    await expect(admin, `/entries/${bonus.id}/decision`, 'POST', { approve: true });
    const action = (who, action, fields, code) => expect(who, `/items/${item._id}/action`, 'POST', { action, ...fields }, code);
    await action(hr, 'submit', {}, 409);
    await expect(hr, '/generate', 'POST', { ...generation, refresh: true });
    await action(admin, 'submit');
    await action(hr, 'approve', {}, 403);
    await action(admin, 'approve', {}, 409);
    await action(hr, 'submit', {}, 409);
    await action(admin, 'reject', { reason: 'Second approver required' }, 409);
    await expect(admin, '/settings', 'PUT', { separateApprover: false, companyDetails: 'Beltus payroll test' });
    await action(admin, 'reject', { reason: 'Returned to the preparer' });
    const batch = await expect(hr, '/items/batch-action', 'POST', { action: 'submit', ids: [item._id, item._id] });
    assert.equal(batch.updated, 1);
    await expect(admin, '/settings', 'PUT', { separateApprover: true, companyDetails: 'Beltus payroll test' });
    await action(admin, 'approve');
    await action(admin, 'approve');
    const employeePdf = await request(employee, `/me/${item._id}/payslip?download=1`);
    assert.equal(employeePdf.status, 200);
    assert.equal(employeePdf.headers.get('cache-control'), 'private, no-store');
    assert.match(employeePdf.headers.get('content-disposition'), /^attachment;/);
    const originalPdf = Buffer.from(await employeePdf.arrayBuffer());
    const stored = await PayrollItem.findById(item._id).select('+pdf +pdfFile');
    assert.equal(stored.pdf, undefined);
    assert.deepEqual(files.get(stored.pdfFile.publicId), originalPdf);
    assert.equal((await request(other, `/me/${item._id}/payslip`)).status, 404);
    assert.equal((await request(employee, `/items/${item._id}/payslip`)).status, 403);
    assert.equal((await expect(other, `/me?employee=${employee.id}`)).total, 0);

    const sent = [];
    let failure = true;
    const processEmail = createEmailProcessor({ sendEmail: async (message) => {
      assert.equal(message.to, employee.email);
      assert.deepEqual(message.attachments[0].content, originalPdf);
      if (failure) throw new Error('Brevo rejected the email (HTTP 401).');
      sent.push(message);
    } });
    const deliver = (attempt) => processEmail({ data: { template: 'payroll-payslip', payrollId: item._id, idempotencyKey: `test-${attempt}`, attempt } });
    assert.deepEqual(await deliver(1), { delivered: false });
    assert.equal((await PayrollItem.findById(item._id)).delivery.status, 'Unverified');
    await expect(employee, '/me/request-code', 'POST');
    await expect(employee, '/me/verify-code', 'POST', { code: verificationCode === '999999' ? '888888' : '999999' }, 422);
    await expect(employee, '/me/verify-code', 'POST', { code: verificationCode });
    await deliver(2);
    assert.equal((await PayrollItem.findById(item._id)).delivery.status, 'Failed');
    await expect(admin, `/items/${item._id}/retry-email`, 'POST', {});
    failure = false;
    await Promise.all([deliver(3), deliver(3)]);
    assert.equal(sent.length, 1);
    assert.equal((await PayrollItem.findById(item._id)).delivery.status, 'Sent');
    await expect(admin, `/items/${item._id}/retry-email`, 'POST', {}, 409);
    await expect(admin, `/salary/${employee.id}`, 'POST', { effective: '2026-01-01', structure: { ...salary, basic: 950000 } });
    assert.deepEqual(Buffer.from(await (await request(employee, `/me/${item._id}/payslip`)).arrayBuffer()), originalPdf);
    assert.equal((await expect(employee, '/me')).items[0].snapshot.net, 103000);
    assert.equal((await expect(admin, '/generate', 'POST', { ...generation, refresh: true })).skipped, 1);

    const payment = { reference: 'RECORD-ONLY', date: '2026-01-31', method: 'Manual transfer' };
    await action(hr, 'pay', payment, 403);
    await action(admin, 'pay', payment);
    await action(admin, 'pay', payment);
    await action(admin, 'pay', { ...payment, reference: 'DUPLICATE' }, 409);
    assert.equal(await PayrollAudit.countDocuments({ action: 'payroll.pay' }), 1);
    assert.equal((await expect(admin, '/items?from=2026-02-01')).total, 0);
    assert.equal((await expect(admin, '/items?from=2026-01-31&to=2026-01-31&status=Paid')).total, 1);
    const excel = await request(admin, '/reports?report=Paid+salary&format=excel&period=2026-01');
    assert.match(await excel.text(), /RECORD-ONLY|E01/);
    await expect(admin, `/entries/${entryId}/pay`, 'POST', payment);
    await expect(admin, `/entries/${entryId}/pay`, 'POST', payment);
    await expect(admin, `/entries/${entryId}/pay`, 'POST', { ...payment, reference: 'AGAIN' }, 409);
    assert.equal(await PayrollAudit.countDocuments({ action: 'reimbursement.paid' }), 1);
    await action(admin, 'reverse', { date: '2026-02-01', reason: 'Manual reversal recorded', reference: 'REVERSED' });
    assert.equal((await expect(employee, '/me')).items[0].status, 'Reversed');
    const advance = await expect(hr, '/advances', 'POST', {
      employee: employee.id, kind: 'Salary advance', amount: 4000, currency: 'USD', description: 'One repayment',
      schedule: [{ period: '2026-02', amount: 4000 }],
    });
    await expect(hr, `/advances/${advance.id}/decision`, 'POST', { approve: true }, 403);
    await expect(admin, `/advances/${advance.id}/decision`, 'POST', { approve: true });
    await expect(hr, '/generate', 'POST', { ...generation, period: '2026-02', dueDate: '2026-02-28' });
    const { items: [second] } = await expect(admin, '/items?period=2026-02');
    assert.equal(second.snapshot.totalDeductions, 14000);
    await expect(hr, `/items/${second._id}/action`, 'POST', { action: 'submit' });
    await expect(admin, `/items/${second._id}/action`, 'POST', { action: 'approve' });
    await expect(admin, `/items/${second._id}/action`, 'POST', { action: 'pay', ...payment, date: '2026-02-28' });
    const { items: [loan] } = await expect(admin, '/advances');
    assert.equal(loan.status, 'Completed');
    assert.equal(loan.balance, 0);
    await expect(admin, '/settings/roles', 'PUT', { name: 'Human Resources', permissions: ['payroll.read', 'payroll.salary'] });
    await expect(admin, '/settings/employee-roles', 'PUT', { employee: other.id, names: ['Human Resources'] });
    assert.equal((await expect(other, '/access')).employee, true);
    assert.ok((await expect(other, '/access')).permissions.includes('payroll.salary'));

    const issue = {
      employee: employee.id, period: '2026-03', structure: salary, bonus: 8000,
      payment: { date: '2026-03-31', reference: 'MANUAL-0326' },
    };
    await expect(employee, '/payslips', 'POST', issue, 403);
    await expect(hr, '/payslips', 'POST', issue, 403);
    await expect(admin, '/payslips', 'POST', { ...issue, payment: { date: '2099-01-01' } }, 422);
    const issued = await expect(admin, '/payslips', 'POST', issue);
    assert.equal(issued.employeeId, employee.employeeId);
    assert.equal(issued.status, 'Paid');
    assert.equal(issued.emailStatus, 'Pending');
    assert.equal((await expect(admin, '/payslips', 'POST', issue)).id, issued.id);
    await expect(admin, '/payslips', 'POST', { ...issue, bonus: 8500 }, 409);
    const immediate = (await expect(employee, '/me')).items.find((record) => record._id === issued.id);
    assert.equal(immediate.snapshot.payable, 103000);
    assert.equal(immediate.snapshot.issueRequestHash, undefined);
    assert.equal((await request(other, `/me/${issued.id}/payslip`)).status, 404);
    const issuedDownload = await request(employee, `/me/${issued.id}/payslip?download=1`);
    assert.equal(issuedDownload.status, 200);
    const issuedPdf = Buffer.from(await issuedDownload.arrayBuffer());
    assert.equal([...issuedPdf.toString('latin1').matchAll(/\/Type \/Page\b/g)].length, 1);
    const issuedEmail = createEmailProcessor({ sendEmail: async (message) => {
      assert.equal(message.to, employee.email);
      assert.deepEqual(message.attachments[0].content, issuedPdf);
    } });
    const job = { data: { template: 'payroll-payslip', payrollId: issued.id, idempotencyKey: 'manual-issue-1', attempt: 1 } };
    assert.deepEqual(await issuedEmail(job), { delivered: true });
    assert.deepEqual(await issuedEmail(job), { delivered: false });
    assert.equal((await expect(admin, `/payslips/${issued.id}`)).emailStatus, 'Sent');
    assert.equal(await PayrollAudit.countDocuments({ action: 'payslip.issued' }), 1);

    const templateIssue = {
      employee: employee.id, period: '2026-04',
      structure: { basic: 100000, currency: 'INR', allowances: [], deductions: [], method: 'Bank transfer' },
      payslip: {
        designation: 'Software Developer', slipNumber: 'SLIP-TEST-001', pfNumber: 'PF-TEST', uan: '9876543210',
        esicNumber: '123456', pan: 'ABCDE1234F', bankName: 'Example Bank', bankAccount: '100002000003',
        daysPaid: 29.5, arrearsDaysPaid: 1,
        leave: { sick: { opening: 6, availed: 0.5, balance: 5.5 }, casual: { opening: 6, availed: 0, balance: 6 },
          lossOfPay: { opening: 0, availed: 0.5, balance: 0 } },
        specialAllowance: 20000, employeePf: 10000, professionalTax: 2000,
      },
    };
    await expect(admin, '/payslips', 'POST', { ...templateIssue, payslip: { ...templateIssue.payslip, daysPaid: 31 } }, 422);
    const branded = await expect(admin, '/payslips', 'POST', templateIssue);
    assert.equal(branded.status, 'Approved');
    const issuedRecord = (await expect(employee, '/me')).items.find((record) => record._id === branded.id);
    assert.equal(issuedRecord.snapshot.payslipTemplate, 'beltus-png-v1');
    assert.equal(issuedRecord.snapshot.payable, 110000);
    assert.equal(issuedRecord.snapshot.attendance.payableDays, 30.5);
    assert.equal(issuedRecord.snapshot.currency, 'INR');
    assert.equal(issuedRecord.snapshot.designation, 'Software Developer');
    assert.doesNotMatch(JSON.stringify(issuedRecord), /ABCDE1234F|100002000003/);
    assert.equal((await request(other, `/me/${branded.id}/payslip`)).status, 404);
    const brandedDownload = await request(employee, `/me/${branded.id}/payslip?download=1`);
    assert.equal(brandedDownload.status, 200);
    const brandedPdf = Buffer.from(await brandedDownload.arrayBuffer());
    checkPayslipTemplate(brandedPdf);
    assert.equal([...brandedPdf.toString('latin1').matchAll(/\/Type \/Page\b/g)].length, 1);
    const brandedEmail = createEmailProcessor({ sendEmail: async (message) => {
      assert.equal(message.to, employee.email);
      assert.deepEqual(message.attachments[0].content, brandedPdf);
    } });
    assert.deepEqual(await brandedEmail({ data: {
      template: 'payroll-payslip', payrollId: branded.id, idempotencyKey: 'template-issue-1', attempt: 1,
    } }), { delivered: true });
    await expect(admin, `/items/${branded.id}/action`, 'POST', {
      action: 'pay', date: '2026-04-30', method: 'Bank transfer', reference: 'TEST-COMPLETE',
    });
    const paidDownload = await request(employee, `/me/${branded.id}/payslip`);
    assert.deepEqual(Buffer.from(await paidDownload.arrayBuffer()), brandedPdf);

    const { leave, daysPaid, arrearsDaysPaid, specialAllowance, employeePf, professionalTax } = templateIssue.payslip;
    const withoutDetails = {
      ...templateIssue, period: '2026-05',
      payslip: { leave, daysPaid, arrearsDaysPaid, specialAllowance, employeePf, professionalTax },
    };
    const optionalDetailsSlip = await expect(admin, '/payslips', 'POST', withoutDetails);
    const optionalDetailsRecord = await PayrollItem.findById(optionalDetailsSlip.id).lean();
    assert.equal(optionalDetailsRecord.snapshot.designation, 'Software Developer');
    assert.equal(optionalDetailsSlip.emailStatus, 'Pending');
    const optionalDetailsPdf = await request(employee, `/me/${optionalDetailsSlip.id}/payslip`);
    assert.equal(optionalDetailsPdf.status, 200);
    assert.match(optionalDetailsPdf.headers.get('content-type'), /application\/pdf/);

    const minimal = { ...templateIssue, period: '2026-06', payslip: {} };
    await expect(admin, '/payslips', 'POST', { ...minimal, payslip: { daysPaid: 29, leave: { lossOfPay: { availed: 2 } } } }, 422);
    await expect(admin, '/payslips', 'POST', { ...minimal, payslip: { leave: { sick: { availed: -1 } } } }, 422);
    const minimalSlip = await expect(admin, '/payslips', 'POST', minimal);
    const minimalRecord = await PayrollItem.findById(minimalSlip.id).lean();
    assert.equal(minimalRecord.snapshot.payable, 100000);
    assert.deepEqual(minimalRecord.snapshot.allowances, []);
    assert.deepEqual(minimalRecord.snapshot.deductions, []);
    const partial = await expect(admin, '/payslips', 'POST', {
      ...templateIssue, period: '2026-07', payslip: { professionalTax: 0, leave: { lossOfPay: { availed: 1.5 } } },
    });
    const partialRecord = await PayrollItem.findById(partial.id).lean();
    assert.equal(partialRecord.snapshot.payable, Math.round(100000 * 29.5 / 31));
    assert.equal(partialRecord.snapshot.attendance.daysPaid, 29.5);
    assert.deepEqual(partialRecord.snapshot.deductions, [{ label: 'Professional Tax', amount: 0 }]);
    const { removeEmployeeRecords, removeEmployeeFiles } = await import('../src/services/employee-records.service.js');
    const roleId = (await Role.findOne({ name: 'Employee' }))._id;
    const cleanup = await mongoose.connection.transaction((session) => removeEmployeeRecords({ id: employee._id, roleId }, session));
    assert.ok(files.has(stored.pdfFile.publicId));
    assert.ok(await removeEmployeeFiles([cleanup]));
    assert.ok(!files.has(stored.pdfFile.publicId));
    assert.ok(!files.has(receipt.receiptFile.publicId));

  } finally {
    globalThis.fetch = networkFetch;
    await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
