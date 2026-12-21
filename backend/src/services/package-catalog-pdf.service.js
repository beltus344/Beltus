import PDFDocument from 'pdfkit';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { builtInCategoryOptions, optionKey } from '../config/package-categories.mjs';

const logo = fileURLToPath(new URL('../../../public/logo.png', import.meta.url));
const fontPath = (weight) => fileURLToPath(import.meta.resolve(
  `@expo-google-fonts/noto-sans-bengali/${weight}/NotoSansBengali_${weight}.ttf`,
));
const ink = '#19252D';
const muted = '#53616A';
const orange = '#C34414';
const accent = '#FF5A21';
const border = '#E1E5E6';
const pad = 36;
const inset = 15;
const number = (n) => String(n).padStart(2, '0');
const countLabel = (n) => `${n} ${n === 1 ? 'package' : 'packages'}`;
const singleLine = (value) => String(value ?? '').trim().replace(/\s+/gu, ' ');

function categories(packages) {
  const groups = new Map(builtInCategoryOptions.map(([key, title]) => [key, { title, plans: [] }]));
  for (const plan of packages) {
    const key = optionKey(plan.category);
    if (!groups.has(key)) groups.set(key, { title: plan.category, plans: [] });
    groups.get(key).plans.push(plan);
  }
  return [...groups.values()].filter(({ plans }) => plans.length);
}

// Measure exactly the same wrapped text that will be drawn. Each row can then move
// to another page as a unit, including its icons, label and any wrapped values.
function textBlock(doc, value, width, size, weight = 'regular', color = ink, align = 'left') {
  const options = { width, align, lineGap: 1 };
  const height = doc.font(weight).fontSize(size).heightOfString(value, options);
  return {
    height,
    draw: (x, y) => doc.font(weight).fontSize(size).fillColor(color).text(value, x, y, options),
  };
}

function packageCard(doc, plan, width, roomy) {
  const inner = width - 2 * inset;
  const leftWidth = inner * 0.59;
  const priceWidth = inner - leftWidth - 10;
  const title = textBlock(doc, singleLine(plan.name), leftWidth, roomy ? 16 : 14, 'bold');
  const price = textBlock(doc, singleLine(plan.price), priceWidth, roomy ? 15 : 14, 'bold', orange, 'right');
  const billing = textBlock(doc, `${singleLine(plan.priceType)}   /   Tax ${plan.taxRate ?? 18}%`, priceWidth, 9, 'regular', muted, 'right');
  const subtitle = textBlock(doc, singleLine(plan.suitableFor), leftWidth, 9, 'regular', muted);
  const badge = textBlock(doc, singleLine(plan.badge), leftWidth, 9, 'bold', orange);
  const header = {
    height: (roomy ? 28 : 19) + Math.max(title.height + subtitle.height + badge.height, price.height + billing.height),
    draw(x, y) {
      const nameTop = y + (this.height - title.height - badge.height - subtitle.height) / 2;
      const priceTop = y + (this.height - price.height - billing.height) / 2;
      title.draw(x, nameTop);
      if (plan.badge) badge.draw(x, nameTop + title.height);
      if (plan.suitableFor) subtitle.draw(x, nameTop + title.height + badge.height);
      price.draw(x + inner - priceWidth, priceTop);
      billing.draw(x + inner - priceWidth, priceTop + price.height);
    },
  };
  const rows = [];
  const facts = [
    ['Delivery time', plan.delivery], ['Minimum duration', plan.minimumDuration],
    ['Project timeline', plan.completionTime], ['Included support', plan.support],
  ].filter(([, value]) => value);
  if (facts.length) {
    const step = (inner + 10) / facts.length;
    const columns = facts.map(([key, value]) => ({
      label: textBlock(doc, key, step - 10, 8.5, 'bold', muted),
      value: textBlock(doc, singleLine(value), step - 10, 10),
    }));
    rows.push({
      height: 10 + Math.max(...columns.map((item) => item.label.height + item.value.height)),
      draw(x, y) {
        columns.forEach(({ label, value }, i) => {
          label.draw(x + i * step, y + 2);
          value.draw(x + i * step, y + 2 + label.height);
        });
      },
    });
  }

  const features = plan.features || [];
  const columns = !roomy && features.length > 6 ? 3 : 2;
  const step = (inner + 8) / columns;
  for (let i = 0; i < features.length; i += columns) {
    const cells = features.slice(i, i + columns).map((feature) => textBlock(doc, singleLine(feature), step - 21, roomy ? 10.5 : 9.5));
    rows.push({
      height: Math.max(...cells.map((cell) => cell.height)) + (roomy ? 8 : 4),
      draw(x, y) {
        cells.forEach((cell, j) => {
          const start = x + j * step;
          doc.moveTo(start, y + 6).lineTo(start + 2.3, y + 8.5).lineTo(start + 7.5, y + 3)
            .lineWidth(1.3).stroke(accent);
          cell.draw(start + 12, y);
        });
      },
    });
  }

  const addDetail = (label, value) => {
    if (!value) return;
    // Long terms can run across several pages. Keep line breaks and split large
    // paragraphs at word boundaries, even if a pasted URL fills a whole line.
    const heading = textBlock(doc, label, 101, 9, 'bold', muted);
    const fieldWidth = inner - 109;
    const paragraphs = value.trim().split(/\r?\n/).map(singleLine).filter(Boolean);
    let first = true;
    for (const paragraph of paragraphs) {
      let rest = paragraph;
      while (rest) {
        let end = rest.length;
        if (end > 450) {
          const space = rest.lastIndexOf(' ', 450);
          end = space > 0 ? space : 450;
        }
        const block = textBlock(doc, rest.slice(0, end), fieldWidth, 9.5);
        rest = rest.slice(end).trimStart();
        const startsField = first;
        const top = startsField ? 7 : 1;
        rows.push({
          height: Math.max(heading.height, block.height) + top + 2,
          draw(x, y, pageStart) {
            if (startsField) doc.rect(x, y + 1, inner, 0.5).fill(border);
            if (startsField || pageStart) heading.draw(x, y + top);
            block.draw(x + 109, y + top);
          },
        });
        first = false;
      }
    }
  };
  addDetail('Benefits', plan.benefits?.join('   •   '));
  addDetail('Reporting', plan.reporting);
  addDetail('Package note', plan.note);
  addDetail('Terms & conditions', plan.termsAndConditions ?? plan.terms);
  return { header, rows };
}

function drawCatalog(doc, packages, date) {
  const { width, height } = doc.page;
  const right = width - pad;
  const content = width - 2 * pad;
  const bottom = height - 60;
  const groups = categories(packages);
  const dateText = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata',
  }).format(date);
  const text = (s, x, y, size, color = ink, weight = 'regular', options = {}) =>
    doc.font(weight).fontSize(size).fillColor(color).text(s, x, y, { lineBreak: false, ...options });
  const alignRight = { width: content, align: 'right' };
  const brand = (cover) => {
    if (existsSync(logo)) {
      doc.save().circle(pad + 14, 39, 14).clip().image(logo, pad - 4, 21, { width: 36 }).restore();
    } else {
      doc.circle(pad + 14, 39, 14).fill(accent);
      text('B', pad + 8.5, 31, 15, 'white', 'bold');
    }
    text('Beltus Software', pad + 37, 31, 13.5, cover ? 'white' : ink, 'bold');
    if (!cover) text(dateText, pad, 34, 9.5, muted, 'medium', alignRight);
  };

  // The first page doubles as a linked index. Reserve its page references
  // until all the cards have flowed, so a custom plan never shifts a link.
  doc.addNamedDestination('contents', 'Fit');
  doc.outline.addItem('Contents');
  doc.rect(0, 0, width, 295).fill(ink);
  doc.save().rect(0, 0, width, 295).clip();
  for (let i = 0; i < 24; i++) {
    const size = 70 + i * 7;
    doc.save().translate(width - 70 + i * 1.8, 218 + i * 2.4).rotate(28 + i * 2.4)
      .roundedRect(-size, -size, size * 2, size * 2, size * 0.3)
      .lineWidth(1.6).stroke(i < 12 ? accent : '#EB713D').restore();
  }
  doc.restore();
  brand(true);
  text('SERVICES & PRICING', pad, 90, 9.5, '#FF935E', 'bold', { characterSpacing: 1.6 });
  text('Package', pad - 2, 111, 49, 'white', 'bold');
  text('catalogue', pad - 2, 162, 49, 'white', 'bold');
  text(`${countLabel(packages.length)}   /   ${groups.length} ${groups.length === 1 ? 'category' : 'categories'}   /   ${dateText}`, pad, 245, 10, 'white', 'medium');

  const directoryHeader = (y) => {
    text('Contents', pad, y, 20, ink, 'bold');
    text('PAGE', pad, y + 11, 8, muted, 'bold', alignRight);
    doc.rect(pad, y + 37, content, 1).fill(ink);
    return y + 38;
  };
  let y = directoryHeader(322);
  const pageCount = () => doc.bufferedPageRange().count;
  for (const [i, group] of groups.entries()) {
    const title = textBlock(doc, group.title, content - 195, 12, 'medium');
    const rowHeight = Math.max(51, title.height + 18);
    if (y + rowHeight > bottom) {
      doc.addPage();
      brand(false);
      y = directoryHeader(80);
    }
    const mid = y + rowHeight / 2;
    text(number(i + 1), pad, mid - 6, 10, orange, 'bold');
    title.draw(pad + 36, mid - title.height / 2);
    text(countLabel(group.plans.length), right - 145, mid - 6, 9.5, muted);
    doc.rect(pad, y + rowHeight, content, 0.7).fill(border);
    group.indexPage = pageCount() - 1;
    group.indexY = mid - 6;
    doc.goTo(pad, y, content, rowHeight, `category-${i}`);
    y += rowHeight;
  }
  const indexPages = pageCount();

  for (const [i, group] of groups.entries()) {
    const title = textBlock(doc, group.title, content - 48, 23, 'bold');
    const start = 90 + title.height;
    const newPage = () => {
      doc.addPage();
      brand(false);
      doc.rect(pad, 64, content, 0.7).fill(border);
      doc.roundedRect(pad, 78, 32, 28, 6).fill('#FFECE3');
      text(number(i + 1), pad + 9, 85, 11, orange, 'bold');
      title.draw(pad + 44, 78);
      y = start;
    };
    newPage();
    group.page = pageCount();
    doc.addNamedDestination(`category-${i}`, 'Fit');
    const section = doc.outline.addItem(group.title);
    for (const plan of group.plans) {
      const roomy = group.plans.length <= 2 && plan.features?.length <= 12;
      const { header, rows } = packageCard(doc, plan, content, roomy);
      const fullHeight = rows.reduce((total, row) => total + row.height, header.height + 20);
      if (y > start && y + fullHeight > bottom) newPage();
      section.addItem(plan.name);
      let cursor = 0;
      do {
        const continuation = cursor > 0 && textBlock(doc, singleLine(plan.name), content - 125, 12, 'bold');
        if (continuation) newPage();
        const first = cursor;
        const headerHeight = continuation ? continuation.height + 20 : header.height;
        let blockHeight = headerHeight + 20;
        while (cursor < rows.length && y + blockHeight + rows[cursor].height <= bottom) {
          blockHeight += rows[cursor++].height;
        }
        if (first === cursor && rows.length) throw new Error('Package row exceeds page height.');
        doc.lineWidth(0.8).roundedRect(pad, y, content, blockHeight, 9).fillAndStroke('white', border);
        doc.save().roundedRect(pad, y, content, blockHeight, 9).clip()
          .rect(pad, y, content, headerHeight).fill(plan.badge ? '#FFF1E8' : '#F3F6F7').restore();
        if (continuation) {
          continuation.draw(pad + inset, y + 10);
          text('CONTINUED', right - 78, y + 13, 8, orange, 'bold', { characterSpacing: 0.7 });
        } else {
          header.draw(pad + inset, y);
        }
        let top = y + headerHeight + 10;
        for (let r = first; r < cursor; r++) {
          rows[r].draw(pad + inset, top, r === first);
          top += rows[r].height;
        }
        y += blockHeight + 14;
      } while (cursor < rows.length);
    }
  }

  for (const group of groups) {
    doc.switchToPage(group.indexPage);
    text(number(group.page), pad, group.indexY, 10, ink, 'bold', alignRight);
  }
  for (let p = 0; p < pageCount(); p++) {
    doc.switchToPage(p);
    doc.rect(pad, height - 44, content, 0.7).fill(border);
    text('beltus.in', pad, height - 30, 10, orange, 'bold', { link: 'https://beltus.in' });
    if (p >= indexPages) text('Back to contents', pad, height - 30, 9, muted, 'medium', { width: content, align: 'center', goTo: 'contents' });
    text(`${number(p + 1)}   /   ${number(pageCount())}`, pad, height - 30, 9, ink, 'medium', alignRight);
  }
}

export function generatePackageCatalogPdf(packages, date = new Date()) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4', margin: 0, bufferPages: true,
      info: { Title: 'Beltus Software | Package catalogue', Author: 'Beltus Software', CreationDate: date },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.registerFont('regular', fontPath('400Regular'));
    doc.registerFont('medium', fontPath('600SemiBold'));
    doc.registerFont('bold', fontPath('800ExtraBold'));
    drawCatalog(doc, packages, date);
    doc.end();
  });
}
