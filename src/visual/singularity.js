// The singularity: a WebGL fragment shader that draws Dialectic's event horizon.
// A true-black void, a warped ivory ring, a halftone field that thins outward,
// three layers of orbiting dust, and a slow lensing brightness drift.
// No libraries. Falls back to a CSS eclipse when WebGL is unavailable.

import { motionAllowed } from './util.js';

const VERT = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2  uRes;
uniform float uTime;
uniform float uDpr;
uniform vec2  uCenter;     // device px, origin bottom-left
uniform float uRadius;     // device px
uniform float uDissolve;   // 0..1  ring and dots break apart
uniform float uDisperse;   // -0.5..1  field pushed outward (positive) or pulled in (negative)
uniform float uFade;       // 0..1  overall brightness
uniform float uGlow;
uniform float uCore;
uniform float uHalftone;
uniform float uDot;        // halftone cell size in css px
uniform float uDust;
uniform float uLens;
uniform float uWarp;
uniform float uSpread;     // how far the halftone field reaches, relative to radius
uniform float uSky;        // broad atmospheric light around the horizon
uniform float uScale;      // camera scale for the dust (1 = as designed); the endings shrink it with the zoom
uniform float uField;      // css px: dust beyond this distance from the centre is not drawn (the endings' receding field)
uniform vec3  uInk;
uniform vec3  uTint;
uniform vec3  uBase;      // ambient ground colour, brightest near the centre

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Periodic in angle: sample noise on the unit circle so the ring closes seamlessly.
float warp(float a, float t) {
  vec2 c = vec2(cos(a), sin(a));
  return noise(c * 1.7 + vec2(t * 0.035, -t * 0.028)) * 0.62
       + noise(c * 4.3 - vec2(t * 0.05, t * 0.02)) * 0.38;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 p = frag - uCenter;
  float r = length(p);
  float a = atan(p.y, p.x);
  float R = uRadius * (1.0 + uWarp * (warp(a, uTime) - 0.5));
  float d = (r - R) / max(uRadius, 1.0);
  float outside = smoothstep(-0.006, 0.002, d);

  // Lensing: one flank of the ring is brighter, and the bright side drifts very slowly.
  float beam = 1.0 + uLens * cos(a - 2.1 - uTime * 0.018);

  float live = 1.0 - uDissolve;

  // Core ring: sharp toward the void, softer outward.
  float cw = 0.0075;
  float core = d < 0.0 ? exp(-pow(d / (cw * 0.55), 2.0)) : exp(-pow(d / (cw * 2.4), 2.0));
  core *= uCore * live * live;
  // Faint photon ring just inside the edge.
  float photon = exp(-pow((d + 0.03) / 0.0035, 2.0)) * 0.16 * uCore * live;

  // Glow.
  float glow = d > 0.0
    ? exp(-d / 0.12) * 0.55 + exp(-d / 0.55) * 0.16
    : exp(d / 0.008) * 0.35;
  glow *= uGlow * (1.0 - 0.75 * uDissolve);
  float sky = exp(-max(d, 0.0) / 0.9) * uSky * outside;

  // Halftone field.
  float hs = uDot * uDpr;
  vec2 g = frag / hs;
  vec2 cell = floor(g);
  vec2 cc = (cell + 0.5) * hs - uCenter;
  float rc = length(cc);
  float ac = atan(cc.y, cc.x);
  float h = hash(cell);
  float Rc = uRadius * (1.0 + uWarp * (warp(ac, uTime) - 0.5));
  float disp = 1.0 + uDisperse * (0.35 + 1.3 * h);
  float rr = rc / max(disp, 0.2);
  float dc = (rr - Rc) / max(uRadius, 1.0);
  float field = exp(-max(dc, 0.0) / uSpread) * smoothstep(-0.015, 0.004, dc);
  field *= mix(0.82, 1.12, noise(cc / max(uRadius * 0.09, 1.0) + uTime * 0.04));
  field *= mix(1.0, beam, 0.6);
  field *= step(uDissolve * 1.02, h);           // dissolving removes cells at random
  float rad = 0.5 * sqrt(clamp(field, 0.0, 1.0));
  float dd = length(fract(g) - 0.5);
  float px = 1.0 / hs;
  // Dots smaller than about a pixel would blur into grey haze, so they fade out instead.
  float tone = smoothstep(rad + px, rad - px, dd) * smoothstep(0.05, 0.13, rad) * uHalftone * outside;

  // Dust: three layers at different scales and orbital speeds for depth.
  float dust = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float sc = (13.0 + fi * 11.0) * uDpr * uScale;
    float ang = uTime * (0.012 - fi * 0.0035);
    float cs = cos(ang), sn = sin(ang);
    float k = 1.0 + uDisperse * (0.9 + fi * 0.9);
    vec2 q = mat2(cs, -sn, sn, cs) * p / max(k, 0.2);
    vec2 cq = floor(q / sc);
    float hq = hash(cq + fi * 17.13);
    vec2 pos = (cq + 0.15 + 0.7 * vec2(hash(cq + 3.1 + fi), hash(cq + 7.7 + fi))) * sc;
    float rq = length(pos);
    float dens = exp(-max(rq - uRadius, 0.0) / (uRadius * (0.55 + fi * 0.35))) * 0.85 + 0.05;
    dens *= smoothstep(uRadius * 0.99, uRadius * 1.04, rq);
    dens *= 1.0 - smoothstep(uField * 0.55 * uDpr, uField * uDpr, rq);
    float present = step(1.0 - dens * uDust, hq);
    float size = (0.55 + 0.8 * hash(cq + 11.0)) * uDpr * (1.0 - fi * 0.22) * uScale;
    float dist = length(q - pos) * k;
    float tw = 0.65 + 0.35 * sin(uTime * 0.5 + hq * 40.0);
    dust += present * smoothstep(size + 0.9 * uDpr, size - 0.2, dist) * tw * (0.75 - fi * 0.18);
  }
  dust *= outside;

  vec3 col = uInk * (core * 1.35 + photon + tone * 0.92 + dust)
           + mix(uInk, uTint, 0.55) * glow * beam
           + uTint * sky;
  col *= uFade;
  col += uBase * (0.55 + 0.9 * exp(-r / (max(uRes.x, uRes.y) * 0.45))) * outside;
  col += (hash(frag + fract(uTime)) - 0.5) / 255.0;   // dither against banding
  gl_FragColor = vec4(col, 1.0);
}
`;

const DEFAULTS = {
  ink: '#ECE6D8',
  tint: '#7F8FB5',
  glow: 0.9,
  core: 1.0,
  halftone: 1.0,
  dot: 6,
  dust: 0.6,
  lens: 0.35,
  warp: 0.03,
  spread: 0.32,
  sky: 0.0,
  scale: 1,
  field: 1e6,
  base: '#000000',
  speed: 1,
  maxDpr: 1.5,
  smoothing: 0.09,
};

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

/**
 * createSingularity(canvas, options)
 * State is set in CSS pixels relative to the canvas: { x, y, radius, dissolve, disperse, fade }.
 * Returns { set(state, immediate), setStyle(partialOptions), destroy() }.
 */
export function createSingularity(canvas, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const animate = motionAllowed() && o.animate !== false;
  const target = { x: 0, y: 0, radius: 100, dissolve: 0, disperse: 0, fade: 1, ...(o.state || {}) };
  const cur = { ...target };
  let time = o.startTime ?? 37.0;
  let w = 0, h = 0, dpr = 1;
  let raf = 0, last = 0, visible = true, dirty = true, destroyed = false;

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
  if (!gl) return fallback(canvas, target);

  const prog = link(gl, VERT, FRAG);
  if (!prog) return fallback(canvas, target);
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U = {};
  for (const n of ['uRes', 'uTime', 'uDpr', 'uCenter', 'uRadius', 'uDissolve', 'uDisperse', 'uFade', 'uGlow',
    'uCore', 'uHalftone', 'uDot', 'uDust', 'uLens', 'uWarp', 'uSpread', 'uSky', 'uScale', 'uField', 'uInk', 'uTint', 'uBase']) {
    U[n] = gl.getUniformLocation(prog, n);
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    // Cap total pixels so very large screens stay smooth.
    const budget = 2.6e6;
    dpr = Math.min(window.devicePixelRatio || 1, o.maxDpr);
    if (rect.width * rect.height * dpr * dpr > budget) dpr = Math.sqrt(budget / Math.max(rect.width * rect.height, 1));
    w = Math.max(1, Math.round(rect.width * dpr));
    h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    dirty = true;
    kick();
  }

  function draw() {
    gl.uniform2f(U.uRes, w, h);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uDpr, dpr);
    gl.uniform2f(U.uCenter, cur.x * dpr, h - cur.y * dpr);
    gl.uniform1f(U.uRadius, Math.max(cur.radius, 0.5) * dpr);
    gl.uniform1f(U.uDissolve, cur.dissolve);
    gl.uniform1f(U.uDisperse, cur.disperse);
    gl.uniform1f(U.uFade, cur.fade);
    gl.uniform1f(U.uGlow, o.glow);
    gl.uniform1f(U.uCore, o.core);
    gl.uniform1f(U.uHalftone, o.halftone);
    gl.uniform1f(U.uDot, o.dot);
    gl.uniform1f(U.uDust, o.dust);
    gl.uniform1f(U.uLens, o.lens);
    gl.uniform1f(U.uWarp, o.warp);
    gl.uniform1f(U.uSpread, o.spread);
    gl.uniform1f(U.uSky, o.sky);
    gl.uniform1f(U.uScale, Math.max(o.scale, 0.01));
    gl.uniform1f(U.uField, o.field);
    gl.uniform3fv(U.uInk, hexToRgb(o.ink));
    gl.uniform3fv(U.uTint, hexToRgb(o.tint));
    gl.uniform3fv(U.uBase, hexToRgb(o.base));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function settle() {
    let moving = false;
    for (const k of Object.keys(target)) {
      const diff = target[k] - cur[k];
      if (Math.abs(diff) > 0.0005 * (k === 'x' || k === 'y' || k === 'radius' ? 100 : 1)) {
        cur[k] += diff * (animate ? o.smoothing * 2.2 : 1);
        moving = true;
      } else cur[k] = target[k];
    }
    return moving;
  }

  function frame(now) {
    raf = 0;
    if (destroyed) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    if (animate) time += dt * o.speed;
    const moving = settle();
    if (visible && (animate || moving || dirty)) { draw(); dirty = false; }
    if (visible && (animate || moving)) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  function kick() { if (!raf && !destroyed) raf = requestAnimationFrame(frame); }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) { dirty = true; kick(); } });
  io.observe(canvas);
  const onVis = () => { visible = !document.hidden; if (visible) kick(); };
  document.addEventListener('visibilitychange', onVis);
  resize();

  return {
    set(state, immediate = false) {
      Object.assign(target, state);
      if (immediate) Object.assign(cur, target);
      dirty = true;
      kick();
    },
    setStyle(partial) { Object.assign(o, partial); dirty = true; kick(); },
    get state() { return { ...target }; },
    // Where the horizon is drawn this frame (after smoothing), and how bright its ring is. Read-only.
    get drawn() { return { ...cur, core: o.core, glow: o.glow, tint: o.tint }; },
    destroy() { destroyed = true; ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis); cancelAnimationFrame(raf); raf = 0;
      // Hand the context back at once: browsers allow only a few at a time, and pages come and go.
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

function link(gl, vs, fs) {
  const make = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null; }
    return s;
  };
  const v = make(gl.VERTEX_SHADER, vs), f = make(gl.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  const p = gl.createProgram();
  gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(p)); return null; }
  return p;
}

function fallback(canvas, target) {
  canvas.classList.add('singularity-fallback');
  const apply = () => {
    canvas.style.setProperty('--fx', `${target.x}px`);
    canvas.style.setProperty('--fy', `${target.y}px`);
    canvas.style.setProperty('--fr', `${target.radius}px`);
    canvas.style.opacity = String((1 - target.dissolve * 0.8) * target.fade);
  };
  apply();
  return { set(s) { Object.assign(target, s); apply(); }, setStyle() {}, get state() { return { ...target }; }, destroy() {} };
}
