// How figures are written, once, for every report.
import type { Outcome } from "../format.ts";
import type { Metric } from "../metrics/stats.ts";

export const MARGIN = ["Draw", "Narrow", "Clear", "Decisive", "Overwhelming"];
export const who = (o: Outcome | null | undefined) => (o === "A" || o === "B" ? `Player ${o}` : o === "draw" ? "Draw" : o === "no_contest" ? "No contest" : "None");
export const verdict = (o: { winner: Outcome | null; margin: number | null } | null) => (!o ? "None" : (o.winner === "A" || o.winner === "B") && o.margin ? `${who(o.winner)}, ${MARGIN[o.margin].toLowerCase()}` : who(o.winner));
export const usd = (x: number | null, digits?: number) => (x === null ? "Unknown" : `${x < 0 ? "−" : ""}$${Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: digits ?? (Math.abs(x) < 1 ? 4 : 2), maximumFractionDigits: digits ?? (Math.abs(x) < 1 ? 4 : 2) })}`);
export const percent = (x: number | null, digits = 1) => (x === null ? "None" : `${(100 * x).toFixed(digits).replace(/\.0$/, "")}%`);
export const seconds = (ms: number | null) => (ms === null ? "None" : ms < 100 ? "Under 0.1 s" : `${(ms / 1000).toFixed(1)} s`);
export const signedNumber = (x: number | null, digits = 2) => (x === null ? "None" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(digits)}`);

export function show(x: number | null, unit: Metric["unit"]): string {
  if (x === null) return "None";
  if (unit === "share") return percent(x);
  if (unit === "usd") return usd(x);
  if (unit === "ms") return seconds(x);
  if (unit === "levels") return x < 0 ? signedNumber(x) : x.toFixed(2);
  return Number.isInteger(x) ? String(x) : x.toFixed(2);
}
export const absent = (m: Metric) => (m.missing === "not_reviewed" ? "NOT REVIEWED" : "NOT MEASURED");
export const result = (m: Metric) => (m.value === null ? absent(m) : show(m.value, m.unit));
export const counted = (m: Metric) => (m.value === null ? "" : m.n !== null ? `${m.n} of ${m.d}` : m.d ? `from ${m.d}` : "");
export const between = (m: Metric) => (m.ci ? `${show(m.ci[0], m.unit)} to ${show(m.ci[1], m.unit)}` : "");
