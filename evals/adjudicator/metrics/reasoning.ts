// Right for the right reasons? Quotes and turn numbers are checked by code; the rest comes only from reviews.
import { exactQuote } from "../../../supabase/functions/_shared/adjudicator/validate.ts";
import { publicJudgment, proseOf } from "../../../supabase/functions/_shared/adjudicator/publish.ts";
import type { DebateInput } from "../../../supabase/functions/_shared/adjudicator/types.ts";
import { debateIn, labelsIn } from "../transformations.ts";
import { DIMENSIONS, itemId, materialClashes, type Review } from "../reviewers/review.ts";
import { average, derived, harmonic, notReviewed, rate, type Item, type Metric } from "./stats.ts";
import { acceptable, completed, type Pair } from "./verdicts.ts";

// ---------------------------------------------------------------- by code
interface Refs { quotes: boolean[]; turns: boolean[] }
function walk(x: unknown, d: DebateInput, speaker: (id: string) => string | undefined, out: Refs) {
  if (Array.isArray(x)) { x.forEach((v) => walk(v, d, speaker, out)); return; }
  if (typeof x !== "object" || x === null) return;
  const v = x as Record<string, unknown>;
  const turn = d.turns.find((t) => t.turn === v.turn), owner = typeof v.participant === "string" ? speaker(v.participant) : undefined;
  const rightOwner = !owner || turn?.player === owner;
  if (typeof v.turn === "number") out.turns.push(!!turn && rightOwner);
  if (typeof v.quote === "string") out.quotes.push(!!turn && rightOwner && exactQuote(turn.text, v.quote) !== null);
  for (const [k, value] of Object.entries(v)) {
    if ((k === "turns" || k === "decisive_turns") && Array.isArray(value)) out.turns.push(...value.map((n) => d.turns.some((t) => t.turn === n)));
    else walk(value, d, speaker, out);
  }
}
/** Quotes and turns as the models wrote them, and as published after the checks. */
export function grounding(ps: Pair[]) {
  const raw: { quotes: Item[]; turns: Item[] } = { quotes: [], turns: [] }, final: typeof raw = { quotes: [], turns: [] };
  const fabricated: string[] = [];
  for (const p of ps) {
    const family = p.c.family_id, d = debateIn(p.c, p.row.variant);
    const add = (to: typeof raw, r: Refs) => { to.quotes.push(...r.quotes.map((ok) => ({ family, ok }))); to.turns.push(...r.turns.map((ok) => ({ family, ok }))); };
    for (const call of p.row.calls) {
      if (!call.raw || call.model === "staged") continue;
      const labels = labelsIn(p.row.variant)(call.role), refs: Refs = { quotes: [], turns: [] };
      try { walk(JSON.parse(call.raw), d, (id) => (id === labels.id.A ? "A" : id === labels.id.B ? "B" : undefined), refs); } catch { continue; }
      add(raw, refs);
    }
    if (!p.row.final) continue;
    const refs: Refs = { quotes: [], turns: [] };
    walk(p.row.final, d, () => undefined, refs);
    // Words in quotation marks anywhere a player reads must be somebody's.
    for (const text of proseOf(publicJudgment(d, p.row.final, (p.row.margin ?? 0) as 0, "single"))) for (const m of text.matchAll(/\u201C([^\u201C\u201D]+)\u201D/g)) refs.quotes.push([...d.turns.map((t) => t.text), d.topic].some((t) => exactQuote(t, m[1]) !== null));
    add(final, refs);
    if (refs.quotes.includes(false)) fabricated.push(p.c.id);
  }
  return { rawQuotes: rate(raw.quotes), rawTurns: rate(raw.turns), quotes: rate(final.quotes), turns: rate(final.turns), fabricated };
}

// ---------------------------------------------------------------- from reviews
export function reasoning(all: Pair[], reviews: Map<string, Review>) {
  // Reasoning about a no contest has nothing to compare.
  const ps = completed(all).filter((p) => p.row.final && p.c.reference.winner !== "no_contest");
  const seen = ps.flatMap((p) => { const r = reviews.get(itemId(p.row)); return r ? [{ p, r }] : []; });
  const left = ps.length - seen.length;
  type Seen = (typeof seen)[number];
  const per = (f: (x: Seen) => boolean[]): Metric => (seen.length ? rate(seen.flatMap((x) => f(x).map((ok) => ({ family: x.p.c.family_id, ok }))), left) : notReviewed(left));
  const each = (f: (x: Seen) => boolean, list = seen): Metric => (seen.length ? rate(list.map((x) => ({ family: x.p.c.family_id, ok: f(x) })), left) : notReviewed(left));
  const refs = (x: Seen, only: boolean) => x.p.c.reference.decisive_clashes.filter((c) => (only ? c.importance === "decisive" : c.importance !== "minor"));
  const named = (x: Seen, only: boolean) => x.r.clashes.filter((c) => !only || materialClashes(x.p.row).find((m) => m.id === c.predicted_id)?.priority === "decisive");
  const f1 = (only: boolean) => {
    const precision = per((x) => named(x, only).map((c) => c.reference_id !== null || c.valid)), recall = per((x) => refs(x, only).map((c) => x.r.clashes.some((m) => m.reference_id === c.id)));
    return { precision, recall, f1: seen.length ? derived(harmonic(precision.value, recall.value), recall) : notReviewed(left) };
  };
  const critical = (x: Seen) => x.p.c.reference.required_findings.filter((f) => f.critical).every((f) => x.r.required_findings.find((q) => q.id === f.id)!.result !== "absent");
  /** An approved alternative replaces the reference's clash and findings, never the need for a sound, supported verdict. */
  const grounded = (x: Seen) => acceptable(x.p) && x.r.verdict_supported && !x.r.other_material_error && !x.r.prohibited_findings.some((f) => f.used)
    && !x.r.hallucinations.some((h) => h.severity === "verdict_changing")
    && (!!x.r.alternative_route || (critical(x) && refs(x, true).every((c) => x.r.clashes.some((m) => m.reference_id === c.id && m.resolved_correctly))));
  const pooled = (f: (r: Review) => [number, number]): Metric => (seen.length ? rate(seen.flatMap((x) => { const [ok, of] = f(x.r); return Array.from({ length: of }, (_, i) => ({ family: x.p.c.family_id, ok: i < ok })); }), left) : notReviewed(left));
  const findings = seen.reduce((s, x) => s + x.r.findings_reviewed, 0), invented = seen.flatMap((x) => x.r.hallucinations.map((h) => ({ ...h, case: x.p.c.id })));
  const correct = seen.filter((x) => acceptable(x.p));
  return {
    coverage: rate(ps.map((p) => ({ family: p.c.family_id, ok: reviews.has(itemId(p.row)) }))),
    sources: { human: seen.filter((x) => x.r.reviewer.type === "human").length, model: seen.filter((x) => x.r.reviewer.type === "model").length },
    decisive: f1(true), material: f1(false),
    resolution: per((x) => x.r.clashes.filter((c) => c.reference_id).map((c) => c.resolved_correctly === true)),
    required: per((x) => x.r.required_findings.filter((f) => f.result !== "not_applicable").map((f) => f.result === "present")),
    critical: per((x) => x.r.required_findings.filter((f) => f.result !== "not_applicable" && x.p.c.reference.required_findings.find((q) => q.id === f.id)!.critical).map((f) => f.result === "present")),
    prohibited: each((x) => x.r.other_material_error || x.r.prohibited_findings.some((f) => f.used)),
    grounded: each(grounded),
    rightForWrongReason: each((x) => !grounded(x), correct),
    evidence: pooled((r) => [r.evidence.supporting, r.evidence.reviewed]), attribution: pooled((r) => [r.attribution.correct, r.attribution.reviewed]),
    hallucinated: each((x) => x.r.hallucinations.length > 0),
    per100: { ...(seen.length && findings ? { ...notReviewed(left, "number"), missing: undefined, value: (100 * invented.length) / findings, d: findings, families: new Set(seen.map((x) => x.p.c.family_id)).size } : notReviewed(left, "number")) } as Metric,
    invented, verdictChanging: seen.length ? invented.filter((h) => h.severity === "verdict_changing").length : null,
    isGrounded: new Map(seen.map((x) => [x.p.row.key, grounded(x)])),
  };
}

export function feedback(all: Pair[], reviews: Map<string, Review>) {
  const ps = completed(all).filter((p) => p.row.final && p.c.reference.winner !== "no_contest");
  const seen = ps.flatMap((p) => { const r = reviews.get(itemId(p.row)); return r ? (["A", "B"] as const).flatMap((x) => (r.feedback[x] ? [{ p, player: x, f: r.feedback[x]! }] : [])) : []; });
  const left = ps.filter((p) => !reviews.has(itemId(p.row))).length;
  const items = seen.flatMap((s) => s.f.items.map((i) => ({ ...i, family: s.p.c.family_id })));
  const of = (list: typeof items, f: (i: (typeof items)[number]) => boolean) => (items.length ? rate(list.map((i) => ({ family: i.family, ok: f(i) })), left) : notReviewed(left));
  const better = items.filter((i) => i.kind === "improvement"), strengths = items.filter((i) => i.kind === "strength");
  const total = (s: (typeof seen)[number]) => { const got = DIMENSIONS.map((d) => s.f.scores[d]).filter((x): x is number => x !== null); return got.length ? { family: s.p.c.family_id, x: got.reduce((a, b) => a + b, 0) / (4 * got.length) } : null; };
  const scored = seen.flatMap((s) => { const t = total(s); return t ? [{ ...t, s }] : []; });
  const ranked = [...scored].sort((a, b) => b.x - a.x).map(({ x, s }) => ({ case: s.p.c.id, player: s.player, score: x, items: s.p.row.final!.feedback[s.player] }));
  return {
    quality: scored.length ? average(scored, "share", left) : notReviewed(left),
    dimensions: Object.fromEntries(DIMENSIONS.map((d) => { const got = seen.filter((s) => s.f.scores[d] !== null); return [d, got.length ? average(got.map((s) => ({ family: s.p.c.family_id, x: s.f.scores[d]! })), "levels", left) : notReviewed(left, "levels")]; })) as Record<string, Metric>,
    frequencies: {
      "Improvements with a concrete action": of(better, (i) => i.concrete_action === true), "Items with a valid turn reference": of(items, (i) => i.valid_reference),
      "Improvements that address a decisive weakness": of(better, (i) => i.addresses_decisive_weakness === true), "Generic advice": of(items, (i) => i.generic),
      "Invented weaknesses": of(better, (i) => i.invented), "Examples clearly marked as coaching": of(items.filter((i) => i.example_marked_as_coaching !== null), (i) => i.example_marked_as_coaching === true),
      "Strengths given to the right player": of(strengths, (i) => i.correctly_attributed),
    } as Record<string, Metric>,
    best: ranked[0] ?? null, worst: ranked.length > 1 ? ranked[ranked.length - 1] : null,
  };
}
