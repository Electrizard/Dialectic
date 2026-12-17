import { useEffect, useRef, type RefObject } from 'react';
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
 * Draws the singularity into a canvas for as long as the component is mounted.
 * `onReady` runs once with the horizon (to place it); the ref holds it for later moves.
 */
export function useSingularity(
  canvas: RefObject<HTMLCanvasElement>,
  options: Record<string, unknown>,
  onReady?: (h: Horizon) => void,
): RefObject<Horizon | null> {
  const horizon = useRef<Horizon | null>(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  // The options are read once, on mount; later changes go through setStyle.
  const initial = useRef(options);
  useEffect(() => {
    if (!canvas.current) return;
    const h = createSingularity(canvas.current, initial.current) as Horizon;
    horizon.current = h;
    ready.current?.(h);
    return () => { h.destroy(); horizon.current = null; };
  }, [canvas]);
  return horizon;
}
