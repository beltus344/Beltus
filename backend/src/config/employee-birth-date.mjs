const indiaDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function latestEmployeeBirthDate(today = new Date()) {
  const [year, month, day] = indiaDate.format(today).split('-').map(Number);
  const cutoffYear = year - 18;
  const lastDayOfMonth = new Date(Date.UTC(cutoffYear, month, 0)).getUTCDate();
  return new Date(Date.UTC(cutoffYear, month - 1, Math.min(day, lastDayOfMonth)))
    .toISOString().slice(0, 10);
}
