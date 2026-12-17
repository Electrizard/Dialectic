import { describe, expect, it } from 'vitest';
import { BASE, ENTRY_MS, matchTimeline, msUntilStart } from './match';
import { offsetFromSample } from './serverClock';

describe('matchTimeline', () => {
  it('stretches the ticks when there is time to spare, ending as the room must open', () => {
    const t = matchTimeline(8000)!;
    expect(t.ticksAt).toBe(BASE.ticksAt);
    expect(t.end).toBeCloseTo((8000 - ENTRY_MS) / 1000);
    expect(t.pull - t.ticks).toBeCloseTo(BASE.pull - BASE.ticks);
    expect(t.end - t.push).toBeCloseTo(BASE.end - BASE.push);
  });
  it('plays the prototype exactly when the time matches', () => {
    expect(matchTimeline(BASE.end * 1000 + ENTRY_MS)).toEqual(BASE);
  });
  it('compresses the whole sequence for a late arrival', () => {
    const t = matchTimeline(3500)!;
    const k = (3500 - ENTRY_MS) / 1000 / BASE.end;
    expect(t.end).toBeCloseTo(BASE.end * k);
    expect(t.pull).toBeCloseTo(BASE.pull * k);
  });
  it('skips when there is too little time or the start has passed', () => {
    expect(matchTimeline(2500)).toBeNull();
    expect(matchTimeline(-400)).toBeNull();
    expect(matchTimeline(NaN)).toBeNull();
  });
});

describe('start time', () => {
  it('counts to turn_started_at by the server clock', () => {
    expect(msUntilStart('2026-12-16T12:00:08Z', Date.parse('2026-12-16T12:00:00Z'))).toBe(8000);
    expect(msUntilStart(null, 0)).toBeNull();
  });
  it('estimates the offset from the middle of the round trip', () => {
    // Sent at 1000, received at 1200 (local); the server said 5100 → offset 4000, rtt 200.
    expect(offsetFromSample(1000, 1200, new Date(5100).toISOString())).toEqual({ offset: 4000, rtt: 200 });
  });
});
