// Shared by the preview and payroll service. Calculate with paise and hundredths of a day.
const units = (value) => Math.round(value * 100);

export function monthDays(period) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period)) return 0;
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function attendanceFor(period, { daysPaid, arrearsDaysPaid = 0, leave }) {
  const daysInMonth = monthDays(period);
  const unpaid = units(leave?.lossOfPay?.availed ?? 0);
  const available = daysInMonth * 100 - unpaid;
  // A manual paid-day count already excludes LOP. Never deduct the same absence twice.
  const paid = daysPaid == null ? available : units(daysPaid);
  const arrears = units(arrearsDaysPaid);
  let error;
  if (!daysInMonth) error = 'Select a valid salary month.';
  else if (available < 0) error = 'Loss of pay cannot exceed the days in the month.';
  else if (paid > available) error = unpaid
    ? 'Days paid plus loss of pay cannot exceed the days in the month.'
    : 'Days paid cannot exceed the days in the month.';
  return {
    daysInMonth, maxPaid: Math.max(0, available / 100), paid: paid / 100, arrears: arrears / 100,
    unpaidDays: (daysInMonth * 100 - paid) / 100, payableDays: (paid + arrears) / 100, error,
  };
}

export function calculatePayslip(period, monthlyBasic, payslip) {
  const attendance = attendanceFor(period, payslip);
  if (attendance.error) return { attendance, error: attendance.error };
  const { daysInMonth, paid, payableDays } = attendance;
  const monthlyGross = monthlyBasic + (payslip.specialAllowance ?? 0);
  const prorate = (amount, days) => Math.round(amount * units(days) / (daysInMonth * 100));
  // Round the total once and distribute the final paise so that every line reconciles.
  const gross = prorate(monthlyGross, payableDays);
  const basic = prorate(monthlyBasic, payableDays);
  const regular = prorate(monthlyGross, paid);
  const deducted = (payslip.employeePf ?? 0) + (payslip.professionalTax ?? 0);
  return {
    attendance, monthlyGross, unpaidAmount: monthlyGross - regular, arrearsAmount: gross - regular,
    basic, specialAllowance: gross - basic, gross, deducted, net: gross - deducted,
  };
}
