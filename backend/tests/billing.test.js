import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDocumentNumber } from '../src/services/billing-number.service.js';
import { inWords, pricedItems } from '../src/services/billing-values.js';
import { itemContent } from '../src/config/quote-content.mjs';
import { generateQuotePdf } from '../src/services/quote-pdf.service.js';
import { drawInvoice } from '../src/services/invoice-layout.js';
import { drawQuotation } from '../src/services/quotation-layout.js';

test('document numbers put the serial before the Indian date, including at midnight and year-end', () => {
  assert.equal(formatDocumentNumber('QUO', 1000, new Date('2026-12-21T18:30:00Z')), 'QUO100022DEC26');
  assert.equal(formatDocumentNumber('INV', 1000, new Date('2026-09-02T18:29:59Z')), 'INV100002SEP26');
  assert.equal(formatDocumentNumber('INV', 1001, new Date('2026-12-31T18:30:00Z')), 'INV100101JAN27');
  assert.equal(formatDocumentNumber('QUO', 10000, new Date('2027-01-01')), 'QUO1000001JAN27');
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

test('two packages share one pricing page and retain their own detailed feature pages', async () => {
  const features = Array.from({ length: 39 }, (_, i) => `Design, development and support ${i}`);
  const item = { title: 'Dynamic Website', quantity: 1, rate: 1000, amount: 1000, packageName: 'Dynamic Website',
    description: features.join(', '), packageDetails: { features, priceType: 'One-time' } };
  assert.deepEqual(itemContent(item).features, features);
  assert.equal(itemContent(item).custom, '');
  const pdf = await generateQuotePdf({ title: 'Two services', quoteNumber: 'QUO100022DEC26', items: [item, item],
    subtotal: 2000, total: 2000, clientName: 'Test client', createdDate: '2026-12-22' });
  assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length, 3);
});

function quotationPages(record) {
  const pages = [];
  const append = (value, x, y) => {
    const page = pages.at(-1);
    assert.ok(y < 780 + page.extra, 'Text must stay above the footer');
    page.text.push(String(value));
  };
  drawQuotation({
    page(extra) { pages.push({ text: [], checks: [], extra }); },
    text: append, block: append, rect() {}, rule() {}, check(x, y) { pages.at(-1).checks.push({ x, y }); },
    wrap: (value) => String(value || '').split('\n').filter(Boolean),
  }, record, pricedItems(record));
  return pages;
}

test('the first page lists every amount and term once, then descriptions follow in item order', () => {
  const items = [
    { title: 'Design', quantity: 1, rate: 100, adjustmentPercent: 10, amount: 110,
      packageName: 'Design', packageDetails: { features: ['Custom layout', 'Mobile gallery'], termsAndConditions: 'Pay before launch.' },
      packageDelivery: '12 days', packageSupport: 'One year', packageNote: 'Includes deployment.' },
    { title: 'Training', quantity: 2, rate: 50, amount: 100, taxable: false, description: 'Live workshop\nSession recording' },
    { title: 'Hosting', quantity: 1, rate: 90, amount: 90, packageName: 'Hosting', packageMinimumDuration: 'Six months',
      packageDetails: { features: ['Daily backups'], benefits: ['Easy recovery'], termsAndConditions: 'Pay before launch.' } },
  ];
  const pages = quotationPages({ title: 'Launch', quoteNumber: 'QUO100023DEC26', items, subtotal: 300, discountTotal: 30,
    taxRate: 18, taxTotal: 32.40, total: 302.40, terms: 'Valid for ten days.', description: 'Scope of project' });
  assert.equal(pages.length, 4);
  const [summary, design, training, hosting] = pages.map((p) => p.text);
  assert.equal(pages[0].extra, 0);
  for (const entry of ['Design', 'Training', 'Hosting', 'Adjusted 10% · ₹110.00', '₹116.82', '₹90.00', '₹95.58',
    'Subtotal', '₹300.00', '₹30.00', 'Tax (18%)', '₹32.40', 'Quotation total', '₹302.40', 'Terms & conditions',
    'Valid for ten days.', 'Items 01, 03 · Pay before launch.']) assert.ok(summary.includes(entry), entry);
  assert.equal(summary.filter((line) => line.includes('Pay before launch.')).length, 1);
  assert.doesNotMatch(summary.join(' '), /Custom layout|Live workshop|Daily backups|Scope of project/);
  for (const page of pages) assert.doesNotMatch(page.text.join(' '), /Item \d+ of \d+|\d+ items/i);
  for (const entry of ['Custom layout', 'Mobile gallery', '12 days', 'One year', 'Includes deployment.',
    'Scope of project']) assert.ok(design.includes(entry), entry);
  assert.ok(training.includes('Live workshop') && training.includes('Session recording'));
  assert.ok(hosting.includes('Daily backups') && hosting.includes('Easy recovery') && hosting.includes('Six months'));
  assert.doesNotMatch([...design, ...training, ...hosting].join(' '), /Subtotal|Quotation total|Pay before launch|Valid for ten days/);
});

test('quotations hide client codes and counts, identify the sender and use checkmarks for list entries', () => {
  const record = {
    title: 'Demo', clientName: 'Demo Customer', clientCode: 'CLI24DEC26', clientCompany: '   ',
    clientPhone: '0123456789', clientEmail: 'test@example.invalid', quoteNumber: 'QUO100024DEC26',
    sentByName: 'Admin', sentByRole: 'Admin', createdByRole: 'Employee',
    terms: '1. Advance due\n2) Pay on delivery', subtotal: 100, total: 100,
    items: [{ title: 'Demo service', quantity: 1, rate: 100, packageNote: '• First point\n- Second point\n✓ Third point' }],
  };
  const [first, second] = quotationPages(record);
  assert.ok(first.text.includes('Beltus India Private Limited'));
  assert.ok(first.text.includes(record.clientPhone));
  assert.equal(first.text.includes('   '), false);
  assert.doesNotMatch([...first.text, ...second.text].join(' '), /CLI24DEC26|Item \d+ of|[•✓]|2\) Pay/);
  assert.equal(second.checks.length, 5);
  for (const line of ['First point', 'Second point', 'Third point', 'Advance due', 'Pay on delivery']) assert.ok(second.text.includes(line));
  const employee = quotationPages({ ...record, sentByName: 'Employee Example', sentByRole: 'Employee', clientCompany: 'Studio' });
  assert.ok(employee[0].text.includes('Employee Example') && employee[0].text.includes('Studio'));
  const multi = quotationPages({ ...record, items: [record.items[0], record.items[0]] });
  assert.equal(multi[0].checks.length, 2);
  assert.equal(multi[1].checks.length, 3);
  const long = quotationPages({ ...record, terms: Array.from({ length: 95 }, (_, i) => '- Term ' + i).join('\n') });
  assert.ok(long.length > 2);
  assert.equal(long.flatMap((p) => p.checks).length, 98);
  assert.doesNotMatch(long.flatMap((p) => p.text).join(' '), /CLI24DEC26|Item \d+ of/);
});

test('large quotes keep all pricing and long terms on the first page and only extend that page', () => {
  const terms = Array.from({ length: 150 }, (_, i) => 'Condition ' + (i + 1)).join('\n');
  const items = Array.from({ length: 100 }, (_, i) => ({
    title: 'Service ' + (i + 1), quantity: 1, rate: 10, description: 'Description for service ' + (i + 1),
    packageDetails: { termsAndConditions: terms },
  }));
  const [summary, ...details] = quotationPages({ title: 'Project', items, total: 1000, subtotal: 1000, terms });
  assert.ok(summary.extra > 0);
  assert.equal(details.length, 100);
  assert.equal(summary.text.filter((s) => s.startsWith('Condition ')).length, 150);
  items.forEach((item, i) => {
    assert.ok(summary.text.includes(item.title));
    assert.equal(details[i].extra, 0);
    assert.ok(details[i].text.includes(item.description));
  });
});

test('invoice review shows the invoice number and Indian issue date in the standard layout', () => {
  const record = {
    status: 'Draft', documentType: 'Invoice', quoteNumber: 'QUO100022DEC26', createdDate: '2026-12-22',
    invoiceNumber: 'INV100123DEC26', issuedAt: new Date('2026-12-22T18:30:00Z'),
    sentByName: 'Admin', items: [{ title: 'Hosting', quantity: 1, rate: 100 }], subtotal: 100, total: 100,
  };
  const text = [];
  drawInvoice({
    page() {}, rect() {}, rule() {}, block() {}, moveDown() {}, check() {},
    wrap: (value) => [value], text: (value) => text.push(String(value)),
  }, record, pricedItems(record));
  for (const label of [record.invoiceNumber, '23 Dec 2026', 'Issued by Admin', record.quoteNumber,
    '22 Dec 2026', 'Hosting', '₹100.00']) assert.ok(text.includes(label), label);
  assert.doesNotMatch(text.join(' '), /draft invoice|for review only|unassigned|not issued|prepared by|undefined/i);
});

test('compact customer details, phone below address and at most four actual description points per item', () => {
  const quoteNumber = 'QUO22DEC26-03';
  const descriptions = [
    { description: 'Design\nHosting\nSupport\nLaunch' },
    { description: '• Design • Hosting • Support • Launch' },
    { packageDetails: { features: ['Design', 'Hosting', 'Support', 'Launch', 'Maintenance'] } },
    { description: 'Hosting' },
    { description: '' },
  ];
  for (const count of [1, 2, 3, 6, 7, 10, 11, 100]) {
    const text = [];
    const checks = [];
    const boxes = [];
    const fields = new Map();
    const layout = {
      page() {}, moveDown() {}, rule() {},
      rect: (...args) => boxes.push(args),
      text(value) {
        if (/^Service \d+$/.test(value)) checks.push(0);
        text.push(String(value));
      },
      block(value, x, y, width, height) {
        fields.set(value, { x, y, width, height });
        text.push(value);
      },
      wrap: (value) => value.split('\n'),
      check: () => { checks[checks.length - 1]++; },
    };
    const items = Array.from({ length: count }, (_, i) => ({
      title: `Service ${i}`, quantity: 1, amount: 100, rate: 100, ...descriptions[i % descriptions.length],
    }));
    const record = { quoteNumber, items, total: 100 * count, clientName: 'Test client',
      clientPhone: '5550100', clientEmail: 'client@example.invalid', clientAddress: count === 2 ? 'Test Road\nKolkata' : 'Test Road' };
    drawInvoice(layout, record, pricedItems(record));
    assert.equal(checks.length, count);
    assert.deepEqual(checks, items.map((_, i) => [4, 4, 4, 1, 0][i % descriptions.length]));
    assert.ok(!text.includes('Maintenance'));
    const address = fields.get(record.clientAddress);
    const phone = fields.get(record.clientPhone);
    const email = fields.get(record.clientEmail);
    assert.equal(phone.x, address.x);
    assert.ok(phone.y >= address.y + address.height);
    assert.ok(email.y >= phone.y + phone.height);
    assert.deepEqual(text.slice(text.indexOf('Customer Details'), text.indexOf('Customer Details') + 9), [
      'Customer Details', 'Customer name', record.clientName, 'Billing address', record.clientAddress,
      'Phone', record.clientPhone, 'Email', record.clientEmail,
    ]);
    const customerBox = boxes.find(([x, y, w]) => x < 30 && y === 355 && w > 1000);
    assert.ok(customerBox && customerBox[3] <= (count === 2 ? 165 : 145));
    assert.ok(email.y + email.height <= customerBox[1] + customerBox[3]);
    assert.ok(boxes.some(([, y, width]) => y === customerBox[1] + customerBox[3] && width > 1000),
      'The items table should use the space saved by the shorter customer section');
    for (const value of ['Customer Details', record.clientName, record.clientAddress, record.clientPhone, record.clientEmail]) {
      assert.ok(text.includes(value));
    }
    assert.equal(text.filter((s) => s?.includes(quoteNumber)).length, 1);
    assert.doesNotMatch(text.join(' '), /package details|in quotation|see quotation|full item details/i);
    assert.deepEqual(text.slice(text.indexOf('Design'), text.indexOf('Design') + 4), ['Design', 'Hosting', 'Support', 'Launch']);
  }
});

test('multi-item invoices keep the single-item column boundaries and stack points under each title', () => {
  const item = { title: 'Service', quantity: 2, rate: 100, description: 'Design\nHosting\nSupport\nLaunch' };
  function render(count) {
    const record = { items: Array(count).fill(item), total: count * 200 };
    const columns = [];
    const rows = [];
    let bottom;
    drawInvoice({
      page(extra) { bottom = 931 + extra; },
      moveDown() {}, rule() {}, block() {},
      wrap: (value) => [value],
      rect(x, y, width, height) {
        if (width < 2 && y + height === bottom) columns.push(x);
      },
      text(value, x, y, width) {
        if (value === 'Service') rows.push({ y, cells: [], points: [] });
        const row = rows.at(-1);
        if (row && row.y === y) row.cells.push([x, width]);
        if (['Design', 'Hosting', 'Support', 'Launch'].includes(value)) {
          assert.ok(x > columns[0] && x + width < columns[1]);
          assert.equal(y, row.points.at(-1));
        }
      },
      check(x, y) {
        const row = rows.at(-1);
        assert.ok(x > columns[0] && x < columns[1]);
        assert.ok(y > (row.points.at(-1) ?? row.y));
        row.points.push(y);
      },
    }, record, pricedItems(record));
    assert.equal(columns.length, 7);
    assert.equal(rows.length, count);
    for (const [i, row] of rows.entries()) {
      assert.equal(row.cells.length, 7);
      assert.equal(row.points.length, 4);
      assert.ok(row.points.at(-1) < (rows[i + 1]?.y ?? bottom));
    }
    return { columns, rows };
  }
  const single = render(1);
  for (const count of [2, 3, 4, 7, 100]) {
    const { columns, rows } = render(count);
    assert.deepEqual(columns, single.columns);
    for (const row of rows) assert.deepEqual(row.cells, single.rows[0].cells);
  }
});

test('invoice checklists keep only the first four points from saved, custom and legacy descriptions', () => {
  const features = Array.from({ length: 39 }, (_, i) => `Design, test and publish page ${i + 1}`);
  const addition = 'Review the complete website with the client and prepare handover documents';
  features[1] = addition;
  const manual = ['Analytics', 'Search', 'Reporting', 'Training', 'Follow-up', 'Support'];
  const service = { quantity: 1, rate: 100, amount: 100 };
  const items = [
    { ...service, title: 'Website', packageDetails: { features }, description: features.join('\n') },
    { ...service, title: 'Consulting', description: manual.join(' • ') },
    { ...service, title: 'Legacy', packageId: 'saved', description: manual.join(', ') },
  ];
  for (const count of [1, 2, 3]) {
    const record = { items: items.slice(0, count), total: 100 * count };
    const printed = [];
    let pageCount = 0;
    let bottom;
    let reading = false;
    drawInvoice({
      page(extra) { pageCount++; bottom = 931 + extra; },
      rect() {}, block() {}, rule() {}, moveDown() {},
      wrap(value) { return value === addition ? [value.slice(0, 36), value.slice(36)] : [value]; },
      check(x, y) {
        assert.ok(x > 79 && x < 418 && y >= 524 && y < bottom);
        printed.push('');
        reading = true;
      },
      text(value, x, y, width, size) {
        if (x === 33 || String(value).startsWith('Total items')) reading = false;
        if (!reading) return;
        assert.ok(x > 79 && x + width <= 418 && y + size <= bottom);
        printed[printed.length - 1] += value;
      },
    }, record, pricedItems(record));
    assert.equal(pageCount, 1);
    assert.deepEqual(printed, [...features.slice(0, 4), ...Array(count - 1).fill(manual.slice(0, 4)).flat()]);
  }
});

test('invoices stay on one page for long packages, notes, terms and large orders', async () => {
  const features = Array.from({ length: 39 }, (_, i) => `Feature ${i + 1} with detailed package information`);
  const item = {
    title: 'Dynamic Website', rate: 1000, quantity: 1, amount: 1000, packageDetails: { features },
    description: features.join('\n'), packageNote: 'Long note. '.repeat(45),
  };
  for (const count of [1, 2, 10, 11, 100]) {
    const pdf = await generateQuotePdf({
      documentType: 'Invoice', invoiceNumber: 'INV100022DEC26', quoteNumber: 'QUO100122DEC26',
      title: 'Website project', issuedAt: '2026-12-22', clientName: 'Test client',
      terms: 'Payment condition.\n'.repeat(250), description: 'Project notes. '.repeat(650),
      items: Array.from({ length: count }, (_, i) => ({ ...item, title: `Service ${i + 1}` })),
      subtotal: count * 1000, taxRate: 18, taxTotal: count * 180, total: count * 1180,
    });
    assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length, 1, `${count} items`);
  }
});
