const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 });
export const money = (value) => currency.format(Number(value || 0));
const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
export const dateLabel = (value) => value ? date.format(new Date(value)) : '—';
const paise = (amount) => Math.round((Number(amount) || 0) * 100);

// Allocate the stored discount and tax proportionally. Cumulative rounding preserves each final paise.
function distribute(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  let weight = 0;
  let allocated = 0;
  return weights.map((value) => {
    weight += value;
    const target = sum ? Math.round(paise(total) * (weight / sum)) : 0;
    const part = target - allocated;
    allocated = target;
    return part;
  });
}

export function pricedItems(record) {
  const amounts = record.items.map((item) => paise(item.amount ?? item.quantity * item.rate));
  const discounts = distribute(record.discountTotal, amounts);
  const taxes = distribute(record.taxTotal, amounts.map((amount, index) => record.items[index].taxable === false ? 0 : amount));
  return record.items.map((item, index) => ({
    ...item, amount: amounts[index] / 100, discount: discounts[index] / 100, tax: taxes[index] / 100,
    total: (amounts[index] - discounts[index] + taxes[index]) / 100,
    taxRate: item.taxable !== false && (record.pricesIncludeTax || record.taxTotal) ? record.taxRate : 0,
  }));
}

const units = ['Zero','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven',
  'Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function words(number) {
  if (number < 20) return units[number];
  if (number < 100) return tens[Math.floor(number / 10)] + (number % 10 ? ' ' + units[number % 10] : '');
  const [factor, label] = [[10000000, 'Crore'], [100000, 'Lakh'], [1000, 'Thousand'], [100, 'Hundred']]
    .find(([size]) => number >= size);
  return words(Math.floor(number / factor)) + ' ' + label + (number % factor ? ' ' + words(number % factor) : '');
}

export function inWords(amount) {
  const value = paise(amount);
  const whole = Math.floor(value / 100);
  const fraction = value % 100;
  return `${words(whole)} ${whole === 1 ? 'Rupee' : 'Rupees'}` +
    (fraction ? ` and ${words(fraction)} ${fraction === 1 ? 'Paisa' : 'Paise'}` : '') + ' Only';
}
