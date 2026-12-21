// A deliberately small Markdown reader for the legal documents in legal/:
// headings, paragraphs (a single line break is kept), "- " lists, pipe tables,
// **bold**, *italic* and [links](/path). It produces data, never HTML, so the
// page renders it as React elements and nothing in a document can inject markup.

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'link'; href: string; c: Inline[] }
  | { t: 'br' };

export type Block =
  | { t: 'h'; level: 1 | 2 | 3 | 4; id: string; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'ul'; items: Inline[][] }
  | { t: 'table'; head: Inline[][]; rows: Inline[][][] };

/** Only site paths, mail links and https links are kept as links. */
export function safeHref(href: string): string | null {
  const h = href.trim();
  if (/^\/(?!\/)/.test(h) || /^#[\w-]+$/.test(h) || /^mailto:[^\s]+$/i.test(h) || /^https:\/\/[^\s]+$/i.test(h)) return h;
  return null;
}

export function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let text = '';
  const flush = () => { if (text) { out.push({ t: 'text', v: text }); text = ''; } };
  let i = 0;
  while (i < src.length) {
    if (src.startsWith('**', i)) {
      const end = src.indexOf('**', i + 2);
      if (end > i + 2) { flush(); out.push({ t: 'strong', c: parseInline(src.slice(i + 2, end)) }); i = end + 2; continue; }
    }
    if (src[i] === '*' && src[i + 1] !== ' ') {
      const end = src.indexOf('*', i + 1);
      if (end > i + 1 && src[end - 1] !== ' ') { flush(); out.push({ t: 'em', c: parseInline(src.slice(i + 1, end)) }); i = end + 1; continue; }
    }
    if (src[i] === '[') {
      const m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(src.slice(i));
      if (m) {
        const href = safeHref(m[2]);
        flush();
        if (href) out.push({ t: 'link', href, c: parseInline(m[1]) });
        else out.push(...parseInline(m[1]));
        i += m[0].length;
        continue;
      }
    }
    text += src[i];
    i++;
  }
  flush();
  return out;
}

function withBreaks(lines: string[]): Inline[] {
  const out: Inline[] = [];
  lines.forEach((line, n) => {
    if (n > 0) out.push({ t: 'br' });
    out.push(...parseInline(line.trim()));
  });
  return out;
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => parseInline(c.trim()));

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  const used = new Map<string, number>();
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }

    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      const text = h[2].trim();
      let id = slug(text) || 'section';
      const seen = used.get(id) ?? 0;
      used.set(id, seen + 1);
      if (seen) id = `${id}-${seen + 1}`;
      blocks.push({ t: 'h', level: h[1].length as 1 | 2 | 3 | 4, id, c: parseInline(text) });
      i++;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: Inline[][] = [];
      while (i < lines.length && lines[i].trim() !== '') {
        if (/^\s*[-*]\s+/.test(lines[i])) items.push(parseInline(lines[i].replace(/^\s*[-*]\s+/, '').trim()));
        else if (items.length) items[items.length - 1].push({ t: 'text', v: ' ' }, ...parseInline(lines[i].trim()));
        i++;
      }
      blocks.push({ t: 'ul', items });
      continue;
    }

    if (line.trim().startsWith('|') && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '') && (lines[i + 1] ?? '').includes('-')) {
      const head = cells(line);
      const rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(cells(lines[i])); i++; }
      blocks.push({ t: 'table', head, rows });
      continue;
    }

    const para: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !/^#{1,4}\s/.test(lines[i]) && !/^\s*[-*]\s+/.test(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    blocks.push({ t: 'p', c: withBreaks(para) });
  }
  return blocks;
}

/** Placeholders such as [LEGAL NAME] still waiting to be filled in. */
export function placeholdersIn(src: string): string[] {
  const found = new Set<string>();
  for (const m of src.matchAll(/\[([A-Z][A-Z0-9 ,.\-'/]+)\](?!\()/g)) found.add(m[1]);
  return [...found];
}
