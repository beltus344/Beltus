export const builtInCategoryOptions = [
  ['websites', 'Website development'], ['ecommerce', 'E-Commerce'], ['seo', 'SEO'], ['marketing', 'Digital marketing'],
  ['leads', 'Lead generation'], ['school', 'School software'], ['software', 'Custom software'], ['amc', 'AMC & support'],
];

export const optionKey = (value) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export const defaultTermsByCategory = {
  websites: '50% Advance + 50% Before Delivery',
  ecommerce: '50% Advance + 50% Before Delivery',
  seo: 'Monthly Advance Payment',
  marketing: 'Monthly Advance Payment',
  leads: 'Monthly Advance Payment',
  school: '40% Advance + 40% Midway + 20% Final',
  software: '40% Advance + 40% Midway + 20% Final',
  amc: 'Annual Advance Payment',
};
