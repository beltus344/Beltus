import { Counter } from '../models/counter.model.js';

const firstSerial = 1000;
const indiaDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: '2-digit',
});

export function formatDocumentNumber(kind, serial, date) {
  const parts = Object.fromEntries(indiaDate.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${kind}${serial}${parts.day}${parts.month.slice(0, 3).toUpperCase()}${parts.year}`;
}

// Only issuance advances the counter. A review shows what would be issued now.
export async function previewInvoiceNumber(date) {
  const counter = await Counter.findById('billing:INV').lean();
  return formatDocumentNumber('INV', firstSerial + (counter?.value ?? 0), date);
}

export async function nextDocumentNumber(kind, date, session = null) {
  // Each kind has one lifetime count, independent of the old per-day counters.
  const counter = await Counter.findOneAndUpdate({ _id: `billing:${kind}` }, { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after', session });
  return formatDocumentNumber(kind, firstSerial + counter.value - 1, date);
}
