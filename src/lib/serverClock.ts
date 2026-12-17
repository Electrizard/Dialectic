// The browser's offset from the database clock, so both players' screens follow the server's
// start time (turn_started_at) rather than their own clocks.
import { supabase } from '@/integrations/supabase/client';

let best: { offset: number; rtt: number } | null = null;

/** One sample: offset = server time - the midpoint of the round trip. */
export function offsetFromSample(sentMs: number, receivedMs: number, serverIso: string) {
  return { offset: new Date(serverIso).getTime() - (sentMs + receivedMs) / 2, rtt: receivedMs - sentMs };
}

/** Measures (up to twice, keeping the quicker round trip) and caches the offset. 0 if unavailable. */
export async function measureServerOffset(): Promise<number> {
  for (let i = 0; i < 2 && (!best || best.rtt > 250); i++) {
    const sent = Date.now();
    const { data, error } = await supabase.rpc('server_now');
    const received = Date.now();
    if (error || !data) break;
    const s = offsetFromSample(sent, received, data);
    if (!best || s.rtt < best.rtt) best = s;
  }
  return best?.offset ?? 0;
}

/** The server's time now, by the last measurement (the browser's clock if none). */
export function serverNow(): number {
  return Date.now() + (best?.offset ?? 0);
}
