import { motionAllowed } from './util.js';

/* A faint light that trails the cursor through the dark, like a lamp carried slowly.
   It lags behind the pointer (a soft spring, so a quick flick leaves it catching up), swells a
   little while the pointer moves fast and settles when it stops. It sits just above the
   starfield and below all text, so it lights space rather than the words.

   The singularity swallows it: the light never reaches inside the void, which stays perfectly
   black, and the part of the horizon's ring nearest the light brightens a little, as if the
   light were being bent around the edge.

   Its colour is the singularity's own, read every frame: silver in the hero and the closing
   section, cobalt in between, changing as gradually as the page does.

   Mouse and trackpad only; touch and reduced motion get none. */

const SIZE = 300;              // the light's diameter, in CSS pixels
const BOX = 380;               // the canvas, with room for the light to swell
const bell = d => { const e = 1 - d * d; return Math.exp(-d * d * 3.2) * e * e; };   // 1 at the centre, 0 at the edge

/* The light is painted once, pixel by pixel, rather than drawn as a CSS gradient. A gradient
   this faint on near-black has only a few brightness steps to work with, so it shows as rings;
   here the falloff is a smooth bell with no corners, and a fine random grain (dithering) breaks
   up the steps so the eye sees a continuous fade. */
function paintMask(dpr) {
  const n = Math.round(SIZE * dpr);
  const canvas = document.createElement('canvas');
  canvas.width = n; canvas.height = n;
  const g = canvas.getContext('2d');
  const img = g.createImageData(n, n);
  const d = img.data, c = (n - 1) / 2;
  const PEAK = 0.13;                       // alpha at the centre
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const r = Math.hypot(i - c, j - c) / (n / 2);
      if (r >= 1) continue;
      const a = PEAK * bell(r);
      const k = (i + j * n) * 4;
      d[k] = d[k + 1] = d[k + 2] = 255;     // colourless: the tint is laid on afterwards
      d[k + 3] = Math.max(0, Math.min(255, Math.floor(a * 255 + Math.random())));
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

const hexRgb = h => { const n = parseInt(String(h).replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const mixRgb = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const luma = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/* Lays the page's current tint over the light: paler at the core, the tint itself toward the
   rim. Returns how strongly to draw it, so a bright silver reads no stronger than the cobalt. */
function tintGlow(out, mask, tint) {
  const rim = hexRgb(tint);
  const core = mixRgb(rim, [255, 255, 255], 0.45);
  const g = out.getContext('2d');
  const n = out.width;
  g.globalCompositeOperation = 'copy';
  g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = 'source-in';
  const grad = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  grad.addColorStop(0, `rgb(${core})`);
  grad.addColorStop(0.75, `rgb(${rim})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, n, n);
  g.globalCompositeOperation = 'source-over';
  return { core, strength: Math.min(1.15, Math.max(0.6, 160 / Math.max(luma(core), 1))) };
}

export function mountCursorGlow(cosmos, scope) {
  if (!motionAllowed() || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  const dpr = Math.min(devicePixelRatio || 1, 2);
  const mask = paintMask(dpr);
  const light = document.createElement('canvas');
  light.width = mask.width; light.height = mask.height;
  let tinted = '', look = null;
  const el = document.createElement('canvas');
  el.className = 'cursor-glow';
  el.setAttribute('aria-hidden', 'true');
  el.width = Math.round(BOX * dpr); el.height = Math.round(BOX * dpr);
  const g = el.getContext('2d');
  const sky = document.querySelector('.cosmos');
  if (sky) sky.after(el); else document.body.prepend(el);
  scope.add(() => { cancelAnimationFrame(raf); raf = 0; el.remove(); });

  let tx = innerWidth / 2, ty = innerHeight / 2;   // where the pointer is
  let x = tx, y = ty;                               // where the light is
  let swell = 0, shown = 0, want = 0;
  let raf = 0, last = 0;

  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, BOX, BOX);
    const S = SIZE * (1 + swell * 0.18), h = S / 2, c = BOX / 2;
    const v = cosmos?.drawn;
    const tint = v?.tint || '#3A4FB8';
    if (tint !== tinted) { look = tintGlow(light, mask, tint); tinted = tint; }
    g.globalAlpha = look.strength;
    g.drawImage(light, c - h, c - h, S, S);
    g.globalAlpha = 1;
    if (!v) return;
    // The horizon, in this canvas's coordinates (the sky canvas fills the window from its corner).
    const hx = v.x - (x - c), hy = v.y - (y - c), R = Math.max(v.radius, 0.5);
    const D0 = Math.hypot(hx - c, hy - c);
    if (D0 - R > h) return;                         // the light does not reach the void
    if (R * 0.985 - D0 > h) { g.clearRect(0, 0, BOX, BOX); return; }   // wholly inside it: swallowed

    // The void swallows the light: nothing inside the edge, with a one-pixel soft edge.
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(hx, hy, Math.max(R * 0.985 - 0.5, 0), 0, Math.PI * 2); g.fillStyle = '#000'; g.fill();
    const soft = g.createRadialGradient(hx, hy, Math.max(R * 0.985 - 0.5, 0), hx, hy, R + 0.5);
    soft.addColorStop(0, 'rgba(0,0,0,1)'); soft.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = soft;
    g.beginPath(); g.arc(hx, hy, R + 0.5, 0, Math.PI * 2); g.fill();

    // The ring catches the light where the light reaches it, brightest nearest the light.
    const ring = (v.core ?? 1) * (1 - (v.dissolve || 0)) * (v.fade ?? 1);
    if (ring < 0.02) return;
    let from = 0, span = Math.PI * 2;
    if (D0 > 0.5) {
      const cosA = (D0 * D0 + R * R - h * h) / (2 * D0 * R);
      if (cosA >= 1) return;
      if (cosA > -1) {
        const A = Math.acos(cosA), phi = Math.atan2(c - hy, c - hx);
        from = phi - A; span = 2 * A;
      }
    }
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    const N = 48, step = span / N;
    for (let k = 0; k < N; k++) {
      const th = from + (k + 0.5) * step;
      const px = hx + R * Math.cos(th), py = hy + R * Math.sin(th);
      const a = bell(Math.min(1, Math.hypot(px - c, py - c) / h)) * ring;
      if (a < 0.004) continue;
      g.beginPath(); g.arc(hx, hy, R + 1.5, th - step * 0.55, th + step * 0.55);
      g.strokeStyle = `rgba(${look.core}, ${(a * 0.09).toFixed(4)})`; g.lineWidth = 7; g.stroke();
      g.beginPath(); g.arc(hx, hy, R, th - step * 0.55, th + step * 0.55);
      g.strokeStyle = `rgba(236, 230, 216, ${(a * 0.3).toFixed(4)})`; g.lineWidth = 1.4; g.stroke();
    }
  }

  function tick(now) {
    raf = 0;
    if (scope.dead) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    // Follow with a lag of roughly a fifth of a second.
    const f = 1 - Math.exp(-dt * 5.5);
    const dx = tx - x, dy = ty - y;
    x += dx * f; y += dy * f;
    // Faster movement, slightly larger light; it eases back as the light catches up.
    const lag = Math.hypot(dx, dy);
    swell += (Math.min(lag / 260, 1) - swell) * (1 - Math.exp(-dt * 4));
    shown += (want - shown) * (1 - Math.exp(-dt * 3));
    el.style.transform = `translate3d(${(x - BOX / 2).toFixed(1)}px, ${(y - BOX / 2).toFixed(1)}px, 0)`;
    el.style.opacity = shown.toFixed(3);
    draw();
    // Keeps running while the light is on screen: the singularity moves under a still pointer
    // (scrolling, the debate), and the light has to follow its edge.
    if (shown > 0.002 || want) raf = requestAnimationFrame(tick);
    else last = 0;
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  scope.on(window, 'pointermove', e => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    if (!want) { // first sight of the pointer: start the light where it is, not across the screen
      if (shown < 0.01) { x = e.clientX; y = e.clientY; }
      want = 1;
    }
    tx = e.clientX; ty = e.clientY;
    kick();
  }, { passive: true });
  // Leaving the window (or switching tabs) lets the light fade where it is.
  scope.on(document.documentElement, 'pointerleave', () => { want = 0; kick(); });
  scope.on(window, 'blur', () => { want = 0; kick(); });
}
