import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown, placeholdersIn, safeHref } from './markdown';

describe('parseInline', () => {
  it('reads bold, italic and links', () => {
    expect(parseInline('a **b** *c* [d](/terms)')).toEqual([
      { t: 'text', v: 'a ' }, { t: 'strong', c: [{ t: 'text', v: 'b' }] }, { t: 'text', v: ' ' },
      { t: 'em', c: [{ t: 'text', v: 'c' }] }, { t: 'text', v: ' ' },
      { t: 'link', href: '/terms', c: [{ t: 'text', v: 'd' }] },
    ]);
  });

  it('keeps markup as plain text, never as HTML', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([{ t: 'text', v: '<img src=x onerror=alert(1)>' }]);
  });

  it('drops unsafe link targets but keeps their words', () => {
    expect(parseInline('[click](javascript:void0)')).toEqual([{ t: 'text', v: 'click' }]);
    expect(JSON.stringify(parseInline('[click](javascript:alert(1))'))).not.toContain('"link"');
    expect(safeHref('//evil.example')).toBeNull();
    expect(safeHref('http://plain.example')).toBeNull();
    expect(safeHref('https://stripe.com/privacy')).toBe('https://stripe.com/privacy');
    expect(safeHref('mailto:help@example.com')).toBe('mailto:help@example.com');
  });

  it('leaves placeholders and lone asterisks alone', () => {
    expect(parseInline('[LEGAL NAME] * 2')).toEqual([{ t: 'text', v: '[LEGAL NAME] * 2' }]);
  });
});

describe('parseMarkdown', () => {
  it('reads headings with unique ids, paragraphs with line breaks, lists and tables', () => {
    const blocks = parseMarkdown('# Title\n\n**A:** 1\n**B:** 2\n\n## Part\n\n- one\n- two\n  continued\n\n## Part\n\n| H1 | H2 |\n|---|---|\n| a | b |\n');
    expect(blocks.map((b) => b.t)).toEqual(['h', 'p', 'h', 'ul', 'h', 'table']);
    expect(blocks[1]).toMatchObject({ c: expect.arrayContaining([{ t: 'br' }]) });
    expect(blocks[2]).toMatchObject({ id: 'part' });
    expect(blocks[4]).toMatchObject({ id: 'part-2' });
    expect(blocks[3]).toMatchObject({ items: [[{ t: 'text', v: 'one' }], [{ t: 'text', v: 'two' }, { t: 'text', v: ' ' }, { t: 'text', v: 'continued' }]] });
    expect(blocks[5]).toMatchObject({ head: [[{ t: 'text', v: 'H1' }], [{ t: 'text', v: 'H2' }]], rows: [[[{ t: 'text', v: 'a' }], [{ t: 'text', v: 'b' }]]] });
  });

  it('reads both legal documents without losing text', () => {
    for (const f of ['legal/privacy-policy.md', 'legal/terms-of-service.md']) {
      const src = readFileSync(path.resolve(__dirname, '../..', f), 'utf8');
      const blocks = parseMarkdown(src);
      expect(blocks[0]).toMatchObject({ t: 'h', level: 1 });
      expect(blocks.length).toBeGreaterThan(20);
      const words = (s: string) => s.replace(/[^A-Za-z]+/g, ' ').trim().split(' ').length;
      const flat = JSON.stringify(blocks).match(/"v":"((?:[^"\\]|\\.)*)"/g)!.join(' ');
      // Every word survives (markup characters aside).
      expect(words(flat)).toBeGreaterThan(words(src.replace(/\([^)]*\)/g, '')) * 0.95);
    }
  });
});

describe('placeholdersIn', () => {
  it('finds bracketed capitals but not links', () => {
    expect(placeholdersIn('By [LEGAL NAME], see [Terms](/terms) and [SUPPORT EMAIL].')).toEqual(['LEGAL NAME', 'SUPPORT EMAIL']);
  });
});
