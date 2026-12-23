import { builtInCategoryOptions, optionKey } from '../backend/src/config/package-categories.mjs';

const shortNames = {
  websites: 'Websites', ecommerce: 'E-commerce', marketing: 'Marketing', leads: 'Leads',
  school: 'School', software: 'Software', amc: 'AMC',
};

export function packagePriceAmount(price) {
  const label = String(price ?? '').trim();
  if (/^free$/i.test(label)) return 0;
  const amount = label.match(/(?:₹|\bINR|\bRs\.?)\s*(\d[\d,]*(?:\.\d+)?)/i)?.[1]
    ?? label.match(/^(?:(?:starting (?:price|at)|from)\s*:?\s*)?(\d[\d,]*(?:\.\d+)?)/i)?.[1];
  return amount === undefined ? null : Number(amount.replaceAll(',', ''));
}

const rupees = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

export function packagePriceLabel({ price, priceType }) {
  const [label, period] = price.trim().split(/\s*(\/\s*(?:month|year|quarter|week|day))$/i);
  const amount = label.match(/^(?:(starting price|starting at|from)\s*:?\s*)?(?:₹|INR|Rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)$/i);
  return {
    amount: amount ? (amount[1] ? 'From ' : '') + '₹' + rupees.format(amount[2].replaceAll(',', '')) : label,
    period: period || priceType,
  };
}

// Keep the stored category value for edits, and group equivalent custom spellings for browsing.
export function packageCatalogue(packages) {
  const groups = new Map(builtInCategoryOptions.map(([value, title]) => [value, {
    key: value, value, title, label: shortNames[value] || title, plans: [],
  }]));
  for (const plan of packages) {
    const key = optionKey(plan.category);
    if (!groups.has(key)) groups.set(key, { key, value: plan.category, title: plan.category, label: plan.category, plans: [] });
    groups.get(key).plans.push(plan);
  }
  const categories = [...groups.values()];
  const plans = categories.flatMap((group, groupIndex) => group.plans.map((plan, index) => ({
    plan, group, variant: index, tone: (groupIndex * 3 + index) % 6,
    amount: packagePriceAmount(plan.price),
    search: optionKey([group.title, group.label, plan.category, plan.name, plan.priceType, plan.price,
      plan.delivery, plan.minimumDuration, plan.completionTime, plan.support, plan.suitableFor, plan.note,
      plan.reporting, plan.badge, plan.termsAndConditions, ...(plan.features || []), ...(plan.benefits || [])].join(' ')),
  })));
  const billingTypes = [...new Set(packages.map(({ priceType }) => priceType).filter(Boolean))].sort();
  return { categories, plans, billingTypes };
}

export function filterPackages(plans, { category, billing, query = '', order = 'catalogue' }) {
  const search = optionKey(query);
  const results = plans.filter(({ group, plan, search: keywords }) =>
    (!category || category === group.key) && (!billing || plan.priceType === billing)
    && (!search || keywords.includes(search)));
  if (order === 'name') return results.sort((a, b) => a.plan.name.localeCompare(b.plan.name));
  if (order === 'catalogue') return results;
  return results.sort(({ amount: a }, { amount: b }) => {
    if (a === null || b === null) return Number(a === null) - Number(b === null);
    return order === 'ascending' ? a - b : b - a;
  });
}

export function packageLines(value) {
  return value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
}
