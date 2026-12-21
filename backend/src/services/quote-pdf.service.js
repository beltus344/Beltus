import PDFDocument from 'pdfkit';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const publicTemplate = fileURLToPath(new URL('../../../public/client_payslip.png', import.meta.url));
// Standalone API and worker deployments may have only the backend directory.
const bundledTemplate = fileURLToPath(new URL('../templates/client_payslip.png', import.meta.url));
const money = (amount) => `INR ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(amount) || 0)}`;
const dateLabel = (value) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value));

export function generateQuotePdf(quote) {
  return new Promise((resolve, reject) => {
    const isInvoice = quote.documentType === 'Invoice';
    const documentNumber = isInvoice ? quote.invoiceNumber : quote.quoteNumber;
    const documentLabel = isInvoice ? 'INVOICE' : 'QUOTATION';
    const clientPayslipPath = existsSync(publicTemplate) ? publicTemplate : bundledTemplate;
    const top = 135;
    const doc = new PDFDocument({
      size: 'A4', margins: { top, bottom: 100, left: 48, right: 48 }, bufferPages: true,
      info: {
        Title: `${documentNumber} - ${quote.title}`, Author: 'Beltus',
        ...(isInvoice && quote.issuedAt && { CreationDate: new Date(quote.issuedAt) }),
      },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      const drawTemplate = () => doc.image(clientPayslipPath, 0, 0, { width: doc.page.width, height: doc.page.height });
      drawTemplate();
      doc.on('pageAdded', drawTemplate);
      const left = 48;
      const right = doc.page.width - 48;
      const contentWidth = right - left;
      doc.fillColor('#bd5e31').font('Helvetica-Bold').fontSize(10).text(documentLabel, right - 110, top, { width: 110, align: 'right' });
      let y = top + 18;
      doc.fillColor('#292724').font('Helvetica-Bold').fontSize(20).text(quote.title, left, y, { width: contentWidth });
      y = doc.y + 9;
      doc.fillColor('#bd5e31').font('Helvetica-Bold').fontSize(10).text(documentNumber, left, y);
      doc.fillColor('#6f6a64').font('Helvetica').fontSize(9).text(isInvoice ? `Payment status: ${quote.status === 'Accepted' ? 'Unpaid' : quote.status || 'Unpaid'}` : `Status: ${quote.status}`, left + 130, y);
      const sentBy = quote.sentByRole === 'Admin' ? 'Admin' : quote.sentByName || quote.createdByName || 'Beltus';
      doc.fillColor('#6f6a64').font('Helvetica').fontSize(9).text(`Sent by: ${sentBy}`, left + 250, y, { width: contentWidth - 250 });
      y = Math.max(y + 25, doc.y + 10);

      const detailWidth = (contentWidth - 16) / 2;
      const nameOptions = { width: detailWidth - 24 };
      const contactOptions = { ...nameOptions, lineGap: 5 };
      const contact = [
        quote.clientCompany,
        quote.clientEmail,
        quote.clientPhone && `Phone: ${quote.clientPhone}`,
        quote.clientCode && `Client ID: ${quote.clientCode}`,
      ].filter(Boolean).join('\n');
      const nameHeight = doc.font('Helvetica-Bold').fontSize(11).heightOfString(quote.clientName, nameOptions);
      const contactHeight = doc.font('Helvetica').fontSize(9).heightOfString(contact, contactOptions);
      const contactTop = 27 + nameHeight + 5;
      const detailHeight = Math.max(88, contactTop + contactHeight + 10);
      doc.roundedRect(left, y, detailWidth, detailHeight, 6).fill('#faf7f4');
      doc.roundedRect(left + detailWidth + 16, y, detailWidth, detailHeight, 6).fill('#faf7f4');
      doc.fillColor('#9a9189').font('Helvetica-Bold').fontSize(8).text('PREPARED FOR', left + 12, y + 11);
      doc.fillColor('#35322f').font('Helvetica-Bold').fontSize(11).text(quote.clientName, left + 12, y + 27, nameOptions);
      doc.fillColor('#35322f').font('Helvetica').fontSize(9).text(contact, left + 12, y + contactTop, contactOptions);
      doc.fillColor('#9a9189').font('Helvetica-Bold').fontSize(8).text(isInvoice ? 'INVOICE DATES' : 'QUOTE DATES', left + detailWidth + 28, y + 11);
      doc.fillColor('#5c5751').font('Helvetica').fontSize(9).text(`${isInvoice ? 'Issued' : 'Created'}: ${dateLabel(isInvoice ? quote.issuedAt || quote.acceptedAt || quote.createdDate : quote.createdDate)}`, left + detailWidth + 28, y + 29);
      const reference = quote.acceptedAt ? `Accepted: ${dateLabel(quote.acceptedAt)}` : `Quote: ${quote.quoteNumber}`;
      doc.text(isInvoice ? reference : `Valid until: ${dateLabel(quote.validUntil)}`, left + detailWidth + 28, y + 46);
      doc.text(`Currency: Indian Rupee (INR)`, left + detailWidth + 28, y + 63);
      y += detailHeight + 17;

      if (quote.description) {
        doc.fillColor('#373430').font('Helvetica').fontSize(9).text(quote.description, left, y, { width: contentWidth, lineGap: 2 });
        y = doc.y + 14;
      }

      const columns = { item: left, qty: left + 298, rate: left + 355, amount: left + 435 };
      const tableRight = right;
      const drawTableHeader = () => {
        doc.roundedRect(left, y, contentWidth, 25, 4).fill('#f4eee8');
        doc.fillColor('#655d55').font('Helvetica-Bold').fontSize(8);
        doc.text('ITEM / DESCRIPTION', columns.item + 9, y + 8, { width: 275 });
        doc.text('QTY', columns.qty, y + 8, { width: 45, align: 'right' });
        doc.text('RATE', columns.rate, y + 8, { width: 69, align: 'right' });
        doc.text('AMOUNT', columns.amount, y + 8, { width: 53, align: 'right' });
        y += 25;
      };
      const newPage = () => { doc.addPage(); y = top; };
      if (y + 58 > doc.page.height - 100) newPage();
      drawTableHeader();
      for (const item of quote.items) {
        const packageDetails = [item.packageNote && `Note: ${item.packageNote}`, item.packageDelivery && `Delivery time: ${item.packageDelivery}`, item.packageSupport && `Include Support: ${item.packageSupport}`, item.packageMinimumDuration && `Minimum Duration: ${item.packageMinimumDuration}`].filter(Boolean).join('\n');
        const itemText = [item.packageName !== item.title && item.packageName, item.title, item.description, packageDetails]
          .filter(Boolean).join('\n');
        const textHeight = doc.font('Helvetica').fontSize(8).heightOfString(itemText, { width: 270, lineGap: 2 });
        const rowHeight = Math.max(33, textHeight + 17);
        const bottom = doc.page.maxY();
        const fitsFreshPage = rowHeight <= bottom - top - 25;
        if (y + (fitsFreshPage ? rowHeight : 60) > bottom) { newPage(); drawTableHeader(); }
        // Write prices once, before PDFKit flows long descriptions onto continuation pages.
        const startPage = doc.page;
        doc.fillColor('#5e5953').fontSize(8).text(String(item.quantity), columns.qty, y + 10, { width: 45, align: 'right' });
        doc.text(money(item.rate), columns.rate, y + 10, { width: 69, align: 'right' });
        doc.fillColor('#34312e').font('Helvetica-Bold').text(money(item.amount), columns.amount, y + 10, { width: 53, align: 'right' });
        doc.fillColor('#34312e').font('Helvetica').fontSize(8).text(itemText, columns.item + 9, y + 8, { width: 270, lineGap: 2 });
        y = doc.page === startPage ? y + rowHeight : doc.y + 9;
        if (y <= bottom) doc.strokeColor('#ebe7e2').lineWidth(.6).moveTo(left, y).lineTo(tableRight, y).stroke();
      }

      if (y + 100 > doc.page.height - 100) newPage();
      y += 15;
      const totalsX = right - 205;
      const totalLine = (label, value, strong = false) => {
        doc.fillColor(strong ? '#35312e' : '#716b64').font(strong ? 'Helvetica-Bold' : 'Helvetica').fontSize(strong ? 11 : 9);
        doc.text(label, totalsX, y, { width: 105 });
        doc.text(value, totalsX + 105, y, { width: 100, align: 'right' });
        y += strong ? 25 : 19;
      };
      totalLine('Subtotal', money(quote.subtotal));
      totalLine('Discount', `- ${money(quote.discountTotal)}`);
      totalLine(`Tax (${quote.taxRate}%)`, money(quote.taxTotal));
      doc.strokeColor('#e8e1da').moveTo(totalsX, y - 3).lineTo(right, y - 3).stroke();
      totalLine('TOTAL DUE', money(quote.total), true);

      if (quote.terms) {
        if (y + 55 > doc.page.height - 100) newPage();
        y += 10;
        doc.fillColor('#383430').font('Helvetica-Bold').fontSize(9).text(isInvoice ? 'Payment terms & conditions' : 'Payment terms & conditions', left, y);
        y += 15;
        doc.fillColor('#68625c').font('Helvetica').fontSize(8).text(quote.terms, left, y, { width: contentWidth, lineGap: 2 });
      }
      const pages = doc.bufferedPageRange();
      for (let page = pages.start; page < pages.start + pages.count; page += 1) {
        doc.switchToPage(page);
        doc.page.margins.bottom = 0;
        doc.strokeColor('#eee9e4').lineWidth(.6).moveTo(left, doc.page.height - 85).lineTo(right, doc.page.height - 85).stroke();
        doc.fillColor('#9a948d').font('Helvetica').fontSize(7).text('Beltus · Thank you for considering our services.', left, doc.page.height - 75, { width: contentWidth - 40 });
        doc.text(`Page ${page + 1} of ${pages.count}`, right - 80, doc.page.height - 75, { width: 80, align: 'right' });
      }
      doc.end();
    } catch (error) {
      doc.destroy();
      reject(error);
    }
  });
}
