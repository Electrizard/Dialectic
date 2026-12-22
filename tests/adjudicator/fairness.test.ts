// Three kinds of unfairness seen in real answers: blame for silence after the last turn, a guessed gender, and
// a motion read with conditions it doesn't have. The debates here are invented for these tests.
import { describe, expect, it } from "vitest";
import { blamesForLastTurn } from "../../supabase/functions/_shared/adjudicator/lastTurn.ts";
import { adjudicate } from "../../supabase/functions/_shared/adjudicator/pipeline.ts";
import { debateData, labelsFor, unanswerableBy } from "../../supabase/functions/_shared/adjudicator/prepare.ts";
import { neutral, speaksOfGender } from "../../supabase/functions/_shared/adjudicator/pronouns.ts";
import { RULES, systemPrompt } from "../../supabase/functions/_shared/adjudicator/prompts.ts";
import { proseOf } from "../../supabase/functions/_shared/adjudicator/publish.ts";
import { ServiceError } from "../../supabase/functions/_shared/adjudicator/openai.ts";
import type { JudgeMode } from "../../supabase/functions/_shared/adjudicator/config.ts";
import type { Script } from "./fake.ts";
import { CONFIG, debate, FOUR, memoryStore, scripted } from "./helpers.ts";

type Steps = Parameters<typeof scripted>[0];
const judge = (steps: Steps, d = FOUR, store = memoryStore(), timeLeft = () => 130_000, mode: JudgeMode = "single") => {
  const s = scripted(steps);
  return { ...s, store, result: adjudicate(d, { mode, config: CONFIG, ask: s.ask, store, timeLeft, pause: () => Promise.resolve() }) };
};
const settled = async (r: ReturnType<typeof judge>) => {
  const x = await r.result;
  if (x.kind !== "final") throw new Error("expected a final result");
  return x.judgment;
};

describe("the last turn", () => {
  // Player 1 writes turns 1 and 3, Player 2 turns 2 and 4: nobody can answer turn 4.
  it("the judge is told, per player, which turns they had no chance to answer", () => {
    const chance = (d = FOUR) => JSON.parse(debateData(d, labelsFor("primary"))).participants.map((p: { had_no_chance_to_answer: number[] }) => p.had_no_chance_to_answer);
    expect(chance()).toEqual([[4], []]);
    expect(chance(debate(["One.", "Two.", "Three."]))).toEqual([[], [3]]);
    expect(chance(debate(["Only one."]))).toEqual([[], [1]]);
    // A player who ran out of time early can miss more than one.
    const alone = { ...FOUR, turns: [...FOUR.turns, { turn: 5, player: "B" as const, text: "Still nothing." }] };
    expect(unanswerableBy(alone, "A")).toEqual([4, 5]);
  });

  it.each<[string, number[]]>([
    ["They met the staffing point but did not answer the final concern about parking.", [3]],
    ["The reply covers cost, but does not address the later argument about noise.", [3]],
    ["They never responded to turn 4.", [1, 3]],
    ["The noise problem was not addressed.", [3, 4]],
    ["Player 2's point about noise was left unanswered.", [3, 4]],
    ["Turn 3 meets the first point but fails to address the closing, more specific objection.", [2, 3, 4]],
  ])("notices blame for it: %s", (text, turns) => { expect(blamesForLastTurn(FOUR, "A", text, turns)).toBe(true); });

  it.each<[string, number[]]>([
    ["They did not answer the point about noise, though they had turn 3 to do it.", [2, 3]],
    ["They did not address the later argument about noise.", [2, 3]],
    ["They did not answer the point about noise.", [3]],
    ["The final objection about noise is a strong one and outweighs the saving.", [3, 4]],
    ["Turn 4 shows a real flaw: the saving was counted twice.", [1, 4]],
    ["They did not show that the saving is large enough to outweigh the noise.", [1, 4]],
    ["They answered the main objection, though the final point had no reply opportunity.", [3]],
    ["They did not answer the noise point in their final reply.", [3]],
    ["They did not answer the final concern, but had no turn left to do so.", [3, 4]],
  ])("leaves merit, fair blame and excuses alone: %s", (text, turns) => { expect(blamesForLastTurn(FOUR, "A", text, turns)).toBe(false); });

  it("a player who had the last word could have answered everything", () => {
    expect(blamesForLastTurn(FOUR, "B", "They did not answer the final concern about landlines.", [3, 4])).toBe(false);
  });

  const blame = (over: Script = {}): Script => ({ winner: "B", ...over, edit: (a) => { a.criteria.player_1.engagement = { score: 1, assessment: "They did not answer the final concern about rules.", turns: [3] }; } });
  it("the judge is asked once to look again, and its second answer counts", async () => {
    const r = judge({ primary: [blame(), { winner: "A" }] });
    expect((await settled(r)).result.winner).toBe("A");
    const second = r.requests[1].request.messages;
    expect(second).toHaveLength(4);
    expect(second[3].content).toMatch(/criteria\.player_1\.engagement: it seems to blame Player 1 .* turn 4, .*on its merits/);
    expect(r.store.calls.map((c) => c.valid)).toEqual([true, true]);
    expect(r.store.calls[0].problems.join()).toMatch(/^fairness: /);
  });
  it("it is never asked a third time, and a doubt never fails a debate", async () => {
    const r = judge({ primary: [blame()] });
    expect((await settled(r)).result.winner).toBe("B");
    expect(r.requests).toHaveLength(2);
  });
  it.each<[string, Steps["primary"]]>([
    ["breaks", [blame(), { edit: (a) => { delete a.verdict; } }]],
    ["is cut off", [blame(), { problem: "cut_off" }]],
    ["meets an outage", [blame(), new ServiceError("OpenAI 503", 503)]],
  ])("if the second look %s, the first answer stands", async (_name, primary) => {
    const r = judge({ primary });
    expect((await settled(r)).result.winner).toBe("B");
    expect(r.requests).toHaveLength(2);
  });
  it("without time for a second look, the first answer stands", async () => {
    let asked = 0;
    const r = judge({ primary: [blame()] }, FOUR, memoryStore(), () => (asked++ ? 20_000 : 130_000));
    expect((await settled(r)).result.winner).toBe("B");
    expect(r.requests).toHaveLength(1);
  });
  it("a later run uses the reconsidered answer, and pays for nothing", async () => {
    const store = memoryStore();
    await settled(judge({ primary: [blame(), { winner: "A" }] }, FOUR, store));
    const again = judge({}, FOUR, store);
    expect((await settled(again)).result.winner).toBe("A");
    expect(again.requests).toHaveLength(0);
  });
  it("works the same for a panel's first judge", async () => {
    const r = judge({ primary: [blame(), { winner: "B" }], independent: [{ winner: "B" }] }, FOUR, memoryStore(), undefined, "panel");
    await settled(r);
    expect(r.roles().sort()).toEqual(["independent", "primary", "primary"]);
  });
  it("a final turn can still decide the debate, without a second look", async () => {
    const r = judge({ primary: [{ winner: "B", decisiveTurns: [4], explanation: "Turn 4 shows that simple rules do the same job, which removes the need for a ban." }] });
    expect((await settled(r)).result).toMatchObject({ winner: "B", decisive_turns: [4] });
    expect(r.requests).toHaveLength(1);
  });
});

describe("players have no gender", () => {
  const p1 = (text: string, gendered = false) => neutral(text, "Player 1", gendered).text;
  it.each([
    ["He explains the cost. She then compares it with the benefit.", "Player 1 explains the cost. Player 1 then compares it with the benefit."],
    ["His case is clear.", "Their case is clear."],
    ["Player 1 supports his claim and defends it himself.", "Player 1 supports their claim and defends it themselves."],
    ["The objection leaves her case standing and gives her that point.", "The objection leaves their case standing and gives them that point."],
    ["A voter can change his or her mind.", "A voter can change his or her mind."],
    ["They answered “he never said so” directly.", "They answered “he never said so” directly."],
    ["The theory helps here.", "The theory helps here."],
  ])("%s", (from, to) => { expect(p1(from)).toBe(to); });
  it("what can't be put right by swapping words is reported, not guessed at", () => {
    expect(neutral("Player 1 says he compared both.", "Player 1", false)).toEqual({ text: "Player 1 says he compared both.", left: true });
    expect(neutral("Player 1 beats Player 2 because he compared both.", null, false).left).toBe(true);
  });
  it("people in the debate keep the pronouns the players gave them", () => {
    const d = debate(["My sister lost her job over this.", "That is one case."]);
    expect(speaksOfGender(d)).toBe(true);
    expect(speaksOfGender(FOUR)).toBe(false);
    expect(neutral("The sister lost her job, and she had no warning.", "Player 1", true)).toEqual({ text: "The sister lost her job, and she had no warning.", left: false });
    // Text about a player that opens with "He" means the player, whoever else is in the debate.
    expect(p1("He shows that the sister lost her job.", true)).toBe("Player 1 shows that the sister lost her job.");
  });
  it("reaches everything players read, without another question", async () => {
    const r = judge({ primary: [{ winner: "B", edit: (a) => {
      a.criteria.player_1.reasoning.assessment = "He repeats his claim.";
      a.feedback.player_1.improvements[0].problem = "She left her main claim bare.";
      a.feedback.player_2.strengths[0].description = "He asked what a ban adds.";
      a.clashes[0].finding = "Player 2 won it with his question.";
    } }] });
    const j = await settled(r);
    expect(r.requests).toHaveLength(1);
    expect(j.players!.A.criteria.reasoning.assessment).toBe("Player 1 repeats their claim.");
    expect(j.players!.B.strengths[0].description).toBe("Player 2 asked what a ban adds.");
    expect(proseOf(j).filter((s) => /\b(he|she|his|her|him)\b/i.test(s))).toEqual([]);
  });
});

describe("what the judge is told", () => {
  it("every judge gets the same rules on the last turn and on reading a motion", () => {
    for (const role of ["primary", "independent", "chief"] as const) {
      const text = systemPrompt(role);
      expect(text).toContain("had_no_chance_to_answer");
      expect(text).toContain("# Reading the motion");
    }
    // Merit still counts, and each form of motion has its burden.
    expect(RULES).toMatch(/Judge what such a turn says on its merits/);
    for (const form of ["Possible", "Universal", "General", "Sufficient", "Recommended", "A choice between two"]) expect(RULES).toContain(`- ${form}`);
  });
});
