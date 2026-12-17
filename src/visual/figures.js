// Round three: illustrated propositions.
// One drawing language for all of them: hairlines in ivory, small star nodes, the words set
// at the nodes in the page's serif. Each figure is a different structure that stands for
// what the proposition claims. Every element carries data-a / data-b, the part of the
// figure's progress (0..1) over which it draws in, so one call stages the whole drawing.

import { escapeHTML } from './util.js';

const seg = (p, a, b) => Math.min(1, Math.max(0, (p - a) / (b - a)));
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const f1 = n => n.toFixed(1);

/** Lay words out in centred lines. Returns { fs, words: [{ word, x, y, w }] } (y is the text baseline). */
function setWords(text, { width, cx, ys, perLine, maxFs, gap, charW, rand, jitter = 0, avoid = 0 }) {
  const words = text.split(' ');
  const nLines = Math.max(1, Math.ceil(words.length / perLine));
  const per = Math.ceil(words.length / nLines);
  const lines = Array.from({ length: nLines }, (_, i) => words.slice(i * per, (i + 1) * per)).filter(l => l.length);
  const est = ws => ws.join('').length * charW;
  const fs = Math.min(maxFs, ...lines.map(ws => (width - gap * (ws.length - 1) - avoid) / est(ws)));
  // More lines than rows given: continue at the last spacing rather than lose a word.
  const step = ys.length > 1 ? ys[ys.length - 1] - ys[ys.length - 2] : maxFs * 1.2;
  ys = lines.map((_, i) => ys[i] ?? ys[ys.length - 1] + step * (i - ys.length + 1));
  const out = [];
  lines.forEach((ws, li) => {
    const total = est(ws) * fs + gap * (ws.length - 1) + avoid;
    let x = cx - total / 2;
    const half = Math.ceil(ws.length / 2);
    ws.forEach((wd, i) => {
      if (avoid && i === half) x += avoid;
      const w = wd.length * charW * fs;
      out.push({ word: wd, x: x + w / 2, y: ys[li] + (jitter ? (rand() - 0.5) * jitter + (i % 2 ? 1 : -1) * jitter * 0.35 : 0), w });
      x += w + gap;
    });
  });
  return { fs, words: out };
}

const line = (x1, y1, x2, y2, a, b, cls = 'f-line') =>
  `<path class="${cls}" d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}" pathLength="1" data-a="${a.toFixed(3)}" data-b="${b.toFixed(3)}"/>`;
const node = (x, y, r, a, cls = 'f-node') =>
  `<circle class="${cls}" cx="${f1(x)}" cy="${f1(y)}" r="${r.toFixed(1)}" data-a="${a.toFixed(3)}" data-b="${(a + 0.06).toFixed(3)}"/>`;
const word = (w, fs, a, dy = 0) =>
  `<text class="f-word" x="${f1(w.x)}" y="${f1(w.y + dy)}" text-anchor="middle" style="font-size:${f1(fs)}px" data-a="${a.toFixed(3)}" data-b="${(a + 0.08).toFixed(3)}">${escapeHTML(w.word)}</text>`;
function sky(VB, rand, n = 60) {
  let s = '';
  for (let i = 0; i < n; i++) s += `<circle class="f-sky" cx="${(rand() * VB.w).toFixed(0)}" cy="${(rand() * VB.h).toFixed(0)}" r="${(0.5 + rand() * 1.1).toFixed(1)}" opacity="${(0.12 + rand() * 0.4).toFixed(2)}"/>`;
  return s;
}

/* Free will is an illusion: the claim at the bottom, and above it a tree of causes that
   branches back and runs off the top of the page. */
function causes(text, VB, o) {
  const rand = rng(41);
  const { fs, words } = setWords(text, { width: VB.w * 0.86, cx: VB.w / 2, ys: o.narrow ? [VB.h * 0.72, VB.h * 0.84] : [VB.h * 0.8], perLine: o.narrow ? 3 : 6, maxFs: o.narrow ? 70 : 76, gap: 46, charW: o.charW, rand, jitter: o.narrow ? 20 : 34 });
  const stars = words.map(w => ({ x: w.x, y: w.y - fs * 0.95 }));
  let s = sky(VB, rand, 50);
  // The constellation through the words.
  stars.forEach((p, i) => { if (i) s += line(stars[i - 1].x, stars[i - 1].y, p.x, p.y, 0.02 + (i - 1) * 0.07, 0.02 + i * 0.07); });
  // Levels of causes, each fewer and higher, the last beyond the top edge.
  const levels = [stars];
  const counts = [Math.max(3, Math.ceil(stars.length * 0.8)), 3, 2, 2];
  const top = Math.min(...stars.map(p => p.y));
  counts.forEach((n, li) => {
    const y0 = li === counts.length - 1 ? -40 : top - (li + 1) * (top + 40) / counts.length;
    const lvl = Array.from({ length: n }, (_, i) => ({ x: VB.w * (0.14 + 0.72 * ((i + 0.5) / n)) + (rand() - 0.5) * VB.w * 0.12, y: y0 + (rand() - 0.5) * 36 }));
    levels.push(lvl);
  });
  for (let li = 0; li < levels.length - 1; li++) {
    const a0 = 0.34 + li * 0.15;
    levels[li].forEach((p, i) => {
      // Each node is caused by the nearest one or two nodes above it.
      const above = [...levels[li + 1]].sort((m, n) => Math.abs(m.x - p.x) - Math.abs(n.x - p.x));
      const k = rand() < 0.45 ? 2 : 1;
      for (let j = 0; j < k; j++) s += line(p.x, p.y, above[j].x, above[j].y, a0 + i * 0.012, a0 + 0.16 + i * 0.012, 'f-line f-cause');
    });
    if (li + 1 < levels.length - 1) levels[li + 1].forEach(p => { s += node(p.x, p.y, 2.4, a0 + 0.12, 'f-node f-dim'); });
  }
  stars.forEach((p, i) => { s += node(p.x, p.y, 4, 0.02 + i * 0.07); });
  words.forEach((w, i) => { s += word(w, fs, 0.02 + i * 0.07); });
  return s;
}

/* Morality is objective: a level line and a plumb line that meets it exactly, ticks at equal
   intervals, and the sky settling into a lattice. Nothing in it is approximate. */
function plumb(text, VB, o) {
  const rand = rng(7);
  const px = o.narrow ? VB.w * 0.86 : VB.w / 2;
  const base = o.narrow ? [VB.h * 0.5, VB.h * 0.68] : [VB.h * 0.66];
  let s = '';
  // Lattice, revealed last.
  const step = o.narrow ? 52 : 50;
  for (let y = step / 2; y < VB.h; y += step) for (let x = step / 2; x < VB.w; x += step) {
    s += `<circle class="f-lattice" cx="${x}" cy="${y}" r="1" data-a="${(0.62 + (x / VB.w) * 0.25).toFixed(3)}" data-b="${(0.72 + (x / VB.w) * 0.25).toFixed(3)}"/>`;
  }
  const { fs, words } = setWords(text, { width: o.narrow ? VB.w * 0.7 : VB.w * 0.84, cx: o.narrow ? VB.w * 0.42 : VB.w / 2, ys: base.map(y => y - 22), perLine: o.narrow ? 2 : 6, maxFs: o.narrow ? 70 : 84, gap: 40, charW: o.charW, rand, avoid: o.narrow ? 0 : 120 });
  base.forEach((y, li) => {
    s += line(VB.w * 0.06, y, VB.w * 0.94, y, 0.02 + li * 0.06, 0.24 + li * 0.06);
    for (let x = VB.w * 0.06, k = 0; x <= VB.w * 0.94 + 0.5; x += (VB.w * 0.88) / 22, k++) {
      s += line(x, y, x, y + (k % 2 ? 7 : 14), 0.2 + k * 0.012, 0.26 + k * 0.012, 'f-line f-tick');
    }
  });
  const yEnd = base[base.length - 1];
  s += line(px, -20, px, yEnd - 16, 0.3, 0.56);
  s += `<path class="f-bob" d="M${px} ${yEnd - 18}l-7 -12l7 -10l7 10z" data-a="0.55" data-b="0.6"/>`;
  words.forEach((w, i) => { s += word(w, fs, 0.36 + i * 0.06); });
  return s;
}

/* Consciousness cannot be reduced to physical processes: a mesh of connections across the
   whole field, with one region it never reaches. The words sit in that gap. */
function mesh(text, VB, o) {
  const rand = rng(19);
  const cols = o.narrow ? 9 : 17, rows = o.narrow ? 13 : 9;
  const hole = { x: VB.w / 2, y: VB.h * (o.narrow ? 0.5 : 0.5), rx: VB.w * (o.narrow ? 0.43 : 0.37), ry: VB.h * (o.narrow ? 0.22 : 0.29) };
  const pts = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = (c + 0.5 + (rand() - 0.5) * 0.7) * VB.w / cols;
    const y = (r + 0.5 + (rand() - 0.5) * 0.7) * VB.h / rows;
    const inHole = ((x - hole.x) / hole.rx) ** 2 + ((y - hole.y) / hole.ry) ** 2 < 1;
    pts.push(inHole ? null : { x, y });
  }
  let s = '';
  const at = (r, c) => (r < rows && c < cols && c >= 0 ? pts[r * cols + c] : null);
  const when = p => 0.02 + (p.x / VB.w) * 0.5 + rand() * 0.06;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const p = at(r, c); if (!p) continue;
    for (const q of [at(r, c + 1), at(r + 1, c), at(r + 1, c + (r % 2 ? 1 : -1))]) {
      if (q) { const a = when(p); s += line(p.x, p.y, q.x, q.y, a, a + 0.12, 'f-line f-mesh'); }
    }
  }
  pts.forEach(p => { if (p) s += node(p.x, p.y, 1.8, when(p) + 0.04, 'f-node f-dim'); });
  const nl = o.narrow ? 4 : 2;
  const lh = o.narrow ? 74 : 92;
  const ys = Array.from({ length: nl }, (_, i) => hole.y + (i - (nl - 1) / 2) * lh + 20);
  const { fs, words } = setWords(text, { width: hole.rx * 1.6, cx: hole.x, ys, perLine: o.narrow ? 2 : 4, maxFs: o.narrow ? 54 : 66, gap: 26, charW: o.charW, rand });
  words.forEach((w, i) => { s += word(w, fs, 0.62 + i * 0.045); });
  return s;
}

/* Death gives life its meaning: one arc that rises from the horizon and comes down again,
   ending at a point. The ending is what gives it a shape. */
function arc(text, VB, o) {
  const rand = rng(29);
  const y0 = VB.h * (o.narrow ? 0.74 : 0.84);
  const xs = VB.w * 0.07, xe = VB.w * 0.9, peak = VB.h * (o.narrow ? 0.2 : 0.16);
  const cy = 2 * peak - y0;                    // control point that puts the curve's top at `peak`
  const pt = t => ({ x: (1 - t) ** 2 * xs + 2 * (1 - t) * t * ((xs + xe) / 2) + t * t * xe, y: (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y0 });
  let s = sky(VB, rand, 36);
  s += line(0, y0, VB.w, y0, 0.0, 0.14, 'f-line f-horizon');
  s += `<path class="f-line f-life" d="M${f1(xs)} ${f1(y0)}Q${f1((xs + xe) / 2)} ${f1(cy)} ${f1(xe)} ${f1(y0)}" pathLength="1" data-a="0.12" data-b="0.84"/>`;
  // Days: ticks along the arc.
  for (let k = 1; k < 40; k++) {
    const t = k / 40, p = pt(t), q = pt(t + 0.001);
    const nx = -(q.y - p.y), ny = q.x - p.x, n = Math.hypot(nx, ny);
    const L = 6;
    s += line(p.x, p.y, p.x + (nx / n) * L, p.y + (ny / n) * L, 0.12 + t * 0.72, 0.14 + t * 0.72, 'f-line f-tick');
  }
  const words = text.split(' ');
  const { fs } = setWords(text, { width: VB.w * (o.narrow ? 0.9 : 0.8), cx: VB.w / 2, ys: [0], perLine: o.narrow ? 3 : 8, maxFs: o.narrow ? 58 : 70, gap: 40, charW: o.charW, rand });
  words.forEach((wd, i) => {
    const t = 0.16 + (i / Math.max(1, words.length - 1)) * 0.62;
    const p = pt(t);
    s += node(p.x, p.y, 3.4, 0.12 + t * 0.72);
    s += word({ word: wd, x: p.x, y: p.y - 22 }, fs, 0.14 + t * 0.72);
  });
  // The end: a small void on the horizon.
  s += `<circle class="f-end-glow" cx="${f1(xe)}" cy="${f1(y0)}" r="26" data-a="0.84" data-b="0.95"/>`;
  s += `<circle class="f-end" cx="${f1(xe)}" cy="${f1(y0)}" r="9" data-a="0.84" data-b="0.9"/>`;
  return s;
}

const KINDS = { causes, plumb, mesh, arc };

/** figureSVG(fig, { narrow, charW }) -> an <svg> string, drawn to progress 0. */
export function figureSVG(fig, { narrow = false, charW = 0.45 } = {}) {
  const VB = narrow ? { w: 520, h: 720 } : { w: 1000, h: 560 };
  return `<svg class="figure fig-${fig.kind}" viewBox="0 0 ${VB.w} ${VB.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${KINDS[fig.kind](fig.text, VB, { narrow, charW })}</svg>`;
}

/** Prepare a rendered figure for drawing: caches its staged elements. */
export function stageFigure(svg) {
  return [...svg.querySelectorAll('[data-a]')].map(el => ({
    el, a: Number(el.dataset.a), b: Number(el.dataset.b), path: el.tagName === 'path' && el.hasAttribute('pathLength'), v: -1,
  }));
}

/** Draw a staged figure to progress t (0..1). */
export function drawFigure(items, t) {
  for (const it of items) {
    const v = Math.round(seg(t, it.a, it.b) * 1000) / 1000;
    if (v === it.v) continue;
    it.v = v;
    if (it.path) it.el.style.strokeDashoffset = String(1 - v);
    else it.el.style.opacity = String(v);
  }
}
