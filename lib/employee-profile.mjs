const dates = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export function employeeDate(value) {
  if (!value) return 'Not provided';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dates.format(date);
}

export function experienceSummary(experience) {
  if (experience?.years == null) return 'Not recorded';
  if (experience.years === 0) return 'No previous experience';
  return `${experience.years} ${experience.years === 1 ? 'year' : 'years'}`;
}

export function experienceRows(experience) {
  const rows = [['Experience', experienceSummary(experience)]];
  if (!experience?.years) return rows;
  return [
    ...rows,
    ['Previous employer', experience.employer],
    ['Previous job title', experience.designation],
    ['Previous job start date', employeeDate(experience.startDate)],
    ['Previous job end date', employeeDate(experience.endDate)],
  ];
}

export function maskIdentifier(value, keep = 4) {
  const text = String(value ?? '').trim();
  if (!text) return 'Not provided';
  return text.length <= keep ? '••••' : '•••• ' + text.slice(-keep);
}

export function maskedAadhaar(last4) {
  return /^[0-9]{4}$/.test(last4) ? 'XXXX XXXX ' + last4 : 'Not provided';
}

export const familyRelationships = ['Father', 'Mother', 'Husband'];

export function familyNameLabel(relationship) {
  return familyRelationships.includes(relationship) ? relationship + '’s name' : 'Parent or husband’s name';
}
