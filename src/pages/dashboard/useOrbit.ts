import { useEffect, useRef, type RefObject } from 'react';
import type { Horizon } from '@/components/ds/singularity';
import type { Topic } from '@/lib/dashboard';
import { motionAllowed } from '@/visual/motion.js';

const GLOW = 0.72;
const PERIOD = 240;   // seconds per revolution of the orbit
const mobile = () => window.innerWidth <= 760;

/**
 * The dashboard's orbit: lays the void out in the centre, moves the featured propositions slowly
 * around it (or lists them below it on phones), draws the line to the chosen one, and places the
 * singularity's horizon to match the search state. Imperative, as in design-lab/dash-h/main.js.
 * `layoutKey` changes whenever the void's text or the buttons below it change size.
 */
export function useOrbit({ ready, topics, horizon, mode, selected, held: holding, layoutKey }: {
  ready: boolean;
  topics: Topic[];
  horizon: RefObject<Horizon | null>;
  mode: 'idle' | 'searching' | 'found';
  selected: number;
  held: boolean;
  layoutKey: string;
}) {
  const coreRef = useRef<HTMLElement>(null);
  const voidRef = useRef<HTMLDivElement>(null);
  const satsRef = useRef<HTMLUListElement>(null);
  const linesRef = useRef<SVGSVGElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const live = useRef({ mode: 'idle', selected: -1, held: false });
  live.current.mode = mode;
  live.current.selected = selected;
  live.current.held = holding;
  const api = useRef<{ layout: (immediate?: boolean) => void; place: () => void } | null>(null);

  useEffect(() => {
    const core = coreRef.current, voidEl = voidRef.current, satsEl = satsRef.current, lines = linesRef.current, foot = footRef.current;
    if (!ready || !core || !voidEl || !satsEl || !lines || !foot) return;
    const satItems = [...satsEl.querySelectorAll('li')] as HTMLLIElement[];
    const pins = [...satsEl.querySelectorAll('.pin')] as HTMLElement[];
    const n = satItems.length;
    let phase = -Math.PI / 2 + Math.PI / 6;   // start with no label at the exact top or bottom
    let orbit: null | { cx: number; cy: number; R: number; rx: number; ry: number; LW: number; LH: number[] } = null;
    let geo: null | { R: number; x: number; y: number } = null;

    const draw = () => {
      if (!orbit || !n) return;
      const { cx, cy, R, rx, ry, LW, LH } = orbit;
      let sel = '';
      satItems.forEach((li, i) => {
        const a = phase + i * (2 * Math.PI / n);
        const c = Math.cos(a), s = Math.sin(a);
        const x = cx + rx * c, y = cy + ry * s;
        // The label sits outside the orbit: above it at the top, below at the bottom, level at the sides.
        const ly = y + s * (LH[i] / 2 + 14);
        const depth = (s + 1) / 2;
        li.style.transform = `translate(${x - LW / 2}px, ${ly - LH[i] / 2}px) scale(${0.94 + 0.06 * depth})`;
        li.style.opacity = String(0.66 + 0.34 * depth);
        pins[i].style.transform = `translate(${x}px, ${y}px)`;
        if (i === live.current.selected) {
          const t = Math.atan2(y - cy, x - cx);
          sel = `<line x1="${x}" y1="${y}" x2="${cx + Math.cos(t) * (R + 24)}" y2="${cy + Math.sin(t) * (R + 24)}"/>`;
        }
      });
      lines.innerHTML = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>${sel}`;
    };

    const place = (immediate = false) => {
      const h = horizon.current;
      if (!geo || !h) return;
      const { R, x, y } = geo;
      const m = live.current.mode;
      const s = m === 'searching' ? { radius: R * 0.9, disperse: -0.28 }
        : m === 'found' ? { radius: R * 1.04, disperse: 0 }
          : { radius: R, disperse: 0 };
      // A tight halo, so the orbiting labels sit on dark sky rather than on the light.
      h.setStyle({ spread: Math.min(0.22, 30 / R) });
      h.set({ x, y, dissolve: 0, fade: 1, ...s }, immediate);
    };

    const layout = (immediate = false) => {
      const w = core.clientWidth, h = core.clientHeight;
      if (mobile() || !n) {
        orbit = null;
        lines.innerHTML = '';
        voidEl.style.cssText = '';
        const r = voidEl.getBoundingClientRect();
        geo = { R: r.width / 2, x: r.left + r.width / 2, y: r.top + r.height / 2 };
      } else {
        const LW = satItems[0].offsetWidth;
        const LH = satItems.map((li) => li.offsetHeight);
        const maxLH = Math.max(...LH);
        const cy = (h - foot.offsetHeight) / 2;
        const cx = w / 2;
        const R = Math.max(110, Math.min(w / 2 - LW - 20, (cy - maxLH - 18) / 1.3, 300));
        const rx = R + LW / 2 + 14;
        const ry = Math.min(R * 1.3, cy - maxLH - 18);
        orbit = { cx, cy, R, rx, ry, LW, LH };
        Object.assign(voidEl.style, { left: `${cx - R}px`, top: `${cy - R}px`, width: `${2 * R}px`, height: `${2 * R}px` });
        const cr = core.getBoundingClientRect();
        geo = { R, x: cr.left + cx, y: cr.top + cy };
      }
      draw();
      place(immediate);
    };
    api.current = { layout, place: () => { draw(); place(); } };

    // The drift stops while you point at or focus a proposition, choose a side or browse them all,
    // and for people who prefer reduced motion.
    const held = () => !motionAllowed() || live.current.held || satsEl.matches(':hover') || satsEl.matches(':focus-within');
    let last = performance.now(), raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (orbit && !held() && !document.hidden) { phase += dt * 2 * Math.PI / PERIOD; draw(); }
      raf = requestAnimationFrame(tick);
    };
    const onResize = () => layout(true);
    const enter = () => { if (live.current.mode === 'idle') horizon.current?.setStyle({ glow: 0.9 }); };
    const leave = () => horizon.current?.setStyle({ glow: GLOW });
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, { passive: true });
    voidEl.addEventListener('pointerenter', enter);
    voidEl.addEventListener('pointerleave', leave);
    const ro = new ResizeObserver(() => layout(true));
    ro.observe(core);
    layout(true);
    document.fonts?.ready.then(() => layout(true));
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize);
      voidEl.removeEventListener('pointerenter', enter);
      voidEl.removeEventListener('pointerleave', leave);
      api.current = null;
    };
  }, [ready, topics, horizon]);

  // The void and the selection line follow the state.
  useEffect(() => { api.current?.place(); }, [mode, selected]);
  // A choice changes the void's text and the foot's buttons: lay out again.
  useEffect(() => { api.current?.layout(); }, [layoutKey]);

  return { coreRef, voidRef, satsRef, linesRef, footRef };
}
