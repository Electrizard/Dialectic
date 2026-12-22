// Finds a judge blaming a player for not answering something they never had a turn to answer.
//
// It goes by wording and cited turns, so it catches only the plain cases and can be wrong. That is why it
// never makes an answer unusable: the judge is asked once to look again, and either answer can stand
// (pipeline.ts). What the last turn says still counts on its merits; only the silence after it doesn't.
import { unanswerableBy } from "./prepare.ts";
import type { DebateInput, PlayerKey } from "./types.ts";

/** Words that blame someone for not responding. "Does not resolve" or "show" is about merit, so it isn't here. */
const NO_REPLY = /(?:\b(?:did|does|do|has|have|is|was) not|n['\u2019]t|\bnever|\bwithout|\bfail(?:s|ed)? to|\bfailing to)\s+(?:\w+\s+){0,2}?(?:answer|address|respond|repl(?:y|ied)|engag|rebut|counter|meet|met\b|confront|acknowledg|deal(?:t|ing)? with|account(?:ed|ing)? for)\w*|\b(?:left|leaves|leaving)\b[^.;]{0,80}\b(?:unanswered|unaddressed|unrebutted)\b/i;
const POINT = "(?:points?|concerns?|arguments?|objections?|claims?|replies|reply|repl\\w+|turns?|messages?|cases?|challenges?|questions?|costs?|accounts?|designs?|proposals?|examples?|alternatives?|comparisons?|distinctions?|reasons?|ideas?|suggestions?|versions?|rebuttals?)";
// "In their final reply" is the player's own turn.
const latePoint = (when: string) => new RegExp(`(?<!\\b(?:their|own|your) )\\b(?:${when})\\b(?:[\\s,]+[\\w'\u2019-]+){0,3}?[\\s,]+${POINT}\\b`, "i");
/** The opponent's final point is always one that this player couldn't answer; a "later" one only sometimes. */
const FINAL_POINT = latePoint("final|last|closing|concluding"), LATER_POINT = latePoint("later|latest|subsequent");
/** The judge already says they couldn't have. */
const EXCUSED = /\b(?:no|lacked|lacking) (?:\w+ ){0,3}(?:opportunity|chance|turn)\b|\bwithout (?:an?|any) (?:\w+ )?(?:opportunity|chance|turn)\b|\b(?:could|can) (?:not|no longer) (?:have )?(?:answer|repl|respond)\w*|\bcouldn['\u2019]t\b|\bhad already\b/i;

const sentences = (s: string) => s.split(/(?<=[.!?;])\s+/).filter(Boolean);

/**
 * True if `text`, written about `p`, blames them for silence on a turn they couldn't answer. `turns` are the
 * ones the judge cites for it. Either the sentence says so ("did not answer the final concern"), or the only
 * opposing turns cited for it are ones they had no turn left to answer.
 */
export function blamesForLastTurn(d: DebateInput, p: PlayerKey, text: string, turns: number[]): boolean {
  const late = unanswerableBy(d, p);
  if (late.length === 0) return false;
  const opposing = turns.filter((n) => d.turns.some((t) => t.turn === n && t.player !== p));
  // An earlier opposing turn among them was one they could answer, so the blame may be fair.
  const fair = opposing.some((n) => !late.includes(n));
  return sentences(text).some((s) => {
    const at = s.match(NO_REPLY);
    if (!at || EXCUSED.test(s)) return false;
    const missed = s.slice(at.index!);
    if (FINAL_POINT.test(missed) || late.some((n) => new RegExp(`\\bturn ${n}\\b`, "i").test(missed))) return true;
    return !fair && (opposing.length > 0 || LATER_POINT.test(missed));
  });
}
