// A minimal scroll driver. No hijacking: the page scrolls natively, and this only reads
// how far each tracked section has travelled, then hands that progress to a callback
// and to CSS as --p. One passive listener, one requestAnimationFrame per frame.
// (design-lab/shared/scroll.js, made per-mount: createTracker(scope) releases everything.)

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** Progress of p between a and b, clamped to 0..1. */
export const seg = (p, a, b) => clamp((p - a) / (b - a));
export const lerp = (a, b, t) => a + (b - a) * t;
export const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = t => 1 - Math.pow(1 - t, 3);

/**
 * Returns track(el, fn, mode). Track a tall section whose content is sticky. Progress is 0 when
 * the section's top reaches the viewport top and 1 when its bottom reaches the viewport bottom.
 * mode 'through' instead measures from entering the viewport bottom to leaving its top.
 */
export function createTracker(scope) {
  const tracked = [];
  let raf = 0;

  function measure() {
    raf = 0;
    if (scope.dead) return;
    const vh = window.innerHeight;
    for (const t of tracked) {
      const r = t.el.getBoundingClientRect();
      let p;
      if (t.mode === 'sticky') p = clamp(-r.top / Math.max(r.height - vh, 1));
      else p = clamp((vh - r.top) / (vh + r.height));
      const active = r.top < vh && r.bottom > 0;
      t.el.style.setProperty('--p', p.toFixed(4));
      t.fn?.(p, r, active);
    }
  }
  const queue = () => { if (!raf && !scope.dead) raf = requestAnimationFrame(measure); };

  scope.on(window, 'scroll', queue, { passive: true });
  scope.on(window, 'resize', queue);
  scope.add(() => cancelAnimationFrame(raf));

  return function track(el, fn, mode = 'sticky') {
    tracked.push({ el, fn, mode });
    queue();
  };
}
