import { useCallback, useRef, type RefObject } from 'react';
import { createSingularity } from '@/visual/singularity.js';

/** Where and how the event horizon is drawn, in CSS pixels relative to its canvas. */
export interface HorizonState { x?: number; y?: number; radius?: number; dissolve?: number; disperse?: number; fade?: number }
export interface Horizon {
  set(state: HorizonState, immediate?: boolean): void;
  setStyle(style: Record<string, unknown>): void;
  readonly state: HorizonState;
  destroy(): void;
}

/** Dashboard G's cobalt field, for screens that show the singularity. */
export const FIELD = { ink: '#ECE6D8', tint: '#3A4FB8', base: '#02030F', glow: 0.72, halftone: 0.6, dot: 5, dust: 0.6, lens: 0.4, spread: 0.3, warp: 0.03 };

/**
 * Draws the singularity into a canvas for as long as that canvas is mounted. Attach the returned
 * `canvasRef` to the <canvas> (it may mount later, after a loading state). `onReady` runs with the
 * new horizon (to place it); `horizon` holds it for later moves.
 */
export function useSingularity(
  options: Record<string, unknown>,
  onReady?: (h: Horizon) => void,
): { canvasRef: (el: HTMLCanvasElement | null) => void; horizon: RefObject<Horizon | null> } {
  const horizon = useRef<Horizon | null>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  // The options are read when the canvas mounts; later changes go through setStyle.
  const opts = useRef(options);
  opts.current = options;
  const canvasRef = useCallback((el: HTMLCanvasElement | null) => {
    horizon.current?.destroy();
    horizon.current = null;
    if (!el) return;
    const h = createSingularity(el, opts.current) as Horizon;
    horizon.current = h;
    ready.current?.(h);
  }, []);
  return { canvasRef, horizon };
}
