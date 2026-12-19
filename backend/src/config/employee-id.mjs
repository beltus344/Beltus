export const firstEmployeeSequence = 1001;
export const employeeIdPattern = /^BL-([1-9]\d{3,14})\d{2}[A-Z]{3}\d{2}$/;
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

export function employeeSequence(id) {
  return Number(employeeIdPattern.exec(id)?.[1]);
}

export function compareEmployeeIds(left, right) {
  const a = employeeSequence(left);
  const b = employeeSequence(right);
  // Keep legacy IDs after the numbered directory.
  return (a >= firstEmployeeSequence ? a : Number.MAX_SAFE_INTEGER)
    - (b >= firstEmployeeSequence ? b : Number.MAX_SAFE_INTEGER);
}

export function formatEmployeeId(sequence, joiningDate) {
  const [year, month, day] = joiningDate.split('-');
  return `BL-${sequence}${day}${months[Number(month) - 1]}${year.slice(-2)}`;
}

export function employeeIdError(id, joiningDate) {
  const sequence = employeeSequence(id);
  if (!Number.isSafeInteger(sequence) || sequence < firstEmployeeSequence) {
    return 'Use an ID such as BL-100120NOV26, with a number starting at 1001.';
  }
  if (!joiningDate) return 'Select a joining date for this employee ID.';
  const expected = formatEmployeeId(sequence, joiningDate);
  return expected === id ? '' : `The employee ID must match the joining date. Use ${expected}.`;
}
