import PDFDocument from 'pdfkit';
import { billingLayout, ink, muted, orange } from './billing-layout.js';
import { dateLabel, inWords } from './billing-values.js';
import { formatPayrollMoney } from './payroll-calculation.js';

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const days = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const months = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const tint = '#F3F5F8';
const left = 32;
const width = 531;

export async function renderPayslipTemplate({ period, snapshot: salary, payment, status }, details, companyDetails) {
  const month = months.format(new Date(period + '-01T00:00:00Z'));
  const doc = new PDFDocument({
    size: 'A4', margin: 0, autoFirstPage: false, bufferPages: true,
    info: { Title: 'Employee payslip – ' + month, Author: 'Beltus India Private Limited' },
  });
  const { page, text, block, rule, rect } = await billingLayout(doc, false);
  const currency = salary.currency;
  const money = (amount) => currency === 'INR' ? rupees.format(amount / 100) : formatPayrollMoney(amount, currency);
  const number = details?.slipNumber || 'PS-' + period.replace('-', '') + '-' + salary.employeeId;
  const label = (value, x, y, w) => text(value, x, y, w, 7.7, 'medium', muted);
  const right = (value, y, size, font, color) => text(value, 314, y, 249, size, font, color, 'right');
  const chunks = [];
  const result = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  let cursor;
  function startPage(continued = false) {
    page();
    text(continued ? 'Payslip continued' : 'Employee payslip', left, 135, 268, 21, 'bold');
    right(month, 132, 14, 'bold', orange);
    right('No. ' + number, 153, 9, 'medium', muted);
    rule(left, 173, width);
    cursor = 186;
    if (continued) {
      text(salary.name + '   /   ' + salary.employeeId, left, cursor, width, 10, 'medium');
      cursor += 25;
    }
  }

  function fields(entries) {
    const visible = entries.filter(([, value]) => String(value ?? '').trim());
    for (let start = 0; start < visible.length; start += 3) {
      const row = visible.slice(start, start + 3);
      const cell = width / row.length;
      row.forEach(([title, value], index) => {
        const x = left + cell * index;
        label(title, x, cursor, cell - 12);
        block(value, x, cursor + 12, cell - 12, 24, 10, 'medium');
      });
      cursor += 40;
    }
  }

  function attendance() {
    const entries = [['Days paid', details.daysPaid], ['Arrears days paid', details.arrearsDaysPaid]]
      .filter(([, count]) => count != null);
    if (!entries.length) return;
    entries.unshift(['Days in month', details.daysInMonth]);
    const cell = width / entries.length;
    rect(left, cursor, width, 33, tint, 5);
    entries.forEach(([title, count], index) => {
      const x = left + index * cell;
      text(title, x + 12, cursor + 10, cell - 75, 9, 'medium', muted);
      text(days.format(count), x + cell - 62, cursor + 8, 49, 11, 'bold', ink, 'right');
    });
    cursor += 46;
  }

  function leaveSummary(leave) {
    const rows = [['Sick leave', leave.sick], ['Casual leave', leave.casual], ['Loss of pay', leave.lossOfPay]]
      .filter(([, row]) => row && Object.values(row).some((value) => value != null));
    if (!rows.length) return;
    const columns = [['opening', 'Opening'], ['availed', 'Availed'], ['balance', 'Balance']]
      .filter(([key]) => rows.some(([, row]) => row[key] != null));
    const cell = 348 / columns.length;
    const totals = {};
    text('Leave summary', left, cursor, 175, 11, 'bold');
    columns.forEach(([key, title], i) => {
      text(title, 215 + i * cell, cursor + 1, cell - 10, 9, 'medium', muted, 'right');
      // A partial column has no reliable total.
      if (rows.every(([, row]) => row[key] != null)) {
        totals[key] = rows.reduce((sum, [, row]) => sum + row[key], 0);
      }
    });
    cursor += 19;
    if (rows.length > 1 && Object.keys(totals).length) rows.push(['Total days', totals]);
    for (const [name, row] of rows) {
      const total = row === totals;
      if (total) rect(left, cursor, width, 21, tint, 3);
      else rule(left, cursor, width);
      const font = total ? 'bold' : 'regular';
      text(name, left + 10, cursor + 5, 162, 9, font);
      columns.forEach(([key], i) => {
        if (row[key] != null) text(days.format(row[key]), 215 + i * cell, cursor + 5, cell - 10, 9, font, ink, 'right');
      });
      cursor += 21;
    }
    cursor += 16;
  }

  startPage();
  const paymentStatus = status === 'Approved' ? 'Pending payment' : status;
  const paymentInfo = payment?.date ? paymentStatus + ' · ' + dateLabel(payment.date) : paymentStatus;
  fields([
    ['EMPLOYEE NAME', salary.name], ['EMPLOYEE ID', salary.employeeId],
    ['DESIGNATION', details ? details.designation : salary.designation],
    ['DEPARTMENT', salary.department], ['PAY MODE', payment?.method || salary.method],
    [details ? 'PAYMENT AT ISSUE' : 'PAYMENT STATUS', paymentInfo],
  ]);
  if (details) {
    fields([
      ['BANK NAME', details.bankName], ['ACCOUNT NUMBER', details.bankAccount], ['PAN', details.pan],
      ['PF NUMBER', details.pfNumber], ['UAN', details.uan], ['ESIC NUMBER', details.esicNumber],
    ]);
    attendance();
    leaveSummary(details.leave || {});
  } else if (companyDetails) {
    block(companyDetails, left, cursor, width, 54, 9, 'regular', muted);
    cursor += 65;
  }

  // Longer payroll runs continue on a fresh letterhead.
  function ledger(columns) {
    const span = (width + 13) / columns.length;
    const cell = span - 13;
    const rows = Math.max(1, ...columns.map((column) => column.lines.length));
    const heading = () => {
      columns.forEach(({ title }, i) => {
        const x = left + i * span;
        rect(x, cursor, cell, 25, ink, 4);
        text(title, x + 10, cursor + 6, cell - 125, 10, 'medium', 'white');
        text('Amount (' + currency + ')', x + cell - 110, cursor + 7, 100, 8, 'medium', '#E4E9F0', 'right');
      });
      cursor += 25;
    };
    if (cursor + 103 > 766) startPage(true);
    heading();
    for (let index = 0; index <= rows; index++) {
      const subtotal = index === rows;
      if (cursor + (index === rows - 1 ? 52 : 26) > 766) {
        startPage(true);
        heading();
      }
      columns.forEach(({ lines, total }, i) => {
        const entry = subtotal ? total : lines[index];
        const x = left + i * span;
        if (subtotal) rect(x, cursor, cell, 26, tint, 3);
        else rule(x, cursor + 26, cell);
        if (!entry) return;
        const font = subtotal ? 'bold' : 'regular';
        block(entry.label, x + 10, cursor + 6, cell - 122, 19, 9.5, font);
        text(money(entry.amount), x + cell - 107, cursor + 6, 97, 9.5, font, ink, 'right');
      });
      cursor += 26;
    }
    cursor += 15;
  }

  ledger([
    { title: 'Earnings', lines: [{ label: 'Basic salary', amount: salary.basic }, ...salary.allowances, ...salary.bonuses],
      total: { label: 'Gross earnings', amount: salary.gross } },
    { title: 'Deductions', lines: salary.deductions, total: { label: 'Total deductions', amount: salary.totalDeductions } },
  ].filter(({ lines }) => lines.length));
  if (salary.reimbursements.length) {
    ledger([{ title: 'Reimbursements', lines: salary.reimbursements, total: { label: 'Total reimbursements', amount: salary.totalReimbursements } }]);
  }

  if (cursor + 94 > 775) startPage(true);
  rect(left, cursor, width, 62, '#FFF2E9', 6);
  rect(left, cursor + 7, 3, 48, orange, 1);
  text('NET PAY', left + 14, cursor + 10, 110, 10, 'bold', orange);
  const words = currency === 'INR' ? inWords(salary.payable / 100) : 'Total payable in ' + currency;
  block(words, left + 14, cursor + 27, 325, 30, 9.5, 'medium');
  text(money(salary.payable), 375, cursor + 17, 173, 19, 'bold', ink, 'right');
  if (payment?.reference) {
    text('Payment reference  /  ' + payment.reference, left, cursor + 73, width, 8.5, 'regular', muted);
  }

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    text('Confidential   /   Employee copy', left, 813, 255, 9, 'medium', 'white');
    right('Page ' + (i + 1) + ' of ' + count, 813, 9, 'regular', 'white');
  }
  doc.end();
  return result;
}
