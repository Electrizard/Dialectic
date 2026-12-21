// Human-judged debates, for measuring agreement with people instead of with this suite's author.
// A JSON file: a list of debates like the example in README.md, each with the panel's votes.
import { readFileSync } from "node:fs";
import type { Case, Expected } from "./cases.ts";

interface HumanDebate extends Omit<Case, "spec" | "expect" | "closeness" | "title"> { title?: string; votes: Partial<Record<Expected, number>> }

/** Unanimous panels become "decisive" cases and split ones "close", so the report shows both agreement rates. */
export function fromHuman(list: HumanDebate[]): Case[] {
  const seen = new Set<string>();
  return list.map((h, n) => {
    const at = `Debate ${n + 1}${h.id ? ` (${h.id})` : ""}`;
    if (!h.id || seen.has(h.id)) throw new Error(`${at}: needs an id of its own`);
    seen.add(h.id);
    if (!h.motion || !Array.isArray(h.turns) || !h.turns.every((t) => typeof t === "string")) throw new Error(`${at}: needs a motion and a list of turns`);
    if (!["affirmative", "negative"].includes(h.a) || !["A", "B"].includes(h.first)) throw new Error(`${at}: "a" is affirmative or negative; "first" is A or B`);
    const votes = (Object.entries(h.votes ?? {}) as [Expected, number][]).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]);
    if (votes.some(([k]) => !["A", "B", "draw", "no_contest"].includes(k)) || votes.length === 0) throw new Error(`${at}: needs votes for A, B, draw or no_contest`);
    if (votes[1]?.[1] === votes[0][1]) throw new Error(`${at}: the panel has no majority, so there is no verdict to agree with`);
    const { votes: _votes, ...rest } = h;
    return {
      ...rest, spec: null, title: h.title ?? h.id, closeness: votes.length === 1 ? "decisive" : "close",
      expect: { winner: votes[0][0], why: `Human panel: ${votes.map(([k, v]) => `${k} ${v}`).join(", ")}` },
    };
  });
}
export const readHuman = (path: string): Case[] => fromHuman(JSON.parse(readFileSync(path, "utf8")));
