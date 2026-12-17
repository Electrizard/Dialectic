// Round seven of the game loop (Match C, Rooms D–F, Result C): what joins the screens into one
// journey. ?flow=<room id> previews the whole match: Match C → that room → Result C → Judgment A.
// ?enter marks a room opened straight from Match C, which plays the entry: the black of the
// opened ring closes back down into the room's own void.

import { motionAllowed } from './lab.js';

const q = new URLSearchParams(location.search);
export const ROOM_IDS = ['room-d', 'room-e', 'room-f'];
/** The room chosen for a whole-match preview, or null outside one. */
export const FLOW = ROOM_IDS.includes(q.get('flow')) ? q.get('flow') : null;
export const ENTER = q.has('enter');

/** Adds ?flow to a link while previewing the whole match. */
export function withFlow(url) {
  if (!FLOW) return url;
  return url + (url.includes('?') ? '&' : '?') + 'flow=' + FLOW;
}
export const roomUrl = () => withFlow(`../${FLOW || 'room-d'}/index.html?state=opening&enter`);
export const resultUrl = kind => withFlow(`../result-c/index.html?state=${kind}`);
export const judgmentUrl = draw => `../judge-a/index.html${draw ? '?state=draw' : ''}`;

/**
 * The room's entry. veil: a fixed element over the page, drawn as a black disc with a faint rim.
 * target(): { x, y, r } in viewport pixels, the void the disc closes onto.
 */
export function playEntry(veil, target, { ms = 1050, onDone } = {}) {
  const u = new URL(location.href);
  u.searchParams.delete('enter');
  history.replaceState(null, '', u);
  const finish = () => {
    veil.classList.add('gone');
    setTimeout(() => { document.documentElement.classList.remove('entering'); onDone?.(); }, 380);
  };
  if (!motionAllowed()) { finish(); return; }
  // Start large enough to cover every corner from the target's centre.
  const t1 = target();
  const R0 = Math.max(...[[0, 0], [innerWidth, 0], [0, innerHeight], [innerWidth, innerHeight]].map(([x, y]) => Math.hypot(x - t1.x, y - t1.y))) + 8;
  const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  let t0 = 0;
  const step = now => {
    t0 ||= now;
    const k = Math.min(1, (now - t0) / ms);
    const t = target();
    const r = t.r + (R0 - t.r) * (1 - ease(k));
    veil.style.background = `radial-gradient(circle at ${t.x}px ${t.y}px, #000 ${r - 1}px, rgba(236,230,216,${0.5 * ease(k)}) ${r}px, rgba(236,230,216,0) ${r + 7}px)`;
    if (k < 1) requestAnimationFrame(step); else finish();
  };
  requestAnimationFrame(step);
}

/** Lab-only: adds a button to the state bar while previewing the whole match. */
export function flowButton(label, onClick) {
  if (!FLOW) return;
  queueMicrotask(() => {
    const bar = document.querySelector('.lab-states');
    if (!bar) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'flow';
    b.textContent = label;
    b.addEventListener('click', onClick);
    bar.append(b);
  });
}
