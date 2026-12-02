import { readFile } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdfkit';

const templatePath = fileURLToPath(new URL('../../../public/Offerletter.jpeg', import.meta.url));
const pageWidth = 595.28;
const pageHeight = 842;
const px = pageWidth / 1131;
const yPx = pageHeight / 1600;

function drawReplacement(doc, { value, x, baseline, maxWidth, cover, font = 'Times-Roman', fontSize = 11.5 }) {
  doc.save();
  doc.fillColor('#ffffff').rect(cover.x * px, cover.y * yPx, cover.width * px, cover.height * yPx).fill();
  doc.font(font).fontSize(fontSize).fillColor('#000000');
  const availableWidth = maxWidth * px;
  const measuredWidth = doc.widthOfString(value);
  const fittedFontSize = measuredWidth > availableWidth ? Math.max(6, fontSize * availableWidth / measuredWidth) : fontSize;
  doc.font(font).fontSize(fittedFontSize).fillColor('#000000');
  const textTop = baseline * yPx - fittedFontSize * 0.86;
  doc.text(value, x * px, textTop, { lineBreak: false });
  doc.restore();
}

export async function generateOfferLetterPdf({ name, designation, monthlySalary }) {
  const fullName = String(name || '').trim();
  const role = String(designation || '').trim();
  const amount = Number(monthlySalary);
  if (!fullName || !role || !Number.isFinite(amount) || amount < 0) {
    throw new Error('Employee name, designation, and monthly salary are required to generate an offer letter.');
  }
  const salary = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(amount);
  const template = await readFile(templatePath);
  const doc = new PDFDocument({ autoFirstPage: false, margin: 0, compress: true });
  const output = buffer(doc);
  doc.addPage({ size: [pageWidth, pageHeight], margin: 0 });
  // The supplied JPEG remains the original page design; only the marked employee fields are overlaid.
  doc.image(template, 0, 0, { width: pageWidth, height: pageHeight });
  drawReplacement(doc, { value: fullName, x: 142, baseline: 263, maxWidth: 340, cover: { x: 138, y: 243, width: 355, height: 28 }, font: 'Times-Bold', fontSize: 12 });
  drawReplacement(doc, { value: fullName, x: 195, baseline: 400, maxWidth: 245, cover: { x: 190, y: 380, width: 260, height: 27 } });
  drawReplacement(doc, { value: role, x: 514, baseline: 442, maxWidth: 127, cover: { x: 510, y: 423, width: 135, height: 26 } });
  drawReplacement(doc, { value: role, x: 270, baseline: 550, maxWidth: 142, cover: { x: 266, y: 530, width: 150, height: 27 } });
  drawReplacement(doc, { value: salary, x: 304, baseline: 630, maxWidth: 67, cover: { x: 300, y: 610, width: 76, height: 27 } });
  doc.end();
  return output;
}
