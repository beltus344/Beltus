import { Counter } from '../models/counter.model.js';

const indiaDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: '2-digit',
});

export function documentPrefix(kind, date) {
  const parts = Object.fromEntries(indiaDate.formatToParts(date).map(({ type, value }) => [type, value]));
  return kind + parts.day + parts.month.slice(0, 3).toUpperCase() + parts.year;
}

export async function nextDocumentNumber(kind, date, session = null) {
  const prefix = documentPrefix(kind, date);
  const counter = await Counter.findOneAndUpdate({ _id: prefix }, { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after', session });
  return counter.value === 1 ? prefix : `${prefix}-${String(counter.value).padStart(2, '0')}`;
}
