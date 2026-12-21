export const builtInCategoryOptions = [
  ['websites', 'Website development'], ['ecommerce', 'E-Commerce'], ['seo', 'SEO'], ['marketing', 'Digital marketing'],
  ['leads', 'Lead generation'], ['school', 'School software'], ['software', 'Custom software'], ['amc', 'AMC & support'],
];

export const optionKey = (value) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
