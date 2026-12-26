// Measures every prototype: node design-lab/sounds/check.mjs
// Fails on clipping, clicks at either end, a silent or late sound, or one too deep for laptop speakers.
import './synth.js';
const { MOMENTS, STYLES, render, loudness } = globalThis.DialecticSounds;
let bad = 0;
/** Share of the energy above f Hz, by a steep high-pass filter. */
function above(x, f) {
  const k = Math.exp(-2 * Math.PI * f / 44100); let y = Float64Array.from(x), e0 = 0, e1 = 0;
  for (const v of y) e0 += v * v;
  for (let p = 0; p < 3; p++) { let x1 = 0, y1 = 0; y = y.map((v) => { y1 = k * (y1 + v - x1); x1 = v; return y1; }); }
  for (const v of y) e1 += v * v;
  return e1 / e0;
}
for (const id of Object.keys(MOMENTS)) for (const s of STYLES) {
  const t0 = performance.now(), { L, R, rate } = render(id, s), ms = performance.now() - t0;
  let peak = 0, at = 0, energy = 0, half = 0;
  for (let i = 0; i < L.length; i++) { const v = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (v > peak) { peak = v; at = i; } energy += v * v; }
  for (let i = 0, e = 0; i < L.length; i++) { e += Math.max(Math.abs(L[i]), Math.abs(R[i])) ** 2; if (e > energy * 0.95) { half = i; break; } }
  const first = L.findIndex((v, i) => Math.max(Math.abs(v), Math.abs(R[i])) > peak * 0.1), lap = above(L, 250), db = loudness(L, R);
  const faults = [!Number.isFinite(peak) && 'NaN', peak > 0.85 && 'clips', Math.abs(L[0]) > peak * 0.05 && 'click at start', Math.abs(L[L.length - 1]) > 1e-4 && 'click at end',
    lap < 0.12 && 'too deep for small speakers', !['enter', 'verdict'].includes(id) && first / rate > 0.25 && 'starts late', Math.abs(db - MOMENTS[id].level) > 1.5 && 'loudness off'].filter(Boolean);
  bad += faults.length;
  console.log(`${id.padEnd(8)}${s.padEnd(7)} ${(L.length / rate).toFixed(2)}s  95% by ${(half / rate).toFixed(2)}s  starts ${(first / rate).toFixed(3)}  peak ${peak.toFixed(2)} at ${(at / rate).toFixed(2)}s  ${db.toFixed(1)} dB  above 250 Hz ${(lap * 100).toFixed(0)}%  ${ms.toFixed(0)} ms  ${faults.join(', ')}`);
}
console.log(bad ? `${bad} faults` : 'no faults'); process.exitCode = bad ? 1 : 0;
