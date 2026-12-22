// Statistics, and the one shape every figure is reported in. Pure and seeded: the same rows give the same report.
export const SEED = 20261221;
/** Below this many separate debates a figure is only exploratory. */
export const MIN_FAMILIES = 20;

export interface Metric {
  value: number | null;
  /** For a proportion: matches and eligible. For a mean: `d` is how many values. */
  n: number | null; d: number;
  /** Separate original debates behind it. */
  families: number;
  /** Left out because the answer, the reference or a review is missing. */
  excluded: number;
  ci: [number, number] | null;
  method: "wilson" | "bootstrap" | null;
  unit: "share" | "number" | "usd" | "ms" | "levels";
  /** "not_reviewed" is different from "nothing applied". */
  missing?: "not_reviewed" | "not_applicable";
}
export interface Item { family: string; ok: boolean }
export interface Value { family: string; x: number }

export const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
export const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : null);
export const sd = (xs: number[]) => { if (xs.length < 2) return null; const m = mean(xs)!; return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1)); };
/** Linear interpolation between ranks. */
export function quantile(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), at = (s.length - 1) * q, lo = Math.floor(at);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (at - lo);
}

/** 95% Wilson interval for independent yes/no results. */
export function wilson(n: number, d: number, z = 1.959964): [number, number] | null {
  if (d === 0) return null;
  const p = n / d, z2 = z * z, mid = (p + z2 / (2 * d)) / (1 + z2 / d);
  const half = (z * Math.sqrt((p * (1 - p)) / d + z2 / (4 * d * d))) / (1 + z2 / d);
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const x of xs) { const k = key(x); const g = m.get(k); if (g) g.push(x); else m.set(k, [x]); }
  return m;
}
/** Resamples whole debate families, because versions of one debate aren't separate evidence. */
export function bootstrap<T extends { family: string }>(xs: T[], stat: (xs: T[]) => number | null, seed = SEED, rounds = 1000): [number, number] | null {
  const groups = [...groupBy(xs, (x) => x.family).values()];
  if (groups.length < 2) return null;
  const next = random(seed), out: number[] = [];
  for (let i = 0; i < rounds; i++) {
    const v = stat(Array.from({ length: groups.length }, () => groups[Math.floor(next() * groups.length)]).flat());
    if (v !== null && Number.isFinite(v)) out.push(v);
  }
  return out.length ? [quantile(out, 0.025)!, quantile(out, 0.975)!] : null;
}

const empty = (unit: Metric["unit"], excluded: number, missing?: Metric["missing"]): Metric => ({ value: null, n: null, d: 0, families: 0, excluded, ci: null, method: null, unit, missing: missing ?? "not_applicable" });
export const notReviewed = (excluded: number, unit: Metric["unit"] = "share"): Metric => empty(unit, excluded, "not_reviewed");

/** A proportion, with an interval that respects how many separate debates are behind it. */
export function rate(items: Item[], excluded = 0): Metric {
  if (!items.length) return empty("share", excluded);
  const n = items.filter((i) => i.ok).length, families = new Set(items.map((i) => i.family)).size;
  const share = (xs: Item[]) => xs.filter((i) => i.ok).length / xs.length;
  let ci: Metric["ci"], method: Metric["method"];
  if (families === items.length) [ci, method] = [wilson(n, items.length), "wilson"];
  // Resampling identical results would claim certainty; use the number of families instead.
  else if (n === 0 || n === items.length) [ci, method] = [wilson(n ? families : 0, families), "wilson"];
  else { ci = bootstrap(items, share); method = ci ? "bootstrap" : null; }
  return { value: n / items.length, n, d: items.length, families, excluded, ci, method, unit: "share" };
}
/** An average with a bootstrap interval. */
export function average(values: Value[], unit: Metric["unit"] = "number", excluded = 0, stat: (xs: number[]) => number | null = mean): Metric {
  if (!values.length) return empty(unit, excluded);
  const f = (xs: Value[]) => stat(xs.map((v) => v.x)), ci = bootstrap(values, f);
  return { value: f(values), n: null, d: values.length, families: new Set(values.map((v) => v.family)).size, excluded, ci, method: ci ? "bootstrap" : null, unit };
}
/** A figure worked out from others, such as F1. */
export const derived = (value: number | null, from: Metric, unit: Metric["unit"] = from.unit): Metric => (value === null ? empty(unit, from.excluded) : { ...from, value, n: null, ci: null, method: null, unit });

export const harmonic = (p: number | null, r: number | null) => (p === null || r === null ? null : p + r === 0 ? 0 : (2 * p * r) / (p + r));

/** Exact two-sided McNemar test on the debates where only one of two judges was right. */
export function mcnemar(onlyFirst: number, onlySecond: number): number | null {
  const n = onlyFirst + onlySecond;
  if (n === 0) return null;
  let c = 1, tail = 0;
  for (let i = 0; i <= Math.min(onlyFirst, onlySecond); i++) { tail += c; c = (c * (n - i)) / (i + 1); }
  return Math.min(1, (2 * tail) / 2 ** n);
}
/** Agreement among judges beyond chance. Every row counts the votes per outcome and has the same total. */
export function fleiss(rows: number[][]): number | null {
  if (rows.length < 2) return null;
  const raters = sum(rows[0]);
  if (raters < 2 || rows.some((r) => sum(r) !== raters)) return null;
  const agree = mean(rows.map((r) => (sum(r.map((x) => x * x)) - raters) / (raters * (raters - 1))))!;
  const chance = sum(rows[0].map((_, j) => (sum(rows.map((r) => r[j])) / (rows.length * raters)) ** 2));
  return chance === 1 ? null : (agree - chance) / (1 - chance);
}
export function correlation(xs: number[], ys: number[]): number | null {
  if (xs.length < 3) return null;
  const mx = mean(xs)!, my = mean(ys)!;
  const top = sum(xs.map((x, i) => (x - mx) * (ys[i] - my))), a = sum(xs.map((x) => (x - mx) ** 2)), b = sum(ys.map((y) => (y - my) ** 2));
  return a === 0 || b === 0 ? null : top / Math.sqrt(a * b);
}
export const pairsOf = <T>(xs: T[]): [T, T][] => xs.flatMap((x, i) => xs.slice(i + 1).map((y): [T, T] => [x, y]));
