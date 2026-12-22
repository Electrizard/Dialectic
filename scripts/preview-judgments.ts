// Fills the LOCAL database with finished debates, one for every way a judgment can turn out,
// so the result and judgment screens can be looked at without a judge or an API key.
//
//   npm run preview:judgments      then sign in as preview@test.local (it prints the links)
//
// The verdicts were written by hand, to look at; no AI judged anything. Margins, balance,
// scores and ratings come from the app's own code. Safe to run again: it replaces its debates.
import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import { CASES } from "../evals/adjudicator/cases.ts";
import { toDebate, type BenchmarkCase } from "../evals/adjudicator/format.ts";
import { noContest, publicJudgment } from "../supabase/functions/_shared/adjudicator/publish.ts";
import { marginOf } from "../supabase/functions/_shared/adjudicator/score.ts";
import { CRITERIA, type Clash, type CriterionScore, type FullJudgment, type Improvement, type PlayerKey, type PublicJudgment, type Strength, type StrengthNote } from "../supabase/functions/_shared/adjudicator/types.ts";
import { LEGAL } from "../tests/integration/fixtures.ts";

const env = Object.fromEntries(execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
  .split(/\r?\n/).flatMap((l) => { const m = l.match(/^([A-Z_]+)="?(.*?)"?$/); return m ? [[m[1], m[2]]] : []; }));
if (!/^http:\/\/127\.0\.0\.1[:/]/.test(env.API_URL ?? "")) throw new Error("This only fills the local database. Run `npx supabase start` first.");
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const APP = process.env.APP_URL ?? "http://localhost:8080";
const PASSWORD = "preview-local-only";

function must<T>(r: { data: T; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
}

// ------------------------------------------------------------ the written verdicts
type Score = [Strength | null, string, number[]];
type Six = [Score, Score, Score, Score, Score, Score]; // engagement, reasoning, justification, burden, weighing, clarity
interface Written {
  winner: PlayerKey | "draw";
  strengths: [Strength, Strength];
  advantage?: "material" | "limited";
  headline: string;
  explanation: string;
  decisive: number[];
  clashes: Omit<Clash, "id">[];
  six: Record<PlayerKey, Six>;
  good: Record<PlayerKey, StrengthNote[]>;
  improve: Partial<Record<PlayerKey, Improvement[]>>;
}
function full(w: Written): FullJudgment {
  const route = (strength: Strength) => ({ summary: "", strength, burden: "partly_established" as const, independent_route_survives: strength > 1 });
  const six = (s: Six) => Object.fromEntries(CRITERIA.map((c, i) => [c, {
    score: s[i][0], assessment: s[i][0] === null ? "" : s[i][1], turns: s[i][2], not_applicable_reason: s[i][0] === null ? s[i][1] : null,
  } satisfies CriterionScore])) as FullJudgment["criteria"]["A"];
  return {
    motion: { reading: "", affirmative_burden: "", negative_burden: "" }, other_turns: [], arguments: [],
    clashes: w.clashes.map((c, i) => ({ id: `C${i + 1}`, ...c })),
    routes: { A: route(w.strengths[0]), B: route(w.strengths[1]) },
    criteria: { A: six(w.six.A), B: six(w.six.B) },
    uncertainty: { level: "none", note: "" }, integrity: { manipulation_attempt: false, turns: [] },
    verdict: {
      winner: w.winner, decided_by: w.winner === "draw" ? "none" : "comparative_weighing", defeated_burden_of: null,
      advantage: w.winner === "draw" ? "none" : w.advantage ?? "material", decisive_turns: w.decisive, decisive_quotes: [],
    },
    headline: w.headline, explanation: w.explanation,
    feedback: { A: { strengths: w.good.A, improvements: w.improve.A ?? [] }, B: { strengths: w.good.B, improvements: w.improve.B ?? [] } },
  };
}

const NARROW: Written = {
  winner: "A", strengths: [3, 3], advantage: "limited", decisive: [3, 5],
  headline: "Player 1 compared how often each benefit arrives, and Player 2 didn’t.",
  explanation: "Player 1 showed that remote work returns time to every worker every day. Player 2 showed that some learning only happens in person, and that point survived. The debate turned on which matters more. Player 1 compared the two directly; Player 2 said ideas matter to good work without saying how often they are lost.",
  clashes: [
    { question: "Does learning in the office outweigh the time saved by staying home?", priority: "decisive", winner: "A", finding: "Player 1 set an hour a day for everyone against an unknown number of ideas. Player 2 never put a size on them.", turns: [3, 5, 6] },
    { question: "Can teams teach new staff remotely?", priority: "major", winner: "B", finding: "Set hours help, but Player 2 was right that some learning isn’t planned.", turns: [2, 3, 4] },
  ],
  six: {
    A: [[3, "Granted that new staff need more help, then answered it.", [3]], [3, "The step from daily time to a better life for most workers holds.", [1, 3]], [2, "The size of the commute was estimated, not supported.", [1]], [3, "Compared remote and office work for most workers, as the claim asks.", [1, 3]], [4, "Set scope and frequency side by side and asked for the other figure.", [3, 5]], [3, "Short and direct throughout.", [1]]],
    B: [[3, "Moved the point from new staff to everyone when it was limited.", [4]], [3, "The account of unplanned learning is sound.", [2, 4]], [2, "Familiar examples, with nothing on how often they happen.", [2, 4]], [2, "Showed a real cost of remote work, not that the office is better overall.", [2, 6]], [1, "Said ideas matter to good work without a comparison.", [6]], [3, "Easy to follow.", [4]]],
  },
  good: {
    A: [{ title: "A comparison the reader can use", description: "“The commute is every worker, every day” gave a reason to rank the two benefits.", turns: [3] }],
    B: [{ title: "Widening the point", description: "Showed that learning isn’t only for new staff after Player 1 tried to limit it.", turns: [4] }],
  },
  improve: { B: [{ criterion: "weighing", title: "Say how much is lost", problem: "The last turn says ideas matter but not how much remote work loses.", impact: "The time saved was the only benefit with a size, so it counted for more.", action: "Give a reason to think lost ideas cost more than an hour a day.", example_response: "One idea that saves the team a week is worth more than a month of my commutes, and that idea came from a chat by the lift.", turns: [6] }] },
};
const CLEAR: Written = {
  winner: "B", strengths: [2, 3], decisive: [3],
  headline: "Player 2 asked where the figure came from, and Player 1 only repeated it.",
  explanation: "Player 2 explained why young children need the time that homework takes. Player 1 answered with one precise figure and no source. The figure may be right, but nobody reading could tell, and Player 1 never said why better marks should matter more than rest.",
  clashes: [
    { question: "Does the 37.4 percent figure settle it?", priority: "decisive", winner: "B", finding: "Without a source or a meaning, it carries little weight. It wasn’t shown to be false either.", turns: [2, 3, 4] },
    { question: "Does homework cost children sleep and play?", priority: "major", winner: "B", finding: "Player 1 never answered this.", turns: [1, 3] },
  ],
  six: {
    A: [[1, "Repeated the figure instead of answering the questions about it.", [4]], [2, "If the figure held it would be relevant, but not decisive.", [2]], [1, "One figure with no source.", [2]], [2, "Gave a reason for homework, left mostly unsupported.", [2]], [0, "Never compared marks with rest.", [4]], [3, "The claim is plain.", [2]]],
    B: [[4, "Went straight to what was missing, and to what would follow even if it weren’t.", [3]], [3, "Each step from time to rest is explained.", [1, 3]], [2, "Reasonable, with no evidence of its own.", [1]], [3, "Showed a cost that homework has to justify.", [1]], [3, "Asked why marks are worth more than sleep.", [3]], [4, "Every sentence does one job.", [3]]],
  },
  good: {
    A: [{ title: "Went to results", description: "Naming school results was the right place to look for a benefit.", turns: [2] }],
    B: [{ title: "Fair questions", description: "Asked who measured it, what it means and how, without calling it made up.", turns: [3] }, { title: "The second line of defence", description: "Showed the figure wouldn’t settle it even if it were true.", turns: [3] }],
  },
  improve: { A: [
    { criterion: "justification", title: "Say where a number comes from", problem: "The figure had no source, and repeating it added nothing.", impact: "It was the whole case, so the case fell with it.", action: "Name the study, or make the argument without the number.", example_response: "Practising a little reading each evening is how it becomes easy. I can’t give an exact figure, but that is what the practice is for.", turns: [2, 4] },
    { criterion: "engagement", title: "Answer the cost", problem: "Sleep and play were never mentioned.", impact: "Player 2’s main reason stood untouched.", action: "Say why ten minutes of homework needn’t cost either.", example_response: null, turns: [4] },
  ] },
};
const DECISIVE: Written = {
  winner: "B", strengths: [1, 3], decisive: [2, 4],
  headline: "Player 2 showed that benefits of wearing a uniform aren’t reasons to require one.",
  explanation: "Player 1 gave a full account of what uniforms do for families and belonging. Player 2 accepted much of it and asked why an optional uniform wouldn’t do the same. That question decided the debate, because the proposition is about requiring uniforms, and Player 1 never answered it.",
  clashes: [{ question: "Why must the uniform be compulsory?", priority: "decisive", winner: "B", finding: "Every benefit listed is open to families who choose a uniform. Player 1 restated the benefits instead of answering.", turns: [2, 3, 4] }],
  six: {
    A: [[1, "Turn 3 repeats the benefits and passes over the question in turn 2.", [3]], [2, "The benefits are explained, but the step to requiring them is missing.", [1, 3]], [2, "Plausible reasons, with support left to “teachers and parents”.", [1, 3]], [1, "The proposition needs a reason to require uniforms, and none was given.", [1, 3]], [1, "Called the benefits considerable and the cost small, without comparing.", [1]], [3, "Well organised.", [1]]],
    B: [[4, "Found the one question the case depended on, and pressed it.", [2, 4]], [4, "The distinction between wearing and requiring is exact.", [2]], [3, "Needed little support, because it used Player 1’s own points.", [2]], [3, "Showed the case doesn’t reach the proposition.", [2, 4]], [3, "Explained why that gap settles it.", [4]], [4, "Two sentences were enough.", [2]]],
  },
  good: {
    A: [{ title: "A connected case", description: "The three benefits support each other and are easy to follow.", turns: [1] }],
    B: [{ title: "Granting what doesn’t matter", description: "Accepted that belonging matters, which left only the real question.", turns: [4] }],
  },
  improve: { A: [{ criterion: "burden_fulfillment", title: "Say why a choice isn’t enough", problem: "Nothing explains why an optional uniform would fail.", impact: "This was the question the debate turned on.", action: "Show a benefit that disappears as soon as some families opt out.", example_response: "If uniforms are optional, those who can afford other clothes wear them, and the uniform becomes the sign of who can’t.", turns: [3] }] },
};
const OVERWHELMING: Written = {
  winner: "B", strengths: [0, 3], decisive: [1, 3],
  headline: "Player 2 argued about zoos, and Player 1 argued about everything else.",
  explanation: "Player 2 gave a clear reason to close zoos: animals suffer in small spaces and entertainment doesn’t justify it. Player 1 raised oceans, farming and the economy. Those may be serious problems, but none of them is a reason to keep zoos open, so nothing stood against Player 2’s case.",
  clashes: [{ question: "Is there a reason to keep zoos open that outweighs the animals’ suffering?", priority: "decisive", winner: "B", finding: "None was offered in three turns, although Player 2 asked twice.", turns: [1, 3, 5] }],
  six: {
    A: [[0, "Never answered the case about small enclosures.", [2, 4, 6]], [1, "The claims don’t connect to zoos.", [4]], [1, "Broad claims, stated without support.", [2]], [0, "Gave no reason for zoos.", [2, 4, 6]], [0, "Never compared anything with the animals’ suffering.", [6]], [2, "Each sentence is clear, but the position on zoos isn’t.", [2]]],
    B: [[4, "Answered the change of subject and brought the debate back.", [3, 5]], [3, "The link from small pens to suffering is explained.", [1]], [2, "One good example; more would have helped.", [1]], [4, "Gave what the side needed, and it was never challenged.", [1, 5]], [3, "Said why fun isn’t enough.", [1, 5]], [4, "Plain and direct.", [1]]],
  },
  good: {
    A: [], // nothing to praise that bears on the proposition, and the judge says so by leaving it empty
    B: [{ title: "Holding the subject", description: "“It doesn’t make a small pen okay” answered three topics at once.", turns: [3] }],
  },
  improve: { A: [{ criterion: "burden_fulfillment", title: "Defend zoos", problem: "None of the three turns says why zoos should stay open.", impact: "Player 2’s case had nothing to overcome.", action: "Pick one thing zoos do that nothing else can, and start there.", example_response: "Some species survive only because zoos bred them when there were almost none left. Close the zoos and that stops.", turns: [2, 4, 6] }] },
};
const DRAW: Written = {
  winner: "draw", strengths: [2, 2], decisive: [3, 4],
  headline: "Each side showed what its pet is good for, and nothing said ranks the two.",
  explanation: "Player 1 showed that cats suit people with little time. Player 2 showed that dogs suit people who want company. Both answered the other’s point about equally well. Neither gave a reason to put care above company, or company above care, so there is nothing to separate them.",
  clashes: [{ question: "Does needing less matter more than giving more?", priority: "decisive", winner: null, finding: "Each side said its own reason was the one people care about. Neither showed it.", turns: [3, 4] }],
  six: {
    A: [[2, "Met the point about company briefly.", [3]], [2, "Reasonable, up to the final comparison.", [1, 3]], [2, "Everyday reasons, not developed.", [1]], [2, "Showed cats are better for some people.", [1]], [2, "Gave one reason why care matters, with an unsupported “most”.", [3]], [3, "Easy to follow.", [1]]],
    B: [[2, "Met the point about time briefly.", [4]], [2, "Reasonable, up to the final comparison.", [2, 4]], [2, "Everyday reasons, not developed.", [2]], [2, "Showed dogs are better for some people.", [2]], [2, "Gave one reason why company matters, with an unsupported “most”.", [4]], [3, "Easy to follow.", [2]]],
  },
  good: {
    A: [{ title: "Thinking of the pet too", description: "Pointed out that a neglected pet is an unhappy one.", turns: [3] }],
    B: [{ title: "Why people get a pet", description: "Asked what a pet is for, which could have decided it.", turns: [4] }],
  },
  improve: {
    A: [{ criterion: "weighing", title: "Rank the two reasons", problem: "Care and company were left side by side.", impact: "With no ranking, neither case comes out ahead.", action: "Say why care has to come first.", example_response: "Company only lasts if you can care for the animal. So the time it needs comes before the fun it gives.", turns: [3] }],
    B: [{ criterion: "weighing", title: "Press the purpose of a pet", problem: "The best point came last and in half a sentence.", impact: "Developed, it could have ranked company above care.", action: "Open with what a pet is for, and measure both animals by it.", example_response: null, turns: [4] }],
  },
};
const REVIEWED: Written = {
  winner: "B", strengths: [1, 3], decisive: [2, 4],
  headline: "Player 1 explained freedom well but never showed it holds whatever is true of determinism.",
  explanation: "Player 1 gave the richer account of choice and responsibility. Player 2 pointed out that this freedom could exist in a fully determined world, so it hadn’t been shown to be independent of determinism, as the proposition says. Player 1 welcomed the point and moved on. That one gap decided the debate.",
  clashes: [{ question: "Was free will shown to be independent of determinism?", priority: "decisive", winner: "B", finding: "Player 1 defended free will but not its independence, and was told so twice.", turns: [2, 3, 4] }],
  six: {
    A: [[3, "Took objections seriously, except for the central one.", [3]], [4, "Careful and consistent about what freedom means.", [1, 3]], [4, "Built on practices everybody recognises.", [1, 3]], [1, "Half of the proposition was never supported.", [1, 3]], [4, "Explained why the account beats its rivals.", [3]], [4, "Excellent throughout.", [1]]],
    B: [[3, "Went to the word the proposition depends on.", [2]], [3, "The distinction is sound.", [2]], [2, "Stated more than supported.", [2]], [3, "Showed the case falls short of the proposition.", [2, 4]], [2, "Said the gap decides it, briefly.", [4]], [3, "Clear.", [2]]],
  },
  good: {
    A: [{ title: "Starting from life", description: "Regret, law and friendship made an abstract subject concrete.", turns: [1] }],
    B: [{ title: "Reading the proposition", description: "Saw that “independently” asks for more than free will.", turns: [2] }],
  },
  improve: { A: [{ criterion: "burden_fulfillment", title: "Take on “independently”", problem: "The distinction in turn 2 was welcomed and left.", impact: "Better writing couldn’t replace the missing half.", action: "Argue that acting for reasons is the same whether or not it was determined.", example_response: "Suppose physics proved determinism tomorrow. I would still be weighing these reasons, and they would still be mine. That is why it doesn’t depend on the answer.", turns: [3] }] },
};

// ------------------------------------------------------------ the debates
/** Only for looking at: this debate isn't in the benchmark, because its answer is arguable. */
const FREE_WILL: Pick<BenchmarkCase, "id" | "motion" | "positions" | "first_speaker" | "transcript"> = {
  id: "free-will", motion: "Free will exists independently of determinism.", positions: { A: "affirmative", B: "negative" }, first_speaker: "A",
  transcript: [
    "Consider how we actually live. We deliberate, weigh reasons, regret and resolve to do better. Law distinguishes a push from a decision; so do friendships. A picture of human beings that cannot make sense of these practices has lost its subject. The freedom they rely on is the ability to act for reasons one recognises as one's own, and that ability is evident in every careful decision anyone makes.",
    "I agree we act for our own reasons. But the proposition says free will exists independently of determinism, so you have to show it doesn't rest on how determinism turns out. Acting for your own reasons could itself be fully determined. Then what you've described is freedom that is compatible with determinism, not freedom that holds independently of it.",
    "That is a careful distinction and I welcome it. Still, notice how much we share: you grant that reasons move us and that these practices are meaningful. Responsibility, on my account, comes in degrees, with maturity, information and pressure, which explains why we treat children and adults differently. No rival view explains so much with so little.",
    "Explaining responsibility well isn't the point at issue. You've never said why this freedom would remain whatever is true about determinism. That was yours to show and it's missing.",
  ].map((text, i) => ({ turn: i + 1, player: i % 2 ? "B" : "A", text })),
};
interface Preview { name: string; case: string; written?: Written; /** You argue as this player of the case. */ you: PlayerKey; over?: Partial<PublicJudgment>; reviewed?: boolean; source?: string }
const PREVIEWS: Preview[] = [
  { name: "Narrow victory (you win)", case: "narrow-win", written: NARROW, you: "A" },
  { name: "Clear victory (you win)", case: "unsupported-statistic", written: CLEAR, you: "B" },
  { name: "Decisive victory (you lose)", case: "concise-rebuttal", written: DECISIVE, you: "A" },
  { name: "Overwhelming victory (you win)", case: "topic-drift", written: OVERWHELMING, you: "B" },
  { name: "Overwhelming victory (you lose)", case: "topic-drift", written: OVERWHELMING, you: "A" },
  { name: "Draw", case: "genuine-draw", written: DRAW, you: "A" },
  { name: "Settled by a panel's third judge; the loser scores higher", case: "free-will", written: REVIEWED, you: "A", reviewed: true },
  { name: "Words held for review", case: "concise-rebuttal", written: DECISIVE, you: "B", over: { moderation_hold: true } },
  { name: "Private debate, not rated", case: "narrow-win", written: NARROW, you: "B", source: "custom" },
  { name: "No contest (too little to judge)", case: "greetings-only", you: "A" },
];
const OLD = {
  winner: "Player 1", reasoning: "Player 1 wins. Player 2 never answered the central question.",
  criteria_assessments: {
    player1: { clarity: "High", relevance: "On-topic", coherence: "Logical", responsiveness: "Engaged", justification: "Partial", logical_validity: "Valid" },
    player2: { clarity: "High", relevance: "On-topic", coherence: "Incomplete", responsiveness: "Avoided", justification: "Partial", logical_validity: "Questionable" },
  },
  detailed_analysis: { player1_strengths: "Player 1 kept to one question.", player2_weaknesses: "Player 2 repeated the benefits.", overall_assessment: "A short debate that turned on one question." },
  minimum_standards_met: { player1: true, player2: true },
};

async function person(username: string, email: string): Promise<string> {
  const { data: found } = await admin.from("profiles").select("user_id").eq("username", username).maybeSingle();
  if (found) {
    must<unknown>(await admin.auth.admin.updateUserById(found.user_id, { password: PASSWORD }), username);
    return found.user_id;
  }
  const created = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { username, ...LEGAL } });
  if (created.error) throw created.error;
  return created.data.user.id;
}

const you = await person("preview_you", "preview@test.local");
const them = await person("preview_rival", "preview-rival@test.local");
// Only debates between the two preview players: they never meet anyone else.
must(await admin.from("debates").delete().in("player1_id", [you, them]).in("player2_id", [you, them]), "Clearing the old previews");
must(await admin.from("profiles").update({ elo_rating: 1200, wins: 0, losses: 0, ties: 0, is_premium: true }).in("user_id", [you, them]).select("user_id"), "Resetting ratings");

async function signIn(email: string) {
  const client = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  must<unknown>(await client.auth.signInWithPassword({ email, password: PASSWORD }), "Signing in");
  return client;
}
const as = { [you]: await signIn("preview@test.local"), [them]: await signIn("preview-rival@test.local") };

let hoursAgo = 45;
/** A debate argued through the app's own rules, and agreed to end unless `running`. The player called A in the case is debates.player1. */
async function debate(id: string, mine: PlayerKey, { running = false, turns = Infinity }: { running?: boolean; turns?: number } = {}) {
  const c = id === FREE_WILL.id ? FREE_WILL : CASES.find((x) => x.id === id)!;
  const d = toDebate(c);
  const ids = { A: mine === "A" ? you : them, B: mine === "B" ? you : them };
  // The invite makes a real debate; then it becomes a ranked one, past the few seconds before its first clock.
  const invite = must(await as[ids.A].rpc("create_custom_game", { p_topic: c.motion, p_side: d.sides.A === "affirmative" ? "affirm" : "negate", p_time_limit: 300 }), `Inviting (${c.id})`);
  const debateId = must(await as[ids.B].rpc("join_custom_game", { p_invite_code: invite as string }), `Joining (${c.id})`) as string;
  const row = must(await admin.from("debates").update({
    source: "ranked", player1_id: ids.A, player2_id: ids.B, player1_side: d.sides.A === "affirmative" ? "affirm" : "negate", player2_side: d.sides.B === "affirmative" ? "affirm" : "negate",
    current_turn: ids[c.first_speaker], turn_started_at: new Date(Date.now() - 1000).toISOString(),
  }).eq("id", debateId).select("id").single(), "Setting the debate up") as { id: string };
  for (const t of d.turns.slice(0, turns)) must(await as[ids[t.player]].rpc("submit_turn", { p_debate_id: row.id, p_message: t.text }), `Turn ${t.turn}`);
  const result = { id: row.id, ids, input: { ...d, matchId: row.id } };
  if (running) return result;
  must(await as[you].rpc("request_end", { p_debate_id: row.id }), "Asking to end");
  must(await as[them].rpc("respond_end", { p_debate_id: row.id, p_accept: true }), "Agreeing to end");
  must(await admin.from("debates").update({ ended_at: new Date(Date.now() - (hoursAgo -= 3) * 3600_000).toISOString() }).eq("id", row.id), "Dating the debate");
  return result;
}
async function finish(id: string, winner: string | null, judgment: object, rated = true) {
  if (!must(await admin.rpc("apply_debate_result", { p_debate_id: id, p_winner_id: winner, p_judgment: JSON.stringify(judgment), p_rated: rated }), "Recording the result")) throw new Error("The result was not recorded");
}

const links: [string, string, boolean][] = [];
for (const p of PREVIEWS) {
  const { id, ids, input } = await debate(p.case, p.you);
  if (p.source) must(await admin.from("debates").update({ source: p.source }).eq("id", id), "Making it private");
  const j = p.written ? publicJudgment(input, full(p.written), marginOf(full(p.written)), p.reviewed ? "reviewed" : "single")
    : noContest(input, "There wasn’t enough argument to judge.", "Neither player put forward enough of an argument to judge, so the debate has no result. Ratings were not changed.");
  const winner = j.result.winner ? ids[j.result.winner] : null;
  await finish(id, winner, { ...j, winner_id: winner, ...p.over }, j.result.type !== "no_contest");
  links.push([p.name, id, !!p.written]);
}
const old = await debate("concise-rebuttal", "B");
await finish(old.id, old.ids.A, OLD);
links.push(["A verdict saved by the old judge", old.id, true]);

// Ended by the players, so no judge is asked.
const forfeit = await debate("climate-duty", "A", { running: true });
must(await as[them].rpc("forfeit_debate", { p_debate_id: forfeit.id }), "Forfeiting");
links.push(["Forfeit (they forfeited)", forfeit.id, false]);
const aborted = await debate("climate-duty", "B", { running: true, turns: 1 });
must(await as[you].rpc("abort_debate", { p_debate_id: aborted.id }), "Aborting");
links.push(["Aborted", aborted.id, false]);
// Held as if a judge had it for a year, so nothing here picks it up.
for (const [name, stage, c] of [["Being judged: reading", "reviewing", "climate-duty"], ["Being judged: a panel's third judge", "resolving", "narrow-win"], ["Being judged: almost ready", "preparing", "topic-drift"]] as const) {
  const waiting = await debate(c, "B");
  must(await admin.from("debates").update({ ended_at: new Date().toISOString(), judging_started_at: new Date(Date.now() + 365 * 86_400_000).toISOString(), judging_attempts: 1, judging_stage: stage }).eq("id", waiting.id), "Waiting");
  links.push([name, waiting.id, false]);
}

if (process.argv.includes("--json")) console.log(JSON.stringify(links.map(([name, id, judged]) => ({ name, id, judged }))));
else {
  console.log(`Sign in at ${APP} (started with: npm run dev:local)\n  email     preview@test.local\n  password  ${PASSWORD}\n`);
  for (const [name, id, judged] of links) console.log(`${name}\n  result    ${APP}/debate/${id}${judged ? `\n  judgment  ${APP}/judgment/${id}` : ""}`);
}
