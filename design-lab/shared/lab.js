// Lab plumbing: motion preference, thumbnail mode, and the switcher between concepts.

const params = new URLSearchParams(location.search);
export const isThumb = params.has('thumb');
const forcedStatic = params.has('static') || isThumb;
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

// Review aid: ?y=1200 opens the page scrolled to that offset (used for screenshots).
if (params.has('y')) {
  history.scrollRestoration = 'manual';
  addEventListener('load', () => window.scrollTo(0, Number(params.get('y')) || 0));
}

export function motionAllowed() {
  return !forcedStatic && !reduce.matches;
}

export const CONCEPTS = [
  { id: 'dash-h', round: 9, group: 'Dashboard', letter: 'H', title: 'Every State' },
  { id: 'auth-a', round: 8, group: 'Sign in', letter: 'A', title: 'In Front of the Horizon' },
  { id: 'reset-a', round: 8, group: 'Password reset', letter: 'A', title: 'A Narrow Column' },
  { id: 'join-a', round: 8, group: 'Invite', letter: 'A', title: 'An Open Seat' },
  { id: 'board-a', round: 8, group: 'Leaderboard', letter: 'A', title: 'The Ruled List' },
  { id: 'history-a', round: 8, group: 'History', letter: 'A', title: 'The Record' },
  { id: 'notfound-a', round: 8, group: 'Not found', letter: 'A', title: 'Nothing Here' },
  { id: 'error-a', round: 8, group: 'Error', letter: 'A', title: 'Something Broke' },
  { id: 'sheet-a', round: 8, group: 'Components', letter: 'A', title: 'The Sheet' },
  { id: 'match-c', round: 7, group: 'Match found', letter: 'C', title: 'Through the Ring' },
  { id: 'room-d', round: 7, group: 'Debate room', letter: 'D', title: 'The Table, Refined' },
  { id: 'room-e', round: 7, group: 'Debate room', letter: 'E', title: 'Under the Horizon' },
  { id: 'room-f', round: 7, group: 'Debate room', letter: 'F', title: 'The Working Table' },
  { id: 'result-c', round: 7, group: 'Result', letter: 'C', title: 'Read, Then Weighed' },
  { id: 'match-a', round: 6, group: 'Match found', letter: 'A', title: 'Two Names at the Rim' },
  { id: 'match-b', round: 6, group: 'Match found', letter: 'B', title: 'Fall In' },
  { id: 'room-a', round: 6, group: 'Debate room', letter: 'A', title: 'The Table' },
  { id: 'room-b', round: 6, group: 'Debate room', letter: 'B', title: 'Crossfire' },
  { id: 'room-c', round: 6, group: 'Debate room', letter: 'C', title: 'Descent' },
  { id: 'result-a', round: 6, group: 'Result', letter: 'A', title: 'Verdict in the Ring' },
  { id: 'result-b', round: 6, group: 'Result', letter: 'B', title: 'The Balance Settles' },
  { id: 'judge-a', round: 6, group: 'Judgment', letter: 'A', title: 'Re-reading' },
  { id: 'judge-b', round: 6, group: 'Judgment', letter: 'B', title: 'Ledger and Notes' },
  { id: 'home-j', round: 5, group: 'Homepage', letter: 'J', title: 'Faithful Refinement' },
  { id: 'home-k', round: 5, group: 'Homepage', letter: 'K', title: 'Cinematic Exploration' },
  { id: 'home-l', round: 5, group: 'Homepage', letter: 'L', title: 'Creative Exploration' },
  { id: 'home-h', round: 4, group: 'Homepage', letter: 'H', title: 'Refined Consolidation' },
  { id: 'home-i', round: 4, group: 'Homepage', letter: 'I', title: 'Experimental Refinement' },
  { id: 'home-f', round: 3, group: 'Homepage', letter: 'F', title: 'Refined Consolidation' },
  { id: 'home-g', round: 3, group: 'Homepage', letter: 'G', title: 'Experimental Refinement' },
  { id: 'dash-g', round: 4, group: 'Dashboard', letter: 'G', title: 'Refined Orbit' },
  { id: 'home-d', round: 2, group: 'Homepage', letter: 'D', title: 'Continuous Descent' },
  { id: 'home-e', round: 2, group: 'Homepage', letter: 'E', title: 'Star Chart' },
  { id: 'dash-d', round: 2, group: 'Dashboard', letter: 'D', title: 'Orbit' },
  { id: 'dash-e', round: 2, group: 'Dashboard', letter: 'E', title: 'Docket' },
  { id: 'dash-f', round: 2, group: 'Dashboard', letter: 'F', title: 'Proposition in the Void' },
  { id: 'home-a', round: 1, group: 'Homepage', letter: 'A', title: 'Cosmic Minimalism' },
  { id: 'home-b', round: 1, group: 'Homepage', letter: 'B', title: 'Cinematic Exploration' },
  { id: 'home-c', round: 1, group: 'Homepage', letter: 'C', title: 'Intellectual / Existential' },
  { id: 'dash-a', round: 1, group: 'Dashboard', letter: 'A', title: 'Minimalist Functional' },
  { id: 'dash-b', round: 1, group: 'Dashboard', letter: 'B', title: 'Atmospheric Arena' },
  { id: 'dash-c', round: 1, group: 'Dashboard', letter: 'C', title: 'Editorial / Philosophical' },
];

// A small fixed bar on every prototype: back to the gallery, previous, next.
// Keyboard: [ and ] step through concepts. Hidden in thumbnails.
export function mountSwitcher(id) {
  if (isThumb) { document.documentElement.classList.add('is-thumb'); return; }
  // Previous and next stay within the concept's own round.
  const me = CONCEPTS.find(c => c.id === id);
  if (!me) return;
  const list = CONCEPTS.filter(c => c.round === me.round);
  const i = list.indexOf(me);
  const c = me;
  const prev = list[(i + list.length - 1) % list.length];
  const next = list[(i + 1) % list.length];

  const style = document.createElement('style');
  style.textContent = `
    .lab-switch { position: fixed; left: 12px; bottom: 12px; z-index: 9999; display: flex; align-items: center;
      gap: 2px; padding: 3px; background: rgba(10,10,12,.82); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
      border: 1px solid rgba(236,230,216,.16); border-radius: 4px; font: 500 12px/1 "IBM Plex Sans", system-ui, sans-serif;
      color: #BDB7AA; }
    .lab-switch a { display: inline-flex; align-items: center; height: 28px; padding: 0 10px; border-radius: 2px; color: inherit; }
    .lab-switch a:hover { background: rgba(236,230,216,.08); color: #ECE6D8; }
    .lab-switch span { padding: 0 10px; color: #ECE6D8; white-space: nowrap; }
    @media (max-width: 560px) { .lab-switch span { display: none; } }
  `;
  document.head.appendChild(style);

  const nav = document.createElement('nav');
  nav.className = 'lab-switch';
  nav.setAttribute('aria-label', 'Design lab');
  nav.innerHTML = `
    <a href="../index.html" title="All concepts">Gallery</a>
    <a href="../${prev.id}/index.html" title="${prev.group} ${prev.letter}: ${prev.title} ( [ )">Previous</a>
    <span>${c.group} ${c.letter}: ${c.title}</span>
    <a href="../${next.id}/index.html" title="${next.group} ${next.letter}: ${next.title} ( ] )">Next</a>`;
  document.body.appendChild(nav);

  addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === '[') location.href = `../${prev.id}/index.html`;
    if (e.key === ']') location.href = `../${next.id}/index.html`;
  });
}

export function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

export function ticksHTML(n = 40) {
  return Array.from({ length: n }, () => '<span></span>').join('');
}

export function setTicks(el, fraction) {
  const spans = el.children;
  const lit = Math.round(fraction * spans.length);
  for (let i = 0; i < spans.length; i++) spans[i].classList.toggle('on', i < lit);
}

export function dotsHTML(level, max = 3) {
  return `<span class="dots" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('')}</span>`;
}

export function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// Mock matchmaking: ticks once a second, "finds" an opponent after a few seconds.
// Returns a cancel function. Nothing is sent anywhere.
export function mockSearch({ seconds = 6, onTick, onFound }) {
  let s = 0;
  onTick?.(0);
  const id = setInterval(() => {
    s++;
    onTick?.(s);
    if (s >= seconds) { clearInterval(id); onFound?.({ name: 'theo.v', elo: 1502 }); }
  }, 1000);
  return () => clearInterval(id);
}

// SVG path for a rating sparkline.
export function sparkPath(values, w, h, pad = 2) {
  const min = Math.min(...values), max = Math.max(...values);
  const x = i => pad + (i / (values.length - 1)) * (w - pad * 2);
  const y = v => h - pad - ((v - min) / Math.max(max - min, 1)) * (h - pad * 2);
  return values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
}

export function fmtDelta(d) {
  if (d === null || d === undefined) return 'Unrated';
  if (d === 0) return '±0';
  return d > 0 ? `+${d}` : `−${Math.abs(d)}`;
}

export function inviteCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

// Colour and number interpolation for scroll-driven style changes.
export function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  return '#' + [16, 8, 0].map(sh => {
    const x = (pa >> sh) & 255, y = (pb >> sh) & 255;
    return Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  }).join('');
}
export function mixStyle(a, b, t) {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k] ?? b[k], y = b[k] ?? a[k];
    out[k] = typeof x === 'number' ? x + (y - x) * t : (typeof x === 'string' && x.startsWith('#') ? mixHex(x, y, t) : (t < 0.5 ? x : y));
  }
  return out;
}
export function countWords(s) { return s.trim().split(/\s+/).length; }
