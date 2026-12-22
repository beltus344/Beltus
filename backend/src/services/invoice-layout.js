import { dateLabel, inWords, money } from './billing-values.js';
import { itemContent } from '../config/quote-content.mjs';
import { ink, muted, orange } from './billing-layout.js';

// The printed grid is 252 template units tall. Keep at least 25 units per row.
const maxRows = 10;
const common = (items, get, fallback) => {
  const value = get(items[0]);
  return items.every((item) => get(item) === value) ? value : fallback;
};

function invoiceRows(items) {
  if (items.length <= maxRows) return items;
  // Keep every charge in the totals without shrinking a long order to unreadable type.
  const extra = items.slice(maxRows - 1);
  const sum = (field) => extra.reduce((total, item) => total + Math.round(item[field] * 100), 0) / 100;
  return [...items.slice(0, maxRows - 1), {
    title: `Items ${maxRows}–${items.length} combined`,
    grouped: true, amount: sum('amount'), discount: sum('discount'), tax: sum('tax'), total: sum('total'),
    taxRate: common(extra, (item) => item.taxRate, null),
  }];
}

function drawRows(layout, items, reference) {
  const { text, rule, wrap, check } = layout;
  const rows = invoiceRows(items);
  let remainingFeatures = 0;
  const height = 252 / rows.length;
  const size = rows.length > 8 ? 15 : 16;
  rows.forEach((item, index) => {
    const top = 679 + index * height;
    if (index) rule(29, top, 1001);
    const y = top + Math.min(12, (height - size * (rows.length <= 5 ? 2.65 : 1.32)) / 2);
    const number = item.grouped ? '+' : index + 1;
    text(number, 33, y, 41, size, 'medium', ink, 'center');
    const titleSize = rows.length < 5 ? 18 : size;
    const inlineAdjustment = item.adjustmentPercent && rows.length > 5 ? ` (${item.adjustmentPercent}%)` : '';
    const titleLines = wrap(item.title, 307, titleSize, 'bold');
    const limit = rows.length <= 5 ? 2 : 1;
    titleLines.slice(0, limit).forEach((s, i) => {
      const shortened = i === limit - 1 && titleLines.length > limit;
      text((shortened ? s + '…' : s) + inlineAdjustment, 96, y + i * 22, 307, titleSize, 'bold');
    });
    const entries = [
      [422, 58, item.grouped ? '—' : item.quantity], [489, 99, item.grouped ? '—' : money(item.rate)],
      [598, 90, money(item.discount)], [698, 84, item.taxRate == null ? 'Mixed' : `${item.taxRate}%`],
      [791, 115, money(item.tax)], [916, 110, money(item.total)],
    ];
    entries.forEach(([x, w, value], i) => text(value, x, y, w, size, i === 5 ? 'bold' : 'medium',
      ink, i === 0 || i === 3 ? 'center' : 'right'));
    if (item.adjustmentPercent && rows.length < 6) {
      text(`Adj. ${item.adjustmentPercent}%`, 489, y + 21, 99, 13, 'medium', muted, 'right');
    }
    // Only show complete features. The quotation contains the full item-by-item scope.
    if (rows.length > 3) return;
    const { features } = itemContent(item);
    let cursor = y + Math.min(titleLines.length, limit) * 22 + 5;
    for (const [featureIndex, feature] of features.entries()) {
      const lines = wrap(feature, 282, 15);
      if (cursor + lines.length * 22 > top + height - 6) {
        if (rows.length === 1 && item.packageDetails?.features?.length) remainingFeatures = features.length - featureIndex;
        break;
      }
      check(95, cursor, 17);
      lines.forEach((line) => {
        text(line, 119, cursor, 283, 15);
        cursor += 22;
      });
    }
  });
  text(`Total items  ${items.length}`, 44, 950, 510, 20, 'bold');
  const last = rows.at(-1);
  if (last?.grouped) {
    text(`${last.title} before tax and discount   ${money(last.amount)}`, 44, 987, 510, 16, 'medium');
  }
  if (items.some((item) => item.adjustmentPercent)) {
    text('Line amounts include price adjustments.', 44, 1016, 510, 16, 'medium', muted);
  }
  const detail = remainingFeatures ? `${remainingFeatures} more package feature${remainingFeatures === 1 ? '' : 's'}` : 'Full item details';
  text(`${detail} in quotation ${reference}`, 44, 1062, 510, 16, 'medium', orange);
}

function bottomField({ wrap, text }, entries, x, reference) {
  // Never split a condition in the middle of a sentence or let it leave the box.
  if (!entries.length) return text('—', x, 1242, 460, 16);
  const lines = [];
  for (const [index, entry] of entries.entries()) {
    const next = wrap(entry, 460, 16);
    const limit = index === entries.length - 1 ? 7 : 6;
    if (lines.length + next.length > limit) {
      text(reference, x, 1242 + lines.length * 22, 460, 15, 'medium', orange);
      break;
    }
    lines.push(...next);
  }
  lines.forEach((line, i) => text(line, x, 1242 + i * 22, 460, 16));
}

export function drawInvoice(layout, record, items) {
  const { page, text, block, rect } = layout;
  const taxRate = record.pricesIncludeTax || record.taxTotal ? record.taxRate || 0 : 0;
  page();
  text(record.invoiceNumber, 532, 102, 229, 20, 'bold', orange);
  text(dateLabel(record.issuedAt || record.acceptedAt), 790, 102, 230, 19, 'medium');
  text(record.quoteNumber, 532, 170, 229, 19, 'bold');
  text(dateLabel(record.quotationDate || record.createdDate), 790, 170, 230, 19, 'medium');
  text('INR', 536, 217, 264, 15, 'bold', orange);
  text(record.clientCode || '', 800, 217, 212, 15, 'medium', muted, 'right');
  block(record.title, 536, 250, 478, 61, 23, 'bold');
  text([record.clientCompany, record.sentByName && 'Issued by ' + record.sentByName].filter(Boolean).join('   ·   '),
    536, 318, 475, 16, 'medium', muted);
  block(record.clientName, 221, 402, 286, 29, 18, 'medium');
  block(record.clientAddress || '—', 221, 432, 286, 92, 17);
  text(record.clientPhone || '—', 221, 528, 286, 18, 'medium');
  block(record.clientEmail, 221, 556, 286, 62, 17);
  const packageFields = [
    (item) => item.packageName || item.title, (item) => item.packageDetails?.category,
    (item) => item.packageDetails?.priceType, (item) => item.packageMinimumDuration,
    (item) => item.packageDelivery, (item) => item.packageSupport,
  ];
  packageFields.forEach((get, i) => {
    const value = common(items, get, i === 0 ? `${items.length} billed items` : 'See quotation');
    text(value || '—', 755, 403 + i * 26.5, 264, 17.5, 'medium');
  });

  // Cover the template's sample text only, preserving the original rules and headings.
  rect(33, 683, 41, 242, 'white');
  rect(84, 683, 328, 242, 'white');
  rect(34, 942, 532, 172, 'white');
  rect(586, 1029, 249, 30, 'white');
  rect(36, 1236, 479, 171, 'white');
  drawRows(layout, items, record.quoteNumber);
  text(`Tax (${taxRate}%)`, 598, 1030, 238, 20, 'medium');
  [record.subtotal, record.discountTotal, record.taxTotal, record.total].forEach((value, i) => {
    text(money(value), 863, i === 3 ? 1074 : 952 + i * 40, 156, i === 3 ? 21 : 18, i === 3 ? 'bold' : 'medium', ink, 'right');
  });
  block(inWords(record.total), 278, 1137, 735, 42, 17, 'medium');
  const notes = items.flatMap((item) => {
    const plan = item.packageDetails || {};
    return [item.packageNote, plan.reporting, plan.completionTime !== item.packageDelivery && plan.completionTime,
      itemContent(item).custom].filter(Boolean);
  });
  if (record.description) notes.push(record.description);
  const terms = record.terms || [...new Set(items.map((item) => item.packageDetails?.termsAndConditions).filter(Boolean))].join('\n');
  const conditions = terms.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    .map((s, i) => /^\d+[.)]\s/.test(s) ? s : `${i + 1}. ${s}`);
  bottomField(layout, conditions, 46, `Full terms in quotation ${record.quoteNumber}`);
  bottomField(layout, [...new Set(notes)], 549, `Full notes in quotation ${record.quoteNumber}`);
}
