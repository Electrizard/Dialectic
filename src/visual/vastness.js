// Round four: helpers for the debate endings, where everything recedes into a singularity.

/**
 * A curve from a velocity profile: v(x) on 0..1 is integrated and normalised, so the result
 * runs from 0 to 1 at the speed v describes. Used in log-scale, it gives a zoom whose rate,
 * not its size, follows the profile: the acceleration reads the same at every scale.
 */
export function curveFrom(v, n = 600) {
  const acc = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) acc[i] = acc[i - 1] + v((i - 0.5) / n);
  const total = acc[n] || 1;
  return x => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const f = x * n, i = Math.floor(f);
    return (acc[i] + (acc[Math.min(n, i + 1)] - acc[i]) * (f - i)) / total;
  };
}

/**
 * A zoom (in log scale) that launches: from rest its speed leaps toward its top, closing three
 * quarters of the gap in about a second (time constant `launch`), the acceleration falling away
 * as it nears the top; it runs on near that speed and settles over the last `settle` seconds.
 * Returns tau (seconds, 0..T) -> log distance, 0..lmax.
 */
export function launchZoom(T, lmax, { launch = 0.72, settle = 1.6 } = {}) {
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const curve = curveFrom(x => { const t = x * T; return (1 - Math.exp(-t / launch)) * (1 - smooth(T - settle, T, t)); }, 3000);
  return tau => curve(Math.min(1, Math.max(0, tau / T))) * lmax;
}

/** A small seeded generator, so the sky is the same on every visit. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The singularity once it is only a few pixels across: a black core, a thin ivory ring and a
 * faint cobalt atmosphere. The WebGL ring cannot be drawn this small, so this takes over.
 */
export function drawSingularity(g, x, y, r, alpha = 1) {
  if (alpha <= 0.002) return;
  const rr = Math.max(r, 1.6);
  const halo = Math.max(rr * 8, 22);
  const atm = g.createRadialGradient(x, y, rr, x, y, halo);
  atm.addColorStop(0, `rgba(170, 184, 245, ${0.32 * alpha})`);
  atm.addColorStop(0.35, `rgba(120, 140, 230, ${0.08 * alpha})`);
  atm.addColorStop(1, 'rgba(58, 79, 184, 0)');
  g.fillStyle = atm;
  g.beginPath(); g.arc(x, y, halo, 0, Math.PI * 2); g.fill();
  g.fillStyle = `rgba(0, 0, 0, ${alpha})`;
  g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
  g.strokeStyle = `rgba(236, 230, 216, ${0.92 * alpha})`;
  g.lineWidth = Math.max(0.9, rr * 0.22);
  g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.stroke();
}

export const INK = [236, 230, 216];
export const COBALT = [176, 190, 246];
export const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a.toFixed(3)})`;
