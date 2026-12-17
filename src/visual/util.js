// Formatting and colour helpers shared by the visual modules (from design-lab/shared/lab.js).

export { motionAllowed } from './motion.js';

export function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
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

export function fmtDelta(d) {
  if (d === null || d === undefined) return 'Unrated';
  if (d === 0) return '±0';
  return d > 0 ? `+${d}` : `−${Math.abs(d)}`;
}

export function inviteCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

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
