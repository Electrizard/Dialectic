import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { usePageClass } from './page';
import { FIELD, useSingularity, type Horizon } from './singularity';
import { motionAllowed } from '@/visual/motion.js';
import '@/styles/pages/lost.css';

/**
 * Not found A and Error A's frame: the singularity is the only thing on the page, and one
 * sentence under it says what happened and where to go. `broken` (0..1) throws its dust outward
 * and dims it, for errors; going back to 0 gathers it into a ring again.
 */
export function LostFrame({ top, broken = 0, children }: { top: ReactNode; broken?: number; children: ReactNode }) {
  usePageClass('lost');
  const canvas = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const brokenRef = useRef(broken);
  brokenRef.current = broken;

  const place = useCallback((h: Horizon | null, immediate = true) => {
    const el = mark.current;
    if (!h || !el) return;
    const r = el.getBoundingClientRect();
    const b = brokenRef.current;
    h.setStyle({ spread: 0.24 + b * 0.1, glow: 0.62 - b * 0.3 });
    h.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, radius: (r.width / 2) * (1 - b * 0.18), disperse: b * 0.38, fade: 1 }, immediate);
  }, []);

  const horizon = useSingularity(canvas, { ...FIELD, glow: 0.62, dust: 0.3, speed: motionAllowed() ? 0.35 : 0 }, (h) => place(h));

  useEffect(() => {
    const onResize = () => place(horizon.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [horizon, place]);
  // A change of state animates (the ring gathering back), unless motion is reduced.
  useEffect(() => { requestAnimationFrame(() => place(horizon.current, !motionAllowed())); }, [broken, horizon, place]);

  return (
    <>
      <canvas className="backdrop" ref={canvas} aria-hidden="true" />
      {top}
      <main className="lost">
        <div className="mark" ref={mark} aria-hidden="true" />
        <div className="say" aria-live="polite">{children}</div>
      </main>
    </>
  );
}
