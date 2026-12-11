import { z } from 'zod';

export const money = z.number().int().min(0).max(100_000_000_000);
export const currency = z.string().regex(/^[A-Z]{3}$/).refine((code) => Intl.supportedValuesOf('currency').includes(code), 'Select a supported currency.');
export const date = z.iso.date();
export const period = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const objectId = z.string().regex(/^[a-f0-9]{24}$/);
export const line = z.object({ label: z.string().trim().min(1).max(80), amount: money });
export const salaryStructure = z.object({
  basic: money,
  allowances: z.array(line).max(20),
  deductions: z.array(line).max(20),
  currency,
  method: z.string().trim().min(1).max(80),
});
export const statuses = ['Draft', 'Pending Approval', 'Approved', 'Pending Payment', 'Paid', 'Failed', 'Reversed'];

export function calculatePayroll(structure, entries = []) {
  const total = (items) => items.reduce((sum, item) => sum + item.amount, 0);
  const components = (kind) => entries.filter((entry) => entry.kind === kind)
    .map((entry) => ({ label: entry.type, amount: entry.amount, ...(entry._id && { entryId: String(entry._id) }) }));
  const bonuses = components('bonus');
  const deductions = [...structure.deductions, ...components('deduction')];
  const reimbursements = components('reimbursement');
  const gross = structure.basic + total(structure.allowances) + total(bonuses);
  const totalDeductions = total(deductions);
  const net = gross - totalDeductions;
  return {
    ...structure, bonuses, deductions, reimbursements, gross, totalDeductions, net,
    totalBonuses: total(bonuses), totalReimbursements: total(reimbursements),
    payable: net + total(reimbursements), calculationVersion: 1,
  };
}

export function formatPayrollMoney(amount, code) {
  const formatter = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'code' });
  return formatter.format(amount / 10 ** formatter.resolvedOptions().maximumFractionDigits);
}

export const pageInput = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
