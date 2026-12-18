import PDFDocument from 'pdfkit';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const logoPath = fileURLToPath(new URL('../../../public/logo.png', import.meta.url));
const clientPayslipPath = fileURLToPath(new URL('../../../public/client_payslip.png', import.meta.url));
const money = (amount) => `INR ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(amount) || 0)}`;
const dateLabel = (value) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(value));

export function generateQuotePdf(quote) {
  return new Promise((resolve, reject) => {
    const estimatedTextHeight = (value, lineChars = 80) => Math.ceil(String(value || '').length / lineChars) * 12;
    const estimatedItemsHeight = (quote.items || []).reduce((height, item) => {
      const details = [item.packageName, item.title, item.description].filter(Boolean).join(' ');
      return height + Math.max(33, 20 + estimatedTextHeight(details, 48));
    }, 0);
    // Use one PDF page; grow the page vertically for unusually long quotes instead of splitting into pages.
    const pageHeight = Math.max(842, 760 + estimatedItemsHeight + estimatedTextHeight(quote.description) + estimatedTextHeight(quote.terms) + estimatedTextHeight(quote.title, 75));
    const isInvoice = quote.documentType === 'Invoice' || Boolean(quote.invoiceNumber);
    const documentNumber = quote.invoiceNumber || quote.quoteNumber;
    const documentLabel = isInvoice ? 'INVOICE' : 'QUOTATION';
    const doc = new PDFDocument({ size: [595, pageHeight], margin: 48, bufferPages: true, info: { Title: `${documentNumber} - ${quote.title}`, Author: 'Beltus' } });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    try {
      const drawTemplate = () => { if (existsSync(clientPayslipPath)) doc.image(clientPayslipPath, 0, 0, { width: doc.page.width, height: doc.page.height }); };
      drawTemplate();
      const left = 48;
      const right = doc.page.width - 48;
      const contentWidth = right - left;
      if (existsSync(logoPath)) doc.image(logoPath, left, 40, { fit: [45, 45] });
      doc.fillColor('#242321').font('Helvetica-Bold').fontSize(22).text('Beltus', left + 56, 43);
      doc.fillColor('#85817b').font('Helvetica').fontSize(9).text('CRM workspace', left + 57, 69);
      doc.fillColor('#bd5e31').font('Helvetica-Bold').fontSize(10).text(documentLabel, right - 110, 48, { width: 110, align: 'right' });
      doc.strokeColor('#e7ded6').lineWidth(1).moveTo(left, 100).lineTo(right, 100).stroke();

      let y = 119;
      doc.fillColor('#292724').font('Helvetica-Bold').fontSize(20).text(quote.title, left, y, { width: contentWidth });
      y = doc.y + 9;
      doc.fillColor('#bd5e31').font('Helvetica-Bold').fontSize(10).text(documentNumber, left, y);
      doc.fillColor('#6f6a64').font('Helvetica').fontSize(9).text(isInvoice ? `Payment status: ${quote.status === 'Accepted' ? 'Unpaid' : quote.status || 'Unpaid'}` : `Status: ${quote.status}`, left + 130, y);
      const sentBy = quote.sentByRole === 'Admin' ? 'Admin' : quote.sentByName || quote.createdByName || 'Beltus';
      doc.fillColor('#6f6a64').font('Helvetica').fontSize(9).text(`Sent by: ${sentBy}`, left + 250, y, { width: contentWidth - 250 });
      y += 25;

      const detailWidth = (contentWidth - 16) / 2;
      const detailHeight = quote.clientCode ? 103 : 88;
      doc.roundedRect(left, y, detailWidth, detailHeight, 6).fill('#faf7f4');
      doc.roundedRect(left + detailWidth + 16, y, detailWidth, detailHeight, 6).fill('#faf7f4');
      doc.fillColor('#9a9189').font('Helvetica-Bold').fontSize(8).text('PREPARED FOR', left + 12, y + 11);
      doc.fillColor('#35322f').font('Helvetica-Bold').fontSize(11).text(quote.clientName, left + 12, y + 27, { width: detailWidth - 24 });
      if (quote.clientCompany) doc.fillColor('#5e5953').font('Helvetica').fontSize(9).text(quote.clientCompany, left + 12, y + 44, { width: detailWidth - 24 });
      doc.fillColor('#6f6a64').font('Helvetica').fontSize(9).text(quote.clientEmail, left + 12, y + (quote.clientCompany ? 60 : 46), { width: detailWidth - 24 });
      if (quote.clientCode) doc.text(`Client ID: ${quote.clientCode}`, left + 12, Math.max(doc.y + 3, y + 74), { width: detailWidth - 24 });
      doc.fillColor('#9a9189').font('Helvetica-Bold').fontSize(8).text(isInvoice ? 'INVOICE DATES' : 'QUOTE DATES', left + detailWidth + 28, y + 11);
      doc.fillColor('#5c5751').font('Helvetica').fontSize(9).text(`${isInvoice ? 'Issued' : 'Created'}: ${dateLabel(isInvoice ? quote.issuedAt || quote.acceptedAt || quote.createdDate : quote.createdDate)}`, left + detailWidth + 28, y + 29);
      doc.text(isInvoice ? `Accepted: ${dateLabel(quote.acceptedAt || quote.issuedAt || quote.createdDate)}` : `Valid until: ${dateLabel(quote.validUntil)}`, left + detailWidth + 28, y + 46);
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
      const newPage = () => { doc.addPage(); drawTemplate(); y = 48; drawTableHeader(); };
      drawTableHeader();
      for (const item of quote.items) {
        const packageDetails = [item.packageNote && `Note: ${item.packageNote}`, item.packageDelivery && `Delivery time: ${item.packageDelivery}`, item.packageSupport && `Include Support: ${item.packageSupport}`, item.packageMinimumDuration && `Minimum Duration: ${item.packageMinimumDuration}`].filter(Boolean).join('\n');
        const itemText = `${item.packageName ? `${item.packageName}\n` : ''}${item.title}${item.description ? `\n${item.description}` : ''}${packageDetails ? `\n${packageDetails}` : ''}`;
        const textHeight = doc.font('Helvetica').fontSize(8).heightOfString(itemText, { width: 270, lineGap: 2 });
        const rowHeight = Math.max(33, textHeight + 17);
        if (y + rowHeight > doc.page.height - 145) newPage();
        doc.strokeColor('#ebe7e2').lineWidth(.6).moveTo(left, y + rowHeight).lineTo(tableRight, y + rowHeight).stroke();
        doc.fillColor('#34312e').font('Helvetica').fontSize(8).text(itemText, columns.item + 9, y + 8, { width: 270, lineGap: 2 });
        doc.fillColor('#5e5953').fontSize(8).text(String(item.quantity), columns.qty, y + 10, { width: 45, align: 'right' });
        doc.text(money(item.rate), columns.rate, y + 10, { width: 69, align: 'right' });
        doc.fillColor('#34312e').font('Helvetica-Bold').text(money(item.amount), columns.amount, y + 10, { width: 53, align: 'right' });
        y += rowHeight;
      }

      if (y + 142 > doc.page.height - 40) newPage();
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
        if (y + 70 > doc.page.height - 40) { doc.addPage(); drawTemplate(); y = 48; }
        y += 10;
        doc.fillColor('#383430').font('Helvetica-Bold').fontSize(9).text(isInvoice ? 'Payment terms & conditions' : 'Payment terms & conditions', left, y);
        y += 15;
        doc.fillColor('#68625c').font('Helvetica').fontSize(8).text(quote.terms, left, y, { width: contentWidth, lineGap: 2 });
      }
      const pages = doc.bufferedPageRange();
      for (let page = pages.start; page < pages.start + pages.count; page += 1) {
        doc.switchToPage(page);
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
