// Figures for Dashboard H, worked out from the player's debate history and the topic list.
import type { HistoryEntry } from './history';

export interface Topic { id: string | number; category: string; proposition: string }

/** Seconds on each clock in a ranked debate (the debates table's default). */
export const RANKED_SECONDS = 300;

/** The six propositions that orbit the void: Dashboard H's picks, one per field, when they are listed. */
export const FEATURED = [
  'Language is a necessary condition for thought.',
  'Free will exists independently of determinism.',
  'Artificial intelligence will surpass human intelligence in this century.',
  'Privacy is a fundamental human right.',
  'Death gives life its meaning.',
  'Genetic engineering of humans is morally acceptable.',
];

/** Six featured topics: the picks that are still active, topped up with the first topic of each other field. */
export function featuredTopics(topics: Topic[], n = 6): Topic[] {
  const out = FEATURED.map((p) => topics.find((t) => t.proposition === p)).filter(Boolean) as Topic[];
  for (const t of topics) {
    if (out.length >= n) break;
    if (!out.includes(t) && !out.some((o) => o.category === t.category)) out.push(t);
  }
  for (const t of topics) {
    if (out.length >= n) break;
    if (!out.includes(t)) out.push(t);
  }
  return out.slice(0, n);
}

/** Fields in the order their first topic appears. */
export function categoriesOf(topics: Topic[]): string[] {
  return [...new Set(topics.map((t) => t.category))];
}

const RATED = new Set(['win', 'loss', 'tie']);
const isRated = (h: HistoryEntry) => h.source === 'ranked' && RATED.has(h.result);

export type FormMark = 'w' | 'l' | 'd';

/** The last ten rated results, newest first. */
export function lastTen(history: HistoryEntry[]): FormMark[] {
  return history.filter(isRated).slice(0, 10).map((h) => (h.result === 'win' ? 'w' : h.result === 'loss' ? 'l' : 'd'));
}

/** The rating change over the last seven days, or null when no change was recorded in that time. */
export function weekDelta(history: HistoryEntry[], now = Date.now()): number | null {
  const since = now - 7 * 24 * 3600 * 1000;
  const recent = history.filter((h) => h.my_elo_change !== null && h.my_elo_change !== undefined && new Date(h.ended_at).getTime() >= since);
  return recent.length ? recent.reduce((s, h) => s + (h.my_elo_change as number), 0) : null;
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${s}`;
}

/** The result word in the recent list, and whether it reads as a win. */
export function recentResult(h: HistoryEntry): { label: string; won: boolean } {
  switch (h.result) {
    case 'win': return { label: 'Won', won: true };
    case 'loss': return { label: 'Lost', won: false };
    case 'tie': return { label: 'Draw', won: false };
    case 'no_contest': return { label: 'No contest', won: false };
    case 'aborted': return { label: 'Aborted', won: false };
    case 'pending': return { label: 'Judging', won: false };
    default: return { label: h.result, won: false };
  }
}
