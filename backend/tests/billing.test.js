import test from 'node:test';
import assert from 'node:assert/strict';
import { documentPrefix } from '../src/services/billing-number.service.js';
import { inWords, pricedItems } from '../src/services/billing-values.js';
import { itemContent } from '../src/config/quote-content.mjs';
import { generateQuotePdf } from '../src/services/quote-pdf.service.js';

test('document dates use the Indian day and three-letter months', () => {
  assert.equal(documentPrefix('QUO', new Date('2026-12-21T18:30:00Z')), 'QUO22DEC26');
  assert.equal(documentPrefix('INV', new Date('2026-09-02T18:29:59Z')), 'INV02SEP26');
});

test('item shares reconcile to the invoice with mixed taxes and fractional discounts', () => {
  const rows = pricedItems({ items: [{ amount: 1 }, { amount: 1, taxable: false }, { amount: 1 }],
    discountTotal: 1, taxTotal: .24, taxRate: 18, pricesIncludeTax: true });
  assert.deepEqual(rows.map((row) => row.discount), [.33, .34, .33]);
  assert.deepEqual(rows.map((row) => row.tax), [.12, 0, .12]);
  assert.equal(Math.round(rows.reduce((sum, row) => sum + row.total, 0) * 100), 224);
  assert.equal(inWords(12345678.45), 'One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Rupees and Forty Five Paise Only');
  assert.equal(inWords(0), 'Zero Rupees Only');
});

test('a pricing and description pair for each package preserves the original feature list', async () => {
  const features = Array.from({ length: 39 }, (_, i) => `Design, development and support ${i}`);
  const item = { title: 'Dynamic Website', quantity: 1, rate: 1000, amount: 1000, packageName: 'Dynamic Website',
    description: features.join(', '), packageDetails: { features, priceType: 'One-time' } };
  assert.deepEqual(itemContent(item).features, features);
  assert.equal(itemContent(item).custom, '');
  const pdf = await generateQuotePdf({ title: 'Two services', quoteNumber: 'QUO22DEC26', items: [item, item],
    subtotal: 2000, total: 2000, clientName: 'Test client', createdDate: '2026-12-22' });
  assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length, 4);
});

test('invoices stay on one page for long packages, notes, terms and large orders', async () => {
  const features = Array.from({ length: 39 }, (_, i) => `Feature ${i + 1} with detailed package information`);
  const item = {
    title: 'Dynamic Website', rate: 1000, quantity: 1, amount: 1000, packageDetails: { features },
    description: features.join('\n'), packageNote: 'Long note. '.repeat(45),
  };
  for (const count of [1, 2, 10, 11, 100]) {
    const pdf = await generateQuotePdf({
      documentType: 'Invoice', invoiceNumber: 'INV22DEC26', quoteNumber: 'QUO22DEC26',
      title: 'Website project', issuedAt: '2026-12-22', clientName: 'Test client',
      terms: 'Payment condition.\n'.repeat(250), description: 'Project notes. '.repeat(650),
      items: Array.from({ length: count }, (_, i) => ({ ...item, title: `Service ${i + 1}` })),
      subtotal: count * 1000, taxRate: 18, taxTotal: count * 180, total: count * 1180,
    });
    assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length, 1, `${count} items`);
  }
});
