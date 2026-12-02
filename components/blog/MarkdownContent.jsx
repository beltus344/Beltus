function inlineContent(value, keyPrefix) {
  const token = /(!\[[^\]]*\]\([^)]+\)|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  return String(value).split(token).map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    const image = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (image) {
      const url = image[2].trim();
      if (!url.startsWith('https://res.cloudinary.com/')) return null;
      return <img key={key} src={url} alt={image[1]} loading="lazy" className="my-7 h-auto max-h-[620px] w-full rounded-2xl object-contain" />;
    }
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) {
      const href = link[2].trim();
      if (!/^https?:\/\//i.test(href) && !/^mailto:/i.test(href)) return <span key={key}>{link[1]}</span>;
      return <a key={key} href={href} target="_blank" rel="noopener noreferrer">{link[1]}</a>;
    }
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('*') && part.endsWith('*')) return <em key={key}>{part.slice(1, -1)}</em>;
    if (part.startsWith('`') && part.endsWith('`')) return <code key={key}>{part.slice(1, -1)}</code>;
    return <span key={key}>{part}</span>;
  });
}

function startsBlock(line) {
  return /^(#{1,3}\s|[-*]\s|\d+\.\s|>\s)/.test(line);
}

export default function MarkdownContent({ content = '' }) {
  const lines = String(content).split(/\r?\n/);
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      const Tag = heading[1].length === 1 ? 'h2' : heading[1].length === 2 ? 'h2' : 'h3';
      blocks.push(<Tag key={`heading-${index}`}>{inlineContent(heading[2], `heading-${index}`)}</Tag>);
      index += 1;
      continue;
    }

    if (/^[-*]\s/.test(line) || /^\d+\.\s/.test(line)) {
      const ordered = /^\d+\.\s/.test(line);
      const Tag = ordered ? 'ol' : 'ul';
      const items = [];
      while (index < lines.length && (ordered ? /^\s*\d+\.\s/ : /^\s*[-*]\s/).test(lines[index])) {
        items.push(lines[index].replace(/^\s*(?:[-*]|\d+\.)\s+/, '').trim());
        index += 1;
      }
      blocks.push(<Tag key={`list-${index}`}>{items.map((item, itemIndex) => <li key={itemIndex}>{inlineContent(item, `list-${index}-${itemIndex}`)}</li>)}</Tag>);
      continue;
    }

    if (line.startsWith('> ')) {
      const quote = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, '').trim());
        index += 1;
      }
      blocks.push(<blockquote key={`quote-${index}`}>{inlineContent(quote.join(' '), `quote-${index}`)}</blockquote>);
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !startsBlock(lines[index].trim())) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push(<p key={`paragraph-${index}`}>{paragraph.map((part, partIndex) => <span key={partIndex}>{partIndex ? ' ' : ''}{inlineContent(part, `paragraph-${index}-${partIndex}`)}</span>)}</p>);
  }

  return <div className="prose-beltus max-w-none">{blocks}</div>;
}
