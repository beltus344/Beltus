import { dateLabel, inWords, money } from './billing-values.js';
import { itemContent } from '../config/quote-content.mjs';
import { ink, muted, orange } from './billing-layout.js';

const left = 36;
const content = 523;
const bottom = 768;
const pad = (n) => String(n).padStart(2, '0');

// Measure list indentation before pagination. Wrapped lines align with the text of the first line.
function sectionLines(wrap, value, size, prefix = '', allowPoints = true) {
  const marker = /^(?:[•●▪◦‣✓✔☑✅]\uFE0F?\s*|[-*–—]\s+|\(?\d{1,3}[.)]\s+)/u;
  const rows = (allowPoints ? value.replace(/[ \t]+(?=[•●▪◦‣✓✔☑✅])/gu, '\n') : value)
    .split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const explicit = rows.some((line) => marker.test(line));
  const list = allowPoints && (explicit || rows.length > 1);
  const lines = [];
  if (prefix && list) {
    for (const line of wrap(prefix, content, size)) lines.push({ line, indent: 0 });
  }
  for (const row of rows) {
    const point = list && (!explicit || marker.test(row));
    const indent = point ? 15 : 0;
    const body = point ? row.replace(marker, '') : row;
    const value = !list && prefix ? prefix + ' · ' + body : body;
    wrap(value, content - indent, size).forEach((line, i) => lines.push({ line, indent, tick: point && i === 0 }));
  }
  return lines;
}

function sectionLine({ check, text }, { line, indent, tick }, y, size) {
  if (tick) check(left, y, 11);
  text(line, left + indent, y, content - indent, size);
}

function preparedBy(record) {
  const role = record.sentByRole || record.createdByRole;
  const name = record.sentByName || record.createdByName;
  return role === 'Admin' || (!role && (!name || /^(super )?admin$/i.test(name)))
    ? 'Beltus India Private Limited' : name || 'Beltus';
}

// Collect shared terms once and keep each distinct package condition tied to its rows.
function summaryTerms(record, items) {
  const general = record.terms?.trim();
  const groups = new Map();
  items.forEach((item, i) => {
    const value = item.packageDetails?.termsAndConditions?.trim();
    if (!value) return;
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(pad(i + 1));
  });
  // The form can copy the last selected package's terms into the quote.
  const sections = general && !groups.has(general) ? [{ value: general }] : [];
  for (const [value, numbers] of groups) {
    const prefix = numbers.length === items.length || (groups.size === 1 && value === general) ? ''
      : `${numbers.length === 1 ? 'Item' : 'Items'} ${numbers.join(', ')}`;
    sections.push({ prefix, value });
  }
  return sections.length ? sections : [{ value: '—' }];
}

const priceColumns = [
  ['Qty', 232, 30], ['Unit price', 271, 65], ['Discount', 345, 57],
  ['Tax', 411, 57], ['Item total', 477, 71],
];

function planSummary({ wrap }, record, items) {
  const title = wrap(record.title, content, 15, 'bold');
  const tableTop = 330 + title.length * 20;
  const terms = summaryTerms(record, items).flatMap(({ value, prefix }) => sectionLines(wrap, value, 9, prefix));
  const rowsTop = tableTop + 28;
  const available = 737 - rowsTop - 160 - terms.length * 13;
  const rows = items.map((item) => {
    const name = wrap(item.title, 156, 10, 'bold');
    // Price types also appear on each detail page. Always keep adjustments in the table.
    const note = item.adjustmentPercent ? `Adjusted ${item.adjustmentPercent}% · ${money(item.amount)}`
      : available >= 32 * items.length && item.packageDetails?.priceType;
    const values = [item.quantity, money(item.rate), money(item.discount), money(item.tax), money(item.total)];
    return { name, note, values, height: name.length * 13 + (note ? 12 : 0) };
  });
  // Measure wrapped titles and terms before adding the page. Keep normal orders on A4.
  const space = available - rows.reduce((sum, row) => sum + row.height, 0);
  const padding = Math.max(3.5, Math.min(12, space / (2 * rows.length)));
  const extra = Math.max(0, Math.ceil(2 * rows.length * padding - space));
  return { title, tableTop, rowsTop, rows, padding, terms, extra };
}

function drawSummary(layout, record, summary) {
  const { text, rect, rule, block } = layout;
  const { title, tableTop, rowsTop, rows, padding, terms, extra } = summary;
  title.forEach((line, i) => text(line, left, 320 + i * 20, content, 15, 'bold'));
  rect(left, tableTop, content, 28, ink, 5);
  text('#', 46, tableTop + 8, 19, 9, 'medium', '#FFFFFF');
  text('Service / item', 68, tableTop + 8, 156, 9, 'medium', '#FFFFFF');
  for (const [label, x, w] of priceColumns) text(label, x, tableTop + 8, w, 9, 'medium', '#FFFFFF', 'right');
  let y = rowsTop;
  rows.forEach(({ name, note, values, height }, index) => {
    const top = y + padding;
    text(pad(index + 1), 46, top, 19, 9, 'bold', orange);
    name.forEach((line, i) => text(line, 68, top + i * 13, 156, 10, 'bold'));
    if (note) text(note, 68, top + name.length * 13, 156, 8.5, 'regular', muted);
    priceColumns.forEach(([, x, w], i) => {
      text(values[i], x, top, w, 9.5, i === values.length - 1 ? 'bold' : 'medium', ink, 'right');
    });
    y += height + 2 * padding;
    rule(left, y, content);
  });

  text('AMOUNT IN WORDS', left, y + 13, 270, 8, 'bold', muted);
  block(inWords(record.total), left, y + 28, 270, 40, 10, 'medium');
  const taxRate = record.pricesIncludeTax || record.taxTotal ? record.taxRate || 0 : 0;
  const totals = [['Subtotal', record.subtotal], ['Discount', record.discountTotal], [`Tax (${taxRate}%)`, record.taxTotal]];
  totals.forEach(([label, amount], i) => {
    text(label, 330, y + 12 + i * 18, 90, 9.5, 'regular', muted);
    text(money(amount), 420, y + 12 + i * 18, 125, 10, 'medium', ink, 'right');
  });
  rect(left, y + 74, content, 46, '#FFF1E6', 7);
  text('Quotation total', 50, y + 88, 200, 13, 'bold', '#84340B');
  text(money(record.total), 259, y + 83, 286, 20, 'bold', orange, 'right');
  rect(left, y + 139, 3, 13, '#F47832');
  text('Terms & conditions', left + 10, y + 137, content - 10, 11, 'bold');
  terms.forEach((line, i) => sectionLine(layout, line, y + 160 + i * 13, 9));
  text('Item descriptions start on page 2.', left, 751 + extra, content, 9, 'medium', orange);
}

export function drawQuotation(layout, record, items) {
  const { page, text, block, rect, rule, wrap, check } = layout;
  const summary = items.length > 1 ? planSummary(layout, record, items) : null;
  const label = (value, x, y, w) => text(value.toUpperCase(), x, y, w, 8, 'bold', muted);
  function heading(section, extra = 0) {
    page(extra);
    text(section, left, 135, 320, 24, 'bold');
    text(record.quoteNumber, 365, 142, 194, 14, 'bold', orange, 'right');
    rule(left, 179, content);
  }

  heading('Quotation', summary?.extra);
  label('Prepared for', left, 199, 252);
  block(record.clientName, left, 214, 285, 36, 14, 'bold');
  const company = record.clientCompany?.trim();
  if (company) text(company, left, 250, 286, 10, 'medium', muted);
  text(record.clientEmail, left, company ? 268 : 250, 286, 10, 'regular', muted);
  if (record.clientPhone) text(record.clientPhone, left, company ? 286 : 268, 286, 9.5, 'regular', muted);

  rect(339, 196, 220, 110, '#F6F7F9', 8);
  [['Created', dateLabel(record.createdDate)], ['Valid until', dateLabel(record.validUntil)],
    ['Prepared by', preparedBy(record)]].forEach(([name, value], i) => {
    const y = 211 + i * 31;
    text(name, 352, y, 58, 9, 'regular', muted);
    text(value, 414, y, 131, 9.5, 'medium', ink, 'right');
    if (i < 2) rule(352, y + 21, 193);
  });

  if (summary) {
    drawSummary(layout, record, summary);
  } else {
    const [item] = items;
    const plan = item.packageDetails || {};
    block(record.title, left, 329, content, 45, 16, 'bold');
    rect(left, 385, content, 30, ink, 5);
    const columns = [[50, 221], [279, 46], [335, 94], [437, 107]];
    ['Service / item', 'Qty', 'Unit price', 'Amount'].forEach((name, i) => {
      const [x, w] = columns[i];
      text(name, x, 394, w, 9, 'medium', '#FFFFFF', i ? 'right' : 'left');
    });
    block(item.title, 50, 429, 218, 38, 11, 'bold');
    text([plan.category, plan.priceType].filter(Boolean).join('  ·  '), 50, 470, 221, 8.5, 'regular', muted);
    [item.quantity, money(item.rate), money(item.amount)].forEach((value, i) => {
      const [x, w] = columns[i + 1];
      text(value, x, 430, w, 10.5, i === 2 ? 'bold' : 'medium', ink, 'right');
    });
    if (item.adjustmentPercent) text(`Adjusted ${item.adjustmentPercent}%`, 426, 450, 118, 8, 'regular', muted, 'right');
    rule(left, 494, content);

    label('Package summary', left, 513, 235);
    const quickDetails = [['Delivery', item.packageDelivery], ['Minimum term', item.packageMinimumDuration],
      ['Support', item.packageSupport]].filter(([, value]) => value);
    quickDetails.forEach(([name, value], i) => {
      text(name, left, 535 + i * 23, 81, 9, 'regular', muted);
      text(value, 120, 535 + i * 23, 150, 9, 'medium');
    });
    if (!quickDetails.length) block('See the following page for service details and terms.', left, 535, 217, 42, 10, 'regular', muted);
    const rows = [['Subtotal', item.amount], ['Discount', item.discount], [`Tax (${item.taxRate || 0}%)`, item.tax]];
    rows.forEach(([name, value], i) => {
      text(name, 310, 511 + i * 25, 105, 10, 'regular', muted);
      text(money(value), 408, 511 + i * 25, 137, 10, 'medium', ink, 'right');
    });
    rect(left, 618, content, 59, '#FFF1E6', 8);
    text('Quotation total', 51, 636, 230, 14, 'bold', '#84340B');
    text(money(record.total), 279, 630, 264, 22, 'bold', orange, 'right');
    block(inWords(record.total), left, 688, content, 37, 10, 'medium', muted);
    text('Service details and terms follow on the next page.', left, 748, content, 9, 'medium', orange);
  }

  for (const [index, item] of items.entries()) {
    const plan = item.packageDetails || {};
    const { features, custom, details } = itemContent(item);
    heading(item.packageId || item.packageName ? 'Package description' : 'Service description');
    let y = 194;
    const newSectionPage = () => {
      heading('Details continued');
      text(item.title, left, 191, content, 12, 'bold');
      y = 219;
    };
    function ensure(h) { if (y + h > bottom) newSectionPage(); }
    block(item.packageName || item.title, left, y, content, 35, 14, 'bold');
    y += wrap(item.packageName || item.title, content, 14, 'bold').length > 1 ? 38 : 23;
    const subtitle = [plan.category, plan.priceType, plan.badge].filter(Boolean).join('   ·   ');
    if (subtitle) {
      text(subtitle, left, y, content, 9.5, 'medium', orange);
      y += 21;
    }
    const quick = details.filter(([name]) => ['Delivery time', 'Minimum duration', 'Included support'].includes(name));
    if (quick.length) {
      const w = content / quick.length;
      rect(left, y, content, 60, '#F6F7F9', 7);
      quick.forEach(([name, value], i) => {
        label(name, left + i * w + 11, y + 9, w - 20);
        block(value, left + i * w + 11, y + 24, w - 20, 32, 10, 'medium');
      });
      y += 74;
    }
    function sectionTitle(title) {
      ensure(47);
      rect(left, y + 1, 3, 13, '#F47832');
      text(title, left + 10, y - 1, content - 10, 11, 'bold');
      y += 23;
    }
    function paragraph(title, value, allowPoints = false) {
      if (!value) return;
      const lines = sectionLines(wrap, value, 9.5, '', allowPoints);
      if (lines.length * 14 + 33 < 525) ensure(lines.length * 14 + 33);
      sectionTitle(title);
      for (const entry of lines) {
        if (y + 14 > bottom) { newSectionPage(); sectionTitle(title + ' continued'); }
        sectionLine(layout, entry, y, 9.5);
        y += 14;
      }
      y += 10;
    }
    function checklist(title, values) {
      if (!values.length) return;
      const columns = values.length > 26 ? 3 : values.length >= 3 ? 2 : 1;
      const step = (content + 18) / columns;
      const w = step - 35;
      const size = values.length > 26 ? 8 : 9.5;
      const entries = values.map((value) => wrap(value, w, size)).filter((lines) => lines.length);
      const leading = size * 1.32;
      const gap = columns === 3 ? 3 : 4;
      const rowHeight = (lines) => lines.length * leading + gap;
      sectionTitle(title);
      // Balance the columns, preserving feature order from top to bottom.
      while (entries.length) {
        const columnHeight = entries.reduce((sum, lines) => sum + rowHeight(lines), 0) / columns;
        let deepest = y;
        for (let col = 0; col < columns && entries.length; col++) {
          let top = y;
          const x = left + col * step;
          const target = col === columns - 1 ? bottom : y + columnHeight;
          while (entries.length) {
            if (col < columns - 1 && top > y && top + rowHeight(entries[0]) * .5 > target) break;
            const lines = entries[0];
            if (top + rowHeight(lines) > bottom && rowHeight(lines) < 500) break;
            const room = Math.floor((bottom - top - gap) / leading);
            if (room < 1) break;
            const part = lines.splice(0, room);
            check(x, top, 11);
            part.forEach((entry, k) => text(entry, x + 15, top + k * leading, w, size));
            top += rowHeight(part);
            if (!lines.length) entries.shift();
          }
          deepest = Math.max(deepest, top);
        }
        y = deepest + 10;
        if (entries.length) { newSectionPage(); sectionTitle(title + ' continued'); }
      }
    }
    checklist(plan.features?.length ? 'Included features' : 'Description', features);
    paragraph('Item description', custom);
    if (!features.length && !record.description) paragraph('Description', item.title);
    const more = details.filter((entry) => !quick.includes(entry));
    if (more.length) paragraph('Package notes', more.map(([key, value]) => key === 'Package note' ? value : `${key} · ${value}`).join('\n'), true);
    checklist('Benefits', plan.benefits || []);
    if (!index) paragraph('Project description', record.description);
    if (!summary) paragraph('Terms & conditions', record.terms || plan.termsAndConditions, true);
  }
}
