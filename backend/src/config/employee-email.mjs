const gmailLookalikes = new Set(['gmai.com', 'gmial.com', 'gamil.com', 'gmail.con', 'gmail.cmo', 'gmail.co', 'gmal.com']);

export function employeeEmailSuggestion(address = '') {
  const [name, domain] = address.trim().toLowerCase().split('@');
  return name && gmailLookalikes.has(domain) ? `${name}@gmail.com` : '';
}

export function unconfirmedEmployeeEmail(user) {
  return Boolean(user?.email && employeeEmailSuggestion(user.email) && !user.employeeEmailTypoConfirmed);
}
