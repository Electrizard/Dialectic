/* Dialectic sound prototypes: ten moments, three styles each, all made here from sine waves and
   filtered noise (no recordings, so nothing to license). A plain script, so index.html also works
   opened from disk, and check.mjs can run it in Node.

   DialecticSounds.render('found', 'bronze') -> { L, R, rate }

   Pitches come from one set, D A E: open fifths, with no major or minor third, so nothing sounds
   happy or sad. Times marked [ui] are the app's own animation timings. */
(function (root) {
  const RATE = 44100, TAU = Math.PI * 2;
  const D3 = 146.83, A3 = 220, D4 = 293.66, E4 = 329.63, A4 = 440, D5 = 587.33, E5 = 659.26, A5 = 880, D6 = 1174.66;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const bell = (u, peak) => (u < peak ? Math.sin((u / peak) * Math.PI / 2) ** 2 : Math.cos(((u - peak) / (1 - peak)) * Math.PI / 2) ** 2);

  /* ---------- The bench: dry sound, and what is sent to the room ---------- */
  class Mix {
    constructor(seconds, seed) {
      this.n = Math.ceil(seconds * RATE);
      [this.L, this.R, this.sL, this.sR] = Array.from({ length: 4 }, () => new Float32Array(this.n));
      this.seed = seed;
    }
    rand() { let t = (this.seed += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    put(i, v, pan, send) {
      if (i < 0 || i >= this.n) return;
      const a = (pan + 1) * Math.PI / 4, l = v * Math.cos(a), r = v * Math.sin(a);
      this.L[i] += l; this.R[i] += r; this.sL[i] += l * send; this.sR[i] += r * send;
    }
    /* A struck sine: quick rise, exponential fall. bend: starts that much higher and drops into place. */
    ping({ t = 0, f, g = 1, tau = 0.1, rise = 0.002, pan = 0, send = 0.2, bend = 0, bendTau = 0.015 }) {
      const s = Math.round(t * RATE), len = Math.min(this.n - s, Math.ceil((rise + tau * 9) * RATE));
      let ph = 0;
      for (let i = 0; i < len; i++) {
        const x = i / RATE;
        ph += TAU * f * (1 + bend * Math.exp(-x / bendTau)) / RATE;
        this.put(s + i, g * Math.sin(ph) * (x < rise ? Math.sin((x / rise) * Math.PI / 2) ** 2 : Math.exp(-(x - rise) / tau)), pan, send);
      }
    }
    /* A tone that swells and leaves; pitch, loudness and place can all move (u runs 0 to 1). */
    swell({ t = 0, dur, f, g = 1, peak = 0.5, env, pan = 0, send = 0.4, parts = [1, 0.35, 0.12] }) {
      const s = Math.round(t * RATE), len = Math.round(dur * RATE), F = typeof f === 'function' ? f : () => f, P = typeof pan === 'function' ? pan : () => pan;
      const ph = parts.map(() => [0, 1]);
      for (let i = 0; i < len; i++) {
        const u = i / len, hz = F(u);
        let v = 0;
        parts.forEach((a, k) => {
          ph[k][0] += TAU * (hz * (k + 1) + 0.4) / RATE; ph[k][1] += TAU * (hz * (k + 1) - 0.4) / RATE;
          v += a * 0.5 * (Math.sin(ph[k][0]) + Math.sin(ph[k][1]));
        });
        this.put(s + i, g * v * (env ? env(u) : bell(u, peak)), P(u), send);
      }
    }
    /* Air: noise through a moving filter. q: higher is more of a whistle. */
    air({ t = 0, dur, f, q = 0.9, g = 1, peak = 0.5, env, pan = 0, send = 0.3, low = false }) {
      const s = Math.round(t * RATE), len = Math.round(dur * RATE), F = typeof f === 'function' ? f : () => f, P = typeof pan === 'function' ? pan : () => pan;
      let a = 0, b = 0;
      for (let i = 0; i < len; i++) {
        const u = i / len, w = Math.tan(Math.PI * Math.min(F(u), 16000) / RATE), k = 1 / q, h = 1 / (1 + w * (w + k));
        const x = this.rand() * 2 - 1, v3 = x - b, v1 = h * (a + w * v3), v2 = b + w * v1;
        a = 2 * v1 - a; b = 2 * v2 - b;
        this.put(s + i, g * (low ? v2 : v1 * k) * (env ? env(u) : bell(u, peak)), P(u), send);
      }
    }
    /* ---------- The three materials ---------- */
    /* Stone: a slab knocked once. Uneven overtones that die at once, a body and a tiny contact click. */
    stone(t, f, g, { pan = 0, send = 0.18, bright = 1, len = 1 } = {}) {
      const up = clamp(260 / f, 1, 2.6);   // deep strikes lean on overtones that small speakers can play
      [[1, 1 / up, 0.055], [2.42, 0.5 * bright * up, 0.026 * up], [3.91, 0.26 * bright * up, 0.013 * up], [6.13, 0.12 * bright, 0.007]]
        .forEach(([r, a, tau]) => this.ping({ t, f: f * r, g: g * a, tau: tau * len, rise: 0.0012, pan, send, bend: 0.04 }));
      this.ping({ t, f: f * 0.5, g: g * 0.55 / up ** 2, tau: 0.05 * len, rise: 0.002, pan, send, bend: 0.5, bendTau: 0.012 });
      this.air({ t, dur: 0.014, f: 2300, q: 0.8, g: g * 0.5 * bright, env: (u) => Math.exp(-u * 6), pan, send });
    }
    /* Bronze: a bowl touched with a soft mallet. Two near-equal tones beat slowly against each other. */
    bronze(t, f, g, { tau = 0.9, pan = 0, send = 0.4, soft = 0.004, bright = 1 } = {}) {
      const up = clamp(300 / f, 1, 2.1), deep = up - 1;   // as for stone
      [[1, 0.55 / up, 1, 0.45], [1, 0.45 / up, 1, -0.45], [2, 0.6 * deep, 0.8, 0.5], [2.74, 0.26 * bright * up, 0.42, 0.6], [4, 0.22 * deep, 0.5, 0], [5.18, 0.08 * bright * up, 0.2, 0], [0.5, 0.2 / up ** 3, 0.7, 0]]
        .forEach(([r, a, k, off]) => this.ping({ t, f: f * r + off, g: g * a, tau: tau * k, rise: soft, pan, send }));
      this.air({ t, dur: 0.03, f: 900, g: g * 0.22, env: (u) => Math.exp(-u * 5), pan, send });
    }
    /* Void: a deep soft bump. The octave above it carries on speakers too small for the bass. */
    bump(t, f, g, { pan = 0, send = 0.4, tau = 0.16, air = 0.25 } = {}) {
      const up = clamp(230 / f, 1, 1.7);
      [[1, 1 / up, 1], [2, 0.6 * up, 0.8], [3, 0.3 * up, 0.6], [4, 0.14 * up, 0.4], [5, 0.06 * up, 0.3]].forEach(([r, a, k]) => this.ping({ t, f: f * r, g: g * a, tau: tau * k, rise: 0.012, pan, send, bend: 0.25, bendTau: 0.03 }));
      if (air) this.air({ t, dur: 0.12, f: 700, q: 0.7, g: g * air, peak: 0.15, pan, send });
    }
  }

  /* ---------- The room: one reverb for everything, so all thirty share a space ---------- */
  function reverb(input, size, spread) {
    const out = new Float32Array(input.length);
    for (const d0 of [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617]) {
      const d = d0 + spread, buf = new Float32Array(d); let p = 0, lp = 0;
      for (let i = 0; i < input.length; i++) { const y = buf[p]; lp = y * 0.62 + lp * 0.38; buf[p] = input[i] + lp * size; out[i] += y / 8; if (++p === d) p = 0; }
    }
    for (const d0 of [556, 441, 341]) {
      const d = d0 + spread, buf = new Float32Array(d); let p = 0;
      for (let i = 0; i < out.length; i++) { const y = buf[p]; buf[p] = out[i] + y * 0.5; out[i] = y - out[i]; if (++p === d) p = 0; }
    }
    return out;
  }

  /* How loud a sound seems: the loudest tenth of a second, counting deep bass less, as ears do. */
  function loudness(L, R) {
    const k = Math.exp(-TAU * 180 / RATE), w = Math.round(RATE * 0.1), sq = new Float32Array(L.length);
    for (const ch of [L, R]) { let x1 = 0, y1 = 0, z1 = 0, y2 = 0; for (let i = 0; i < ch.length; i++) { const y = k * (y1 + ch[i] - x1); x1 = ch[i]; const z = k * (y2 + y - z1); z1 = y; y1 = y; y2 = z; sq[i] += z * z / 2; } }
    let sum = 0, top = 0;
    for (let i = 0; i < sq.length; i++) { sum += sq[i] - (i >= w ? sq[i - w] : 0); top = Math.max(top, sum); }
    return 10 * Math.log10(top / w + 1e-12);
  }

  /* ---------- The ten moments ---------- */
  const ENTER = { push: 0.35, black: 1.3, open: 1.36, land: 2.41 };            // [ui] MatchFound pull..end, then Room's 1050 ms opening
  const WEIGH = { move: 0.15, draw: 0.85, drawn: 1.4, drop: 1.35, rest: 2.65 };  // [ui] Result.tsx T
  const drops = (m, hit) => {                                                    // dots fall into both pans as the beam tips
    for (let i = 0; i < 12; i++) hit(WEIGH.drop + 0.06 + i * 0.1 + (m.rand() - 0.5) * 0.035, i % 2 ? 0.55 : -0.55, i);
  };

  const MOMENTS = {
    press: { name: 'Button press', level: -31, len: 0.8, size: 0.6, wet: 0.35,
      stone: (m) => { m.stone(0, 430, 1, { bright: 0.55, len: 0.6 }); },
      bronze: (m) => { m.bronze(0, D5, 1, { tau: 0.07, bright: 0.7, send: 0.3 }); },
      void: (m) => { m.bump(0, A3, 1, { tau: 0.045, send: 0.3, air: 0.35 }); } },

    search: { name: 'Search begins', level: -27, len: 2.6, size: 0.82, wet: 0.7,
      stone: (m) => {
        m.air({ dur: 0.62, f: (u) => lerp(900, 380, u), q: 1.6, g: 0.55, env: (u) => bell(u, 0.35) * (0.65 + 0.35 * Math.sin(u * 95) * Math.sin(u * 41)), send: 0.3 });
        m.stone(0.6, 233, 0.8, { bright: 0.6, len: 1.4, send: 0.45 });
      },
      bronze: (m) => {
        m.swell({ dur: 0.75, f: A4, g: 0.35, peak: 0.85, parts: [1, 0, 0.12] });
        m.bronze(0.66, D4, 0.8, { tau: 0.6, soft: 0.02, bright: 0.6 });
      },
      void: (m) => {
        m.air({ dur: 0.95, f: (u) => lerp(1500, 340, u ** 0.7), q: 1.3, g: 0.6, peak: 0.6, send: 0.5 });
        m.swell({ dur: 1.15, f: (u) => lerp(A3 * 1.06, D3, clamp(u * 1.4)), g: 0.55, peak: 0.55, parts: [0.8, 0.7, 0.35, 0.12] });
      } },

    found: { name: 'Match found', level: -18, len: 4, size: 0.86, wet: 0.8,
      stone: (m) => {
        m.stone(0, D4, 0.85, { pan: -0.6, len: 1.3, send: 0.3 });
        m.stone(0.19, A4, 0.85, { pan: 0.6, len: 1.3, send: 0.3 });
        m.stone(0.46, D3 * 1.5, 1, { len: 2.4, send: 0.7, bright: 0.7 });
        m.ping({ t: 0.46, f: D4, g: 0.3, tau: 0.45, send: 0.8 });
      },
      bronze: (m) => {
        m.bronze(0, D4, 0.75, { pan: -0.6, tau: 0.9 });
        m.bronze(0.21, A4, 0.75, { pan: 0.6, tau: 0.9 });
        m.bronze(0.5, D3, 0.7, { tau: 1.3, send: 0.6 }); m.bronze(0.5, D5, 0.3, { tau: 0.8, send: 0.6 });
      },
      void: (m) => {
        m.swell({ dur: 1.5, f: D4, g: 0.6, peak: 0.36, pan: (u) => -0.9 * (1 - clamp(u * 2.8)), send: 0.5 });
        m.swell({ dur: 1.5, f: A4, g: 0.45, peak: 0.36, pan: (u) => 0.9 * (1 - clamp(u * 2.8)), send: 0.5 });
        m.air({ dur: 0.6, f: (u) => lerp(500, 1700, u), q: 1.2, g: 0.35, peak: 0.88, send: 0.5 });
        m.bump(0.52, D3, 0.9, { tau: 0.5, send: 0.7 });
      } },

    enter: { name: 'Entering the room', level: -20, len: 5, size: 0.87, wet: 0.75,
      stone: (m) => {
        m.air({ dur: ENTER.black, f: (u) => lerp(160, 900, u ** 2.4), q: 1.1, g: 0.8, env: (u) => u ** 2.2 * (0.75 + 0.25 * Math.sin(u * u * 170)) * clamp((1 - u) * 40), send: 0.25 });
        m.stone(ENTER.black, 123, 1.1, { len: 3, send: 0.8, bright: 0.6 });
        m.stone(ENTER.land, 330, 0.3, { len: 1, send: 0.4, bright: 0.5 });
      },
      bronze: (m) => {
        [[D4, 0.45], [A4, 0.35], [E5, 0.14]].forEach(([f, g]) => m.swell({ dur: ENTER.black, f, g, env: (u) => u ** 3 * clamp((1 - u) * 40), parts: [1, 0, 0.1], send: 0.2 }));
        m.bronze(ENTER.open, D3, 0.9, { tau: 1.2, send: 0.6, bright: 1.2 });
        m.bronze(ENTER.land, A4, 0.2, { tau: 0.5, send: 0.6 });
      },
      void: (m) => {
        m.air({ dur: ENTER.black, f: (u) => lerp(260, 3200, u ** 2.6), q: 1.1, g: 0.7, env: (u) => u ** 2 * clamp((1 - u) * 30), send: 0.12 });
        m.swell({ dur: ENTER.black, f: (u) => lerp(A3, 73, u ** 1.5), g: 0.8, env: (u) => u ** 1.4 * clamp((1 - u) * 30), parts: [0.7, 0.8, 0.6, 0.35, 0.15], send: 0.12 });
        m.air({ t: ENTER.open + 0.06, dur: 1.7, f: (u) => lerp(1100, 260, u), q: 0.8, g: 0.34, peak: 0.2, send: 0.6 });
        m.swell({ t: ENTER.open + 0.06, dur: 2, f: D3, g: 0.34, peak: 0.3, parts: [0.6, 0.7, 0.35, 0.12], send: 0.6 });
      } },

    sent: { name: 'Your argument is sent', level: -24, len: 1.4, size: 0.7, wet: 0.5,
      stone: (m) => { m.stone(0, 247, 1, { len: 1.2, pan: -0.12 }); m.stone(0.052, 185, 0.4, { len: 1, bright: 0.4 }); },
      bronze: (m) => { m.bronze(0, A3, 0.9, { tau: 0.17, bright: 0.9, send: 0.3 }); m.ping({ t: 0, f: D5, g: 0.13, tau: 0.09 }); },
      void: (m) => { m.air({ dur: 0.2, f: (u) => lerp(500, 1500, u), q: 1.1, g: 0.45, peak: 0.6, pan: -0.15 }); m.bump(0.15, 165, 0.9, { tau: 0.1, air: 0.15 }); } },

    turn: { name: 'Their argument arrives: your turn', level: -21, len: 2.4, size: 0.8, wet: 0.6,
      stone: (m) => { m.stone(0, 247, 0.65, { pan: 0.3, bright: 0.7 }); m.stone(0.13, 370, 1, { len: 1.6, send: 0.4 }); },
      bronze: (m) => { m.bronze(0, A4, 0.5, { pan: 0.3, tau: 0.35 }); m.bronze(0.15, D5, 0.8, { tau: 0.6 }); },
      void: (m) => {
        m.swell({ dur: 0.55, f: (u) => lerp(A3, D4, clamp(u * 1.8)), g: 0.7, peak: 0.5, pan: (u) => 0.5 * (1 - u), parts: [1, 0.45, 0.18] });
        m.bump(0.3, D4, 0.55, { tau: 0.22, send: 0.6, air: 0.2 });
      } },

    low: { name: 'Twenty seconds left', level: -21, len: 2, size: 0.68, wet: 0.45,
      stone: (m) => { [0, 0.25, 0.5].forEach((t, i) => m.stone(t, i === 2 ? 392 : 523, i === 2 ? 1 : 0.8, { len: i === 2 ? 1.1 : 0.7, bright: 1.1 })); },
      bronze: (m) => { [0, 0.3].forEach((t, i) => { m.bronze(t, D5, 0.8 - i * 0.15, { tau: 0.2 + i * 0.12 }); m.ping({ t, f: D5 * 1.0595, g: 0.26, tau: 0.16 + i * 0.1 }); }); },
      void: (m) => { [0, 0.21].forEach((t, i) => m.bump(t, i ? 138 : 155, i ? 0.8 : 1, { tau: 0.11, air: 0.3, send: 0.3 })); [0.72, 0.93].forEach((t, i) => m.bump(t, i ? 138 : 155, i ? 0.55 : 0.7, { tau: 0.11, air: 0.3, send: 0.3 })); } },

    ask: { name: 'Something needs an answer', level: -23, len: 2, size: 0.76, wet: 0.55,
      stone: (m) => { m.stone(0, 311, 0.9, { pan: 0.25, bright: 0.45, len: 1.1 }); m.stone(0.16, 311, 0.8, { pan: 0.25, bright: 0.45, len: 1.1 }); },
      bronze: (m) => { m.bronze(0, D4, 0.7, { pan: 0.2, tau: 0.25 }); m.bronze(0.17, E4, 0.8, { pan: 0.2, tau: 0.6 }); },
      void: (m) => { m.swell({ dur: 0.75, f: (u) => lerp(A3, E4, clamp((u - 0.15) * 1.7) ** 1.3), g: 0.75, peak: 0.55, parts: [1, 0.4, 0.15], pan: 0.2 }); } },

    over: { name: 'The debate ends', level: -21, len: 5, size: 0.88, wet: 0.8,
      stone: (m) => { m.stone(0, 165, 1.1, { len: 3.2, send: 0.8, bright: 0.8 }); m.stone(0.035, 110, 0.5, { len: 2.6, send: 0.6, bright: 0.5 }); },
      bronze: (m) => { m.bronze(0, D3, 1, { tau: 1.6, send: 0.55, bright: 1.3 }); m.bronze(0, A3, 0.35, { tau: 1.1, send: 0.55 }); },
      void: (m) => {
        m.bump(0, A3 / 2, 0.6, { tau: 0.4, send: 0.6 });
        m.swell({ dur: 2.8, f: (u) => lerp(A3, D3, clamp(u * 2.2) ** 0.8), g: 0.6, peak: 0.16, parts: [0.7, 0.7, 0.35, 0.12], send: 0.6 });
        m.air({ dur: 2.2, f: (u) => lerp(1200, 220, u ** 0.6), q: 0.8, g: 0.28, peak: 0.12, send: 0.6 });
      } },

    verdict: { name: 'The verdict is weighed', level: -21, len: 6, size: 0.86, wet: 0.7,
      stone: (m) => {
        m.air({ t: WEIGH.draw, dur: 0.55, f: 520, q: 2, g: 0.16, peak: 0.6, env: (u) => bell(u, 0.6) * (0.7 + 0.3 * Math.sin(u * 120)) });
        drops(m, (t, pan, i) => m.stone(t, 560 + (i * 7 % 5) * 46, 0.17 + 0.008 * i, { pan, len: 0.55, bright: 0.8 }));
        m.stone(WEIGH.rest, D3, 1, { len: 2.6, send: 0.75, bright: 0.6 });
      },
      bronze: (m) => {
        m.swell({ t: WEIGH.draw, dur: 0.9, f: D4, g: 0.14, peak: 0.6, parts: [1, 0, 0.15] });
        drops(m, (t, pan, i) => m.bronze(t, [D5, A5, E5, D5, A4, D6][i % 6], 0.15, { pan, tau: 0.13, bright: 0.6 }));
        m.bronze(WEIGH.rest, D3, 0.9, { tau: 1.5, send: 0.6, bright: 1.2 }); m.bronze(WEIGH.rest, A3, 0.55, { tau: 1.3, send: 0.6 });
      },
      void: (m) => {
        m.air({ t: WEIGH.move, dur: 2.4, f: (u) => lerp(300, 1300, u ** 1.5), q: 1, g: 0.22, peak: 0.86, send: 0.5 });
        drops(m, (t, pan, i) => m.bump(t, 210 + (i % 3) * 18, 0.17, { pan, tau: 0.05, air: 0.3 }));
        m.bump(WEIGH.rest, D3, 0.7, { tau: 0.5, send: 0.7 });
        m.swell({ t: WEIGH.rest - 0.08, dur: 2.4, f: D3, g: 0.4, peak: 0.14, parts: [0.6, 0.7, 0.4, 0.15], send: 0.6 });
        m.swell({ t: WEIGH.rest - 0.08, dur: 2.2, f: A3, g: 0.22, peak: 0.16, parts: [1, 0.3], send: 0.6 });
      } },
  };
  const STYLES = ['stone', 'bronze', 'void'];

  function render(id, style) {
    const o = MOMENTS[id], m = new Mix(o.len, 1000 + Object.keys(MOMENTS).indexOf(id) * 31 + STYLES.indexOf(style) * 7);
    o[style](m);
    const room = o.wet * Math.min(1, (1 - o.size) * 3.4);   // a longer echo is a quieter one: the strike stays in front
    const wet = [reverb(m.sL, o.size, 0), reverb(m.sR, o.size, 23)], hp = Math.exp(-TAU * 38 / RATE);
    const out = [m.L, m.R].map((dry, c) => {
      const y = new Float32Array(m.n); let x1 = 0, y1 = 0;
      for (let i = 0; i < m.n; i++) { const x = dry[i] + wet[c][i] * room; y1 = hp * (y1 + x - x1); x1 = x; y[i] = y1; }
      return y;
    });
    // One loudness for all three styles of a moment; then never above -1.5 dB, and a clean end.
    let k = 10 ** ((o.level - loudness(...out)) / 20), top = 0;
    for (const ch of out) for (const v of ch) top = Math.max(top, Math.abs(v));
    k = Math.min(k, 0.84 / top);
    let last = 0;
    for (const ch of out) for (let i = 0; i < m.n; i++) { ch[i] *= k; if (Math.abs(ch[i]) > top * k * 0.0016) last = Math.max(last, i); }
    const n = Math.min(m.n, last + 2000), fade = Math.min(n, 3000);
    const [L, R] = out.map((ch) => { const c = ch.slice(0, n); for (let i = 0; i < fade; i++) c[n - 1 - i] *= i / fade; return c; });
    return { L, R, rate: RATE };
  }

  root.DialecticSounds = { MOMENTS, STYLES, ENTER, WEIGH, render, loudness };
})(globalThis);
