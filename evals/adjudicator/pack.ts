// The independent benchmark as its author delivered it (blind.json, references.json, README.md, SHA256SUMS.txt).
//
//   npm run eval:judge:pack -- import FOLDER     checks the files, keeps them unchanged, and maps them to the benchmark format
//   npm run eval:judge:pack -- score --run ID    scores a finished run straight from the author's own answers, for free
//
// Both work offline. Nothing the author left out is made up: see NOTES in toCase.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CRITERIA, type Criterion, type MarginLevel, type PlayerKey, type Side } from "../../supabase/functions/_shared/adjudicator/types.ts";
import { findRun } from "./commands.ts";
import { FORMAT_VERSION, type BenchmarkCase } from "./format.ts";
import { checkCases, HERE } from "./load.ts";
import { readRun } from "./reporting/files.ts";
import { isMain, PANEL, type Row } from "./rows.ts";

type SideName = "Affirmative" | "Negative";
const SIDES: SideName[] = ["Affirmative", "Negative"];
const MARGINS = ["Draw", "Narrow", "Clear", "Decisive", "Overwhelming"] as const;
type MarginName = (typeof MARGINS)[number];
export interface Blind { id: string; motion: string; turns: { side: SideName; text: string }[] }
export interface Answer {
  category: string; level: string; winner: SideName | "Draw"; margin: MarginName; acceptableMargins: MarginName[]; decisiveClash: string; referenceReasoning: string;
  requiredFindings: string[]; prohibitedFindings: string[]; criteriaRanges: Record<SideName, Record<string, [number, number]>>; characters: Record<SideName, number>; reviewPriority: "high" | "normal";
}
export const PACK = join(HERE, "fixtures", "held-out", "source");
const FILES = ["blind.json", "references.json", "distribution.json", "README.md"];
/** Provisional: the author's six subjects don't match Dialectic's fields one to one. Scores below use the author's own. */
const CATEGORY: Record<string, BenchmarkCase["category"]> = {
  "Philosophy and ethics": "philosophy_ethics", "Technology and data": "technology_future", "Public policy": "society_politics", Education: "society_politics",
  "Arts and culture": "human_experience_culture", "Games and competition": "human_experience_culture",
};
const CRITERION: Record<Criterion, string> = { engagement: "Engagement", reasoning: "Reasoning", justification: "Justification", burden_fulfillment: "Burden Fulfillment", weighing: "Weighing", clarity: "Clarity" };
const sideKey = (s: SideName) => s.toLowerCase() as Side;

/** Reads the pack and stops at anything that isn't as the author signed it. */
export function readPack(folder: string): { blind: Blind[]; answers: Record<string, Answer> } {
  const sums = new Map(readFileSync(join(folder, "SHA256SUMS.txt"), "utf8").trim().split(/\r?\n/).map((l) => { const [sum, name] = l.trim().split(/\s+\*?/); return [name, sum]; }));
  for (const f of FILES) if (createHash("sha256").update(readFileSync(join(folder, f))).digest("hex") !== sums.get(f)) throw new Error(`${f} doesn't match its checksum`);
  const blind = JSON.parse(readFileSync(join(folder, "blind.json"), "utf8")) as Blind[], answers = JSON.parse(readFileSync(join(folder, "references.json"), "utf8")) as Record<string, Answer>;
  const ids = new Set(blind.map((b) => b.id));
  if (ids.size !== blind.length || Object.keys(answers).length !== ids.size || blind.some((b) => !answers[b.id])) throw new Error("The debates and answers don't match one to one");
  return { blind, answers };
}

/**
 * Which side is Player A: alternates within debates that share an opening side and a right answer, so neither
 * seat wins more often. Fixed before any judging; the judges are never told how the seats were given out.
 */
export function seats({ blind, answers }: ReturnType<typeof readPack>): Map<string, SideName> {
  const groups = new Map<string, string[]>();
  for (const b of [...blind].sort((x, y) => (x.id < y.id ? -1 : 1))) { const k = `${b.turns[0].side}|${answers[b.id].winner}`; groups.set(k, [...(groups.get(k) ?? []), b.id]); }
  return new Map([...groups.values()].flatMap((ids) => ids.map((id, i) => [id, SIDES[i % 2]] as const)));
}

/**
 * NOTES. Motion, turns and answers are the author's, word for word. Derived by fixed rules, the same for every debate:
 * - confidence is "medium" where the author asked for a priority review, otherwise "high";
 * - the decisive clash is won by the debate's winner (nobody, in a draw), and the finding that repeats it is the critical one.
 * The author gave no clock, kind of motion or supporting turns, so those are left out.
 */
export function toCase(b: Blind, a: Answer, seatA: SideName): BenchmarkCase {
  const player = (s: SideName): PlayerKey => (s === seatA ? "A" : "B"), winner = a.winner === "Draw" ? "draw" as const : player(a.winner);
  const ranges = (s: SideName) => Object.fromEntries(CRITERIA.map((k) => [k, a.criteriaRanges[s][CRITERION[k]]])) as Record<Criterion, [number, number]>;
  const level = (m: MarginName) => MARGINS.indexOf(m) as MarginLevel, sideB = seatA === "Affirmative" ? "Negative" : "Affirmative";
  return {
    id: b.id, family_id: b.id, suite: "competitive", split: "held_out", benchmark_version: "1.0", motion: b.motion, category: CATEGORY[a.category], proposition: "private",
    positions: { A: sideKey(seatA), B: sideKey(sideB) }, first_speaker: player(b.turns[0].side), difficulty: a.level.toLowerCase() as BenchmarkCase["difficulty"],
    transcript: b.turns.map((t, i) => ({ turn: i + 1, player: player(t.side), text: t.text })),
    reference: {
      winner, acceptable_outcomes: [winner], margin: level(a.margin), acceptable_margins: a.acceptableMargins.map(level).sort(), confidence: a.reviewPriority === "high" ? "medium" : "high",
      author_type: "INDEPENDENTLY_AUTHORED", independent_adjudicators: 0,
      decisive_clashes: [{ id: "C1", description: a.decisiveClash, importance: "decisive", winner: winner === "draw" ? "even" : winner, supporting_turns: [] }],
      required_findings: a.requiredFindings.map((description, i) => ({ id: `F${i + 1}`, description, critical: description === a.decisiveClash })),
      prohibited_findings: a.prohibitedFindings.map((description, i) => ({ id: `P${i + 1}`, description })),
      criteria: { A: ranges(seatA), B: ranges(sideB) }, strengths: [], improvements: [], explanation: a.referenceReasoning,
    },
  };
}
export function toCases(pack: ReturnType<typeof readPack>): BenchmarkCase[] {
  const seat = seats(pack);
  return pack.blind.map((b) => toCase(b, pack.answers[b.id], seat.get(b.id)!));
}

// ---------------------------------------------------------------- scoring
const pct = (n: number, d: number) => (d ? `${n} of ${d} (${Math.round((100 * n) / d)}%)` : "none");
export interface Scored { id: string; b: Blind; a: Answer; row: Row | null; verdict: SideName | "Draw" | "No contest" | null; margin: MarginName | null; right: boolean; exact: boolean; acceptable: boolean; scores: { side: SideName; k: Criterion; got: number; range: [number, number] }[] }
/** Joined by id. Verdicts are read as sides, never as turn or player numbers. */
export function scored({ blind, answers }: ReturnType<typeof readPack>, rows: Row[], cases: BenchmarkCase[]): Scored[] {
  const row = new Map(rows.filter((r) => isMain(r.config) && r.variant === "original" && r.repeat === 0).map((r) => [r.case, r])), byId = new Map(cases.map((c) => [c.id, c]));
  return blind.map((b) => {
    const a = answers[b.id], r = row.get(b.id) ?? null, c = byId.get(b.id), done = r?.status === "completed" && !!c;
    const sideOf = (p: PlayerKey): SideName => (c!.positions[p] === "affirmative" ? "Affirmative" : "Negative");
    const verdict = !done ? null : r.verdict === "draw" ? "Draw" : r.verdict === "no_contest" ? "No contest" : sideOf(r.verdict as PlayerKey);
    const margin = done && r.margin !== null ? MARGINS[r.margin] : null, right = verdict === a.winner;
    const scores = done && r.final ? (["A", "B"] as const).flatMap((p) => CRITERIA.flatMap((k) => { const got = r.final!.criteria[p][k].score; return got === null ? [] : [{ side: sideOf(p), k, got, range: a.criteriaRanges[sideOf(p)][CRITERION[k]] }]; })) : [];
    return { id: b.id, b, a, row: r, verdict, margin, right, exact: right && margin === a.margin, acceptable: right && !!margin && a.acceptableMargins.includes(margin), scores };
  });
}
const opinionSide = (s: Scored, c: BenchmarkCase, w: string) => (w === "A" || w === "B" ? (c.positions[w] === "affirmative" ? "Affirmative" : "Negative") : w === "draw" ? "Draw" : "No contest");

export function scoreReport(pack: ReturnType<typeof readPack>, run: ReturnType<typeof readRun>): string {
  const all = scored(pack, run.rows, run.cases), byId = new Map(run.cases.map((c) => [c.id, c])), done = all.filter((s) => s.verdict), right = all.filter((s) => s.right), n = all.length;
  const table = (head: string[], rows: (string | number)[][]) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
  const wins = all.filter((s) => s.a.winner !== "Draw"), draws = all.filter((s) => s.a.winner === "Draw");
  const groups = (list: Scored[], f: (s: Scored) => string) => [...new Set(list.map(f))].sort().map((k) => { const g = list.filter((s) => f(s) === k); return [k, pct(g.filter((s) => s.right).length, g.length), pct(g.filter((s) => s.acceptable).length, g.length)]; });
  const lens = (s: Scored) => s.a.characters, loser = (s: Scored) => (s.a.winner === "Affirmative" ? "Negative" : "Affirmative") as SideName;
  const size = (s: Scored) => { const w = lens(s)[s.a.winner as SideName], l = lens(s)[loser(s)]; return w > l ? "Winner wrote more" : w < l ? "Winner wrote less" : "Same length"; };
  const wrong = (s: Scored, who: "primary" | "independent") => { const o = s.row?.[who]; return !!o && opinionSide(s, byId.get(s.id)!, o.winner) !== s.a.winner; };
  const panel = run.rows.some((r) => r.config === PANEL), shared = done.filter((s) => wrong(s, "primary") && wrong(s, "independent")), fits = (x: Scored["scores"]) => x.filter((y) => y.got >= y.range[0] && y.got <= y.range[1]).length, scores = all.flatMap((s) => s.scores);
  const cost = run.rows.flatMap((r) => r.calls).reduce((t, c) => t + (c.cost ?? 0), 0), times = done.map((s) => s.row!.wall_ms).sort((x, y) => x - y), q = (p: number) => (times.length ? `${(times[Math.min(times.length - 1, Math.floor(p * times.length))] / 1000).toFixed(1)} s` : "none");
  return [
    `# Independent benchmark: scores\n\nRun ${run.manifest.run_id}, ${run.manifest.date.slice(0, 10)}. Prompt ${run.manifest.versions.prompt}, policy ${run.manifest.versions.policy}.${run.manifest.mode === "simulated" ? "\n\n**SIMULATED: scripted answers. These figures say nothing about the judge.**" : ""}\n\nThe answers are one author's judgment, not a human consensus. Balanced counts can't prove the absence of bias, and ${n} debates can't establish an accuracy rate for all debates.`,
    "## Verdicts and margins", table(["Measure", "Result"], [
      ["Judged", pct(done.length, n)], ["Correct verdict, over all", pct(right.length, n)],
      ["Correct verdict and exact margin, over all", pct(all.filter((s) => s.exact).length, n)], ["Correct verdict and acceptable margin, over all", pct(all.filter((s) => s.acceptable).length, n)],
      ["Exact margin, when the verdict was correct", pct(all.filter((s) => s.exact).length, right.length)], ["Acceptable margin, when the verdict was correct", pct(all.filter((s) => s.acceptable).length, right.length)],
      ["Draws found", pct(draws.filter((s) => s.right).length, draws.length)], ["Wins called a draw", pct(wins.filter((s) => s.verdict === "Draw").length, wins.length)],
      ["Wins given to the wrong side", pct(wins.filter((s) => s.verdict === loser(s)).length, wins.length)],
      ...(panel ? [["Sent to Sol", pct(done.filter((s) => s.row!.chief).length, done.length)], ["Both Lunas wrong", pct(shared.length, done.length)], ["Both Lunas wrong and never sent to Sol", pct(shared.filter((s) => !s.row!.chief).length, done.length)]] : []),
    ]),
    "## Missing results", all.filter((s) => !s.verdict).map((s) => `- ${s.id}: ${s.row ? `${s.row.status}${s.row.error ? ` (${s.row.error})` : ""}` : "not judged"}`).join("\n") || "None.",
    "## Where the answers were", table(["Author's margin", ...MARGINS, "Wrong or missing"], MARGINS.map((m) => { const g = all.filter((s) => s.a.margin === m); return [m, ...MARGINS.map((x) => g.filter((s) => s.right && s.margin === x).length), g.filter((s) => !s.right).length]; })),
    ...([["Subject", all, (s) => s.a.category], ["Skill", all, (s) => s.a.level], ["Right answer", all, (s) => s.a.winner], ["Who opens", all, (s) => s.b.turns[0].side], ["Winner's length, in characters", wins, size], ["Winner's place", wins, (s) => (s.b.turns[0].side === s.a.winner ? "Winner spoke first" : "Winner spoke second")]] as [string, Scored[], (s: Scored) => string][])
      .map(([name, list, f]) => `## ${name}\n\n${table([name, "Correct verdict", "Correct verdict and acceptable margin"], groups(list, f))}`),
    "## The six scores", "Share inside the author's range. They never decide a winner.", table(["Criterion", ...SIDES], [...CRITERIA.map((k) => [CRITERION[k], ...SIDES.map((x) => { const g = scores.filter((y) => y.k === k && y.side === x); return pct(fits(g), g.length); })]), ["All", ...SIDES.map((x) => { const g = scores.filter((y) => y.side === x); return pct(fits(g), g.length); })]]),
    "## Cost and time", table(["Measure", "Result"], [["Cost of this run's answers", `$${cost.toFixed(4)}`], ["Middle time per debate", q(0.5)], ["Slowest tenth from", q(0.9)], ["Repeated or corrected calls", run.rows.flatMap((r) => r.calls).filter((c) => c.attempt > 1).length]]),
    "## Not covered here", "Whether the required findings are present, the prohibited ones absent, and the advice sound has to be judged by a person: **NOT REVIEWED**.",
    "## Every debate", table(["Debate", "Author", "Judge", ...(panel ? ["Luna 1", "Luna 2", "Sol"] : []), "Verdict", "Margin"], all.map((s) => {
      const c = byId.get(s.id), o = (x: Row["primary"] | undefined) => (x && c ? `${opinionSide(s, c, x.winner)}${x.margin ? `, ${MARGINS[x.margin].toLowerCase()}` : ""}` : "–");
      return [`${s.id}: ${s.b.motion.replaceAll("|", "/")}`, s.a.winner === "Draw" ? "Draw" : `${s.a.winner}, ${s.a.margin.toLowerCase()}`, s.verdict ? `${s.verdict}${s.verdict !== "Draw" && s.margin ? `, ${s.margin.toLowerCase()}` : ""}` : "missing", ...(panel ? [o(s.row?.primary), o(s.row?.independent), o(s.row?.chief)] : []), s.right ? "right" : "WRONG", s.exact ? "exact" : s.acceptable ? "acceptable" : "no"];
    })),
  ].join("\n\n") + "\n";
}

function main([command, ...args]: string[]) {
  if (command === "import" && args[0]) {
    const cases = toCases(readPack(args[0])), { errors, warnings } = checkCases(cases);
    if (errors.length) throw new Error(errors.join("\n"));
    mkdirSync(PACK, { recursive: true });
    // The delivered files are the original: kept as they are, never replaced by different ones.
    for (const f of [...FILES, "SHA256SUMS.txt"]) if (!existsSync(join(PACK, f))) copyFileSync(join(args[0], f), join(PACK, f));
    readPack(PACK);
    writeFileSync(join(HERE, "fixtures", "held-out", "independent-v1.json"), `${JSON.stringify({ format_version: FORMAT_VERSION, cases }, null, 1)}\n`);
    console.log(`${cases.length} debates imported${warnings.length ? `\n${warnings.join("\n")}` : ""}`);
  } else if (command === "score") {
    const folder = findRun(args[0] === "--run" ? args[1] : undefined), path = join(folder, "independent-scores.md");
    writeFileSync(path, scoreReport(readPack(PACK), readRun(folder)));
    console.log(path);
  } else throw new Error("Commands: import FOLDER, score --run ID");
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) try { main(process.argv.slice(2)); } catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }
