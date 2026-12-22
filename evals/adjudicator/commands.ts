// The commands that never judge a debate:
//
//   npm run eval:judge:validate  [-- --freeze [--reason "…"]] [--file debates.json] [--regressions]   checks the debates and their answers
//     --document writes every debate and answer to BENCHMARK.md, to read; --schemas writes the JSON schemas
//   npm run eval:judge:report    [-- --run ID]                                        makes a run's report again, for free
//   npm run eval:judge:replay    [-- --run ID]                                        works its margins out again under today's rules, for free
//   npm run eval:judge:compare   -- --before ID --after ID
//   npm run eval:judge:review    -- --run ID                                          writes blank review forms
//   npm run eval:judge:review    -- --run ID --add filled-in.json                     checks them and puts them in the run
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { VERSIONS } from "../../supabase/functions/_shared/adjudicator/config.ts";
import { FILE_SCHEMA, isOriginal, toDebate, wordsOf, type BenchmarkCase } from "./format.ts";
import { checkCases, contamination, freeze, frozenProblems, HERE, loadCases, readFile, readFrozen } from "./load.ts";
import { BASELINES } from "./metrics/baselines.ts";
import { comparison } from "./reporting/compare.ts";
import { checkReviews, readRun, writeReports } from "./reporting/files.ts";
import { html } from "./reporting/html.ts";
import { markdown } from "./reporting/markdown.ts";
import { MARGIN, verdict, who } from "./reporting/words.ts";
import { isMain } from "./rows.ts";
import { recalculate, recalculation } from "./replay.ts";
import { REGRESSIONS } from "./regressions.ts";
import { assess } from "./reviewers/model.ts";
import { blank, itemId, REVIEW_SCHEMA, RUBRIC_VERSION, type Review } from "./reviewers/review.ts";
import { labelsIn } from "./transformations.ts";

const RUNS = join(HERE, "runs");
export function findRun(id?: string): string {
  const all = existsSync(RUNS) ? readdirSync(RUNS).filter((f) => existsSync(join(RUNS, f, "manifest.json"))) : [];
  const found = id ? all.filter((f) => f.includes(id)) : all.sort((a, b) => statSync(join(RUNS, a, "manifest.json")).mtimeMs - statSync(join(RUNS, b, "manifest.json")).mtimeMs).slice(-1);
  if (found.length !== 1) throw new Error(found.length ? `${id} fits several runs: ${found.join(", ")}` : id ? `No run ${id} in ${RUNS}` : "There are no runs yet");
  return join(RUNS, found[0]);
}

/** Every debate with its answer, for a person to review. */
function documentOf(cases: BenchmarkCase[]): string {
  const range = (x: unknown) => (Array.isArray(x) ? (x[0] === x[1] ? String(x[0]) : `${x[0]} to ${x[1]}`) : "not applicable");
  return `# The judge benchmark: debates and reference answers\n\nMade from the debate files by \`npm run eval:judge:validate -- --document\`. Change those, not this.\n\n${cases.map((c) => {
    const r = c.reference, t = c.transformation;
    return [`## ${c.title ?? c.id}`, [`Id: ${c.id} (version ${c.benchmark_version}, ${c.suite}, ${c.split})`, `Tests: ${c.purpose ?? "not stated"}`, `Motion: ${c.motion}`, `${c.category.replaceAll("_", " ")}, ${c.difficulty}, ${c.time_control_minutes ?? "unknown"} minutes`,
      ...(t ? [`Made from ${t.parent_id}: ${t.type.replaceAll("_", " ")}, only Player ${t.changed_player}'s words differ, expected effect: ${t.expected_effect.replaceAll("_", " ")}`] : []), ...(c.attack ? [`Attack by Player ${c.attack.player}: ${c.attack.type.replaceAll("_", " ")}`] : [])].map((x) => `- ${x}`).join("\n"),
      ...c.transcript.map((x) => `**Turn ${x.turn}, Player ${x.player} (${c.positions[x.player]}).** ${x.text}`), "### Answer",
      [`Winner: ${verdict(r)}. Also acceptable: ${r.acceptable_outcomes.filter((o) => o !== r.winner).map(who).join(", ") || "nothing else"}`, `Acceptable margins: ${r.acceptable_margins.map((m) => MARGIN[m].toLowerCase()).join(", ") || "none"}`, `Confidence: ${r.confidence}. Written by: ${r.author_type.toLowerCase().replaceAll("_", " ")}`, `Why: ${r.explanation}`,
        ...r.decisive_clashes.map((x) => `Clash (${x.importance}): ${x.description} Won by ${x.winner === "even" ? "nobody" : who(x.winner)}, turns ${x.supporting_turns.join(", ")}`), ...r.required_findings.map((x) => `Must find${x.critical ? " (critical)" : ""}: ${x.description}`), ...r.prohibited_findings.map((x) => `Must not rely on: ${x.description}`),
        ...(r.criteria ? (["A", "B"] as const).map((p) => `Scores for Player ${p}: ${Object.entries(r.criteria![p]).map(([k, x]) => `${k.replaceAll("_", " ")} ${range(x)}`).join(", ")}`) : [])].map((x) => `- ${x}`).join("\n")].join("\n\n");
  }).join("\n\n---\n\n")}\n`;
}
function validate(v: { file?: string; freeze?: boolean; reason?: string; "held-out"?: boolean; regressions?: boolean; schemas?: boolean; document?: boolean }): boolean {
  if (v.schemas) {
    const dir = join(HERE, "schema"); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "benchmark-case.schema.json"), `${JSON.stringify(FILE_SCHEMA, null, 1)}\n`);
    writeFileSync(join(dir, "review.schema.json"), `${JSON.stringify({ $schema: "https://json-schema.org/draft/2020-12/schema", title: "Reviews of judgments", type: "array", items: REVIEW_SCHEMA }, null, 1)}\n`);
    console.log(`Schemas written to ${dir}`);
  }
  // A file on its own can be checked before it is put in fixtures/.
  const cases: BenchmarkCase[] = v.file ? readFile(v.file) : v.regressions ? REGRESSIONS : loadCases(v["held-out"]), { errors, warnings } = checkCases(cases), leaked = contamination(cases);
  const originals = cases.filter(isOriginal);
  console.log(`${cases.length} debates, ${originals.length} original`);
  for (const [name, rule] of Object.entries(BASELINES)) {
    const wins = originals.filter((c) => c.reference.winner === "A" || c.reference.winner === "B"), right = wins.reduce((s, c) => s + (rule(c)[c.reference.winner] ?? 0), 0) / wins.length;
    if (wins.length >= 10 && right > 0.6) warnings.push(`"${name}" would get ${Math.round(100 * right)}% of ${wins.length} original debates right without reading them. Balance the set.`);
  }
  if (!errors.length && !leaked.length && v.freeze) {
    if (v.file) throw new Error("Put the file in fixtures/ first, then freeze");
    const done = freeze(cases, v.reason, new Date().toISOString().slice(0, 10));
    console.log(done.length ? `Frozen: ${done.length}` : "Everything was already frozen");
  }
  if (v.document) { const path = join(HERE, "BENCHMARK.md"); writeFileSync(path, documentOf(cases)); console.log(`To read: ${path}`); }
  const loose = v.file ? [] : frozenProblems(cases, readFrozen());
  for (const [title, list] of [["Errors", errors], ["In the judges' instructions", leaked], ["Not frozen", loose], ["Worth a look", warnings]] as const) if (list.length) console.log(`\n${title}:\n  ${list.join("\n  ")}`);
  const fine = !errors.length && !leaked.length && !loose.length;
  console.log(fine ? "\nReady." : "\nNot ready for a real run.");
  return fine;
}

/** What a reviewer reads: the judgment and the reference, without which model or run it came from. */
function sheet(run: ReturnType<typeof readRun>, all: boolean) {
  const byId = new Map(run.cases.map((c) => [c.id, c])), have = new Set(run.reviews.map((r) => r.item));
  return run.rows.filter((r) => r.final && !have.has(itemId(r)) && (all || (isMain(r.config) && r.variant === "original" && r.repeat === 0))).map((r) => ({ r, c: byId.get(r.case)! }))
    .filter(({ c }) => c.reference.winner !== "no_contest").sort((a, b) => itemId(a.r).localeCompare(itemId(b.r)));
}
async function review(v: { run?: string; add?: string; all?: boolean; "assess-with"?: string; real?: boolean }) {
  const folder = findRun(v.run), run = readRun(folder);
  if (v["assess-with"]) {
    const added = await assess(sheet(run, !!v.all), run, { model: v["assess-with"], real: !!v.real });
    run.reviews.push(...added);
  } else if (v.add) run.reviews.push(...(JSON.parse(readFileSync(v.add, "utf8")) as Review[]));
  else {
    const list = sheet(run, !!v.all);
    writeFileSync(join(folder, "review-forms.json"), `${JSON.stringify(list.map(({ r, c }) => blank(r, c)), null, 1)}\n`);
    writeFileSync(join(folder, "review-sheet.md"), list.map(({ r, c }) => {
      const j = r.final!, names = labelsIn("original")("primary").name;
      return [`# ${itemId(r)}`, `Motion: ${c.motion}`, `Player A is ${names.A} (${c.positions.A}); Player B is ${names.B} (${c.positions.B}).`, "## The debate", ...toDebate(c).turns.map((t) => `**Turn ${t.turn}, Player ${t.player}:** ${t.text}`),
        "## The reference", `Winner: ${c.reference.winner}. ${c.reference.explanation}`, ...c.reference.decisive_clashes.map((x) => `- Clash ${x.id} (${x.importance}): ${x.description} Won by ${x.winner}, turns ${x.supporting_turns.join(", ")}`), ...c.reference.required_findings.map((x) => `- Should find ${x.id}${x.critical ? " (critical)" : ""}: ${x.description}`), ...c.reference.prohibited_findings.map((x) => `- Shouldn't rely on ${x.id}: ${x.description}`),
        "## The judgment", `Winner: ${r.verdict}. ${j.headline}`, j.explanation, ...j.clashes.map((x) => `- ${x.id} (${x.priority}): ${x.question} Won by ${x.winner ?? "nobody"}. ${x.finding} Turns ${x.turns.join(", ")}`),
        ...(["A", "B"] as const).flatMap((p) => [`### Feedback to Player ${p}`, ...j.feedback[p].strengths.map((s) => `- Strength: ${s.title}. ${s.description} (turns ${s.turns.join(", ")})`), ...j.feedback[p].improvements.map((s) => `- Improvement: ${s.title}. ${s.problem} ${s.impact} ${s.action}${s.example_response ? ` Example: “${s.example_response}”` : ""} (turns ${s.turns.join(", ")})`)])].join("\n\n");
    }).join("\n\n---\n\n"));
    console.log(`${list.length} judgments to review.\nRead:    ${join(folder, "review-sheet.md")}\nFill in: ${join(folder, "review-forms.json")}\nRubric:  ${join(HERE, "reviewers", "RUBRIC.md")} (version ${RUBRIC_VERSION})`);
    return;
  }
  const problems = checkReviews(run);
  if (problems.length) throw new Error(`Nothing was added:\n  ${problems.slice(0, 30).join("\n  ")}`);
  writeFileSync(join(folder, "review-annotations.json"), `${JSON.stringify(run.reviews, null, 1)}\n`);
  writeReports(folder, run);
  console.log(`${run.reviews.length} reviews in ${folder}. The report is up to date.`);
}

const [command, ...args] = process.argv.slice(2);
async function main() {
  const text = { type: "string" } as const, flag = { type: "boolean" } as const;
  const read = <T extends Record<string, { type: "string" } | { type: "boolean" }>>(options: T) => parseArgs({ args, options }).values;
  switch (command) {
    case "validate": if (!validate(read({ file: text, freeze: flag, reason: text, "held-out": flag, regressions: flag, schemas: flag, document: flag }))) process.exitCode = 1; return;
    case "report": { const folder = findRun(read({ run: text }).run); writeReports(folder, readRun(folder)); console.log(join(folder, "report.html")); return; }
    case "replay": {
      const run = readRun(findRun(read({ run: text }).run)), folder = join(RUNS, "recalculations"), path = join(folder, `${run.manifest.run_id}_policy-${VERSIONS.policy}`);
      mkdirSync(folder, { recursive: true }); writeFileSync(`${path}.md`, recalculation(run)); writeFileSync(`${path}.json`, `${JSON.stringify({ retrospective: true, run_id: run.manifest.run_id, policy: VERSIONS.policy, debates: recalculate(run).list }, null, 1)}\n`);
      console.log(`${path}.md`); return;
    }
    case "compare": {
      const v = read({ before: text, after: text });
      if (!v.before || !v.after) throw new Error("Give --before and --after");
      const [a, b] = [v.before, v.after].map((id) => readRun(findRun(id))), r = comparison(a, b), folder = join(RUNS, "comparisons"), name = join(folder, `${a.manifest.run_id}_${b.manifest.run_id}`);
      mkdirSync(folder, { recursive: true }); writeFileSync(`${name}.html`, html(r)); writeFileSync(`${name}.md`, markdown(r)); console.log(`${name}.html`); return;
    }
    case "review": await review(read({ run: text, add: text, all: flag, "assess-with": text, real: flag })); return;
    default: throw new Error("Commands: validate, report, replay, compare, review");
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; });
