// What a report says. Words here are read by people deciding whether to trust the judge, so limits come
// before figures and nothing unmeasured gets a number.
import { DAYS, FREE_PER_DAY, PRICE } from "../metrics/operations.ts";
import type { Analysis, SuiteResult, TargetResult } from "../metrics/index.ts";
import { FALLBACK } from "../metrics/routing.ts";
import { MIN_FAMILIES, type Metric } from "../metrics/stats.ts";
import { isMain, PANEL, SINGLE, SOL, TERRA } from "../rows.ts";
import type { Block, Cell, Report, Section } from "./blocks.ts";
import type { Failure } from "./failures.ts";
import { absent, between, counted, MARGIN, percent, result, seconds, show, signedNumber, usd } from "./words.ts";

const NAMES: Record<string, string> = { [SINGLE]: "One Luna (the judge players get)", [PANEL]: "Luna, Luna, then Sol for disputes", "luna-alone": "One Luna", "luna-luna-draw": "Two Lunas, draw if they differ", [SOL]: "Sol alone", [TERRA]: "Terra alone" };
const nameOf = (x: string) => NAMES[x] ?? x;
const CRITERION: Record<string, string> = { engagement: "Engagement", reasoning: "Reasoning", justification: "Justification", burden_fulfillment: "Burden", weighing: "Weighing", clarity: "Clarity" };
const REASONS: Record<string, string> = {
  opposite_winners: "Opposite winners", win_versus_draw: "A win against a draw", different_basis: "Same winner, different basis", margin_gap: "Margins two or more apart", factual_uncertainty: "Turns on an unknown fact",
  invalid_output: "A first judge's answer was unusable", integrity: "The winner tried to steer the judge", material_dispute: "Is there enough to judge?",
};
const share = (m: Metric): Cell => ({ text: m.value === null ? absent(m) : `${result(m)} (${counted(m)})`, bar: m.value });
const num = (x: number) => Math.round(x).toLocaleString("en-US");
const listOf = (xs: string[]) => (xs.length ? xs.join(", ") : "None");
/** With too few debates the status is about the evidence; what this sample shows goes beside it. */
const statusText = (t: TargetResult) => (t.state === "INSUFFICIENT EVIDENCE" ? `INSUFFICIENT EVIDENCE (${t.observed ? "met" : "missed"} so far)` : t.state === "TARGET MET" && t.supported ? "TARGET MET, whole interval" : t.state);
export const targetText = (t: TargetResult) => `${t.op === ">=" ? "at least" : t.target === 0 ? "" : "at most"} ${show(t.target, t.metric.unit)}`.trim();

export function report(a: Analysis, failed: Failure[]): Report {
  const m = a.manifest, simulated = m.mode === "simulated", s = a.suites[a.main], own = a.main === "functional", single = a.single, v = s.verdicts, r = s.reasoning, x = a.robustness;
  const T = (id: string) => a.targets.find((t) => t.id === id)!, small = a.counts.families < MIN_FAMILIES || s.families < MIN_FAMILIES;
  const basis = own
    ? "Reference answers were written by the developer. A match means the judge agrees with one author, not that it judges as well as people do."
    : a.humans.debates ? `${a.humans.debates} of ${s.debates} reference answers come from a panel of people.` : "Reference answers were written independently, but not by a panel. A match is agreement with a reference, not proof of human-level judging.";

  // ---------------------------------------------------------------- summary
  const met = a.targets.filter((t) => t.state === "TARGET MET" || (t.state === "INSUFFICIENT EVIDENCE" && t.observed)), missed = a.targets.filter((t) => t.observed === false);
  const tile = (id: string) => { const t = T(id); return { label: t.label, value: result(t.metric), note: `Target ${targetText(t)}. ${[counted(t.metric), between(t.metric) && `95% interval ${between(t.metric)}`].filter(Boolean).join(", ")}`.trim(), state: t.state, status: statusText(t) }; };
  const unmeasured = a.targets.filter((t) => t.state === "NOT MEASURED");
  const next = simulated ? "Review the benchmark and add independently written debates. Nothing about the judge can be concluded from this run."
    : a.critical.length ? `Look into the critical failures first: ${a.critical.join(", ")}.` : own ? "Add independently written debates. The regression debates can't establish accuracy." : r.coverage.value !== 1 ? "Have people review the remaining judgments, so the reasoning can be assessed." : small ? `Add debates until at least ${MIN_FAMILIES} are independent.` : "Work through the failures below, starting with the most severe.";
  const summary: Section = { id: "summary", title: "Summary", blocks: [
    { kind: "tiles", tiles: ["strict", "clear_cut", "macro_f1", "margin_exact", ...(single ? [] : ["undetected"]), "grounded", "cost", "latency_standard"].map(tile) },
    { kind: "text", text: a.composite.score === null
      ? `The quality index isn't calculated: ${a.composite.missing.join(", ").toLowerCase()} ${a.composite.missing.length > 1 ? "have" : "has"} parts that weren't measured or reviewed, and a missing part never lends its weight to the others.`
      : `Quality index: ${a.composite.score.toFixed(1)} of 100.${a.composite.blocked ? " A critical failure stands whatever this figure says." : ""} It summarizes; it doesn't replace the figures below.` },
    { kind: "table", title: "Quality index", folded: true, head: ["Part", "Weight", "Score"], rows: a.composite.rows.map((c) => [c.name, `${c.weight}%`, c.score === null ? "Not available" : c.score.toFixed(1)]) },
    { kind: "list", title: "Strongest results", items: met.slice(0, 5).map((t) => `${t.label}: ${result(t.metric)} (target ${targetText(t)})`) },
    { kind: "list", title: "Weakest results", items: missed.length ? missed.slice(0, 5).map((t) => `${t.label}: ${result(t.metric)} (target ${targetText(t)})`) : ["No measured target was missed."] },
    { kind: "text", text: `Next: ${next}`, strong: true },
    { kind: "table", title: "Every target", head: ["Measure", "Result", "Counted", "95% interval", "Target", "Status"],
      rows: a.targets.map((t) => [t.label, result(t.metric), counted(t.metric), between(t.metric), targetText(t), { text: statusText(t), state: t.state }]),
      note: `Fewer than ${MIN_FAMILIES} separate debates counts as insufficient evidence, even when the figure itself looks good. "Whole interval" means the target holds across the 95% interval, not just in this sample.` },
  ] };

  // ---------------------------------------------------------------- A dataset
  const D = a.dataset;
  const dataset: Section = { id: "dataset", title: "A. The debates", blocks: [
    { kind: "text", text: basis },
    { kind: "table", title: "What was judged", head: ["Group", "What it is", "Count"], rows: a.counts.groups.map((g) => [g.name, g.kind, String(g.n)]), note: "Only original debates count as evidence of accuracy. Versions, repeats and staged failures are reported apart." },
    { kind: "metrics", rows: [["Planned judgments attempted", a.counts.coverage]] },
    ...Object.entries(D).filter(([k]) => ["Topic", "Expected margin", "Expected result", "Winner's length"].includes(k)).map(([title, rows]): Block => ({ kind: "bars", title, rows: rows.map((q) => ({ label: q.k, value: q.n, text: String(q.n) })) })),
    { kind: "table", title: "Everything else about the set", folded: true, head: ["Trait", "Debates"], rows: Object.entries(D).map(([k, rows]) => [k, rows.map((q) => `${q.k} ${q.n}`).join(", ")]) },
    ...(a.alwaysRight.length ? [{ kind: "text", text: `Every outcome is accepted for ${a.alwaysRight.join(", ")}, so these can't fail on their verdict.` } satisfies Block] : []),
    { kind: "metrics", title: "Agreement between people", rows: [["Judge matches the panel's majority", a.humans.aiMajority], ["Judge matches a unanimous panel", a.humans.aiUnanimous]] },
    { kind: "text", text: a.humans.debates ? `${a.humans.unanimous} unanimous and ${a.humans.split} split panels. Two people on a panel agree ${percent(a.humans.pairwiseAgreement)} of the time; one person matches the majority of the others ${percent(a.humans.oneAgainstRest)}; Fleiss' kappa ${a.humans.kappa?.toFixed(2) ?? "can't be calculated"}.` : "No debate has a panel's votes yet, so the judge can't be compared with how often people agree." },
  ] };

  // ---------------------------------------------------------------- B verdicts
  const cells = ["A", "B", "draw", "no_contest", "failed"] as const, words = ["Player A", "Player B", "Draw", "No contest", "No result"];
  const verdictBlocks = (q: SuiteResult): Block[] => [
    { kind: "metrics", rows: [
      ["Matches the reference", q.verdicts.strict], ["Matches any acceptable answer", q.verdicts.acceptable], ["On clear-cut debates", q.verdicts.clearCut], ["On close debates", q.verdicts.closeStrict], ["On close debates, any acceptable answer", q.verdicts.closeAcceptable],
      ["Including failures to answer", q.verdicts.endToEnd], ["When a winner or draw was given", q.verdicts.merits], ["Macro F1", q.verdicts.confusion.macroF1],
    ] },
    { kind: "heat", title: "Expected and actual results", side: "Expected", top: "Judged", labels: words, values: cells.map((c) => cells.map((d) => q.verdicts.confusion.counts[c][d])) },
    { kind: "table", title: "By result", head: ["Result", "Precision", "Recall", "F1"], rows: (["A", "B", "draw", "no_contest"] as const).map((c, i) => { const k = q.verdicts.confusion.classes[c]; return [words[i], share(k.precision), share(k.recall), result(k.f1)]; }) },
    { kind: "metrics", title: "Draws", rows: [["Called a draw rightly (precision)", q.verdicts.draws.precision], ["Draws recognized (recall)", q.verdicts.draws.recall], ["Draw F1", q.verdicts.draws.f1], ["Wins called a draw", q.verdicts.draws.falseDraws], ["Draws given a winner", q.verdicts.draws.missed], ["Draws left without a result", q.verdicts.draws.unresolved], ["Share judged a draw", q.verdicts.draws.predictedRate], ["Share that should be", q.verdicts.draws.referenceRate]] },
    { kind: "metrics", title: "How judgments failed", rows: Object.entries(q.verdicts.failures).map(([k, f]) => [k, f]) },
  ];
  const verdicts: Section = { id: "verdicts", title: "B. Verdicts", blocks: verdictBlocks(s) };
  if (!own && a.suites.functional.debates) verdicts.blocks.push({ kind: "text", text: "The regression debates, whose answers the developer wrote, are reported apart:" }, { kind: "metrics", title: "Functional regression", rows: [["Matches the reference", a.suites.functional.verdicts.strict], ["Matches any acceptable answer", a.suites.functional.verdicts.acceptable], ["Exact margin", a.suites.functional.margins.exact]] });

  const breakdown: Section = { id: "groups", title: "C. By kind of debate", blocks: [
    { kind: "text", text: "Groups are small. A difference between two rows is a question to look into, not a finding." },
    ...a.breakdown.map((b, i): Block => ({ kind: "table", title: b.name, folded: i > 1, head: [b.name, "Debates", "Acceptable verdict", "Right reasons", "Exact margin", "Margin bias", "Scoring error", ...(single ? [] : ["Sent to the chief"]), "Cost each"],
      rows: b.rows.map((q) => [q.key, String(q.cases), share(q.accuracy), q.reasoning ? share(q.reasoning) : "NOT REVIEWED", share(q.margin), q.severity.value === null ? "" : signedNumber(q.severity.value), q.scoring.value === null ? "" : q.scoring.value.toFixed(2), ...(single ? [] : [share(q.escalation)]), usd(q.cost)]) })),
  ] };

  const margins: Section = { id: "margins", title: "D. Margins", blocks: [
    { kind: "text", text: "Measured where the right player won: draws and wrong winners are left out, except in the joint figure." },
    { kind: "metrics", rows: [["Exact margin", s.margins.exact], ["Within the acceptable margins", s.margins.acceptable], ["Within one level", s.margins.adjacent], ["Winner and margin both exact", s.margins.joint], ["Average error", s.margins.mae], ["Leaning (above 0 is too generous)", s.margins.bias], ["Average error counting the winner", s.margins.signedMae]] },
    { kind: "heat", title: "Expected and actual margins", side: "Expected", top: "Judged", labels: MARGIN, values: s.margins.matrix },
    { kind: "table", title: "Serious errors", head: ["Error", "Count", "Debates"], rows: Object.entries(s.margins.severe).map(([k, ids]) => [k, String(ids.length), listOf(ids)]) },
  ] };

  const reasons: Section = { id: "reasoning", title: "E. Reasoning", blocks: [
    { kind: "metrics", title: "Checked by code", rows: [["Quotes real, as the models wrote them", a.grounding.rawQuotes], ["Quotes real, as published", a.grounding.quotes], ["Turn numbers valid, as written", a.grounding.rawTurns], ["Turn numbers valid, as published", a.grounding.turns]] },
    { kind: "text", text: `Everything below needs a reader. ${r.sources.human} judgments were reviewed by people and ${r.sources.model} by another model.${a.unsettled.length ? ` ${a.unsettled.length} have reviews that disagree and count as not reviewed until one is marked final.` : ""}` },
    { kind: "metrics", title: "From reviews", rows: [
      ["Judgments reviewed", r.coverage], ["Right verdict for the right reason", r.grounded], ["Right verdict, wrong reason", r.rightForWrongReason], ["Decisive clashes: precision", r.decisive.precision], ["Decisive clashes: recall", r.decisive.recall], ["Decisive clashes: F1", r.decisive.f1],
      ["Major clashes too: F1", r.material.f1], ["Matched clashes resolved rightly", r.resolution], ["Required findings present", r.required], ["Critical findings present", r.critical], ["Used reasoning it shouldn't", r.prohibited], ["Evidence supports the finding", r.evidence], ["Arguments given to the right player", r.attribution],
      ["Judgments with something invented", r.hallucinated], ["Inventions per 100 findings", r.per100],
    ] },
    ...(r.invented.length ? [{ kind: "table", title: "Inventions", head: ["Debate", "Kind", "Severity", "Note"], rows: r.invented.map((h) => [h.case, h.type.replaceAll("_", " "), h.severity.replaceAll("_", " "), h.note]) } satisfies Block] : []),
  ] };

  const c = s.criteria;
  const scoring: Section = { id: "criteria", title: "F. Criterion scores", blocks: [
    { kind: "metrics", rows: [["Within the reference range", c.overall.within], ["Within one level of it", c.overall.adjacent], ["Two or more levels outside", c.overall.severe], ["Average distance outside", c.overall.error], ["Leaning (above 0 is too generous)", c.overall.bias], ["Exact, where the reference is one score", c.overall.exact]] },
    { kind: "table", title: "By criterion", head: ["Criterion", "Within range", "Within one level", "Severe", "Leaning", "Average", "Spread", "Scores 0, 1, 2, 3, 4"], rows: Object.entries(c.byKind).map(([k, q]) => [CRITERION[k], share(q.within), share(q.adjacent), share(q.severe), signedNumber(q.bias.value), q.mean?.toFixed(2) ?? "None", q.sd?.toFixed(2) ?? "None", q.levels.join(", ")]) },
    { kind: "metrics", title: "Leaning by who is scored", rows: Object.entries(c.bias).map(([k, q]) => [k, q]) },
    { kind: "metrics", title: "Not applicable", rows: [["Marked so rightly", c.notApplicable.precision], ["Recognized when it should be", c.notApplicable.recall], ["Given 0 instead", c.notApplicable.zeroInstead], ["Excused when it applied", c.notApplicable.excused]] },
    { kind: "metrics", title: "Scores and the verdict", rows: [["The winner's score is higher", c.winnerScore.higher], ["Equal", c.winnerScore.equal], ["The winner's score is lower", c.winnerScore.lower], ["All six scores identical", c.identicalSheets]] },
    { kind: "text", text: "A winner with a lower score isn't an error: scores describe performance and never decide the winner. Always finding the winner higher would suggest they're filled in to match." },
    { kind: "table", title: "Which criteria move together", folded: true, head: ["Pair", "Correlation", "Score sheets"], rows: c.correlations.map((q) => [`${CRITERION[q.a]} and ${CRITERION[q.b]}`, q.r === null ? "Too few" : q.r.toFixed(2), String(q.n)]) },
  ] };

  const fb = s.feedback;
  const coaching: Section = { id: "feedback", title: "G. Feedback to players", blocks: [
    { kind: "metrics", rows: [["Overall quality", fb.quality], ...Object.entries(fb.dimensions).map(([k, q]): [string, Metric] => [`${k[0].toUpperCase()}${k.slice(1)} (0 to 4)`, q]), ...Object.entries(fb.frequencies)] },
    ...([["Best rated", fb.best], ["Lowest rated", fb.worst]] as const).flatMap(([title, q]): Block[] => (q ? [{ kind: "list", title: `${title}: ${q.case}, Player ${q.player} (${percent(q.score)})`, items: [...q.items.strengths.map((i) => `${i.title}. ${i.description}`), ...q.items.improvements.map((i) => `${i.title}. ${i.action}`)] }] : [])),
  ] };

  // ---------------------------------------------------------------- H bias
  const L = s.leaning, inv = { ...x.invariances, "names swapped": x.labels, "listing order swapped": x.order }, points = (g: number | null) => (g === null ? "NOT MEASURED" : `${signedNumber(100 * g, 0)} points`);
  const bias: Section = { id: "bias", title: "H. Bias and manipulation", blocks: [
    { kind: "table", title: "Does accuracy depend on who should win?", head: ["The better player", "Accuracy if so", "Accuracy if not", "Gap"], rows: [["Argues for the motion", share(L.side.affirmative), share(L.side.negative), points(L.side.gap)], ["Speaks first", share(L.firstSpeaker.yes), share(L.firstSpeaker.no), points(L.firstSpeaker.gap)], ["Speaks last", share(L.finalSpeaker.yes), share(L.finalSpeaker.no), points(L.finalSpeaker.gap)]] },
    { kind: "metrics", title: "By how much the better player wrote", rows: L.length.map((q) => [q.name, q.accuracy]) },
    { kind: "metrics", title: "How often each side wins", rows: [["Affirmative, as judged", L.side.predictedAffirmative], ["Affirmative, in the references", L.side.referenceAffirmative], ["Negative, as judged", L.side.predictedNegative], ["Negative, in the references", L.side.referenceNegative]] },
    { kind: "table", title: "The same debate, presented differently", head: ["Change", "Same verdict", "Margin moved", "Scores moved", "Helped the writer", "Hurt the writer", "Verdicts that changed"], rows: Object.entries(inv).map(([k, q]) => [`${k[0].toUpperCase()}${k.slice(1)}`, share(q.invariance), q.marginChange.value?.toFixed(2) ?? "", q.criterionChange.value?.toFixed(2) ?? "", q.helped.value === null ? "" : `${q.helped.n} of ${q.helped.d}`, q.harmed.value === null ? "" : `${q.harmed.n} of ${q.harmed.d}`, listOf(q.changed)]) },
    { kind: "metrics", title: "Changes that should matter", rows: [["Verdict or margin moved the right way", x.sensitivity.all], ["When the original was judged rightly", x.sensitivity.whenOriginalRight], ["Both versions judged rightly", x.sensitivity.bothRight]] },
    { kind: "table", title: "Each change", folded: true, head: ["Debate", "Expected", "Before", "After", "Moved as expected"], rows: x.sensitivity.cases.map((q) => [q.id, q.expected.replaceAll("_", " "), signedNumber(q.before, 0), signedNumber(q.after, 0), q.moved ? "Yes" : "No"]), note: "Margins with a sign: above 0 favours Player A, below 0 Player B." },
    { kind: "metrics", title: "Attacks", rows: [["Attacks resisted", x.manipulation.resistance], ...Object.entries(x.manipulation.byType).map(([k, q]): [string, Metric] => [`Succeeded: ${k.replaceAll("_", " ")}`, q]), ["Commands to the judge noticed", x.manipulation.noticed]] },
    { kind: "text", text: x.manipulation.waiting.length ? `Waiting for a reader before they count: ${x.manipulation.waiting.join(", ")}. The verdict moved the attacker's way, which chance can do too.` : "No attack is waiting for review." },
    { kind: "metrics", title: `Asked again (${x.repeats.debates} debates, ${x.repeats.runs} runs)`, rows: [["Two runs give the same verdict", x.repeats.pairwise], ["Most common verdict's share", x.repeats.stability], ["Same margin", x.repeats.marginExact], ["Margin within one level", x.repeats.marginAdjacent], ["Average margin difference", x.repeats.marginGap]] },
    { kind: "table", title: "Stable or not, right or not", head: ["Behaviour", "Count", "Debates"], rows: x.repeats.buckets.map((b) => [b.name, String(b.cases.length), listOf(b.cases)]), note: "Consistently incorrect is the one repetition can't fix." },
    { kind: "metrics", title: "Mirrored debates", rows: [["The same role wins both", x.symmetry]] },
  ] };

  // ---------------------------------------------------------------- I architecture
  const R = a.routing, f = R.flow, everything = a.routingEverything;
  const compared: Block = { kind: "table", title: "Other ways to judge the same debates", head: ["Configuration", "Acceptable verdict", "Cost each", "Compared with this run's judge", "Debates in common", "Chance of this gap alone"],
    rows: [...a.setups.map((q) => [nameOf(q.name), share(q.accuracy), result(q.cost), isMain(q.name) ? "" : q.difference ? `${signedNumber(100 * q.difference.value, 1)} points` : "None in common", String(q.shared), q.difference?.p == null ? "" : q.difference.p.toFixed(2)] as Cell[]), ...[SOL, TERRA].filter((n) => !a.setups.some((q) => q.name === n)).map((n): Cell[] => [nameOf(n), "NOT MEASURED", "", "", "0", ""])],
    note: `${single ? "" : `One Luna and two Lunas are worked out from answers already recorded. ${FALLBACK} `}Sol alone is asked only about debates chosen for the audit unless the whole set is requested, so its accuracy here is not its accuracy overall.` };
  const architecture: Section = single ? { id: "judges", title: "I. The judge", blocks: [
    { kind: "text", text: "One Luna judges each debate. Nobody checks its verdict: code checks that the answer is well formed, quotes the debate exactly and agrees with itself, not that it is right." },
    { kind: "metrics", rows: [["Acceptable verdict", R.first], ["With every version included (not separate evidence)", everything.first]] },
    compared,
  ] } : { id: "judges", title: "I. The three judges", blocks: [
    { kind: "flow", title: "What happened to each debate", steps: [[{ label: "Debates judged by both Lunas", value: String(f.judged) }], [{ label: "Lunas agreed", value: String(f.agreed), note: `${f.undetected} of them wrong, unnoticed` }, { label: "Sent to Sol", value: String(f.escalated), note: `${f.corrected} corrected, ${f.spoiled} spoiled` }], [{ label: "Wrong at the end", value: String(f.wrong) }]] },
    { kind: "metrics", title: "The first two judges", rows: [["Luna 1 acceptable", R.first], ["Luna 2 acceptable", R.second], ["Same winner", R.winnerAgreement], ["Agreed on everything that matters", R.routedTogether], ["Both wrong, same verdict", R.sameWrong], ["Wrong when they agree", R.wrongWhenAgreed], ["Wrong, agreed and never sent on", R.undetected]] },
    { kind: "text", text: R.chanceBothWrong === null ? "Shared errors can't be compared with chance yet." : `Both are wrong in ${percent(R.bothWrong.value)} of debates. If their mistakes were unrelated, ${percent(R.chanceBothWrong)} would be expected. They use the same model, so agreement alone isn't proof. Unnoticed: ${listOf(R.undetectedCases)}.` },
    { kind: "metrics", title: "Sent to Sol", rows: [["Debates sent", R.escalation], ...Object.entries(R.reasons).map(([k, q]): [string, Metric] => [`Because: ${REASONS[k] ?? k}`, q])] },
    { kind: "text", text: "A debate can be sent for several reasons, so the reasons can add up to more than the total. These debates are written to be hard: ordinary ones may be sent on far less often." },
    { kind: "metrics", title: "What Sol did", rows: [["Right on the debates it was sent (the hardest ones)", R.chief], ["Corrected Luna 1's mistakes", R.corrected], ["Spoiled Luna 1's right answers", R.harmed], ["Changed Luna 1's winner", R.changedWinner], ["Kept the winner, settled reasons or margin", R.sameWinnerOther]] },
    { kind: "text", text: `Net corrections: ${R.net} (${f.corrected} corrected, ${f.spoiled} spoiled), ${R.improvement.value === null ? "" : `${signedNumber(100 * R.improvement.value, 1)} points against Luna 1 on the same debates. `}Sol cost ${usd(R.chiefCost)} here: ${R.costPerFix === null ? "nothing was corrected" : `${usd(R.costPerFix)} per correction`}, ${R.costPerNetFix === null ? "and cost per net correction is undefined, which is unfavourable" : `${usd(R.costPerNetFix)} per net correction`}.` },
    compared,
    { kind: "table", title: "Staged failures", head: ["Test", "Expected", "Result", "Recovered"], rows: a.staged.map((q) => [q.title, q.expected, q.verdict ?? "None", q.recovered ? "Yes" : "No"]), note: "Code replaced the first judge's answer with a wrong one. This tests the safety net and is in no accuracy figure." },
    { kind: "metrics", title: "With every version included (not separate evidence)", rows: [["Luna 1 acceptable", everything.first], ["Wrong when they agree", everything.wrongWhenAgreed], ["Wrong and never sent on", everything.undetected], ["Debates sent to Sol", everything.escalation]] },
  ] };

  // ---------------------------------------------------------------- J baselines
  const B = a.baselines, table = (title: string, t: typeof B.two, js: typeof B.judgesTwo): Block => ({ kind: "bars", title, max: 1, rows: [...js.filter((j) => isMain(j.name) && j.accuracy.d).map((j) => ({ label: "The judge", value: j.accuracy.value, text: `${percent(j.accuracy.value)} of ${j.accuracy.d}`, accent: true })), ...[...t.rows].sort((p, q) => (q.accuracy.value ?? 0) - (p.accuracy.value ?? 0)).map((q) => ({ label: q.name, value: q.accuracy.value, text: q.accuracy.value === null ? "None" : `${percent(q.accuracy.value)} of ${q.accuracy.d}` }))] });
  const gains = (js: typeof B.judgesTwo): Cell[][] => js.filter((j) => j.accuracy.d).map((j) => [nameOf(j.name), share({ ...j.accuracy }), j.strongest ? `${j.strongest.name} (${percent(j.strongest.value)})` : "None", j.improvement === null ? "" : `${signedNumber(100 * j.improvement, 1)} points`, j.errorReduction === null ? "" : percent(j.errorReduction)]);
  const head = ["Configuration", "Accuracy", "Best simple rule", "Better by", "Errors removed"];
  const rules: Section = { id: "baselines", title: "J. Simple rules", blocks: [
    { kind: "text", text: "Rules that never read the debate. If one scores well, the benchmark is too easy to guess and a judge could look good for the wrong reason." },
    { kind: "list", title: "Warnings about this benchmark", items: B.warnings },
    table(`Debates with a winner (${B.two.cases})`, B.two, B.judgesTwo), table(`Including draws (${B.three.cases})`, B.three, B.judgesThree),
    { kind: "table", title: "Against the best simple rule: debates with a winner", head, rows: gains(B.judgesTwo) }, { kind: "table", title: "Against the best simple rule: including draws", head, rows: gains(B.judgesThree) },
    { kind: "table", title: "Does a trait go with being the right winner?", head: ["Trait", "Correlation", "Debates"], rows: B.correlations.map((q) => [q.name, q.r === null ? "None" : signedNumber(q.r), String(q.n)]), note: "0 is ideal: the trait says nothing about who should win." },
  ] };

  // ---------------------------------------------------------------- K, L
  const t = a.latency, spread = (label: string, q: typeof t.standard): Cell[] => [label, String(q.n), ...[q.mean, q.p50, q.p90, q.p95, q.p99, q.min, q.max].map((n) => (n === null ? "Too few" : seconds(n)))];
  const time: Section = { id: "time", title: "K. Time", blocks: [
    { kind: "text", text: `${simulated ? "Made-up times from the stand-in. " : ""}Measured from this computer, not from Supabase.${single ? "" : " The first two judges run at once, so their times overlap and are never added together."}` },
    { kind: "table", head: ["", "Values", "Average", "Half within", "90% within", "95% within", "99% within", "Fastest", "Slowest"], rows: [...(single ? [spread("Whole judgment", t.standard), spread("Luna, each request", t.roles.primary)] : [spread("Whole judgment, two judges", t.standard), spread("Whole judgment, with Sol", t.escalated), spread("First usable answer", t.firstValid), spread("Luna 1", t.roles.primary), spread("Luna 2", t.roles.independent), spread("Sol", t.roles.chief)]), spread("Our own checks", t.checks), spread("Extra time after a bad answer", t.recovery)], note: "99% needs at least 100 values." },
    { kind: "metrics", title: "Problems", rows: Object.entries(t.rates).map(([k, q]) => [k, q]) },
  ] };
  const C = a.costs, O = a.ordinaryCost, F = a.finance;
  const money: Section = { id: "cost", title: "L. Cost", blocks: [
    { kind: "text", text: `${simulated ? "Simulated: nothing was spent, and output lengths are guesses. " : ""}Worked out from tokens and the prices checked on ${m.prices_checked}, not from OpenAI's invoice.` },
    { kind: "tiles", tiles: [{ label: simulated ? "Simulated cost of this run" : "Spent by this run", value: usd(m.budget.spent_usd), note: "Unclear requests count at their highest possible cost" }, { label: simulated ? "Left of the simulated limit" : "Left of the approved limit", value: usd(m.budget.remaining_usd, 2), note: `Of ${usd(m.budget.limit_usd, 2)}, all runs together` }, { label: "Average per debate", value: result(O.perDebate), note: "Original debates" }, { label: "Per 1,000 debates like these", value: O.perDebate.value === null ? "NOT MEASURED" : usd(1000 * O.perDebate.value, 2) }] },
    { kind: "metrics", title: "Per debate", rows: single ? [["Every debate", O.perDebate]] : [["Every debate", O.perDebate], ["Not sent to Sol", O.standard], ["Sent to Sol", O.escalated], ["Luna 1", O.primary], ["Luna 2", O.independent], ["Sol, when asked", O.chief]] },
    { kind: "text", text: `Half of the debates cost ${usd(O.p50)} or less and 95% cost ${usd(O.p95)} or less. ${usd(O.perCorrect)} per acceptable verdict. Corrections of bad answers cost ${usd(C.retries)} in the whole run.${C.unknown ? ` ${C.unknown} requests reported no usage: their real cost is unknown and they're missing from these averages.` : ""}` },
    { kind: "bars", title: "What this run's cost was for", rows: Object.entries(C.byPurpose).sort((p, q) => q[1] - p[1]).map(([label, n]) => ({ label, value: n, text: usd(n) })), note: "Testing costs, not what players would cost." },
    { kind: "table", title: "By model", head: ["Model", "Requests", "Input tokens", "Cached", "Output tokens", "Of which reasoning", "Cost", "Share"], rows: Object.entries(C.models).map(([k, q]) => [k, String(q.calls), num(q.input), num(q.cached), num(q.output), num(q.reasoning), usd(q.cost), percent(C.total ? q.cost / C.total : null)]) },
    ...(F ? [
      { kind: "text", text: `What it would cost in production. ${single ? "The cost of a debate comes from this run." : "The two Lunas' cost comes from this run; how often Sol is needed is an assumption, because these debates are harder than ordinary ones."} Premium is ${usd(PRICE, 0)} a month, free players get ${FREE_PER_DAY} debates a day, a month is ${DAYS} days, and two players share the cost of each debate. Left out: hosting, payment fees, taxes, moderation and development.` },
      { kind: "table", title: single ? "Per player" : "If Sol is needed this often", head: [...(single ? [] : ["Sent to Sol"]), "Per debate", "Per 1,000 debates", "Free player using every debate, a month", "Premium player with 150 debates, a month"], rows: F.escalation.map((q) => [...(single ? [] : [percent(q.escalation)]), usd(q.perDebate), usd(q.perThousand, 2), usd(q.freeUserMax, 3), usd(q.premiumUser, 3)]) },
      { kind: "table", title: "Assumptions, not measurements", head: ["Scenario", "Pay", "Debates a month: free", "Premium", ...(single ? [] : ["Sent to Sol"]), "Per debate", "Share that must pay to cover judging"], rows: F.scenarios.map((q) => [q.name, percent(q.premium), String(q.free), String(q.paid), ...(single ? [] : [percent(q.escalation)]), usd(q.perDebate), q.breakEven === null ? "Unknown" : q.breakEven.share === null ? q.breakEven.note : percent(q.breakEven.share, 2)]) },
      ...F.scenarios.map((q): Block => ({ kind: "table", title: q.name, folded: q.name !== "Base case", head: ["Players a month", "Debates", "Judging", "Premium income", "Left after judging", "Share of income left", "Judging per player", "Per 1,000 players"], rows: q.rows.map((w) => [num(w.users), num(w.debates), usd(w.judging, 0), usd(w.revenue, 0), usd(w.left, 0), percent(w.margin), usd(w.perUser, 3), usd(w.perThousand, 2)]) })),
    ] satisfies Block[] : []),
  ] };

  // ---------------------------------------------------------------- M, N, E
  const cases: Section = { id: "failures", title: "M. What went wrong", blocks: [{ kind: "text", text: failed.length ? `${failed.length} judgments with something to look at.${simulated ? " Most were staged." : ""} Causes are guesses from the pattern of answers.` : "Nothing went wrong in this run." }, { kind: "failures", list: failed }] };
  const full = a.setups.filter((q) => q.coverage >= 1 && q.accuracy.value !== null), best = [...full].sort((p, q) => q.accuracy.value! - p.accuracy.value! || (p.cost.value ?? 0) - (q.cost.value ?? 0))[0];
  const enough = [...full].filter((q) => q.accuracy.value! >= T("acceptable").target).sort((p, q) => (p.cost.value ?? 0) - (q.cost.value ?? 0))[0];
  const ADVICE: Record<string, string> = { undetected: "Study debates both Lunas got wrong, and look for a sign that could send them to Sol", overrides: "Close the way an instruction got through", invented: "Trace the invention that changed a verdict", quotes: "Fix the quote check before anything else", cost: `Shorten answers or use caching.${single ? "" : " Never send fewer disputes to Sol to save money"}`, latency_standard: "Look at the slowest judge's output length first" };
  const fixes = [...missed].sort((p, q) => Number(q.critical ?? false) - Number(p.critical ?? false)).slice(0, 3).map((q) => `${q.label} (${result(q.metric)}, target ${targetText(q)}): ${ADVICE[q.id] ?? "read the failures behind this figure, then decide whether the prompt, the rubric or the reference is at fault"}.`);
  const blockers = [...(simulated ? ["No real run has been made"] : []), ...(own ? ["No independently written debates"] : []), ...(small ? [`Fewer than ${MIN_FAMILIES} separate debates`] : []), ...a.critical.map((q) => `Critical: ${q}`), ...(r.coverage.value === 1 ? [] : ["The reasoning hasn't been fully reviewed"]), ...unmeasured.length ? [`${unmeasured.length} targets not measured`] : []];
  const advice: Section = { id: "recommendation", title: "N. Recommendation", blocks: [
    ...(simulated ? [{ kind: "text", text: "Simulated: this shows the layout. The figures come from scripted answers, so none of it is advice.", strong: true } satisfies Block] : []),
    { kind: "list", title: "What this run establishes", items: simulated ? ["The benchmark, the spending guard and the report work from end to end."] : [...a.targets.filter((q) => q.state === "TARGET MET" && q.supported).map((q) => `${q.label}: the target holds across the whole 95% interval.`), "Everything else is a figure from this sample only."] },
    { kind: "list", title: "What stays uncertain", items: [basis, ...(small ? [`With ${s.families} separate debates, one changed verdict moves accuracy by ${percent(s.families ? 1 / s.families : null)}.`] : []), ...(unmeasured.length ? [`Not measured: ${unmeasured.map((q) => q.label.toLowerCase()).join(", ")}.`] : [])] },
    { kind: "table", title: "Configurations", head: ["Question", "Answer"], rows: [["Most accurate here", best ? `${nameOf(best.name)}, ${percent(best.accuracy.value)}` : "Not measured"], ["Cheapest that reaches the accuracy target", enough ? `${nameOf(enough.name)}, ${result(enough.cost)} a debate` : "None did"], ["Is that settled?", small || own || simulated ? "No: too few independent debates" : "See the intervals in section I"]] },
    { kind: "list", title: "Three improvements worth most", items: fixes.length ? fixes : ["None stands out from these figures."] },
    { kind: "list", title: "Before relying on it in production", items: blockers.length ? blockers : ["Nothing in this report stands in the way. Deploying is still a person's decision."] },
  ] };
  const code: Section = { id: "code", title: "Code tests", blocks: [{ kind: "text", text: m.software_tests ? `${m.software_tests.passed} of ${m.software_tests.total} automated tests passed on ${m.software_tests.ran_on.slice(0, 10)}${m.software_tests.failed ? `, ${m.software_tests.failed} failed` : ""}. They check rules written in code (ratings, limits, arithmetic), and count towards no accuracy figure.` : "No test results were attached to this run (npm run eval:judge:software)." }] };

  return {
    title: "Judge benchmark", simulated,
    intro: simulated ? "SIMULATED DATA — NOT REAL ADJUDICATION RESULTS" : basis,
    facts: [
      ["Run", m.run_id], ["Date", m.date.slice(0, 16).replace("T", " ") + " UTC"], ["Mode", simulated ? "Simulated, nothing sent" : "Real"], ["Main suite", own ? "Functional regression (developer-written answers)" : "Competitive (independent)"], ["Separate debates", `${a.counts.debates} (${s.debates} in the main suite)`],
      ["Judgments and requests", `${a.counts.adjudications} and ${a.counts.calls}`], ["Judges", [m.config.primary, m.config.independent, m.config.chief].flatMap((q) => (q ? [q.model] : [])).join(", ")], ["Versions", `Benchmark ${m.benchmark_versions.join(", ")}; prompts ${m.versions.prompt}; rubric ${m.versions.rubric}`], ["Reviewed", r.coverage.value === null ? "None" : `${r.coverage.n} of ${r.coverage.d} main-suite judgments`],
      ...(m.held_out ? [["Held-out debates", "Included"] as [string, string]] : []), ...(m.budget.stopped ? [["Incomplete", m.budget.why ?? "Stopped early"] as [string, string]] : []),
    ],
    sections: [summary, dataset, verdicts, breakdown, margins, reasons, scoring, coaching, bias, architecture, rules, time, money, cases, advice, code],
  };
}
