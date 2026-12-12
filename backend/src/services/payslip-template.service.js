import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const templatePath = fileURLToPath(new URL('../../../public/payslip.png', import.meta.url));
const templateWidth = 864;
const templateHeight = 1152;
const amountFormat = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dayFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });

export function renderPayslipTemplate({ period, snapshot }, details) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false, info: { Title: `Beltus Payslip ${period}` } });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.addPage();
    doc.scale(doc.page.width / templateWidth, doc.page.height / templateHeight);
    doc.image(templatePath, 0, 0, { width: templateWidth, height: templateHeight });

    function text(value, x, y, { width = 250, size = 16, align = 'left', bold = false } = {}) {
      const label = value == null || value === '' ? '—' : String(value);
      doc.fillColor('#161616').font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
      const scale = Math.min(1, width / doc.widthOfString(label));
      doc.fontSize(size * scale);
      const textWidth = doc.widthOfString(label);
      const offset = align === 'right' ? width - textWidth : align === 'center' ? (width - textWidth) / 2 : 0;
      doc.text(label, x + offset, y, { lineBreak: false });
    }

    const month = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' })
      .format(new Date(`${period}-01T00:00:00Z`));
    doc.rect(179, 219, 506, 33).fill('#ffffff');
    text(`PAYSLIP FOR THE MONTH OF ${month}-${period.slice(0, 4)}`, 179, 226, { width: 506, size: 22, align: 'center', bold: true });

    const left = [details.slipNumber, snapshot.employeeId, details.pfNumber, details.uan, details.esicNumber, details.pan];
    const right = [snapshot.name, snapshot.designation, snapshot.method, details.bankName, details.bankAccount];
    left.forEach((value, index) => text(value, 151, 293 + index * 19.2, { width: 268 }));
    right.forEach((value, index) => text(value, 583, 293 + index * 19.2, { width: 244 }));
    text(details.daysInMonth, 213, 451, { width: 49 });
    text(dayFormat.format(details.daysPaid), 377, 451, { width: 70 });
    text(dayFormat.format(details.arrearsDaysPaid), 639, 451, { width: 103 });

    const leaves = [details.leave.sick, details.leave.casual, details.leave.lossOfPay];
    const columns = ['opening', 'availed', 'balance'];
    const total = Object.fromEntries(columns.map((column) => [column, leaves.reduce((sum, row) => sum + row[column], 0)]));
    [...leaves, total].forEach((row, index) => {
      const y = [533, 565, 596, 627][index];
      columns.forEach((column, col) => text(dayFormat.format(row[column]), 232 + col * 202, y, { width: 196, align: 'center', bold: index === 3 }));
    });

    const earnings = (value, y, bold) => text(amountFormat.format(value / 100), 238, y, { width: 181, align: 'right', bold });
    const deductions = (value, y, bold) => text(amountFormat.format(value / 100), 643, y, { width: 180, align: 'right', bold });
    earnings(snapshot.basic, 749);
    earnings(snapshot.gross - snapshot.basic, 779);
    earnings(snapshot.gross, 811, true);
    deductions(snapshot.deductions.find(({ label }) => label === 'PF - Employee (Ceiling)')?.amount || 0, 749);
    deductions(snapshot.deductions.find(({ label }) => label === 'Professional Tax')?.amount || 0, 779);
    deductions(snapshot.totalDeductions, 811, true);
    deductions(snapshot.payable, 843, true);
    doc.end();
  });
}
