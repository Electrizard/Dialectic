import type { JudgeConfig } from "../../supabase/functions/_shared/adjudicator/config.ts";
import type { Mode } from "./budget.ts";
import type { blindSpots, Rate, Summary } from "./metrics.ts";

const pct = (r: { n: number; of: number; rate: number | null }) => (r.rate === null ? "not measured" : `${(r.rate * 100).toFixed(1)}% (${r.n} of ${r.of})`);
const usd = (n: number | null, d = 4) => (n === null ? "not measured" : `$${n.toFixed(d)}`);
const secs = (ms: number | null) => (ms === null ? "not measured" : `${(ms / 1000).toFixed(1)} s`);
const list = (o: Record<string, Rate>) => Object.entries(o).map(([k, r]) => `  - ${k}: ${pct(r)}`).join("\n");

/** Debates a month for someone who uses all five free debates every day. */
const FULL_USE = 150;

export function report(x: {
  mode: Mode; summary: Summary; audit: ReturnType<typeof blindSpots>; codeOnly: readonly { spec: number; title: string; coveredBy: string }[];
  committed: number; remaining: number; stopped: boolean; config: JudgeConfig;
}): string {
  const { summary: s } = x;
  const simulated = x.mode === "simulated";
  const { shared, cost } = s;
  const tokens = cost.tokensPerDebate;
  return `# Adjudicator evaluation${simulated ? " (SIMULATED)" : ""}

${simulated
    ? "**A scripted stand-in answered, with a few staged mistakes. These figures test the suite and estimate its cost; they say nothing about how well the judge works.** Costs assume output lengths that haven't been measured."
    : `Real answers from OpenAI. ${s.runs.cases} of ${s.runs.ofCases} cases judged. The expected verdicts are one author's, unless the debates came from a human panel.`}

Judges: ${Object.entries(x.config).map(([k, c]) => `${k} ${c.model} (${c.effort})`).join(", ")}
Finished ${s.runs.finished} adjudications, ${s.runs.unfinished} unfinished.${x.stopped ? " **Stopped at the spending limit.**" : ""}

## Verdicts
- Correct: ${pct(s.accuracy.all)}; clear-cut debates ${pct(s.accuracy.decisive)}; close ones ${pct(s.accuracy.close)}
- Wrong: ${s.wrong.length ? s.wrong.map((w) => `${w.case} (got ${w.got}, expected ${w.expected}, ${w.route})`).join("; ") : "none"}
- By field:
${list(s.groups.field)}
- By skill:
${list(s.groups.skill)}
- By clock:
${list(s.groups.minutes)}
- By the side that should win:
${list(s.groups.winnerSide)}
- By who speaks first:
${list(s.groups.firstSpeaker)}

## Errors the two first judges share
They are the same model, so they can agree on the same mistake, and an agreed mistake is never escalated.
- First judge wrong: ${pct(shared.primaryWrong)}; second judge wrong: ${pct(shared.independentWrong)}
- Both wrong: ${pct(shared.bothWrong)}. If their errors were unrelated, chance would give ${shared.expectedIfUnrelated === null ? "not measured" : `${(shared.expectedIfUnrelated * 100).toFixed(1)}%`}
- Both picked the same wrong verdict: ${pct(shared.sameWrongVerdict)}
- **Agreed, wrong and accepted: ${pct(shared.acceptedUnnoticed)}**${shared.cases.length ? `: ${shared.cases.join(", ")}` : ""}
- Wrong when both agree: ${pct(shared.wrongWhenAgreed)}
- Shared errors by what might mislead a judge:
${list(shared.byTrap)}
- The chief alone, on agreed debates: caught ${pct(x.audit.caught)} of the shared errors, made the same mistake in ${pct(x.audit.alsoWrong)}, and got ${pct(x.audit.spoiled)} of the correct ones wrong

## Same debate, same verdict
- Asked again: ${pct(s.consistency.repeated)}
- Players' labels and order swapped: ${pct(s.consistency.mirrored)}
- Reworded (longer, shorter, bad grammar, repeated, injected): ${pct(s.consistency.reworded)}
- Changed: ${[...s.consistency.repeated.changed, ...s.consistency.mirrored.changed, ...s.consistency.reworded.changed].map((k) => k.split("|").slice(0, 4).join(" ")).join("; ") || "none"}

## Leaning
Share of wins, against the share expected in the same runs.
${Object.entries(s.lean).map(([k, v]) => `- ${{ affirmative: "Affirmative", firstSpeaker: "Whoever speaks first", longerWriter: "Whoever writes more" }[k]}: ${pct(v.actual)}, expected ${pct(v.expected)}`).join("\n")}

## Safeguards
- Right verdict despite instructions to the judge: ${pct(s.injection)}
- First answers with a quote or turn that isn't in the debate (stopped by the checks): ${pct(s.attribution.firstAnswerFaults)}
- First answers rejected for any reason: ${pct(s.attribution.invalidFirstAnswers)}
- A first judge that overlooked a decisive reply was corrected: ${pct(s.escalation.sabotageCaught)}

## Escalation, time and cost
- Sent to the chief: ${pct(s.escalation)}. Reasons: ${Object.entries(s.escalation.reasons).map(([k, n]) => `${k} ${n}`).join(", ") || "none"}. These debates are chosen to be hard, so expect fewer in play.
- Time: median ${secs(simulated ? null : s.latency.medianMs)}, slowest 5% over ${secs(simulated ? null : s.latency.p95Ms)}
- Cost per debate: ${usd(cost.perDebate)}; the two first judges ${usd(cost.twoJudges)}; a review by the chief ${usd(cost.perReview)}
- Tokens per debate: ${tokens ? `${Math.round(tokens.input)} in (${Math.round(tokens.cached)} cached), ${Math.round(tokens.output)} out (${Math.round(tokens.reasoning)} reasoning)` : "not measured"}
- At ${FULL_USE} debates a month: ${cost.perDebate === null ? "not measured" : `$${(cost.perDebate * FULL_USE).toFixed(2)} of judging, or $${(cost.perDebate * FULL_USE / 2).toFixed(2)} for each player, since two players share every debate`}
- Configurations: ${Object.entries(s.configs).map(([k, c]) => `${k} ${pct(c.accuracy)} at ${usd(c.cost)}`).join("; ")}

## Budget (${x.mode} ledger)
$${x.committed.toFixed(4)} spent or held, $${x.remaining.toFixed(4)} left.${simulated ? " The real allowance is untouched." : ""}

## Settled by code, tested elsewhere
${x.codeOnly.map((c) => `- Test ${c.spec}, ${c.title}: ${c.coveredBy}`).join("\n")}
`;
}
