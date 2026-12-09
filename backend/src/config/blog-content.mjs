import sanitizeHtml from 'sanitize-html';

export function youtubeVideoId(input) {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:') return '';
    let id;
    if (url.hostname === 'youtu.be') id = url.pathname.slice(1);
    else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname) && url.pathname === '/watch') id = url.searchParams.get('v');
    else if (['youtube.com', 'www.youtube.com'].includes(url.hostname) && url.pathname.startsWith('/shorts/')) id = url.pathname.slice(8);
    return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : '';
  } catch { return ''; }
}

export function sanitizeBlogHtml(html) {
  return sanitizeHtml(html || '', {
    allowedTags: [
      'p', 'br', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'u', 's', 'code', 'pre',
      'blockquote', 'ul', 'ol', 'li', 'hr', 'a', 'img', 'div', 'table', 'tbody', 'thead', 'tr', 'td', 'th',
    ],
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'class'],
      img: ['src', 'alt', 'title', 'width', 'height'],
      div: ['data-blog-gallery', 'class'],
      p: ['style'],
      h2: ['style'], h3: ['style'], h4: ['style'], h5: ['style'], h6: ['style'],
      ol: ['start'],
      td: ['colspan', 'rowspan', 'colwidth'],
      th: ['colspan', 'rowspan', 'colwidth'],
    },
    allowedClasses: { a: ['blog-content-button', 'blog-video'], div: ['blog-gallery'] },
    allowedStyles: { '*': { 'text-align': [/^(left|center|right|justify)$/] } },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, rel: 'noopener noreferrer' } }),
    },
    exclusiveFilter(frame) {
      return frame.tag === 'img' && !frame.attribs.src?.startsWith('https://res.cloudinary.com/');
    },
  });
}
