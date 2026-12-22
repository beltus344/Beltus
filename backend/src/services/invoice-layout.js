import { dateLabel, inWords, money } from './billing-values.js';
import { itemContent } from '../config/quote-content.mjs';
import { ink, muted, orange } from './billing-layout.js';

const tableBottom = 931;
const itemX = 95;
const itemWidth = 310;
const pointIndent = 20;
const amounts = [[422, 58], [489, 99], [598, 90], [698, 84], [791, 115], [916, 110]];

function descriptionPoints(item) {
  const { features, custom } = itemContent(item);
  // Preserve commas within catalogue features and respect edits to the item description.
  let points = features;
  if (custom || !item.packageDetails?.features?.length) {
    points = (custom || item.description || '').split(/[\r\n•✓✔]+/u);
    if (item.packageId && points.length === 1 && !custom) points = points[0].split(', ');
  }
  return points.map((point) => point.replace(/^\s*(?:[•✓✔]|[-*]\s+)\s*/u, '').trim())
    .filter(Boolean).slice(0, 4);
}

function customerDetails({ rect, text, block, rule }, record, addressHeight, tableHeader) {
  // Keep the phone and email directly below the full-width billing address.
  rect(28.5, 355, 1002.5, tableHeader - 355, 'white');
  rect(39, 362, 981, 26, '#FFE7C9');
  text('Customer Details', 47, 362, 945, 18, 'bold', '#D63D0A');
  const fields = [
    ['Customer name', record.clientName, 392, 21],
    ['Billing address', record.clientAddress, 418, addressHeight],
    ['Phone', record.clientPhone, 424 + addressHeight, 21],
    ['Email', record.clientEmail, 450 + addressHeight, 21],
  ];
  fields.forEach(([label, value, y, height], i) => {
    if (i) rule(46, y - 3, 968);
    text(label, 46, y, 157, 15, 'bold');
    block(value || '—', 205, y, 809, height, 15, i === 0 ? 'medium' : 'regular');
  });
}

function drawPrices({ text }, item, y, size) {
  const values = [item.quantity, money(item.rate), money(item.discount), `${item.taxRate || 0}%`, money(item.tax), money(item.total)];
  amounts.forEach(([x, w], i) => {
    text(values[i], x, y, w, size, i === 5 ? 'bold' : 'medium', ink, i === 0 || i === 3 ? 'center' : 'right');
  });
}

// Tighten the spacing on larger orders while keeping the same eight columns.
function planRows({ wrap }, items, tableTop) {
  const compact = items.length >= 4;
  const size = compact ? 13.5 : 15;
  const leading = compact ? 17 : 20;
  const padding = compact ? 2 : items.length === 3 ? 4 : 10;
  const rows = items.map((item) => {
    const adjustment = item.adjustmentPercent ? ` (adj. ${item.adjustmentPercent}%)` : '';
    const title = wrap(item.title + adjustment, itemWidth, size + 1, 'bold');
    const points = descriptionPoints(item).map((value) => wrap(value, itemWidth - pointIndent, size));
    const header = title.length * (leading + 1) + padding * 2;
    const height = header + points.reduce((sum, point) => sum + point.length * leading + padding, 0);
    return { item, title, points, header, height };
  });
  const required = rows.reduce((sum, row) => sum + row.height, 0);
  const space = tableBottom - tableTop;
  return { rows, size, leading, padding, extra: Math.max(0, required - space),
    slack: Math.max(0, space - required) / rows.length };
}

function drawRows(layout, table, tableHeader, tableTop) {
  const { text, rule, rect, check } = layout;
  const { rows, size, leading, padding, slack, extra } = table;
  for (const x of [79, 418, 484, 593, 694, 786, 912]) {
    rect(x, tableHeader, 1.5, tableBottom + extra - tableHeader, ink);
  }
  let top = tableTop;
  rows.forEach(({ item, title, points, header, height }, index) => {
    if (index) rule(29, top, 1001, '#BFC5CB');
    const y = top + padding;
    text(index + 1, 33, y, 41, size, 'medium', ink, 'center');
    title.forEach((part, i) => text(part, itemX, y + i * (leading + 1), itemWidth, size + 1, 'bold'));
    drawPrices(layout, item, y, size);

    const gap = padding + Math.min(5, slack / Math.max(1, points.length));
    let cursor = top + header;
    for (const point of points) {
      check(itemX, cursor, size + 2);
      point.forEach((part, i) => text(part, itemX + pointIndent, cursor + i * leading, itemWidth - pointIndent, size));
      cursor += point.length * leading + gap;
    }
    top += height + slack;
  });
  if (extra) layout.moveDown(extra);
}

// Start the item table directly below the customer block on every invoice.
function drawTableHeader({ text, rect, rule }, tableHeader, tableTop, extraHeight) {
  const height = tableBottom + extraHeight - tableHeader;
  rect(26, tableHeader, 1008, height, 'white');
  rect(26, tableHeader, 2.5, height, ink);
  rect(1031, tableHeader, 2.5, height, ink);
  rect(29, tableHeader + 1, 1002, 35, '#FFE7C9');
  rule(28, tableHeader, 1004, ink);
  rule(28, tableTop, 1004, ink);
  const y = tableHeader + 8;
  text('#', 33, y, 41, 16, 'bold', ink, 'center');
  text('Item / Description', 92, y, 311, 16, 'bold');
  ['Qty', 'Unit Price', 'Discount', 'Tax Rate', 'Tax Amount', 'Amount'].forEach((label, i) => {
    const [x, w] = amounts[i];
    text(label, x, y, w, 15, 'bold', ink, i === 0 || i === 3 ? 'center' : 'right');
  });
}

function bottomField({ wrap, text }, entries, x) {
  if (!entries.length) return text('—', x, 1242, 460, 16);
  // Use smaller type for long notes and mark any cut-off text in the box itself.
  for (const [size, leading, limit] of [[16, 22, 7], [14, 18, 9]]) {
    const lines = [];
    for (const entry of entries) {
      lines.push(...wrap(entry, 460, size));
      if (lines.length > limit) break;
    }
    if (size === 16 && lines.length > limit) continue;
    lines.slice(0, limit).forEach((line, i) => {
      const shortened = i === limit - 1 && lines.length > limit;
      text(shortened ? line + '…' : line, x, 1242 + i * leading, 460, size);
    });
    return;
  }
}

export function drawInvoice(layout, record, items) {
  const { page, text, block, rect } = layout;
  const taxRate = record.pricesIncludeTax || record.taxTotal ? record.taxRate || 0 : 0;
  const addressLines = layout.wrap(record.clientAddress || '—', 809, 15);
  const addressHeight = Math.min(3, Math.max(1, addressLines.length)) * 20;
  const tableHeader = 476 + addressHeight;
  const tableTop = tableHeader + 37;
  const table = planRows(layout, items, tableTop);
  page(table.extra);
  if (record.invoicePreview) {
    // Cover the template's original-recipient label as well as its invoice title.
    rect(29, 28, 1001, 38, '#FFF1E6');
    text('DRAFT INVOICE', 310, 28, 436, 27, 'bold', orange, 'center');
    text('FOR REVIEW ONLY', 764, 36, 248, 16, 'bold', muted, 'right');
    text('Unassigned', 532, 102, 229, 19, 'medium', muted);
    text('Not issued', 790, 102, 230, 19, 'medium', muted);
  } else {
    text(record.invoiceNumber, 532, 102, 229, 20, 'bold', orange);
    text(dateLabel(record.issuedAt || record.acceptedAt), 790, 102, 230, 19, 'medium');
  }
  text(record.quoteNumber, 532, 170, 229, 19, 'bold');
  text(dateLabel(record.quotationDate || record.createdDate), 790, 170, 230, 19, 'medium');
  text('INR', 536, 217, 264, 15, 'bold', orange);
  text(record.clientCode || '', 800, 217, 212, 15, 'medium', muted, 'right');
  block(record.title, 536, 250, 478, 61, 23, 'bold');
  const byline = record.invoicePreview ? record.createdByName && 'Prepared by ' + record.createdByName
    : record.sentByName && 'Issued by ' + record.sentByName;
  text([record.clientCompany, byline].filter(Boolean).join('   ·   '),
    536, 318, 475, 16, 'medium', muted);
  customerDetails(layout, record, addressHeight, tableHeader);
  drawTableHeader(layout, tableHeader, tableTop, table.extra);
  drawRows(layout, table, tableHeader, tableTop);

  rect(34, 942, 532, 172, 'white');
  rect(586, 1029, 249, 30, 'white');
  rect(36, 1236, 479, 171, 'white');
  text(`Total items  ${items.length}`, 44, 950, 510, 20, 'bold');
  if (items.some((item) => item.adjustmentPercent)) {
    text('Line amounts include price adjustments.', 44, 987, 510, 16, 'medium', muted);
  }
  text(`Tax (${taxRate}%)`, 598, 1030, 238, 20, 'medium');
  [record.subtotal, record.discountTotal, record.taxTotal, record.total].forEach((value, i) => {
    text(money(value), 863, i === 3 ? 1074 : 952 + i * 40, 156, i === 3 ? 21 : 18, i === 3 ? 'bold' : 'medium', ink, 'right');
  });
  block(inWords(record.total), 278, 1137, 735, 42, 17, 'medium');
  const notes = items.flatMap((item) => {
    const plan = item.packageDetails || {};
    return [item.packageNote, plan.reporting, plan.completionTime !== item.packageDelivery && plan.completionTime].filter(Boolean);
  });
  if (record.description) notes.push(record.description);
  const terms = record.terms || [...new Set(items.map((item) => item.packageDetails?.termsAndConditions).filter(Boolean))].join('\n');
  const conditions = terms.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
    .map((s, i) => /^\d+[.)]\s/.test(s) ? s : `${i + 1}. ${s}`);
  bottomField(layout, conditions, 46);
  bottomField(layout, [...new Set(notes)], 549);
}
