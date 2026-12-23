import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const ink = '#1D2530';
export const muted = '#5E6876';
export const orange = '#C54512';
export const line = '#E3E6EA';

function billingAsset(name) {
  const fromPublic = fileURLToPath(new URL('../../../public/' + name, import.meta.url));
  return existsSync(fromPublic) ? fromPublic : fileURLToPath(new URL('../templates/' + name, import.meta.url));
}

// Prepare the 6000 px source once at print resolution, including for concurrent invoices.
let cachedLogo;
function loadInvoiceLogo() {
  const path = billingAsset('bill_logo.png');
  const modified = statSync(path).mtimeMs;
  if (cachedLogo?.path !== path || cachedLogo.modified !== modified) {
    const image = sharp(path).resize(512, 512, { fit: 'contain', background: 'white' })
      .flatten({ background: 'white' }).png().toBuffer();
    cachedLogo = { path, modified, image };
    image.catch(() => { if (cachedLogo?.image === image) cachedLogo = null; });
  }
  return cachedLogo.image;
}

export async function billingLayout(doc, invoice) {
  const template = billingAsset(invoice ? 'InvoiceBill.png' : 'QuotationBill.png');
  const logo = invoice ? await loadInvoiceLogo() : null;
  for (const [font, weight] of [['regular', '400Regular'], ['medium', '600SemiBold'], ['bold', '800ExtraBold']]) {
    doc.registerFont(font, fileURLToPath(import.meta.resolve(`@expo-google-fonts/noto-sans-bengali/${weight}/NotoSansBengali_${weight}.ttf`)));
  }

  function page(extraHeight = 0) {
    if (!invoice && !extraHeight) {
      doc.addPage();
      doc.image(template, 0, 0, { width: doc.page.width, height: doc.page.height });
      return;
    }
    const pageHeight = invoice ? 841.89 * (1491 + extraHeight) / 1491 : 841.89 + extraHeight;
    // Keep the PDF media box within 14,400 units even for very large orders.
    const userUnit = Math.ceil(pageHeight / 14400);
    doc.addPage({ margin: 0, userUnit, size: [595.28 / userUnit, pageHeight / userUnit] });
    if (!invoice) {
      // Only the summary can grow. Move the template footer without stretching the branding.
      doc.scale(1 / userUnit);
      doc.save().rect(0, 0, 595.28, 780).clip();
      doc.image(template, 0, 0, { width: 595.28, height: 841.89 });
      doc.restore();
      doc.save().rect(0, 780 + extraHeight, 595.28, 62).clip();
      doc.image(template, 0, extraHeight, { width: 595.28, height: 841.89 });
      doc.restore();
      return;
    }
    doc.scale(doc.page.width / 1055, doc.page.height / (1491 + extraHeight));
    doc.image(template, 0, 0, { width: 1055, height: 1491 });
    if (extraHeight) {
      doc.save().rect(0, 930 + extraHeight, 1055, 561).clip();
      doc.image(template, 0, extraHeight, { width: 1055, height: 1491 });
      doc.restore();
    }
    // Mask only the old symbol. The template supplies the wordmark and contact details.
    rect(36, 75, 110, 98, 'white');
    doc.image(logo, 40, 73, { width: 103 });
  }

  function width(value, size, font = 'regular') {
    return doc.font(font).fontSize(size).widthOfString(value);
  }

  function text(value, x, y, w, size = 10, font = 'regular', color = ink, align = 'left') {
    const str = String(value ?? '').replace(/\s+/gu, ' ').trim();
    if (!str) return;
    const full = width(str, size, font);
    const fitted = Math.min(size, size * w / full);
    const gap = Math.max(0, w - full);
    const offset = align === 'right' ? gap : align === 'center' ? gap / 2 : 0;
    doc.fontSize(fitted).fillColor(color).text(str, x + offset, y + (size - fitted) / 2, { lineBreak: false });
  }

  function wrap(value, w, size, font = 'regular') {
    const result = [];
    for (const paragraph of String(value || '').trim().split(/\r?\n/)) {
      let current = '';
      for (let word of paragraph.trim().split(/\s+/u)) {
        const candidate = current ? current + ' ' + word : word;
        if (width(candidate, size, font) <= w) {
          current = candidate;
          continue;
        }
        if (current) result.push(current);
        current = '';
        while (width(word, size, font) > w) {
          const characters = Array.from(word);
          let low = 1, high = characters.length;
          while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (width(characters.slice(0, mid).join(''), size, font) <= w) low = mid;
            else high = mid - 1;
          }
          result.push(characters.slice(0, low).join(''));
          word = characters.slice(low).join('');
        }
        current = word;
      }
      if (current) result.push(current);
    }
    return result;
  }

  function block(value, x, y, w, h, size, font = 'regular', color = ink) {
    let lines = wrap(value, w, size, font);
    while (size > 5 && lines.length * size * 1.32 > h) {
      size -= .5;
      lines = wrap(value, w, size, font);
    }
    const leading = Math.min(size * 1.32, h / lines.length);
    lines.forEach((s, i) => text(s, x, y + i * leading, w, size, font, color));
  }
  function rect(x, y, w, h, fill, radius = 0) {
    if (radius) doc.roundedRect(x, y, w, h, radius).fill(fill);
    else doc.rect(x, y, w, h).fill(fill);
  }
  function rule(x, y, w, color = line) {
    doc.save().lineWidth(.7).moveTo(x, y).lineTo(x + w, y).strokeColor(color).stroke().restore();
  }
  // Same 24-unit Lucide Check path and colour as the package catalogue.
  function check(x, y, size) {
    doc.save().translate(x, y).scale(size / 24).lineWidth(2).lineCap('round').lineJoin('round')
      .moveTo(20, 6).lineTo(9, 17).lineTo(4, 12).stroke('#C36B3C').restore();
  }
  return { page, text, block, wrap, rect, rule, check, moveDown: (height) => doc.translate(0, height) };
}
