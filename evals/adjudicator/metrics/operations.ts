// Time, failures, tokens and money, and what they would mean in production.
import { isStaged } from "../format.ts";
import { isMain, type CallRow, type Row } from "../rows.ts";
import { ASKED_AGAIN } from "../../../supabase/functions/_shared/adjudicator/validate.ts";
import { average, groupBy, mean, quantile, rate, sum, type Metric } from "./stats.ts";
import type { Pair } from "./verdicts.ts";

const total = (r: Row) => sum(r.calls.map((c) => c.cost ?? 0));
const of = (r: Row, ...roles: string[]) => sum(r.calls.filter((c) => roles.includes(c.role)).map((c) => c.cost ?? 0));

export interface Spread { n: number; mean: number | null; p50: number | null; p90: number | null; p95: number | null; /** Needs 100 values. */ p99: number | null; min: number | null; max: number | null }
export const spread = (xs: number[]): Spread => ({
  n: xs.length, mean: mean(xs), p50: quantile(xs, 0.5), p90: quantile(xs, 0.9), p95: quantile(xs, 0.95), p99: xs.length >= 100 ? quantile(xs, 0.99) : null,
  min: xs.length ? Math.min(...xs) : null, max: xs.length ? Math.max(...xs) : null,
});

/** Ordinary judgments by the judge under test; staged failures and comparison models are left out. */
export const ordinary = (ps: Pair[]) => ps.filter((p) => isMain(p.row.config) && !isStaged(p.c) && p.row.status !== "budget");

export function latency(all: Pair[]) {
  const ps = ordinary(all), done = ps.filter((p) => p.row.status === "completed"), calls = ps.flatMap((p) => p.row.calls);
  const role = (name: string) => spread(calls.filter((c) => c.role === name && !c.error).map((c) => c.latency_ms));
  const wall = (f: (p: Pair) => boolean) => spread(done.filter(f).map((p) => p.row.wall_ms));
  const called = ps.flatMap((p) => p.row.calls.map((c) => ({ c, family: p.c.family_id })));
  const share = (f: (c: CallRow) => boolean, list = called) => rate(list.map((x) => ({ family: x.family, ok: f(x.c) })));
  const tasks = ps.flatMap((p) => [...groupBy(p.row.calls, (c) => c.role).values()].map((g) => ({ family: p.c.family_id, first: g[0], ok: g.some((c) => c.valid) })));
  const recovery = ps.flatMap((p) => [...groupBy(p.row.calls, (c) => c.role).values()].filter((g) => g.length > 1).map((g) => sum(g.slice(1).map((c) => c.latency_ms))));
  const median = (f: (p: Pair) => boolean) => average(done.filter(f).map((p) => ({ family: p.c.family_id, x: p.row.wall_ms })), "ms", 0, (xs) => quantile(xs, 0.5));
  return {
    roles: { primary: role("primary"), independent: role("independent"), chief: role("chief") },
    /** What is left of a judgment's time after its slowest first judge and the chief: our own checks. */
    checks: spread(done.map((p) => { const t = (r: string) => sum(p.row.calls.filter((c) => c.role === r).map((c) => c.latency_ms)); return Math.max(0, p.row.wall_ms - Math.max(t("primary"), t("independent")) - t("chief")); })),
    standard: wall((p) => !p.row.chief), escalated: wall((p) => !!p.row.chief), all: spread(ps.map((p) => p.row.wall_ms)),
    medianStandard: median((p) => !p.row.chief), medianEscalated: median((p) => !!p.row.chief),
    firstValid: spread(done.map((p) => Math.min(...(["primary", "independent"].map((r) => { const g = p.row.calls.filter((c) => c.role === r), at = g.findIndex((c) => c.valid); return at < 0 ? Infinity : sum(g.slice(0, at + 1).map((c) => c.latency_ms)); })))).filter(Number.isFinite)),
    recovery: spread(recovery),
    rates: {
      Retried: share((c) => c.attempt > 1), "Timed out": share((c) => !!c.error && /too long/.test(c.error)), Refused: share((c) => c.refused),
      "Not valid JSON": share((c) => c.problems.some((p) => /not valid JSON/.test(p))), "Failed our checks": share((c) => !c.valid && !c.error),
      "Asked to reconsider for fairness": share((c) => c.valid && c.problems.some((p) => p.startsWith(ASKED_AGAIN))),
      "Recovered after a bad answer": rate(tasks.filter((t) => !t.first.valid).map((t) => ({ family: t.family, ok: t.ok }))),
      "Debates with a final technical failure": rate(ps.map((p) => ({ family: p.c.family_id, ok: p.row.status !== "completed" }))),
    } as Record<string, Metric>,
  };
}

export function costs(all: Pair[], correct: (p: Pair) => boolean) {
  const ps = ordinary(all).filter((p) => p.row.status === "completed"), values = (list: Pair[], f: (r: Row) => number) => average(list.map((p) => ({ family: p.c.family_id, x: f(p.row) })), "usd");
  const sent = ps.filter((p) => p.row.chief), spent = sum(ps.map((p) => total(p.row))), every = all.flatMap((p) => p.row.calls);
  const models = Object.fromEntries([...groupBy(every, (c) => c.model)].map(([m, cs]) => [m, { calls: cs.length, cost: sum(cs.map((c) => c.cost ?? 0)), input: sum(cs.map((c) => c.input)), cached: sum(cs.map((c) => c.cached)), output: sum(cs.map((c) => c.output)), reasoning: sum(cs.map((c) => c.reasoning)) }]));
  return {
    perDebate: values(ps, total), standard: values(ps.filter((p) => !p.row.chief), total), escalated: values(sent, total),
    primary: values(ps, (r) => of(r, "primary")), independent: values(ps, (r) => of(r, "independent")), pair: values(ps, (r) => of(r, "primary", "independent")), chief: values(sent, (r) => of(r, "chief")),
    p50: quantile(ps.map((p) => total(p.row)), 0.5), p95: quantile(ps.map((p) => total(p.row)), 0.95),
    retries: sum(every.filter((c) => c.attempt > 1).map((c) => c.cost ?? 0)), unknown: every.filter((c) => c.cost === null).length,
    perCorrect: ps.filter(correct).length ? spent / ps.filter(correct).length : null, perCompleted: ps.length ? spent / ps.length : null,
    models, total: sum(every.map((c) => c.cost ?? 0)), calls: every.length,
    byPurpose: Object.fromEntries([...groupBy(all, (p) => (!isMain(p.row.config) ? `Comparison: ${p.row.config}` : isStaged(p.c) ? "Staged failure" : p.row.repeat ? "Repeats" : p.row.variant !== "original" ? `Swapped ${p.row.variant}` : p.c.transformation ? "Reworded variants" : "Original debates"))].map(([k, g]) => [k, sum(g.map((p) => total(p.row)))])) as Record<string, number>,
  };
}

// ---------------------------------------------------------------- projections
export const PRICE = 15, FREE_PER_DAY = 5, DAYS = 30;
export const ESCALATIONS = [0, 0.03, 0.05, 0.075, 0.1, 0.15, 0.2, 0.25, 0.5, 1];
export const USERS = [1000, 5000, 10_000, 25_000, 50_000, 100_000];
export const SCENARIOS = [
  { name: "Optimistic", premium: 0.08, free: 10, paid: 90, escalation: 0.03 }, { name: "Base case", premium: 0.05, free: 30, paid: 150, escalation: 0.1 },
  { name: "Pessimistic", premium: 0.02, free: 75, paid: 300, escalation: 0.25 }, { name: "Every free debate used", premium: 0.05, free: FREE_PER_DAY * DAYS, paid: 150, escalation: 0.1 },
] as const;
/** Share of players who must pay to cover the judging, or why no share can. Two players share each debate. */
export function breakEven(free: number, paid: number, cost: number, price = PRICE): { share: number | null; note: string } {
  if (![free, paid, cost, price].every(Number.isFinite) || free < 0 || paid < 0 || cost < 0 || price <= 0) return { share: null, note: "The inputs aren't valid" };
  if (free * cost === 0) return { share: 0, note: "Free play costs nothing to judge" };
  const below = 2 * price - cost * (paid - free);
  if (below <= 0) return { share: null, note: "Impossible: a subscriber's debates cost more than they pay" };
  const share = (free * cost) / below;
  return share > 1 ? { share: null, note: "Impossible: even if everyone paid" } : { share, note: "" };
}
export function project(users: number, s: { premium: number; free: number; paid: number }, cost: number, price = PRICE) {
  const payers = users * s.premium, debates = ((users - payers) * s.free + payers * s.paid) / 2, judging = debates * cost, revenue = payers * price, left = revenue - judging;
  return { users, debates, judging, revenue, left, margin: revenue > 0 ? left / revenue : null, perUser: judging / users, perThousand: (judging / users) * 1000 };
}
/** `pair` and `chief` are average costs; the escalation rate is an assumption, not the benchmark's. A single judge costs `pair` whatever happens. */
export function finance(pair: number | null, chief: number | null, single = false) {
  if (pair === null) return null;
  const at = (e: number) => (single || e === 0 ? pair : chief === null ? null : pair + e * chief);
  const line = (e: number) => { const c = at(e); return { escalation: e, perDebate: c, perThousand: c === null ? null : c * 1000, freeUserMax: c === null ? null : (c * FREE_PER_DAY * DAYS) / 2, premiumUser: c === null ? null : (c * 150) / 2 }; };
  return {
    escalation: (single ? [0] : ESCALATIONS).map(line),
    scenarios: SCENARIOS.map((s) => { const c = at(s.escalation); return { ...s, perDebate: c, breakEven: c === null ? null : breakEven(s.free, s.paid, c), rows: c === null ? [] : USERS.map((u) => project(u, s, c)) }; }),
  };
}
