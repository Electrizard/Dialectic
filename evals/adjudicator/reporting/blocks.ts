// A report is a list of sections made of these blocks. The web page and the Markdown file draw the same ones.
import type { Metric } from "../metrics/stats.ts";
import type { State } from "../metrics/index.ts";
import type { Failure } from "./failures.ts";

/** `bar` draws a small bar, 0 to 1. `state` adds the status mark. */
export type Cell = string | { text: string; bar?: number | null; state?: State };
export type Block =
  | { kind: "text"; text: string; strong?: boolean }
  | { kind: "list"; title?: string; items: string[] }
  | { kind: "tiles"; tiles: { label: string; value: string; note?: string; state?: State; status?: string }[] }
  | { kind: "metrics"; title?: string; rows: [label: string, metric: Metric, note?: string][] }
  | { kind: "table"; title?: string; head: string[]; rows: Cell[][]; note?: string; /** Closed until opened. */ folded?: boolean }
  | { kind: "bars"; title: string; rows: { label: string; value: number | null; text: string; accent?: boolean }[]; max?: number; note?: string }
  | { kind: "heat"; title: string; side: string; top: string; labels: string[]; values: number[][]; note?: string }
  | { kind: "flow"; title: string; steps: { label: string; value: string; note?: string }[][] }
  | { kind: "failures"; list: Failure[] };
export interface Section { id: string; title: string; blocks: Block[] }
export interface Report { title: string; simulated: boolean; intro: string; facts: [string, string][]; sections: Section[] }
