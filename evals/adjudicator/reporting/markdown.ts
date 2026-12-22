import type { Block, Report } from "./blocks.ts";
import { SINGLE } from "../rows.ts";
import { between, counted, result, seconds, usd } from "./words.ts";

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
const grid = (head: string[], rows: string[][]) => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n");
function block(b: Block): string {
  const title = "title" in b && b.title ? `### ${b.title}\n\n` : "";
  switch (b.kind) {
    case "text": return b.strong ? `**${b.text}**` : b.text;
    case "list": return b.items.length ? `${title}${b.items.map((i) => `- ${i}`).join("\n")}` : "";
    case "tiles": return grid(["Measure", "Result", "", "Status"], b.tiles.map((t) => [t.label, t.value, t.note ?? "", t.status ?? t.state ?? ""]));
    case "metrics": return title + grid(["Measure", "Result", "Counted", "95% interval", "Separate debates", "Left out"], b.rows.map(([l, m]) => [l, result(m), counted(m), between(m), String(m.families || ""), String(m.excluded || "")]));
    case "table": return `${title}${grid(b.head, b.rows.map((r) => r.map((c) => (typeof c === "string" ? c : c.text))))}${b.note ? `\n\n${b.note}` : ""}`;
    case "bars": return `${title}${grid(["", ""], b.rows.map((r) => [r.label, r.text]))}${b.note ? `\n\n${b.note}` : ""}`;
    case "heat": return title + grid([`${b.side} \\ ${b.top}`, ...b.labels], b.values.map((r, i) => [b.labels[i], ...r.map(String)]));
    case "flow": return title + b.steps.flat().map((n) => `- ${n.label}: ${n.value}${n.note ? ` (${n.note})` : ""}`).join("\n");
    case "failures": return b.list.map((f) => [
      `### ${f.severity}: ${f.title}`, `${f.categories.join(", ")}. ${f.config}, ${f.variant}${f.repeat ? `, repeat ${f.repeat}` : ""}.`,
      [`Motion: ${f.motion}`, `Expected: ${f.expected}`, `Judged: ${f.actual}`, ...(f.config === SINGLE ? [] : [`Luna 1: ${f.judges.luna_1}`, `Luna 2: ${f.judges.luna_2}`, `Sol: ${f.judges.sol}`, `Sent to Sol because: ${f.escalation.join(", ") || "it wasn't sent"}`]), `Why the reference says so: ${f.reference_reasoning}`, `What the judge explained: ${f.explanation ?? "nothing"}`,
        `Missing findings: ${f.missing_findings?.join("; ") ?? "NOT REVIEWED"}`, `Incorrect findings: ${f.incorrect_findings?.join("; ") ?? "NOT REVIEWED"}`, `Scores outside the range: ${f.criteria.join("; ") || "none"}`, `Possible cause (a guess): ${f.suspected_cause}`, `What to do: ${f.recommendation}`, `Cost and time: ${usd(f.cost)}, ${seconds(f.latency_ms)}`].map((x) => `- ${x.replace(/\s*\n\s*/g, " ")}`).join("\n"),
    ].join("\n\n")).join("\n\n");
  }
}
export const markdown = (r: Report) => `${[`# ${r.title}`, r.simulated ? `> **${r.intro}**` : r.intro, r.facts.map(([k, v]) => `- ${k}: ${v}`).join("\n"), ...r.sections.flatMap((s) => [`## ${s.title}`, ...s.blocks.map(block).filter(Boolean)])].join("\n\n")}\n`;
