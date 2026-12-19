import { readFile } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { HttpError } from '../utils/http-error.js';

// Backend-only deployments ship src without the frontend's public directory.
const bundledTemplate = new URL('../templates/offer-letter.png', import.meta.url);
const amount = z.number().min(0).max(999999999.99).multipleOf(0.01);
const singleLine = (max) => z.string().trim().min(1).max(max).regex(/^[^\r\n]+$/);

export const offerLetterSchema = z.object({
  issueDate: z.iso.date(),
  fullName: singleLine(160),
  address: z.string().trim().min(1).max(500),
  designation: singleLine(100),
  department: singleLine(100),
  joiningDate: z.iso.date(),
  monthlySalary: amount,
  annualCtc: amount,
  probationMonths: z.union([z.literal(3), z.literal(6)]),
});

// Keep the profile values at issue time separate from the signed letter. An admin
// can override a field in the letter until its source in the profile changes.
export function offerProfile(name, details = {}) {
  const salary = details.basicSalary ?? details.salary;
  return {
    fullName: name?.trim() || '',
    joiningDate: (details.joiningDate || '').slice(0, 10),
    address: details.address?.trim() || details.permanentAddress?.trim() || '',
    designation: details.designation?.trim() || '',
    department: details.department?.trim() || '',
    monthlySalary: salary == null || salary === '' ? null : Number(salary),
  };
}

export function offerProfileUpdates(letter, original, current) {
  if (!letter) return {};
  const updates = {};
  for (const [key, value] of Object.entries(current)) {
    // Older letters have no profile snapshot. Prefer populated profile fields.
    if (original ? original[key] === value : value === '' || value == null) continue;
    if (value !== letter[key]) updates[key] = value ?? '';
  }
  return updates;
}

const dateLabel = (date) => date.split('-').reverse().join('/');
const salaryFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export function offerLetterFilename(employeeId) {
  const id = String(employeeId || '').replace(/[^a-zA-Z0-9_-]/g, '') || 'employee';
  return `Beltus-Offer-Letter-${id}.pdf`;
}

// PDFKit's standard Helvetica font has no Indian rupee glyph.
function drawRupee(doc, x, y, scale) {
  doc.save().translate(x, y + 3 * scale).scale(scale).lineWidth(0.7)
    .moveTo(0, 0).lineTo(5.4, 0)
    .moveTo(0, 2).lineTo(5.4, 2)
    .moveTo(1.7, 0).bezierCurveTo(5.7, 0, 5, 4.6, 0.5, 4.6)
    .lineTo(4.9, 8.6).stroke().restore();
}

export async function generateOfferLetterPdf(input) {
  const letter = offerLetterSchema.parse(input);
  const template = await readFile(bundledTemplate).catch((cause) => {
    const error = new HttpError(503, 'OFFER_LETTER_TEMPLATE_UNAVAILABLE',
      'The offer letter template could not be loaded. Check the backend deployment.');
    error.cause = cause;
    throw error;
  });
  const standard = await renderLetter(letter, template, 1);
  if (standard.fits) return standard.pdf;
  const compact = await renderLetter(letter, template, 0.78);
  if (compact.fits) return compact.pdf;
  throw new Error('The offer letter text did not fit the signed letterhead.');
}

async function renderLetter(letter, template, scale) {
  const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: 'Offer of Employment', Author: 'BELTUS INDIA PRIVATE LIMITED' } });
  let pageCount = 1;
  doc.on('pageAdded', () => { pageCount += 1; });
  const output = buffer(doc);
  doc.image(template, 0, 0, { width: doc.page.width, height: doc.page.height });

  const left = 43;
  const width = doc.page.width - left * 2;
  const paragraph = (text, { bold = false, size = 10.5, gap = 7 } = {}) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size * scale).fillColor('#171717')
      .text(text, left, doc.y, { width, lineGap: 2 * scale });
    doc.y += gap * scale;
  };
  const richParagraph = (segments, gap) => {
    const [first, ...rest] = segments;
    doc.font(first[0]).fontSize(10.5 * scale).text(first[1], left, doc.y, {
      width, lineGap: 2 * scale, continued: true,
    });
    rest.forEach(([font, text], index) => doc.font(font).text(text, { continued: index < rest.length - 1 }));
    doc.y += gap * scale;
  };
  const term = (label, text) => richParagraph([['Helvetica-Bold', `${label} `], ['Helvetica', text]], 6);

  doc.y = 136;
  paragraph(`Date: ${dateLabel(letter.issueDate)}`, { bold: true, gap: 10 });
  paragraph('To,', { bold: true, gap: 1 });
  paragraph(`${letter.fullName}\n${letter.address.replace(/\s+/g, ' ')}`, { gap: 11 });
  paragraph(`Subject: Offer of Employment – ${letter.designation}`, { bold: true, size: 13, gap: 11 });
  paragraph(`Dear ${letter.fullName},`);
  richParagraph([
    ['Helvetica', 'We are pleased to offer you the position of '],
    ['Helvetica-Bold', letter.designation],
    ['Helvetica', ' at '],
    ['Helvetica-Bold', 'BELTUS INDIA PRIVATE LIMITED'],
    ['Helvetica', ', effective from '],
    ['Helvetica-Bold', dateLabel(letter.joiningDate)],
    ['Helvetica', '.'],
  ], 7);
  paragraph('Your employment will be governed by the following terms and conditions:');
  term('1. Designation & Department:', `${letter.designation} – ${letter.department}.`);

  const salaryTop = doc.y;
  doc.font('Helvetica-Bold').text('2. Salary:', left, salaryTop, { lineBreak: false });
  const firstRupee = left + doc.widthOfString('2. Salary: ') + 1;
  const salaryText = `${salaryFormat.format(letter.monthlySalary)} per month (Annual CTC: `;
  doc.font('Helvetica').text(salaryText, firstRupee + 7 * scale, salaryTop, { lineBreak: false });
  const secondRupee = firstRupee + 7 * scale + doc.widthOfString(salaryText);
  doc.text(`${salaryFormat.format(letter.annualCtc)}).`, secondRupee + 7 * scale, salaryTop, { lineBreak: false });
  drawRupee(doc, firstRupee, salaryTop, scale);
  drawRupee(doc, secondRupee, salaryTop, scale);
  doc.y = salaryTop + doc.currentLineHeight() + 8 * scale;

  term('3. Working Days & Hours:', 'Monday to Saturday, 10:30 AM to 7:00 PM.');
  term('4. Probation Period:', `${letter.probationMonths} months from your date of joining.`);
  term('5. Notice Period:', "30 days' written notice from either party.");
  term('6. Responsibilities:', 'You are expected to perform your assigned duties professionally and comply with company policies, confidentiality requirements and management instructions.');
  doc.y += 5 * scale;
  paragraph("Your appointment will be subject to verification of the information and documents submitted by you and successful completion of the company's joining formalities.");
  paragraph('Please sign below as confirmation of your acceptance of this offer.');
  paragraph('We welcome you to BELTUS INDIA PRIVATE LIMITED and wish you success in your professional journey with us.');

  const fits = pageCount === 1 && doc.y <= 665;
  const signatureY = 686;
  doc.moveTo(left, signatureY).lineTo(left + 155, signatureY).lineWidth(0.6).strokeColor('#555555').stroke();
  doc.font('Helvetica').fontSize(9).text('Employee signature and date', left, signatureY + 6);
  doc.end();
  return { fits, pdf: await output };
}
