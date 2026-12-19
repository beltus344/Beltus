function annualCtc(monthlySalary) {
  if (monthlySalary === '') return '';
  const monthlyPaise = Math.round(Number(monthlySalary) * 100);
  return String(monthlyPaise * 12 / 100);
}

export function offerLetterValues(employee) {
  const letter = employee.offerLetter ?? {};
  const monthlySalary = String(letter.monthlySalary ?? employee.basicSalary ?? employee.salary ?? '');
  return {
    issueDate: (letter.issueDate ?? '').slice(0, 10),
    joiningDate: (letter.joiningDate ?? employee.joiningDate ?? '').slice(0, 10),
    fullName: letter.fullName ?? employee.name ?? '',
    address: letter.address ?? (employee.address?.trim() || employee.permanentAddress || ''),
    designation: letter.designation ?? employee.designation ?? '',
    department: letter.department ?? employee.department ?? '',
    probationMonths: String(letter.probationMonths ?? ''),
    monthlySalary,
    annualCtc: String(letter.annualCtc ?? annualCtc(monthlySalary)),
  };
}

export function updateOfferLetterField(current, name, value) {
  if (name === 'monthlySalary') return { ...current, monthlySalary: value, annualCtc: annualCtc(value) };
  return { ...current, [name]: value };
}
