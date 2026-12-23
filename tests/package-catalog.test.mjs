import assert from 'node:assert/strict';
import test from 'node:test';
import { filterPackages, packageCatalogue, packageLines, packagePriceAmount, packagePriceLabel } from '../lib/package-catalog.mjs';
import { MAX_FEATURE_LENGTH, MAX_PACKAGE_FEATURES, MAX_ITEM_DESCRIPTION } from '../backend/src/config/quote-limits.mjs';

const catalogue = packageCatalogue([
  { category: 'websites', name: 'Studio', price: '₹29,999', priceType: 'One-time', features: ['Site analytics'] },
  { category: 'websites', name: 'Proposal', price: 'On request', priceType: 'Custom project' },
  { category: 'seo', name: 'Local', price: '₹7,999/month', priceType: 'Monthly', benefits: ['More leads'] },
  { category: 'Cloud Design', name: 'Hosting', price: 'INR 12,000', priceType: 'Annual', support: '24 hour response' },
  { category: 'cloud   DESIGN', name: 'Audit', price: 'Free', priceType: 'One-time' },
]);
const names = (filters) => filterPackages(catalogue.plans, filters).map(({ plan }) => plan.name);

test('price sorting spans the entire catalogue, with unpriced services last in both directions', () => {
  assert.deepEqual(names({ order: 'ascending' }), ['Audit', 'Local', 'Hosting', 'Studio', 'Proposal']);
  assert.deepEqual(names({ order: 'descending' }), ['Studio', 'Hosting', 'Local', 'Audit', 'Proposal']);
  assert.deepEqual(names({ order: 'name' }), ['Audit', 'Hosting', 'Local', 'Proposal', 'Studio']);
  assert.deepEqual(names({}), ['Studio', 'Proposal', 'Local', 'Hosting', 'Audit']);
});

test('category and billing filters combine with searches across package details', () => {
  assert.deepEqual(names({ category: 'websites', query: '  site   ANALYTICS ' }), ['Studio']);
  assert.deepEqual(names({ billing: 'Monthly', query: 'more leads' }), ['Local']);
  assert.deepEqual(names({ category: 'websites', billing: 'Monthly' }), []);
  assert.deepEqual(names({ category: 'cloud design', query: '24 hour' }), ['Hosting']);
  assert.deepEqual(names({ category: 'cloud design' }), ['Hosting', 'Audit']);
  assert.equal(catalogue.categories.filter(({ plans }) => plans.length).length, 3);
  assert.equal(catalogue.plans.at(-1).plan.category, 'cloud   DESIGN');
});

test('price cards retain billing periods and quote amounts use Indian number formatting correctly', () => {
  for (const [price, amount, period, rate] of [
    ['₹25,000 /month', '₹25,000', '/month', 25000],
    ['Starting Price: ₹1,99,999', 'From ₹1,99,999', 'Custom project', 199999],
    ['INR12000.50/year', '₹12,000.5', '/year', 12000.5],
    ['29900', '₹29,900', 'Custom project', 29900],
    ['Free', 'Free', 'Custom project', 0],
    ['On request', 'On request', 'Custom project', null],
  ]) {
    assert.deepEqual(packagePriceLabel({ price, priceType: 'Custom project' }), { amount, period });
    assert.equal(packagePriceAmount(price), rate);
  }
  assert.equal(packagePriceAmount('₹35,000 for 3 months'), 35000);
});

test('a full package feature list survives editing and fits the quote description', () => {
  const features = Array.from({ length: MAX_PACKAGE_FEATURES }, (_, index) => String(index).padEnd(MAX_FEATURE_LENGTH, 'x'));
  const lines = packageLines('  \r\n ' + features.join(' \r\n\n ') + ' \n');
  assert.deepEqual(lines, features);
  assert.ok(lines.join('\n').length <= MAX_ITEM_DESCRIPTION);
});
