import { readFile } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { HttpError } from '../utils/http-error.js';

const publicTemplate = new URL('../../../public/offer%20Letter.png', import.meta.url);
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

const dateFormat = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const dateLabel = (date) => dateFormat.format(new Date(date));
const salaryFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });

// Letters issued before this layout have no version. Upgrade them on an explicit resend only.
export const OFFER_LETTER_LAYOUT_VERSION = 2;

export async function prepareOfferLetter(offerLetter) {
  return {
    offerLetter,
    offerLetterPdf: await generateOfferLetterPdf(offerLetter),
    offerLetterLayoutVersion: OFFER_LETTER_LAYOUT_VERSION,
  };
}

export function offerLetterFilename(employeeId) {
  const id = String(employeeId || '').replace(/[^a-zA-Z0-9_-]/g, '') || 'employee';
  return `Beltus-Offer-Letter-${id}.pdf`;
}

const ink = '#19212B';
const body = '#303842';
const muted = '#555F69';
const accent = '#AF460D';
const orange = '#F47821';
const left = 42;
const top = 184;
const bottom = 642;

function rule(doc, x, y, width, color, weight = 0.65) {
  doc.save().lineWidth(weight).moveTo(x, y).lineTo(x + width, y).stroke(color).restore();
}

function label(doc, text, x, y, width, align = 'left') {
  doc.font('bold').fontSize(8).fillColor(accent).text(text, x, y, { width, characterSpacing: 0.85, align });
}

function drawHeading(doc, issueDate, width) {
  doc.font('Times-Bold').fontSize(26).fillColor(ink).text('Offer of Employment', left, 138);
  label(doc, 'ISSUE DATE', left, 136, width, 'right');
  doc.font('medium').fontSize(11).fillColor(ink).text(dateLabel(issueDate), left, 149, { width, align: 'right' });
  rule(doc, left, 172, width, '#D6DADD');
  rule(doc, left, 172, 48, orange, 2.2);
}

function drawSummary(doc, letter, y, width, height) {
  const summary = [
    ['JOINING DATE', dateLabel(letter.joiningDate)],
    ['MONTHLY SALARY', salaryFormat.format(letter.monthlySalary)],
    ['ANNUAL CTC', salaryFormat.format(letter.annualCtc)],
  ];
  const column = width / summary.length;
  doc.save().fillOpacity(0.8).roundedRect(left, y, width, height, 5).fill('#FFF2E7').restore();
  summary.forEach(([title, value], i) => {
    const x = left + column * i;
    if (i) doc.save().lineWidth(0.7).moveTo(x, y + 11).lineTo(x, y + height - 11).stroke('#EDCEB8').restore();
    label(doc, title, x + 15, y + height / 2 - 16, column - 28);
    doc.font('bold').fontSize(13);
    const size = Math.min(13, 13 * (column - 28) / doc.widthOfString(value));
    doc.fontSize(size).fillColor(ink).text(value, x + 15, y + height / 2 - 2, { lineBreak: false });
  });
}

// Measure the actual text before drawing so long names and addresses cannot run into the signed area.
function letterBody(doc, letter, width, scale) {
  const blocks = [];
  function text(value, size, font = 'regular', color = body, x = 0, w = width) {
    const options = { width: w, lineGap: 0.8 * scale };
    const height = doc.font(font).fontSize(size * scale).heightOfString(value, options);
    return {
      height,
      draw: (y) => doc.font(font).fontSize(size * scale).fillColor(color).text(value, left + x, y, options),
    };
  }
  function add(gap, ...columns) {
    blocks.push({ gap, height: Math.max(...columns.map((c) => c.height)), draw: (y) => columns.forEach((c) => c.draw(y)) });
  }

  const name = letter.fullName.replace(/\s+/gu, ' ');
  const address = letter.address.trim().split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  add(0, text(name, 12, 'bold', ink));
  add(2, text(address.join(address.length <= 3 ? '\n' : ', '), 10, 'regular', muted));
  add(13, text(`Dear ${name},`, 10.8, 'medium', ink));
  add(5, text(`We are pleased to offer you the position of ${letter.designation} at Beltus India Private Limited. We look forward to welcoming you to our team.`, 10.6));
  const height = Math.max(42, 54 * scale);
  add(14, { height, draw: (y) => drawSummary(doc, letter, y, width, height) });

  add(15, text('Terms of employment', 12.5, 'bold', ink));
  const terms = [
    ['Department', letter.department],
    ['Working hours', 'Monday to Saturday, 10:30 am to 7:00 pm.'],
    ['Probation', `Your probation period is ${letter.probationMonths} months from your joining date.`],
    ['Notice period', 'Either you or the company may end your employment by giving the other party 30 days’ written notice.'],
    ['Responsibilities', 'Carry out your duties professionally, follow company policies and management instructions, and protect confidential information.'],
    ['Joining formalities', 'Your appointment is subject to verification of the information and documents you provided and completion of our joining formalities.'],
  ];
  const indent = 120 * scale;
  for (const [title, value] of terms) {
    add(8, text(title, 10, 'medium', ink, 0, indent - 6), text(value, 10.2, 'regular', body, indent, width - indent));
  }
  add(15, text('If you have any questions about this offer, please contact our Human Resources team.\nTo accept the offer, please sign and date this letter below.', 10.6));

  const space = bottom - top - blocks.reduce((sum, block) => sum + block.height, 0);
  const gapScale = space / blocks.reduce((sum, block) => sum + block.gap, 0);
  if (gapScale < 0.65 * scale) return false;
  let y = top;
  for (const block of blocks) {
    y += block.gap * Math.min(gapScale, 1.3);
    block.draw(y);
    y += block.height;
  }
  return true;
}

function drawAcceptance(doc, width) {
  // The director's signature and company name are already on the right of the letterhead.
  rule(doc, left, 659, width, '#D6DADD');
  doc.font('medium').fontSize(10).fillColor(ink).text('I accept the terms of this offer.', left, 677);
  for (const [title, x, length] of [['Employee signature', left, 165], ['Date', left + 188, 86]]) {
    rule(doc, x, 721, length, '#8B929A');
    doc.font('regular').fontSize(9).fillColor(muted).text(title, x, 726);
  }
  doc.font('medium').fontSize(8).fillColor('#FFFFFF')
    .text('PRIVATE AND CONFIDENTIAL', left, 812, { characterSpacing: 1 })
    .text('Human Resources', left, 812, { width, align: 'right' });
}

export async function generateOfferLetterPdf(input) {
  const letter = offerLetterSchema.parse(input);
  const template = await readFile(publicTemplate).catch((error) => {
    if (error.code === 'ENOENT') return readFile(bundledTemplate);
    throw error;
  }).catch((cause) => {
    const error = new HttpError(503, 'OFFER_LETTER_TEMPLATE_UNAVAILABLE',
      'The offer letter template could not be loaded. Check the backend deployment.');
    error.cause = cause;
    throw error;
  });
  const doc = new PDFDocument({ size: 'A4', margin: 0, info: { Title: 'Offer of Employment', Author: 'Beltus India Private Limited' } });
  for (const [font, weight] of [['regular', '400Regular'], ['medium', '600SemiBold'], ['bold', '700Bold']]) {
    doc.registerFont(font, fileURLToPath(import.meta.resolve(`@expo-google-fonts/noto-sans-bengali/${weight}/NotoSansBengali_${weight}.ttf`)));
  }
  const width = doc.page.width - 2 * left;
  doc.image(template, 0, 0, { width: doc.page.width, height: doc.page.height });
  drawHeading(doc, letter.issueDate, width);
  if (![1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7].some((scale) => letterBody(doc, letter, width, scale))) {
    doc.destroy();
    throw new HttpError(422, 'OFFER_LETTER_TOO_LONG', 'Shorten the address or job details to fit the signed letterhead.');
  }
  drawAcceptance(doc, width);
  const output = buffer(doc);
  doc.end();
  return output;
}
