// What each judge of a panel adds: the two first judges alone and together, and the chief. With one
// judge there are no pairs, so everything about agreement and Sol stays unmeasured rather than zero.
import { isStaged, type BenchmarkCase, type Outcome } from "../format.ts";
import { isMain, PANEL, SINGLE, type Opinion, type Row } from "../rows.ts";
import { average, derived, groupBy, mcnemar, rate, SEED, bootstrap, type Metric } from "./stats.ts";
import { completed, type Pair } from "./verdicts.ts";

const right = (p: Pair, o: Opinion | null) => o !== null && p.c.reference.acceptable_outcomes.includes(o.winner);
const items = (ps: Pair[], ok: (p: Pair) => boolean) => ps.map((p) => ({ family: p.c.family_id, ok: ok(p) }));
const costOf = (r: Row, role: string) => r.calls.filter((c) => c.role === role).reduce((s, c) => s + (c.cost ?? 0), 0);

/** Natural pairs only: a first judge replaced by code says nothing about how the real two err. */
export function routing(all: Pair[]) {
  const ps = completed(all).filter((p) => isMain(p.row.config) && !isStaged(p.c));
  const both = ps.filter((p) => p.row.primary && p.row.independent), agree = both.filter((p) => p.row.primary!.winner === p.row.independent!.winner);
  const sameWrong = agree.filter((p) => !right(p, p.row.primary)), sent = ps.filter((p) => p.row.chief);
  const panel = ps.filter((p) => p.row.config === PANEL);
  const accepted = (p: Pair) => !p.row.chief;
  const wasWrong = sent.filter((p) => p.row.primary && !right(p, p.row.primary)), wasRight = sent.filter((p) => right(p, p.row.primary));
  const fixed = wasWrong.filter((p) => right(p, p.row.chief)), spoiled = wasRight.filter((p) => !right(p, p.row.chief));
  const chiefCost = sent.reduce((s, p) => s + costOf(p.row, "chief"), 0), net = fixed.length - spoiled.length;
  const reasons = [...new Set(sent.flatMap((p) => p.row.reasons))].sort();
  const pWrong = rate(items(both, (p) => !right(p, p.row.primary))), iWrong = rate(items(both, (p) => !right(p, p.row.independent)));
  const withPrimary = ps.filter((p) => p.row.primary);
  const finalOnSame = rate(items(withPrimary, (p) => p.c.reference.acceptable_outcomes.includes(p.row.verdict!))), first = rate(items(withPrimary, (p) => right(p, p.row.primary)));
  return {
    first, second: rate(items(ps.filter((p) => p.row.independent), (p) => right(p, p.row.independent))),
    winnerAgreement: rate(items(both, (p) => agree.includes(p))), routedTogether: rate(items(both, accepted)),
    sameWrong: rate(items(both, (p) => sameWrong.includes(p))), wrongWhenAgreed: rate(items(agree, (p) => sameWrong.includes(p))),
    undetected: rate(items(panel, (p) => sameWrong.includes(p) && accepted(p))), undetectedCases: sameWrong.filter(accepted).map((p) => p.c.id),
    /** Both wrong together if their mistakes were unrelated. */
    chanceBothWrong: pWrong.value === null || iWrong.value === null ? null : pWrong.value * iWrong.value, bothWrong: rate(items(both, (p) => !right(p, p.row.primary) && !right(p, p.row.independent))),
    escalation: rate(items(panel, (p) => p.row.chief !== null)),
    // One debate can have several reasons, so these add up to more than the rate.
    reasons: Object.fromEntries(reasons.map((x) => [x, rate(items(ps, (p) => p.row.chief !== null && p.row.reasons.includes(x)))])) as Record<string, Metric>,
    chief: rate(items(sent, (p) => right(p, p.row.chief))), corrected: rate(items(wasWrong, (p) => fixed.includes(p))), harmed: rate(items(wasRight, (p) => spoiled.includes(p))),
    fixed: fixed.map((p) => p.c.id), spoiled: spoiled.map((p) => p.c.id), net,
    improvement: derived(finalOnSame.value === null || first.value === null ? null : finalOnSame.value - first.value, first),
    chiefCost, costPerFix: fixed.length ? chiefCost / fixed.length : null, costPerNetFix: net > 0 ? chiefCost / net : null,
    changedWinner: rate(items(sent.filter((p) => p.row.primary), (p) => p.row.primary!.winner !== p.row.chief!.winner)),
    sameWinnerOther: rate(items(sent.filter((p) => p.row.primary), (p) => p.row.primary!.winner === p.row.chief!.winner && !p.row.reasons.some((r) => ["opposite_winners", "win_versus_draw", "material_dispute"].includes(r)))),
    flow: { judged: ps.length, agreed: ps.filter(accepted).length, escalated: sent.length, corrected: fixed.length, spoiled: spoiled.length, undetected: sameWrong.filter(accepted).length, wrong: ps.filter((p) => !p.c.reference.acceptable_outcomes.includes(p.row.verdict!)).length },
  };
}

// ---------------------------------------------------------------- configurations on the same debates
export interface Setup { name: string; measured: "own calls" | "from recorded answers"; verdicts: Map<string, { verdict: Outcome; cost: number; ms: number }> }
/** Fixed policy for two judges with no chief: a shared verdict stands, anything else is a draw. */
export const FALLBACK = "If the two first judges name different results, the debate is a draw.";
export function setups(ps: Pair[]): Setup[] {
  const prod = completed(ps).filter((p) => isMain(p.row.config) && !isStaged(p.c) && p.row.primary && p.row.independent);
  const map = (list: Pair[], f: (r: Row) => { verdict: Outcome; cost: number; ms: number }) => new Map(list.map((p) => [p.c.id, f(p.row)]));
  const time = (r: Row, role: string) => r.calls.filter((c) => c.role === role).reduce((s, c) => s + c.latency_ms, 0);
  const total = (r: Row) => r.calls.reduce((s, c) => s + (c.cost ?? 0), 0);
  const out: Setup[] = prod.length ? [
    { name: "luna-alone", measured: "from recorded answers", verdicts: map(prod, (r) => ({ verdict: r.primary!.winner, cost: costOf(r, "primary"), ms: time(r, "primary") })) },
    { name: "luna-luna-draw", measured: "from recorded answers", verdicts: map(prod, (r) => ({ verdict: r.primary!.winner === r.independent!.winner ? r.primary!.winner : "draw", cost: costOf(r, "primary") + costOf(r, "independent"), ms: Math.max(time(r, "primary"), time(r, "independent")) })) },
    { name: PANEL, measured: "own calls", verdicts: map(prod, (r) => ({ verdict: r.verdict!, cost: total(r), ms: r.wall_ms })) },
  ] : [];
  const single = completed(ps).filter((p) => p.row.config === SINGLE && !isStaged(p.c));
  if (single.length) out.push({ name: SINGLE, measured: "own calls", verdicts: map(single, (r) => ({ verdict: r.verdict!, cost: total(r), ms: r.wall_ms })) });
  for (const [name, list] of groupBy(completed(ps).filter((p) => !isMain(p.row.config)), (p) => p.row.config)) out.push({ name, measured: "own calls", verdicts: map(list, (r) => ({ verdict: r.verdict!, cost: total(r), ms: r.wall_ms })) });
  return out;
}
/** Each configuration beside the judge under test, only on debates both judged. */
export function compareSetups(list: Setup[], cases: Map<string, BenchmarkCase>) {
  const prod = list.find((s) => isMain(s.name));
  const ok = (id: string, v: Outcome) => cases.get(id)!.reference.acceptable_outcomes.includes(v);
  return list.map((s) => {
    const ids = [...s.verdicts.keys()], shared = prod ? ids.filter((id) => prod.verdicts.has(id)) : [];
    const rows = shared.map((id) => ({ family: cases.get(id)!.family_id, a: ok(id, s.verdicts.get(id)!.verdict), b: ok(id, prod!.verdicts.get(id)!.verdict) }));
    const diff = (xs: typeof rows) => xs.reduce((sum, x) => sum + (+x.a - +x.b), 0) / xs.length;
    return {
      name: s.name, measured: s.measured, accuracy: rate(ids.map((id) => ({ family: cases.get(id)!.family_id, ok: ok(id, s.verdicts.get(id)!.verdict) }))),
      cost: average(ids.map((id) => ({ family: cases.get(id)!.family_id, x: s.verdicts.get(id)!.cost })), "usd"),
      shared: shared.length, coverage: prod ? shared.length / Math.max(1, prod.verdicts.size) : 0,
      difference: isMain(s.name) || !rows.length ? null : { value: diff(rows), ci: bootstrap(rows, diff, SEED), p: mcnemar(rows.filter((x) => x.a && !x.b).length, rows.filter((x) => x.b && !x.a).length) },
    };
  });
}
