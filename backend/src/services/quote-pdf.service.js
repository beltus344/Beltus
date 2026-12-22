import PDFDocument from 'pdfkit';
import { billingLayout, muted } from './billing-layout.js';
import { drawQuotation } from './quotation-layout.js';
import { drawInvoice } from './invoice-layout.js';
import { pricedItems } from './billing-values.js';

export async function generateQuotePdf(record) {
  const invoice = record.documentType === 'Invoice';
  const number = record.invoicePreview ? `Draft invoice - ${record.quoteNumber}`
    : invoice ? record.invoiceNumber : record.quoteNumber;
  const doc = new PDFDocument({
    size: 'A4', margin: 0, bufferPages: true, autoFirstPage: false,
    ...(invoice && { pdfVersion: '1.6' }),
    info: {
      Title: `${number} - ${record.title}`, Author: 'Beltus',
      ...(invoice && record.issuedAt && { CreationDate: new Date(record.issuedAt) }),
    },
  });
  const layout = await billingLayout(doc, invoice);
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      const render = invoice ? drawInvoice : drawQuotation;
      render(layout, record, pricedItems(record));
      const { count } = doc.bufferedPageRange();
      for (let page = 0; page < count; page++) {
        doc.switchToPage(page);
        const w = invoice ? 967 : 523;
        const x = invoice ? 44 : 36;
        const y = invoice ? 1434 : 813;
        const size = invoice ? 14 : 8;
        const footerColor = invoice ? muted : '#FFFFFF';
        layout.text(`BELTUS   /   ${number}`, x, y, w - 110, size, 'medium', footerColor);
        layout.text(`Page ${page + 1} of ${count}`, x + w - 104, y, 104, size, 'medium', footerColor, 'right');
      }
      doc.end();
    } catch (error) {
      doc.destroy();
      reject(error);
    }
  });
}
