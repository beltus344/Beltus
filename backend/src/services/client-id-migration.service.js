import { ClientDetails } from '../models/client-details.model.js';
import { Counter } from '../models/counter.model.js';
import { Invoice } from '../models/invoice.model.js';
import { Quote } from '../models/quote.model.js';
import { Role } from '../models/role.model.js';
import { User } from '../models/user.model.js';
import { clientIdBase, clientIdCounter, clientIdFor, highestClientSequence } from './client-id.service.js';

// The old numeric sign-in stays on the same User document. All links use its immutable _id.
export async function migrateClientIds({ apply = false, expected } = {}) {
  if (apply && !Number.isSafeInteger(expected)) throw new Error('Specify the number of clients reviewed in the dry run.');
  return User.db.transaction(async (session) => {
    const role = await Role.findOne({ name: 'Client' }).select('_id').session(session).lean();
    if (!role) throw new Error('Client role missing.');
    const legacy = { roles: [role._id], deletedAt: null, employeeId: /^CLI-\d+$/, clientId: { $exists: false } };
    const users = await User.find(legacy).select('employeeId createdAt').sort({ createdAt: 1, _id: 1 }).session(session).lean();
    if (apply && users.length !== expected) throw new Error('Client count changed. Repeat the dry run.');
    const counters = new Map();
    const result = { clients: users.length, details: 0, quotes: 0, invoices: 0, suffixed: 0 };
    const write = { session, timestamps: false };
    for (const user of users) {
      if (!user.createdAt) throw new Error('Missing registration date.');
      const base = clientIdBase(user.createdAt);
      if (!counters.has(base)) {
        const saved = await Counter.findById(clientIdCounter(base)).session(session).lean();
        counters.set(base, Math.max(saved?.value || 0, await highestClientSequence(base, session)));
      }
      const sequence = counters.get(base) + 1;
      counters.set(base, sequence);
      if (sequence > 1) result.suffixed++;
      const clientId = clientIdFor(base, sequence);
      const profile = { userId: user._id, clientId: user.employeeId };
      if (!(await ClientDetails.exists(profile).session(session))) throw new Error('Client profile and sign-in ID do not match.');
      result.details++;
      if (apply) {
        const updated = await User.updateOne({ ...legacy, _id: user._id, employeeId: user.employeeId }, { $set: { clientId } }, write);
        const detail = await ClientDetails.updateOne(profile, { $set: { clientId } }, write);
        if (updated.modifiedCount !== 1 || detail.modifiedCount !== 1) throw new Error('Client changed during migration.');
      }
      for (const [key, Model] of [['quotes', Quote], ['invoices', Invoice]]) {
        const filter = { clientId: user._id };
        result[key] += apply
          ? (await Model.updateMany(filter, { $set: { clientCode: clientId } }, write)).matchedCount
          : await Model.countDocuments(filter).session(session);
      }
    }
    if (apply) {
      for (const [base, value] of counters) {
        await Counter.updateOne({ _id: clientIdCounter(base) }, { $max: { value } }, { ...write, upsert: true });
      }
    }
    return result;
  });
}
