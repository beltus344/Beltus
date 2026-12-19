import { employeeIdError, employeeIdPattern, employeeSequence, firstEmployeeSequence, formatEmployeeId } from '../config/employee-id.mjs';
import { Counter } from '../models/counter.model.js';
import { User } from '../models/user.model.js';
import { HttpError } from '../utils/http-error.js';

const lock = { _id: 'employee-id-allocation' };

// The counter serializes writes across different joining dates. Its value is never used as an ID.
export async function employeeIdTransaction(work) {
  await Counter.updateOne(lock, { $setOnInsert: { value: 0 } }, { upsert: true });
  return User.db.transaction(async (session) => {
    await Counter.updateOne(lock, { $inc: { value: 1 } }, { session });
    return work(session);
  });
}

export async function chooseEmployeeId({ roleId, joiningDate, requestedId, excludeId, session }) {
  if (requestedId !== undefined) {
    const error = employeeIdError(requestedId, joiningDate);
    if (error) throw new HttpError(422, 'INVALID_EMPLOYEE_ID', error);
  }
  const accounts = await User.find({
    employeeId: employeeIdPattern, deletedAt: null, ...(excludeId && { _id: { $ne: excludeId } }),
  }).select('employeeId roles').session(session ?? null).lean();
  const numbers = new Set();
  const ids = new Set();
  for (const account of accounts) {
    ids.add(account.employeeId);
    if (roleId && account.roles?.some((role) => role.equals(roleId))) numbers.add(employeeSequence(account.employeeId));
  }
  if (requestedId !== undefined) {
    if (ids.has(requestedId) || numbers.has(employeeSequence(requestedId))) {
      throw new HttpError(409, 'EMPLOYEE_ID_EXISTS', 'This employee number is already assigned. Choose a different number.');
    }
    return requestedId;
  }
  let sequence = firstEmployeeSequence;
  while (numbers.has(sequence) || ids.has(formatEmployeeId(sequence, joiningDate))) sequence += 1;
  return formatEmployeeId(sequence, joiningDate);
}
