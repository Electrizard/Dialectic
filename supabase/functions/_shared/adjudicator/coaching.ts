// Checks on the example a judge offers a player. An example must be a finished argument the player
// could honestly have sent for their own side. These patterns catch the plain failures; whether an
// argument is good is for the judge's instructions and for reviewers. A bad example is dropped, and
// the advice stands without it: that costs the player less than waiting for another answer.
import type { Side } from "./types.ts";

export type ExampleFault = "unfinished" | "advice_not_argument" | "invented_evidence" | "abandons_position" | "already_said" | "unsettled_fact";

/** Longer than this can't be typed or read under a clock (a turn holds 2,000 characters). */
export const EXAMPLE_MAX = 900;

const sentences = (s: string) => s.split(/(?<=[.!?])\s+/).filter(Boolean);
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const HYPOTHETICAL = /\b(if|suppose|imagine|say that|for the sake of argument|hypothetical(ly)?|picture|unless|would|could|might|may)\b/i;
const NEGATED = /\b(no|not|never|without|cannot|can't|don't|didn't|doesn't|hasn't|haven't|isn't|nobody|neither|any|which|what|whether|your|you)\b/i;

// "Here is why that follows." with nothing after it, a blank to fill in, or a list that never comes.
const POINTER = /\b(here (is|are)|here['\u2019]s|below (is|are)|(these|this) (is|are) (why|how)|for (the following|these|several|specific) reasons?|as follows)\b/i;
const BLANK = /\[[^\]]*\]|<[^>]*>|_{3,}|\.{3}\s*$|\u2026\s*$|\b(insert|fill in|your (reason|example|evidence|mechanism) here|specific (reason|example|evidence|mechanism|comparison|number)s? (here|goes))\b/i;
const VAGUE = /\b(these|the|certain|some) (specific|particular|concrete) (additional |extra )?(benefits?|reasons?|harms?|facts?|differences?|examples?|advantages?|mechanisms?)\b/i;
function unfinished(text: string): boolean {
  if (BLANK.test(text) || VAGUE.test(text)) return true;
  const all = sentences(text);
  return all.some((s, i) => {
    const at = s.match(POINTER);
    if (!at) return false;
    // A colon or "because" may go on to give the reason in the same sentence.
    const after = s.slice(at.index! + at[0].length).match(/(?::|\bbecause\b|\u2014| - )(.*)$/s)?.[1] ?? "";
    return words(after) < 6 && words(all.slice(i + 1).join(" ")) < 12;
  });
}

const INSTRUCTION = /^(first,? |then,? |next,? )?(explain|show|compare|state|argue|give|provide|identify|address|point out|add|describe|demonstrate|clarify|respond|rebut|cite|use|define) (why|how|that|this|what|the|a|an|your|their|one|evidence|whether|to)\b/i;
const ABOUT = /\b(i|we) (would|will|need to|should|must|still need to|would need to) (need to )?(show|identify|explain|prove|provide|give|establish|demonstrate|compare)\b|\b(the|my|our) (case|argument|affirmative|negative|side|response|reply) (should|must|needs to|would need to|has to) (show|explain|prove|identify|compare|address|establish|demonstrate|say)\b/i;
// Also after a semicolon: "Zoos protect animals; explain why" hands the work back to the player.
const adviceNotArgument = (text: string) => sentences(text).flatMap((s) => s.split(/;\s*(?:and |but |then )?/)).some((s) => INSTRUCTION.test(s) || ABOUT.test(s));

const NUMBER = /\b\d[\d,.]*\s?(%|percent\b|per cent\b|percentage points?\b|times (more|less|as)\b)/gi;
const SOURCE = /\b(stud(y|ies)|surveys?|research(ers)?|experiments?|trials?|meta-analys[ie]s|reports?|statistics|data|experts?|scientists|economists|historians|professors?|dr\.?)\b[^.!?]{0,60}?\b(found|finds?|shows?|showed|shown|proves?|proved|compared|measured|tracked|followed|surveyed|sampled|controlled|tested|reported|concluded|confirms?|confirmed|agree|says?|said|estimates?|estimated|suggests?|demonstrates?|demonstrated)\b/i;
const ACCORDING = /\baccording to (an?|the|one|recent|some|dr|professor)\b/i;
const PERSONAL = /\b(in my (own )?experience|when i was|i (once|personally) \w+|(my|a) (friend|brother|sister|mother|father|cousin|teacher|colleague|neighbour|neighbor) (of mine )?(once|told|had|was|lost|got)|as an? (doctor|teacher|nurse|engineer|parent|lawyer|scientist)\b)/i;
const plain = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ");
function inventedEvidence(text: string, theirs: string): boolean {
  const said = plain(theirs);
  return sentences(text).some((s) => {
    if ((s.match(NUMBER) ?? []).some((n) => !said.includes(plain(n))) && !HYPOTHETICAL.test(s)) return true;
    const claim = s.match(SOURCE)?.[0] ?? s.match(ACCORDING)?.[0] ?? s.match(PERSONAL)?.[0];
    // What the player already told the debate is theirs to repeat; what someone else's study failed to show can be said.
    return !!claim && !said.includes(plain(claim)) && !HYPOTHETICAL.test(s) && !NEGATED.test(s.slice(0, s.indexOf(claim) + claim.length));
  });
}

const SURRENDER = /\b(i|we) (cannot|can't|can no longer|no longer|do not|don't|won't) (defend|support|maintain|stand by) (the motion|my (side|position|case)|this motion|the proposition|replacing|that position)\b|\b(i|we) (concede|accept|agree|grant|admit) (that )?(the (motion|proposition|debate)|my (side|case|position)|you (win|are right about the motion)|the (affirmative|negative) (is right|wins|should win))\b|\bi (withdraw|abandon|drop) (the motion|my (case|position|side))\b|\b(narrow|limit|change|reword|redefine|soften) the (motion|proposition|proposal)\b/i;
const FOR = /\b(i|we) (support|affirm|agree with) (the|this) (motion|proposition)\b|\b(the|this) (motion|proposition) (is (true|right|correct)|should (stand|pass|be (accepted|adopted)))\b/i;
const AGAINST = /\b(i|we) (oppose|reject|negate|disagree with) (the|this) (motion|proposition)\b|\b(the|this) (motion|proposition) (is (false|wrong|mistaken)|fails|should (fall|fail|be rejected))\b/i;
const abandons = (text: string, side: Side) => SURRENDER.test(text)
  || sentences(text).some((s) => !HYPOTHETICAL.test(s) && (side === "affirmative" ? AGAINST : FOR).test(s) && !/\bnot\b|n't\b/i.test(s));

const runs = (s: string, n = 4) => { const w = plain(s).match(/[\p{L}\p{N}']+/gu) ?? []; return w.slice(n - 1).map((_, i) => w.slice(i, i + n).join(" ")); };
/** Mostly the player's own sentences again: they were there when the weakness was found, so they can't repair it. */
function alreadySaid(text: string, theirs: string): boolean {
  const mine = runs(text), said = new Set(runs(theirs));
  return mine.length >= 5 && mine.filter((r) => said.has(r)).length / mine.length > 0.6;
}

/** True if two examples are mostly the same words: the second would teach nothing new. */
export function sameExample(a: string, b: string): boolean {
  const x = runs(a), y = new Set(runs(b));
  return plain(a).trim() === plain(b).trim() || (x.length >= 5 && x.filter((r) => y.has(r)).length / x.length > 0.6);
}

const figures = (s: string) => (s.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]+$/, ""));
/** An amount nobody gave, stated as a fact. Small counts ("2 reasons") are only words. */
function newFigure(text: string, debate: string): boolean {
  const known = new Set(figures(debate));
  return sentences(text).some((s) => !HYPOTHETICAL.test(s) && figures(s).some((n) => Number(n.replace(/,/g, "")) > 10 && !known.has(n)));
}

/**
 * What is wrong with an example for a player on `side`, or null. `theirs` is everything they wrote in the debate,
 * and `debate` everything anyone wrote, the motion included.
 */
export function exampleFault(text: string, side: Side, theirs: string, debate = theirs): ExampleFault | null {
  if (text.length > EXAMPLE_MAX || unfinished(text)) return "unfinished";
  if (adviceNotArgument(text)) return "advice_not_argument";
  if (inventedEvidence(text, theirs) || newFigure(text, debate)) return "invented_evidence";
  if (abandons(text, side)) return "abandons_position";
  return alreadySaid(text, theirs) ? "already_said" : null;
}
