// Scope a design-lab stylesheet to one screen of the app.
//   node scripts/scope-css.mjs <in.css> <out.css> <page-class>
// Every selector is prefixed with :where(html.<page-class>), which adds no specificity, so the
// cascade inside the page is exactly what it was in the prototype. :root and html become
// html.<page-class> and body becomes its body, with real specificity so the page's variables win. @media and @supports are scoped inside;
// @keyframes and @font-face are left alone.
import fs from 'fs';

const [, , input, output, page] = process.argv;
if (!input || !output || !page) { console.error('usage: scope-css <in> <out> <page-class>'); process.exit(1); }
const root = `:where(html.${page})`;
const rootReal = `html.${page}`;   // the page's own variables and body must beat the app's :root and body
const src = fs.readFileSync(input, 'utf8').replace(/\r/g, '');

function scopeSelector(sel) {
  return sel.split(',').map(s => {
    const t = s.trim();
    if (!t) return t;
    if (t === ':root' || t === 'html') return rootReal;
    if (/^(:root|html)\b/.test(t)) return rootReal + t.replace(/^(:root|html)/, '');
    if (/^body\b/.test(t)) return `${rootReal} ${t}`;
    return `${root} ${t}`;
  }).join(', ');
}

// Walk a block of CSS, returning it with selectors scoped.
function scopeBlock(css) {
  let out = '', i = 0;
  while (i < css.length) {
    // Copy comments and whitespace through.
    if (css.startsWith('/*', i)) { const e = css.indexOf('*/', i + 2) + 2; out += css.slice(i, e); i = e; continue; }
    if (/\s/.test(css[i])) { out += css[i++]; continue; }
    const open = css.indexOf('{', i);
    const semi = css.indexOf(';', i);
    if (open < 0) { out += css.slice(i); break; }
    if (css[i] === '@' && semi >= 0 && semi < open) { out += css.slice(i, semi + 1); i = semi + 1; continue; }  // @import, @charset
    const head = css.slice(i, open);
    // Find the matching close brace.
    let depth = 1, j = open + 1;
    while (j < css.length && depth) {
      if (css.startsWith('/*', j)) { j = css.indexOf('*/', j + 2) + 2; continue; }
      if (css[j] === '{') depth++; else if (css[j] === '}') depth--;
      j++;
    }
    const body = css.slice(open + 1, j - 1);
    const h = head.trim();
    if (/^@(media|supports|container|layer)\b/.test(h)) out += `${h} {${scopeBlock(body)}}`;
    else if (h.startsWith('@')) out += `${h} {${body}}`;
    else out += `${scopeSelector(h)} {${body}}`;
    i = j;
  }
  return out;
}

const banner = `/* Scoped to html.${page} from ${input.replace(/\\/g, '/')} by scripts/scope-css.mjs. Edit the source, then re-run. */\n`;
fs.writeFileSync(output, banner + scopeBlock(src));
