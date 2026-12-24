import { Counter } from '../models/counter.model.js';
import { User } from '../models/user.model.js';

const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: '2-digit',
});

export function clientIdBase(date) {
  const parts = Object.fromEntries(dateFormat.formatToParts(date).map(({ type, value }) => [type, value]));
  return 'CLI' + parts.day + parts.month.slice(0, 3).toUpperCase() + parts.year;
}

export function clientIdFor(base, sequence) {
  return sequence === 1 ? base : base + '-' + String(sequence).padStart(2, '0');
}

export const clientIdCounter = (base) => 'client:' + base;

// Date-based IDs have their own sequence. An existing employeeId remains a valid sign-in
// for migrated clients, so both columns must be checked when recovering an old counter.
export async function highestClientSequence(base, session = null) {
  const pattern = new RegExp('^' + base + '(?:-(\\d+))?$');
  const rows = await User.find({ $or: [{ clientId: pattern }, { employeeId: pattern }] })
    .select('clientId employeeId').session(session).lean();
  let last = 0;
  for (const row of rows) {
    for (const code of [row.clientId, row.employeeId]) {
      const match = pattern.exec(code);
      if (match) last = Math.max(last, Number(match[1] || 1));
    }
  }
  return last;
}

export async function reserveClientId(base, session = null) {
  const counter = await Counter.findOneAndUpdate({ _id: clientIdCounter(base) }, { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after', session });
  return clientIdFor(base, counter.value);
}

export async function createClientUser(input) {
  const createdAt = new Date();
  const base = clientIdBase(createdAt);
  async function allocate() {
    const clientId = await reserveClientId(base);
    return User.create({ ...input, createdAt, clientId, employeeId: clientId });
  }
  try {
    return await allocate();
  } catch (error) {
    if (error?.code !== 11000 || !(error.keyPattern?.employeeId || error.keyPattern?.clientId)) throw error;
    const value = await highestClientSequence(base);
    await Counter.updateOne({ _id: clientIdCounter(base) }, { $max: { value } }, { upsert: true });
    return allocate();
  }
}
