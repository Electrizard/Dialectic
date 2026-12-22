// The report as one web page that works offline: fonts, styles and script are inside it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { State } from "../metrics/index.ts";
import type { Metric } from "../metrics/stats.ts";
import { HERE } from "../load.ts";
import type { Block, Cell, Report } from "./blocks.ts";
import { SEVERITIES, type Failure } from "./failures.ts";
import { isMain, SINGLE } from "../rows.ts";
import { between, counted, result, seconds, usd } from "./words.ts";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const MARK: Record<State, string> = { "TARGET MET": "●", "TARGET MISSED": "○", "INSUFFICIENT EVIDENCE": "◐", "NOT MEASURED": "–", "CRITICAL FAILURE": "✕" };
const status = (s: State, text: string = s) => `<span class="st st-${s.toLowerCase().replaceAll(" ", "-")}"><i aria-hidden="true">${MARK[s]}</i>${esc(text)}</span>`;
const cell = (c: Cell) => /^NOT (REVIEWED|MEASURED)$/.test(text(c)) && (typeof c === "string" || !c.state) ? `<span class="none-yet">${esc(text(c))}</span>` : typeof c === "string" ? esc(c) : c.state ? status(c.state, c.text) : c.bar === undefined || c.bar === null ? esc(c.text) : `<span class="mini" aria-hidden="true"><b style="width:${(100 * Math.max(0, Math.min(1, c.bar))).toFixed(1)}%"></b></span>${esc(c.text.split(" (")[0])}${c.text.includes(" (") ? `<small>${esc(c.text.split(" (")[1].replace(/\)$/, ""))}</small>` : ""}`;
const text = (c: Cell) => (typeof c === "string" ? c : c.text);
const numeric = (s: string) => /^[−+$]?[\d,.]+(%| s| points)?$/.test(s);

function table(b: Extract<Block, { kind: "table" }>): string {
  // A column of figures lines up on the right.
  const right = b.head.map((_, i) => i > 0 && b.rows.some((r) => numeric(text(r[i] ?? ""))) && b.rows.every((r) => { const t = text(r[i] ?? ""); return t === "" || t.length < 14 && (numeric(t) || /^(None|Unknown|Too few)$/.test(t)); }));
  const cls = (i: number) => (right[i] ? " class=\"n\"" : "");
  const inner = `<div class="scroll" tabindex="0" role="region" aria-label="${esc(b.title ?? "Table")}"><table><thead><tr>${b.head.map((h, i) => `<th scope="col"${cls(i)}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td${cls(i)}>${cell(c)}</td>` : `<th scope="row">${cell(c)}</th>`)).join("")}</tr>`).join("")}</tbody></table></div>${b.note ? `<p class="note">${esc(b.note)}</p>` : ""}`;
  return b.folded ? `<details class="fold"><summary>${esc(b.title ?? "Details")}</summary>${inner}</details>` : `<div class="block">${b.title ? `<h3>${esc(b.title)}</h3>` : ""}${inner}</div>`;
}
/** The figure as a dot, with its 95% interval as a line, from 0 to 100%. */
function range(m: Metric): string {
  if (m.unit !== "share" || m.value === null) return "";
  const x = (v: number) => (100 * v).toFixed(1), tip = `${result(m)}${m.ci ? `, 95% interval ${between(m)}` : ""}, ${counted(m)}`;
  return `<span class="range" data-tip="${esc(tip)}">${m.ci ? `<u style="left:${x(m.ci[0])}%;width:${x(m.ci[1] - m.ci[0])}%"></u>` : ""}<b style="left:${x(m.value)}%"></b></span>`;
}
function block(b: Block): string {
  const title = "title" in b && b.title ? `<h3>${esc(b.title)}</h3>` : "";
  switch (b.kind) {
    case "text": return `<p class="${b.strong ? "strong" : "say"}">${esc(b.text)}</p>`;
    case "list": return b.items.length ? `<div class="block">${title}<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul></div>` : "";
    case "tiles": return `<div class="tiles">${b.tiles.map((t) => `<div class="tile"><h3>${esc(t.label)}</h3><p class="big${/^NOT /.test(t.value) ? " none" : ""}">${esc(t.value)}</p>${t.note ? `<p class="note">${esc(t.note)}</p>` : ""}${t.state ? status(t.state, t.status) : ""}</div>`).join("")}</div>`;
    case "metrics": return `<div class="block">${title}<div class="scroll" tabindex="0" role="region" aria-label="${esc(b.title ?? "Measures")}"><table class="metrics"><thead><tr><th scope="col">Measure</th><th scope="col" class="n">Result</th><th scope="col" class="rng"><span>0</span><span>50</span><span>100%</span></th><th scope="col">Counted</th><th scope="col">95% interval</th><th scope="col" class="n">Separate debates</th><th scope="col" class="n">Left out</th></tr></thead><tbody>${b.rows.map(([label, m]) => `<tr${m.value === null ? " class=\"off\"" : ""}><th scope="row">${esc(label)}</th><td class="n">${esc(result(m))}</td><td class="rng">${range(m)}</td><td>${esc(counted(m))}</td><td>${esc(between(m))}</td><td class="n">${m.families || ""}</td><td class="n">${m.excluded || ""}</td></tr>`).join("")}</tbody></table></div></div>`;
    case "table": return table(b);
    case "bars": {
      const max = b.max ?? Math.max(0.000001, ...b.rows.map((r) => r.value ?? 0));
      return `<figure class="block bars">${title}<dl>${b.rows.map((r) => `<div data-tip="${esc(`${r.label}: ${r.text}`)}"><dt>${esc(r.label)}</dt><dd><span class="track" aria-hidden="true"><b class="${r.accent ? "accent" : ""}" style="width:${((100 * (r.value ?? 0)) / max).toFixed(1)}%"></b></span><span>${esc(r.text)}</span></dd></div>`).join("")}</dl>${b.note ? `<p class="note">${esc(b.note)}</p>` : ""}</figure>`;
    }
    case "heat": {
      const top = Math.max(1, ...b.values.flat());
      return `<figure class="block">${title}<div class="scroll" tabindex="0" role="region" aria-label="${esc(b.title)}"><table class="heat"><thead><tr><td></td><th colspan="${b.labels.length}" scope="colgroup">${esc(b.top)}</th></tr><tr><th scope="col">${esc(b.side)}</th>${b.labels.map((l) => `<th scope="col">${esc(l)}</th>`).join("")}</tr></thead><tbody>${b.values.map((row, i) => `<tr><th scope="row">${esc(b.labels[i])}</th>${row.map((v, j) => `<td class="${i === j ? "same" : ""}${v / top > 0.55 ? " dark" : ""}" style="--v:${(v / top).toFixed(3)}" data-tip="${esc(`${b.side} ${b.labels[i]}, ${b.top.toLowerCase()} ${b.labels[j]}: ${v}`)}">${v || "·"}</td>`).join("")}</tr>`).join("")}</tbody></table></div><p class="note">The outlined diagonal is agreement. ${esc(b.note ?? "")}</p></figure>`;
    }
    case "flow": return `<figure class="block">${title}<div class="flow">${b.steps.map((s) => `<div class="step">${s.map((n) => `<div class="node"><b>${esc(n.value)}</b><span>${esc(n.label)}</span>${n.note ? `<small>${esc(n.note)}</small>` : ""}</div>`).join("")}</div>`).join("<i aria-hidden=\"true\"></i>")}</div></figure>`;
    case "failures": return b.list.length ? failureList(b.list) : "";
  }
}
function failureList(list: Failure[]): string {
  const values = (f: (x: Failure) => string[]) => [...new Set(list.flatMap(f))].sort();
  const select = (name: string, label: string, options: string[]) => `<label>${label}<select data-filter="${name}"><option value="">All</option>${options.map((o) => `<option value="${esc(o)}">${esc(o.replaceAll("_", " "))}</option>`).join("")}</select></label>`;
  const row = (k: string, v: string | null | string[]) => { const s = Array.isArray(v) ? (v.length ? v.join("; ") : "None") : v ?? "NOT REVIEWED"; return `<div><dt>${k}</dt><dd>${esc(s)}</dd></div>`; };
  const run = (f: Failure) => [isMain(f.config) ? "" : f.config, f.variant === "original" ? "" : `${f.variant} swapped`, f.repeat ? `repeat ${f.repeat}` : ""].filter(Boolean).join(", ");
  return `<div class="filters">${select("category", "Problem", values((f) => f.categories))}${select("topic", "Topic", values((f) => [f.topic]))}${select("model", "Model", values((f) => f.models))}${select("severity", "Severity", SEVERITIES.filter((s) => list.some((f) => f.severity === s)))}<output aria-live="polite">${list.length} shown</output></div>
<div id="cases">${list.map((f) => `<details class="case" data-category="${esc(f.categories.join("|"))}" data-topic="${esc(f.topic)}" data-model="${esc(f.models.join("|"))}" data-severity="${f.severity}"><summary><span class="sev sev-${f.severity.toLowerCase()}">${f.severity}</span><b>${esc(f.title)}</b><span class="what">${esc(f.categories.join(", "))}${run(f) ? ` (${esc(run(f))})` : ""}</span><span class="ver">Expected ${esc(f.expected)}. Judged ${esc(f.actual)}.</span></summary>
<div class="body"><p class="motion">${esc(f.motion)}</p><dl>${row("Debate", `${f.id} (${f.suite})`)}${row("What it tests", f.purpose || "Not stated")}${row("Expected", f.expected)}${row("Judged", f.actual)}${f.config === SINGLE ? "" : `${row("Luna 1", f.judges.luna_1)}${row("Luna 2", f.judges.luna_2)}${row("Sol", f.judges.sol)}${row("Sent to Sol because", f.escalation)}`}${row("Why the reference says so", f.reference_reasoning)}${row("What the judge explained", f.explanation ?? "Nothing was published")}${row("Missing findings", f.missing_findings)}${row("Incorrect findings", f.incorrect_findings)}${row("Scores outside the range", f.criteria)}${row("Possible cause (a guess)", f.suspected_cause)}${row("What to do", f.recommendation)}${f.error ? row("Error", f.error) : ""}${row("Cost and time", `${usd(f.cost)}, ${seconds(f.latency_ms)}`)}</dl>
<details class="fold"><summary>Transcript, ${f.transcript.length} ${f.transcript.length === 1 ? "turn" : "turns"}</summary><ol class="talk">${f.transcript.map((t) => `<li class="${f.positions[t.player]}"><b>Player ${t.player}, ${f.positions[t.player]}, turn ${t.turn}</b>${esc(t.text)}</li>`).join("")}</ol></details></div></details>`).join("\n")}</div>`;
}

const font = (family: string, file: string) => { const p = join(HERE, "../../public/fonts", file); return existsSync(p) ? `@font-face{font-family:"${family}";src:url(data:font/woff2;base64,${readFileSync(p).toString("base64")}) format("woff2");font-weight:100 900;font-display:swap}` : ""; };
const CSS = `
:root{color-scheme:dark;--bg:#000;--panel:#07080A;--ivory:#ECE6D8;--soft:#BDB7AA;--ash:#8E8B83;--line:rgba(236,230,216,.13);--accent:#93A4F0;--serif:"Cormorant Garamond",Georgia,serif;--sans:"IBM Plex Sans",system-ui,sans-serif}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:24px}body{margin:0;background:var(--bg);color:var(--ivory);font:15px/1.6 var(--sans);-webkit-font-smoothing:antialiased}
h1,h2,h3,p,ul,dl,dd,figure{margin:0;padding:0}h1,h2{font-family:var(--serif);font-weight:500;line-height:1.1;text-wrap:balance}h1{font-size:clamp(40px,6vw,64px)}h2{font-size:34px;margin-bottom:24px}h3{font-size:15px;font-weight:600;margin-bottom:10px}
a{color:inherit}:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.sim{position:sticky;top:0;z-index:5;background:var(--ivory);color:#000;text-align:center;font-weight:600;padding:9px 16px}.sim~.page{--top:44px}
.page{--top:0px;display:grid;grid-template-columns:210px minmax(0,1fr);gap:56px;max-width:1360px;margin:auto;padding:56px 40px 120px}.sim~.page section{scroll-margin-top:44px}
nav{position:sticky;top:calc(var(--top) + 24px);align-self:start;max-height:calc(100vh - var(--top) - 48px);overflow:auto;font-size:14px}nav a{display:block;padding:5px 0;color:var(--soft);text-decoration:none}nav a:hover{color:var(--ivory);text-decoration:underline}
header{margin-bottom:64px}header .lead{font-size:18px;max-width:62ch;margin-top:18px;color:var(--soft)}.facts{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:18px 32px;margin-top:36px;border-top:1px solid var(--line);padding-top:24px}.facts dt{color:var(--ash);font-size:13px}.facts dd{overflow-wrap:anywhere}
section{margin-bottom:88px}section>*+*{margin-top:28px}section>h2+*{margin-top:0}
.say,.strong,.block li{max-width:74ch}.say{color:var(--soft)}.strong{font-size:17px;font-weight:500}.note{color:var(--ash);font-size:13px;margin-top:10px;max-width:80ch}ul{padding-left:18px}li+li{margin-top:5px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:1px;background:var(--line);border:1px solid var(--line)}.tile{background:var(--bg);padding:20px;display:flex;flex-direction:column}.tile h3{font-weight:400;color:var(--soft);margin:0}.tile .big{font:500 38px/1.15 var(--serif);margin:8px 0 2px;font-variant-numeric:lining-nums}.tile .big.none{font:500 17px/1.5 var(--sans);color:var(--ash);margin:14px 0 6px}.tile .note{margin:4px 0 14px}.tile .st{margin-top:auto;white-space:normal}
.st{display:inline-flex;gap:7px;align-items:baseline;font-size:13px;white-space:nowrap}.st i{font-style:normal;width:1em;text-align:center}.st-target-missed,.st-critical-failure{font-weight:600}.st-not-measured,.st-insufficient-evidence{color:var(--ash)}.st-critical-failure{background:var(--ivory);color:#000;padding:1px 8px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums lining-nums}th,td{text-align:left;padding:8px 18px 8px 0;border-bottom:1px solid var(--line);vertical-align:top;font-weight:400}thead th{color:var(--ash);font-size:13px;vertical-align:bottom}tbody th{min-width:150px}td{color:var(--soft)}.n{text-align:right}.metrics td.n:nth-child(2){color:var(--ivory);white-space:nowrap}.heat tbody th{vertical-align:middle}td small{display:block;color:var(--ash);font-size:13px;white-space:nowrap}.metrics{table-layout:fixed;min-width:820px}.metrics th:nth-child(1){width:29%}.metrics th:nth-child(2){width:13%}.metrics th:nth-child(3){width:18%}.metrics th:nth-child(4){width:12%}.metrics th:nth-child(5){width:15%}.metrics th:nth-child(7){width:6%}.none-yet{white-space:nowrap;color:var(--ash);font-size:13px}.off th,.off td,.metrics .off td.n:nth-child(2){color:var(--ash)}
.rng{width:190px;min-width:150px}thead .rng span{display:inline-block;width:33.33%}thead .rng span:nth-child(2){text-align:center}thead .rng span:nth-child(3){text-align:right}.range{display:block;position:relative;height:22px}.range:before{content:"";position:absolute;inset:11px 0 auto;border-top:1px solid var(--line)}.range u{position:absolute;top:10px;height:3px;background:var(--ash);border-radius:2px}.range b{position:absolute;top:7px;width:9px;height:9px;margin-left:-4.5px;border-radius:50%;background:var(--ivory);box-shadow:0 0 0 2px var(--bg)}
.mini{display:inline-block;width:46px;height:5px;background:var(--line);border-radius:3px;margin-right:9px;vertical-align:middle;overflow:hidden}.mini b{display:block;height:100%;background:var(--soft)}
.bars{max-width:760px}.bars dl>div{display:grid;grid-template-columns:minmax(120px,240px) 1fr;gap:16px;align-items:center;padding:4px 0}.bars dt{color:var(--soft);font-size:14px}.bars dd{display:flex;gap:12px;align-items:center;font-size:14px}.bars dd>span:last-child{white-space:nowrap;min-width:88px;font-variant-numeric:tabular-nums lining-nums}.track{flex:1;height:12px}.track b{display:block;height:100%;min-width:1px;background:var(--soft);border-radius:0 4px 4px 0}.track b.accent{background:var(--accent)}
.heat{width:auto}.heat th,.heat td{border:0;padding:6px 10px}.heat thead th{text-align:center}.heat tbody th{min-width:110px}.heat td[data-tip]{text-align:center;min-width:76px;height:44px;vertical-align:middle;border:2px solid var(--bg);background:color-mix(in srgb,var(--accent) calc(var(--v)*100%),#0b0d16);color:var(--ivory)}.heat td.dark{color:#000;font-weight:600}.heat td.same{box-shadow:inset 0 0 0 1px var(--soft)}
.flow{display:flex;align-items:center;flex-wrap:wrap;gap:0}.flow>i{width:44px;border-top:1px solid var(--ash)}.step{display:grid;gap:12px}.node{border:1px solid var(--line);padding:14px 18px;width:230px}.node b{display:block;font:500 30px/1.1 var(--serif);font-variant-numeric:lining-nums}.node span,.node small{display:block}.node small{color:var(--ash);font-size:13px}
details>summary{cursor:pointer}.fold>summary{padding:10px 0;border-bottom:1px solid var(--line);font-weight:600}.fold[open]>summary{margin-bottom:12px}section>.fold+.fold{margin-top:0}
.filters{display:flex;flex-wrap:wrap;gap:18px;align-items:end}.filters label{display:grid;gap:5px;font-size:13px;color:var(--soft)}select{background:var(--panel);color:var(--ivory);border:1px solid rgba(236,230,216,.3);font:14px var(--sans);padding:8px 10px;min-width:150px;max-width:100%}output{color:var(--soft);padding-bottom:8px}
.case{border-top:1px solid var(--line)}.case:last-child{border-bottom:1px solid var(--line)}.case>summary{display:grid;grid-template-columns:76px minmax(0,1fr) minmax(0,1.2fr);gap:2px 18px;padding:14px 0;list-style:none}.case>summary::-webkit-details-marker{display:none}.case>summary:hover b{text-decoration:underline}.what{color:var(--soft)}.ver{grid-column:2/-1;color:var(--ash);font-size:14px}.sev{font-size:13px;color:var(--soft)}.sev-critical,.sev-high{color:var(--ivory);font-weight:600}.body{padding:6px 0 30px 94px}.motion{font:500 25px/1.25 var(--serif);margin-bottom:16px}.body dl>div{display:grid;grid-template-columns:200px minmax(0,1fr);gap:16px;padding:6px 0}.body dt{color:var(--ash)}.body dd{max-width:72ch}.talk{list-style:none;padding:0;margin:0}.talk li{max-width:74ch;padding:10px 0;color:var(--soft);white-space:pre-wrap}.talk b{display:block;color:var(--ivory);font-size:13px}.talk .negative b{color:var(--accent)}
#tip{position:fixed;z-index:9;pointer-events:none;background:var(--ivory);color:#000;font-size:13px;padding:5px 9px;max-width:300px;opacity:0}#tip.on{opacity:1}[hidden]{display:none!important}
@media(max-width:900px){.page{display:block;padding:32px 18px 80px}nav{position:static;max-height:none;columns:2;margin-bottom:48px;border-bottom:1px solid var(--line);padding-bottom:20px}h2{font-size:29px}.case>summary{grid-template-columns:1fr}.ver{grid-column:auto}.body{padding-left:0}.body dl>div{grid-template-columns:1fr;gap:0}.flow{display:block}.flow>i{display:block;width:0;height:22px;border-top:0;border-left:1px solid var(--ash);margin-left:24px}.node{width:auto}.bars dl>div{grid-template-columns:1fr;gap:2px;padding:7px 0}.tiles{grid-template-columns:repeat(auto-fill,minmax(155px,1fr))}.tile{padding:16px}.tile .st{white-space:normal}tbody th{min-width:130px}.sim{font-size:13px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{:root{color-scheme:light;--bg:#fff;--panel:#fff;--ivory:#111;--soft:#333;--ash:#555;--line:#ccc;--accent:#5063c8}nav,.filters{display:none}.page{display:block}.sim{position:static;border:2px solid #111;background:#fff}}
`;
const SCRIPT = `
const tip=document.getElementById("tip");
document.addEventListener("pointermove",e=>{const t=e.target.closest&&e.target.closest("[data-tip]");tip.classList.toggle("on",!!t);if(!t)return;tip.textContent=t.dataset.tip;const w=tip.offsetWidth;tip.style.left=Math.min(innerWidth-w-8,e.clientX+14)+"px";tip.style.top=Math.max(8,e.clientY-38)+"px"});
const picks=[...document.querySelectorAll("[data-filter]")],cases=[...document.querySelectorAll(".case")];
picks.forEach(p=>p.addEventListener("change",()=>{let n=0;for(const c of cases){const ok=picks.every(q=>!q.value||c.dataset[q.dataset.filter].split("|").includes(q.value));c.hidden=!ok;n+=ok}document.querySelector("output").textContent=n?n+" shown":"None match"}));
`;

export function html(r: Report): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(r.simulated ? `Simulated: ${r.title}` : r.title)}</title><style>${font("Cormorant Garamond", "CormorantGaramond.woff2")}${font("IBM Plex Sans", "IBMPlexSans.woff2")}${CSS}</style></head>
<body>${r.simulated ? `<div class="sim" role="note">${esc(r.intro)}</div>` : ""}<div class="page"><nav aria-label="Sections">${r.sections.map((s) => `<a href="#${s.id}">${esc(s.title)}</a>`).join("")}</nav><main>
<header><h1>${esc(r.title)}</h1><p class="lead">${esc(r.simulated ? "Scripted answers, with mistakes staged on purpose, to show what a report looks like. No model was asked and nothing was spent." : r.intro)}</p><dl class="facts">${r.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></header>
${r.sections.map((s) => `<section id="${s.id}"><h2>${esc(s.title)}</h2>${s.blocks.map(block).join("\n")}</section>`).join("\n")}
</main></div><div id="tip" aria-hidden="true"></div><script>${SCRIPT}</script></body></html>`;
}
