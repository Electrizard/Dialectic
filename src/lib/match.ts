// Timing for Match found C: the moment of meeting, the ticks, and the fall into the room, fitted
// to the time left before the server starts the first clock.

/** The prototype's timeline, in seconds from the moment the opponent is found. */
export const BASE = { ticksAt: 0.8, ticks: 2.3, pull: 2.95, push: 3.3, end: 4.25 };
/** The room's entry reveal (journey.js playEntry: 1050 ms, then a 380 ms fade). */
export const ENTRY_MS = 1450;
/** Below this, there is no time for the sequence: go straight to the room. */
export const MIN_MS = 1500;

export type Timeline = typeof BASE;

/**
 * The timeline for msUntilStart milliseconds before the first clock starts. With time to spare,
 * the ticks fill more slowly so the fall ends as the room's entry needs to begin; with less, the
 * whole sequence is compressed; with too little (or a start already past), null: skip it.
 */
export function matchTimeline(msUntilStart: number): Timeline | null {
  const available = (msUntilStart - ENTRY_MS) / 1000;
  if (!Number.isFinite(available) || available * 1000 < MIN_MS) return null;
  if (available >= BASE.end) {
    const extra = available - BASE.end;
    return { ticksAt: BASE.ticksAt, ticks: BASE.ticks + extra, pull: BASE.pull + extra, push: BASE.push + extra, end: BASE.end + extra };
  }
  const k = available / BASE.end;
  return { ticksAt: BASE.ticksAt * k, ticks: BASE.ticks * k, pull: BASE.pull * k, push: BASE.push * k, end: BASE.end * k };
}

/** Milliseconds until the first clock starts, by the server's clock; null when the debate has no start time. */
export function msUntilStart(turnStartedAt: string | null, serverNowMs: number): number | null {
  if (!turnStartedAt) return null;
  return new Date(turnStartedAt).getTime() - serverNowMs;
}
