// Players are "Player 1" or "they": nobody knows their gender, so a judge's "he" is a guess. This puts the
// slips right without asking again. People inside a debate (a sister, a captain) keep the pronouns the
// players gave them, so where the debate itself speaks of a "he" or "she", only the clear cases change.
import type { DebateInput } from "./types.ts";

const GENDERED = /\b(?:he|she|him|her|his|hers|himself|herself)\b/i;
const PEOPLE = /\b(?:he|she|him|her|his|hers|himself|herself|m[ae]n|wom[ae]n|boys?|girls?|guys?|(?:grand)?(?:mother|father|son|daughter)s?|mum|mom|dad|brothers?|sisters?|uncles?|aunts?|husbands?|wife|wives|kings?|queens?|god|mr|mrs|ms|sir|lady|ladies|gentlem[ae]n)\b/i;
/** Already neutral: "he or she", "his/her". */
const BOTH = /\b(?:s?he|him|his|her)(?:\s+or\s+|\s*\/\s*)(?:s?he|hers?|him|his)\b/gi;
/** After "her", these show that it was an object ("told her that"), not a possessive ("her case"). */
const NOT_A_NOUN = /^\s+(?:that|to|and|or|but|for|in|on|at|with|by|from|as|if|when|because|while|about|into|over|the|an?)\b/i;

const matched = (from: string, to: string) => (/^[A-Z]/.test(from) ? to[0].toUpperCase() + to.slice(1) : to);

/** True if the debate itself speaks of people by gender. */
export const speaksOfGender = (d: DebateInput): boolean => PEOPLE.test(d.topic) || d.turns.some((t) => PEOPLE.test(t.text));

/**
 * `text` with a player's gendered pronouns made neutral. `name` is the player it is about, or null for text about
 * both. `left` is true if one remains that must be wrong but can't be put right without rewriting the sentence.
 */
export function neutral(text: string, name: string | null, gendered: boolean): { text: string; left: boolean } {
  if (!GENDERED.test(text)) return { text, left: false };
  // Text about one player that opens with a pronoun can only mean that player.
  const opening = name ? text.match(/^\s*(he|she|his|her)\b/i)?.[1].toLowerCase() ?? null : null;
  if (gendered && !opening) return { text, left: false };
  const male = opening ? opening[0] === "h" && opening !== "her" : null;
  const kept: string[] = [];
  let out = text.replace(BOTH, (m) => `\uE000${kept.push(m) - 1}\uE001`);
  // What a player said is quoted as it was.
  out = out.replace(/\u201C[^\u201D]*\u201D/g, (m) => `\uE000${kept.push(m) - 1}\uE001`);
  const ours = (w: string) => !gendered || male === /^(?:he|him|his|himself)$/i.test(w);
  out = out
    .replace(/\b(himself|herself)\b/gi, (w) => (ours(w) ? matched(w, "themselves") : w))
    .replace(/\b(his|hers)\b/gi, (w) => (ours(w) ? matched(w, w.toLowerCase() === "hers" ? "theirs" : "their") : w))
    .replace(/\bhim\b/gi, (w) => (ours(w) ? matched(w, "them") : w))
    .replace(/\bher\b/gi, (w, at: number, all: string) => (ours(w) ? matched(w, /^\s+\w/.test(all.slice(at + 3)) && !NOT_A_NOUN.test(all.slice(at + 3)) ? "their" : "them") : w));
  // "They gives" would be wrong, and so might a name in the middle of a sentence: only a sentence's own subject is named.
  if (opening) out = out.replace(/(^\s*|[.!?]\s+)(he|she)\b/gi, (all, before: string, w: string) => (ours(w) ? before + name : all));
  const left = !gendered && GENDERED.test(out);
  return { text: out.replace(/\uE000(\d+)\uE001/g, (_m, i: string) => kept[Number(i)]), left };
}
