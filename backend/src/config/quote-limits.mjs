export const MAX_PACKAGE_FEATURES = 40;
export const MAX_FEATURE_LENGTH = 160;
export const FEATURE_SEPARATOR = ', ';

// A quote or invoice must fit every feature of a valid package, including separators.
export const MAX_ITEM_DESCRIPTION = MAX_PACKAGE_FEATURES * MAX_FEATURE_LENGTH
  + (MAX_PACKAGE_FEATURES - 1) * FEATURE_SEPARATOR.length;

// Use the same rounded line amounts for the form, saved document and its PDF.
export function calculateTotals(input) {
  const items = input.items.map((item) => {
    const gross = item.quantity * item.rate * (1 + Number(item.adjustmentPercent || 0) / 100);
    return { ...item, amount: Math.max(0, Math.round(gross * 100)) / 100 };
  });
  const subtotal = items.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
  const taxable = items.reduce((sum, item) => sum + (item.taxable ? Math.round(item.amount * 100) : 0), 0);
  const value = Number(input.discountValue) || 0;
  const discount = Math.min(subtotal, Math.round(input.discountType === 'percent'
    ? subtotal * Math.min(value, 100) / 100 : input.discountType === 'fixed' ? value * 100 : 0));
  const tax = input.pricesIncludeTax && taxable
    ? Math.round(taxable * (subtotal - discount) / subtotal * input.taxRate / 100) : 0;
  return { items, subtotal: subtotal / 100, discountTotal: discount / 100, taxTotal: tax / 100, total: (subtotal - discount + tax) / 100 };
}
