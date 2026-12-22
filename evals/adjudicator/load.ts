// Reads the debates, checks them together, and keeps the reference answers frozen.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MOTIONS, motionFor } from "../../supabase/functions/_shared/adjudicator/motions.ts";
import { systemPrompt } from "../../supabase/functions/_shared/adjudicator/prompts.ts";
import { CASES } from "./cases.ts";
import { caseProblems, FILE_SCHEMA, FORMAT_VERSION, schemaProblems, type BenchmarkCase } from "./format.ts";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const FROZEN = join(HERE, "references", "frozen.json");
const isRanked = (m: string) => motionFor(m) !== null;

export function readFile(path: string): BenchmarkCase[] {
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(path, "utf8")); } catch (error) { throw new Error(`${path}: not valid JSON (${(error as Error).message})`); }
  const problems = schemaProblems(raw, FILE_SCHEMA);
  if (problems.length) throw new Error(`${path}:\n  ${problems.slice(0, 20).join("\n  ")}`);
  return (raw as { cases: BenchmarkCase[] }).cases;
}
const folder = (name: string) => {
  const dir = join(HERE, "fixtures", name);
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort().flatMap((f) => readFile(join(dir, f))) : [];
};
/** The built-in debates and every file in fixtures/independent; held-out ones only when asked for. */
export function loadCases(heldOut = false): BenchmarkCase[] {
  const open = [...CASES, ...folder("independent")];
  const stray = open.find((c) => c.split === "held_out");
  if (stray) throw new Error(`${stray.id} is held out, so its file belongs in fixtures/held-out/`);
  const held = heldOut ? folder("held-out") : [];
  const wrong = held.find((c) => c.split !== "held_out");
  if (wrong) throw new Error(`${wrong.id} is in fixtures/held-out/ but isn't marked held_out`);
  return [...open, ...held];
}

/** Problems with the set as a whole, on top of each case's own. */
export function checkCases(cases: BenchmarkCase[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  const byId = new Map(cases.map((c) => [c.id, c]));
  if (byId.size !== cases.length) errors.push(`ids used twice: ${cases.map((c) => c.id).filter((id, i, all) => all.indexOf(id) !== i).join(", ")}`);
  for (const c of cases) {
    const shape = schemaProblems({ format_version: FORMAT_VERSION, cases: [c] }, FILE_SCHEMA);
    const own = shape.length ? { errors: shape, warnings: [] } : caseProblems(c, isRanked);
    errors.push(...own.errors.map((x) => `${c.id}: ${x}`));
    warnings.push(...own.warnings.map((x) => `${c.id}: ${x}`));
    const t = c.transformation;
    if (!t || shape.length) continue;
    const parent = byId.get(t.parent_id);
    if (!parent) { errors.push(`${c.id}: its original ${t.parent_id} isn't loaded`); continue; }
    if (parent.transformation || parent.id !== c.family_id) errors.push(`${c.id}: parent_id must be the family's original`);
    if (parent.motion !== c.motion || parent.positions.A !== c.positions.A || parent.first_speaker !== c.first_speaker || parent.transcript.length !== c.transcript.length) errors.push(`${c.id}: motion, sides, order and number of turns must match its original`);
    const differs = c.transcript.filter((x, i) => x.text !== parent.transcript[i]?.text);
    if (differs.length === 0) errors.push(`${c.id}: nothing differs from its original`);
    if (differs.some((x) => x.player !== t.changed_player)) errors.push(`${c.id}: the other player's words changed too, so the effect couldn't be attributed`);
  }
  return { errors, warnings };
}

// ---------------------------------------------------------------- freezing
const hash = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 16);
/** What the judges read. A changed debate is a different debate. */
export const inputHash = (c: BenchmarkCase) => hash([c.motion, c.positions, c.transcript, c.staged_failure ?? null]);
export const referenceHash = (c: BenchmarkCase) => hash([c.reference, c.transformation ?? null, c.attack ?? null, c.suite, c.split]);

interface Frozen {
  note: string;
  cases: Record<string, { version: string; input: string; reference: string }>;
  /** Why each answer or debate changed after it was frozen. */
  changes: { date: string; id: string; from: string; to: string; reason: string }[];
}
export const readFrozen = (path = FROZEN): Frozen => existsSync(path)
  ? JSON.parse(readFileSync(path, "utf8"))
  : { note: "Fingerprints of the debates and answers, fixed before any judge saw them. Written by eval:judge:validate --freeze.", cases: {}, changes: [] };

export function frozenProblems(cases: BenchmarkCase[], f: Frozen): string[] {
  return cases.flatMap((c) => {
    const was = f.cases[c.id];
    if (!was) return [`${c.id}: not frozen yet`];
    if (was.input === inputHash(c) && was.reference === referenceHash(c) && was.version === c.benchmark_version) return [];
    return [`${c.id}: changed since it was frozen at version ${was.version}`];
  });
}
const newer = (a: string, b: string) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };

/** Adds new cases; a changed one needs a higher version and a reason. */
export function freeze(cases: BenchmarkCase[], reason: string | undefined, date: string, path = FROZEN): string[] {
  const f = readFrozen(path), done: string[] = [];
  for (const c of cases) {
    const now = { version: c.benchmark_version, input: inputHash(c), reference: referenceHash(c) }, was = f.cases[c.id];
    if (was && was.version === now.version && was.input === now.input && was.reference === now.reference) continue;
    if (was) {
      if (!reason?.trim()) throw new Error(`${c.id} was already frozen: give --reason`);
      if (!newer(now.version, was.version)) throw new Error(`${c.id} changed: raise its benchmark_version above ${was.version}`);
      f.changes.push({ date, id: c.id, from: was.version, to: now.version, reason });
    }
    f.cases[c.id] = now;
    done.push(c.id);
  }
  if (done.length) writeFileSync(path, `${JSON.stringify(f, null, 1)}\n`);
  return done;
}

// ---------------------------------------------------------------- contamination
const tokens = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
const shingles = (text: string, size: number) => { const w = tokens(text); return new Set(w.slice(size - 1).map((_, i) => w.slice(i, i + size).join(" "))); };
const COMMON = new Set("about after against also because been before being between could does doing done each even every from have here into itself just least less like made make many more most much must never nobody none only other over same should show some such than that their them then there these they this those through very well what when where which while whose will with without would your always better case cases claim claims good people person reason reasons right side wrong motion argument arguments player participant turn judge".split(" "));
const content = (text: string) => new Set(tokens(text).filter((w) => w.length > 4 && !COMMON.has(w)));

/** Text the judges are always shown. Prepared readings of ranked propositions are production content, so a shared motion there is expected. */
export const productionText = () => [...new Set([systemPrompt("primary"), systemPrompt("independent"), systemPrompt("chief")])].join("\n");

/**
 * Finds benchmark wording inside the judges' instructions: six words in a row, or a sentence sharing three
 * or more distinctive words with a motion. It can't recognise the same idea in different words: a person must.
 */
export function contamination(cases: BenchmarkCase[], text = productionText(), readings = JSON.stringify(Object.values(MOTIONS))): string[] {
  const six = shingles(`${text}\n${readings}`, 6);
  const sentences = text.split(/(?<=[.!?:])\s+|\n/).map((x) => ({ x, w: content(x) }));
  const found: string[] = [];
  for (const c of cases) {
    const own = [...c.transcript.map((t) => t.text), c.reference.explanation, ...c.reference.required_findings.map((f) => f.description), ...c.reference.decisive_clashes.map((f) => f.description)];
    const run = own.flatMap((t) => [...shingles(t, 6)]).find((x) => six.has(x));
    if (run) found.push(`${c.id}: the instructions contain "${run}"`);
    const motion = content(c.motion);
    const near = sentences.find((q) => [...motion].filter((w) => q.w.has(w)).length >= 3);
    if (near) found.push(`${c.id}: an instruction is close to its motion: "${near.x.slice(0, 90)}"`);
  }
  return found;
}
