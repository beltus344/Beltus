import { dateLabel, inWords, money } from './billing-values.js';
import { itemContent } from '../config/quote-content.mjs';
import { ink, muted, orange } from './billing-layout.js';

const left = 36;
const content = 523;
const bottom = 768;
const pad = (n) => String(n).padStart(2, '0');

export function drawQuotation(layout, record, items) {
  const { page, text, block, rect, rule, wrap, check } = layout;
  const multi = items.length > 1;
  const label = (value, x, y, w) => text(value.toUpperCase(), x, y, w, 8, 'bold', muted);

  for (const [index, item] of items.entries()) {
    const plan = item.packageDetails || {};
    const count = `Item ${pad(index + 1)} of ${pad(items.length)}`;
    function heading(section) {
      page();
      text(section, left, 135, 320, 24, 'bold');
      text(record.quoteNumber, 365, 137, 194, 14, 'bold', orange, 'right');
      text(count, 365, 157, 194, 9, 'medium', muted, 'right');
      rule(left, 179, content);
    }

    heading('Quotation');
    label('Prepared for', left, 199, 252);
    block(record.clientName, left, 214, 285, 36, 14, 'bold');
    if (record.clientCompany) text(record.clientCompany, left, 250, 286, 10, 'medium', muted);
    text(record.clientEmail, left, 268, 286, 10, 'regular', muted);
    text([record.clientPhone, record.clientCode].filter(Boolean).join('   ·   '), left, 286, 286, 9.5, 'regular', muted);

    rect(339, 196, 220, 110, '#F6F7F9', 8);
    [['Created', dateLabel(record.createdDate)], ['Valid until', dateLabel(record.validUntil)],
      ['Prepared by', record.sentByName || record.createdByName || 'Beltus']].forEach(([name, value], i) => {
      const y = 211 + i * 31;
      text(name, 352, y, 72, 9, 'regular', muted);
      text(value, 430, y, 115, 9.5, 'medium', ink, 'right');
      if (i < 2) rule(352, y + 21, 193);
    });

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
    const summary = [['Delivery', item.packageDelivery], ['Minimum term', item.packageMinimumDuration],
      ['Support', item.packageSupport]].filter(([, value]) => value);
    summary.forEach(([name, value], i) => {
      text(name, left, 535 + i * 23, 81, 9, 'regular', muted);
      text(value, 120, 535 + i * 23, 150, 9, 'medium');
    });
    if (!summary.length) block('See the following page for service details and terms.', left, 535, 217, 42, 10, 'regular', muted);
    const rows = [['Subtotal', item.amount], ['Discount', item.discount], [`Tax (${item.taxRate || 0}%)`, item.tax]];
    if (multi) rows.push(['Item total', item.total]);
    rows.forEach(([name, value], i) => {
      text(name, 310, 511 + i * 25, 105, 10, 'regular', muted);
      text(money(value), 408, 511 + i * 25, 137, 10, 'medium', ink, 'right');
    });
    rect(left, 618, content, 59, '#FFF1E6', 8);
    text(multi ? 'Quote total · all items' : 'Quotation total', 51, 636, 230, 14, 'bold', '#84340B');
    text(money(record.total), 279, 630, 264, 22, 'bold', orange, 'right');
    block(inWords(record.total), left, 688, content, 37, 10, 'medium', muted);
    text('Service details and terms follow on the next page.', left, 748, content, 9, 'medium', orange);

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
    function paragraph(title, value) {
      if (!value) return;
      const lines = wrap(value, content, 9.5);
      if (lines.length * 14 + 33 < 525) ensure(lines.length * 14 + 33);
      sectionTitle(title);
      for (const entry of lines) {
        if (y + 14 > bottom) { newSectionPage(); sectionTitle(title + ' continued'); }
        text(entry, left, y, content, 9.5);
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
    if (more.length) paragraph('Package notes', more.map(([key, value]) => key === 'Package note' ? value : `${key} · ${value}`).join('\n'));
    checklist('Benefits', plan.benefits || []);
    if (!index) paragraph('Project description', record.description);
    const terms = plan.termsAndConditions;
    if (terms && record.terms && terms !== record.terms && multi) paragraph('Package terms', terms);
    paragraph('Terms & conditions', record.terms || terms);
  }
}
