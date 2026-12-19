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
  const numbers = new Map();
  const ids = new Set();
  // Auto-assign after the highest current employee number. Lower gaps remain available for manual IDs.
  let next = firstEmployeeSequence;
  for (const account of accounts) {
    ids.add(account.employeeId);
    if (roleId && account.roles?.some((role) => role.equals(roleId))) {
      const number = employeeSequence(account.employeeId);
      numbers.set(number, account.employeeId);
      next = Math.max(next, number + 1);
    }
  }
  if (requestedId !== undefined) {
    const number = employeeSequence(requestedId);
    const assignedId = numbers.get(number);
    if (assignedId) {
      throw new HttpError(409, 'EMPLOYEE_ID_EXISTS',
        `Employee number ${number} is assigned to ${assignedId}. Each number is unique across all joining dates.`);
    }
    if (ids.has(requestedId)) throw new HttpError(409, 'EMPLOYEE_ID_EXISTS', 'An account already uses this sign-in ID.');
    return requestedId;
  }
  while (ids.has(formatEmployeeId(next, joiningDate))) next += 1;
  return formatEmployeeId(next, joiningDate);
}
