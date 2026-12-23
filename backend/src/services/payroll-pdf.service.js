import PDFDocument from 'pdfkit';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderPayslipTemplate } from './payslip-template.service.js';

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
  return renderPayslipTemplate(item, null, companyDetails);
}
