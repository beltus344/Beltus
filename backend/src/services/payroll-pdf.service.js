import PDFDocument from 'pdfkit';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { formatPayrollMoney } from './payroll-calculation.js';

export function payrollPdf(title, render) {
  return new Promise((resolvePdf, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: title, Author: 'Beltus Software' } });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolvePdf(Buffer.concat(chunks)));
    doc.on('error', reject);
    const logo = [resolve('public/logo.png'), resolve('../public/logo.png')].find(existsSync);
    if (logo) {
      doc.image(logo, 48, 44, { fit: [35, 35] });
      doc.y = 88;
    }
    doc.fillColor('#c15a2f').font('Helvetica-Bold').fontSize(17).text('Beltus Software');
    doc.moveDown(0.6).fillColor('#242120').fontSize(20).text(title);
    doc.moveDown().font('Helvetica').fontSize(10);
    render(doc);
    doc.end();
  });
}

export function payslipPdf(item, companyDetails) {
  const { snapshot: salary, period, status, payment } = item;
  const month = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${period}-01T00:00:00Z`));
  return new Promise((resolvePdf, reject) => {
    const doc = new PDFDocument({
      size: 'A4', margin: 42, bufferPages: true,
      info: { Title: `Beltus Salary Slip – ${month}`, Author: 'Beltus Software' },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolvePdf(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 42;
    const width = doc.page.width - left * 2;
    const right = left + width;
    const ink = '#26221f';
    const mute = '#625b54';
    const accent = '#ad4a24';
    const border = '#eae2da';
    const logo = [resolve('public/logo.png'), resolve('../public/logo.png')].find(existsSync);
    const write = (label, x, y, options = {}) => doc.text(String(label), x, y, { ...options, lineBreak: false });
    let cursor = 42;
    const background = () => doc.rect(0, 0, doc.page.width, doc.page.height).fill('#ffffff');

    background();
    doc.rect(left, cursor, width, 4).fill(accent);
    cursor += 22;
    if (logo) {
      doc.save().roundedRect(left, cursor, 43, 43, 7).clip();
      doc.image(logo, left, cursor, { fit: [43, 43] });
      doc.restore();
    }
    doc.fillColor(ink).font('Helvetica-Bold').fontSize(17);
    write('Beltus Software', left + (logo ? 55 : 0), cursor + 2);
    doc.fillColor(accent).font('Helvetica-Bold').fontSize(19);
    write('SALARY SLIP', right - 175, cursor + 2, { width: 175, align: 'right' });
    doc.fillColor(mute).font('Helvetica').fontSize(10);
    write(month, right - 175, cursor + 27, { width: 175, align: 'right' });
    if (companyDetails) {
      const options = { width: width - 230, lineGap: 2 };
      doc.text(companyDetails, left + (logo ? 55 : 0), cursor + 26, options);
      cursor = Math.max(cursor + 51, doc.y) + 20;
    } else cursor += 66;

    const details = [
      ['EMPLOYEE NAME', salary.name], ['EMPLOYEE ID', salary.employeeId],
      ['DEPARTMENT', salary.department || '—'], ['DESIGNATION', salary.designation || '—'],
      ['PAYMENT DATE', payment?.date || 'Pending'], ['PAYMENT STATUS', status === 'Approved' ? 'Pending payment' : status],
    ];
    const column = width / 2;
    const blockTop = cursor;
    doc.roundedRect(left, blockTop, width, 132, 8).fill('#faf5f0');
    for (const [index, [label, value]] of details.entries()) {
      const x = left + 14 + (index % 2) * column;
      const y = blockTop + 13 + Math.floor(index / 2) * 39;
      doc.fillColor(mute).font('Helvetica-Bold').fontSize(8);
      write(label, x, y, { characterSpacing: 0.55 });
      doc.fillColor(ink).font('Helvetica').fontSize(10);
      doc.text(value, x, y + 12, { width: column - 27, height: 23, ellipsis: true });
    }
    cursor += 151;

    function reserve(height) {
      if (cursor + height <= doc.page.height - 80) return;
      doc.addPage();
      background();
      cursor = 45;
    }

    function heading(title) {
      reserve(54);
      doc.roundedRect(left, cursor, width, 24, 4).fill('#32241e');
      doc.fillColor('#fff').font('Helvetica-Bold').fontSize(9);
      write(title, left + 12, cursor + 7);
      write('AMOUNT', right - 132, cursor + 7, { width: 120, align: 'right' });
      cursor += 24;
    }

    function amount(label, value, subtotal = false) {
      doc.font(subtotal ? 'Helvetica-Bold' : 'Helvetica').fontSize(10);
      const height = Math.max(24, doc.heightOfString(label, { width: width - 150 }) + 12);
      reserve(height);
      if (subtotal) doc.rect(left, cursor, width, height).fill('#f4eee8');
      doc.fillColor(ink);
      doc.text(label, left + 12, cursor + 7, { width: width - 150 });
      write(formatPayrollMoney(value, salary.currency), right - 132, cursor + 7, { width: 120, align: 'right' });
      doc.moveTo(left, cursor + height).lineTo(right, cursor + height).lineWidth(0.55).stroke(border);
      cursor += height;
    }

    heading('EARNINGS');
    amount('Basic salary', salary.basic);
    for (const line of [...salary.allowances, ...salary.bonuses]) amount(line.label, line.amount);
    amount('Gross salary', salary.gross, true);
    cursor += 12;

    heading('DEDUCTIONS');
    for (const line of salary.deductions) amount(line.label, line.amount);
    amount('Total deductions', salary.totalDeductions, true);
    if (salary.reimbursements.length) {
      cursor += 12;
      heading('REIMBURSEMENTS');
      for (const line of salary.reimbursements) amount(line.label, line.amount);
    }
    cursor += 14;
    reserve(53);
    doc.roundedRect(left, cursor, width, 45, 7).fill('#f7e3d5');
    doc.fillColor(accent).font('Helvetica-Bold').fontSize(13);
    write('NET PAYABLE', left + 14, cursor + 15);
    write(formatPayrollMoney(salary.payable, salary.currency), right - 176, cursor + 15, { width: 162, align: 'right' });
    cursor += 65;
    if (payment?.reference) {
      reserve(45);
      doc.fillColor(mute).font('Helvetica').fontSize(9);
      doc.text(`Payment reference: ${payment.reference}`, left, cursor, { width, lineGap: 2 });
    }

    const pages = doc.bufferedPageRange();
    for (let page = pages.start; page < pages.start + pages.count; page++) {
      doc.switchToPage(page);
      const footer = doc.page.height - 72;
      doc.moveTo(left, footer).lineTo(right, footer).lineWidth(0.7).stroke(border);
      doc.fillColor(mute).font('Helvetica').fontSize(8);
      write('Confidential payroll document  •  Beltus Software', left, footer + 9);
      write(`${page - pages.start + 1} / ${pages.count}`, right - 45, footer + 9, { width: 45, align: 'right' });
    }
    doc.end();
  });
}
