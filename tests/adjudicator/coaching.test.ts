// The checks on coaching examples. They catch plain failures by their wording; whether an example is a
// good argument is a matter for reviews of real answers, not for these tests.
import { describe, expect, it } from "vitest";
import { exampleFault } from "../../supabase/functions/_shared/adjudicator/coaching.ts";
import { labelsFor } from "../../supabase/functions/_shared/adjudicator/prepare.ts";
import { compactSchema, fullSchema } from "../../supabase/functions/_shared/adjudicator/schemas.ts";
import { readFull } from "../../supabase/functions/_shared/adjudicator/validate.ts";
import { userMessage } from "../../supabase/functions/_shared/adjudicator/prepare.ts";
import { fakeAnswer } from "./fake.ts";
import { FOUR } from "./helpers.ts";

const said = "A survey found that 40% of shops closed. My uncle once ran a shop.";
const fault = (text: string, side: "affirmative" | "negative" = "affirmative") => exampleFault(text, side, said);

describe("coaching examples", () => {
  it.each([
    "Markets close early on Sundays, so longer opening hours would help people who work all week. The cost is small because staff can choose the shifts.",
    "Suppose two villages differ only in whether they have a bridge. The one without it loses trade every winter, so the bridge matters even if traffic is light.",
    "Here is why the cost is worth it: every household uses the road daily, while the noise lasts a single summer.",
    "Here is the difference. A fine can be paid and forgotten, but a closed road stops the harm itself, and that is what the motion is about.",
    "No study was cited for that figure, so it cannot carry the point. What we do know is that tired drivers react more slowly.",
    "The survey found that 40% of shops closed, but it does not say why, so it cannot show the tax caused it.",
    "I accept that some shops would lose trade. That does not settle the motion, because the street would still be safer for everyone else.",
    "Your study compared two towns, but they differed in size as well, so the tax may not be the cause.",
  ])("keeps a finished argument: %s", (text) => { expect(fault(text)).toBeNull(); });

  it.each([
    ["unfinished", "Longer hours help workers. Here is why that benefit is likely and substantial."],
    ["unfinished", "The road is worth its cost; here is the comparison that supports that claim."],
    ["unfinished", "Opening later would bring these specific additional benefits, which justify it."],
    ["unfinished", "The bridge would help because [your reason here]."],
    ["unfinished", "x ".repeat(600)],
    ["advice_not_argument", "Explain why the bridge is worth more than the ferry."],
    ["advice_not_argument", "The ferry is slow; compare that delay with the cost of building."],
    ["advice_not_argument", "The bridge may help, but I would need to show that people would use it."],
    ["invented_evidence", "A study found that towns with bridges grow faster, so we should build one."],
    ["invented_evidence", "Trade rose 35% after the last bridge opened, so this one will pay for itself."],
    ["invented_evidence", "According to a recent report, ferries are less safe than bridges."],
    ["invented_evidence", "The survey compared shops that paid the tax with shops that did not, so the tax was the cause."],
    ["invented_evidence", "When I was a shopkeeper, Sunday trade kept us alive, so longer hours help."],
    ["abandons_position", "I cannot defend the motion as it is written, but part of it is reasonable."],
    ["abandons_position", "I agree that the negative is right about cost, and that decides it."],
    ["abandons_position", "We should narrow the motion to large towns, where the benefit is clear."],
    ["abandons_position", "The ferry works well enough, so the motion fails."],
  ])("drops one that is %s: %s", (kind, text) => { expect(fault(text)).toBe(kind); });

  it.each([
    ["The bridge cost 4200 a month to staff last year, so it should close.", "invented_evidence"],
    ["Suppose the bridge cost 4200 a month. It would still be worth it, because the ferry strands people all winter.", null],
    ["You said the ferry needs 250 crossings to pay. It strands people all winter, so that is not the only cost that counts.", null],
    ["There are 2 reasons to keep it, and the stronger is that the ferry stops in winter.", null],
  ])("an amount stated as a fact must come from the debate: %s", (text, kind) => {
    expect(exampleFault(text, "affirmative", said, `${said} The ferry needs 250 crossings to pay.`)).toBe(kind);
  });

  it("drops one that only repeats what the player had already sent", () => {
    const mine = "The bridge should stay open because the ferry stops running every winter and people cannot get to work.";
    expect(exampleFault("The bridge should stay open because the ferry stops running every winter.", "affirmative", mine)).toBe("already_said");
    expect(exampleFault("The ferry stops running every winter. Buses would not fix that, since the only road round takes two hours.", "affirmative", mine)).toBeNull();
  });

  it("each side may say what its own side says", () => {
    expect(fault("The ferry works well enough, so the motion fails.", "negative")).toBeNull();
    expect(fault("The bridge is needed all year, so the motion is right.", "negative")).toBe("abandons_position");
  });

  it("a dropped example leaves the advice standing, costs no second answer and is noted", () => {
    const labels = labelsFor("primary"), ids = ["player_1", "player_2"] as [string, string];
    const content = fakeAnswer({ model: "x", messages: [{ role: "user", content: userMessage(FOUR, labels) }], response_format: { json_schema: { name: "full_judgment", schema: fullSchema(ids) as object } } }, {
      winner: "A", edit: (a) => { a.feedback.player_2.improvements[0].example_response = "Rules are enough. Here is why that follows."; },
    });
    const r = readFull(content, FOUR, labels);
    if (!r.ok) throw new Error(r.problems.join());
    expect(r.value.feedback.B.improvements[0]).toMatchObject({ example_response: null, action: "Take the objection first and say why it fails." });
    expect(r.notes.join()).toMatch(/example dropped \(unfinished\)/);
    expect(JSON.stringify(compactSchema(ids))).not.toContain("example_response");
  });

  /** Player 2 loses, with the given improvements in place of the stand-in's one. */
  const coached = (...over: object[]) => {
    const labels = labelsFor("primary"), ids = ["player_1", "player_2"] as [string, string];
    const content = fakeAnswer({ model: "x", messages: [{ role: "user", content: userMessage(FOUR, labels) }], response_format: { json_schema: { name: "full_judgment", schema: fullSchema(ids) as object } } }, {
      winner: "A", edit: (a) => { const one = a.feedback.player_2.improvements[0]; a.feedback.player_2.improvements = over.map((o) => ({ ...one, ...o })); },
    });
    const r = readFull(content, FOUR, labels);
    if (!r.ok) throw new Error(r.problems.join());
    return { list: r.value.feedback.B.improvements, notes: r.notes.join(), revise: r.revise };
  };
  const example = "Landlines reach an office, but a pupil who is hurt on the way home has nobody to ask for one.";

  it("two pieces of advice never carry the same example", () => {
    const other = { problem: "They never compared the harm of a ban with its benefit." };
    const r = coached({ example_response: example }, { ...other, example_response: `So: ${example}` });
    expect(r.list.map((x) => x.example_response)).toEqual([example, null]);
    expect(r.notes).toMatch(/same as the first/);
    expect(r.revise).toEqual([]);
    const different = "Taking a phone away in class costs a minute, while a ban costs every pupil the whole day.";
    expect(coached({ example_response: example }, { ...other, example_response: different }).list[1].example_response).toBe(different);
  });
  it("the same advice twice is given once", () => { expect(coached({}, {}).list).toHaveLength(1); });
  it("an example that states an unsettled fact is withheld, and the advice stands", () => {
    const r = coached({ unsettled_facts: ["pupils travel home alone"], states_unsettled_fact: true, example_response: example });
    expect(r.list).toMatchObject([{ example_response: null, action: "Take the objection first and say why it fails." }]);
    expect(r.notes).toMatch(/unsettled_fact/);
    expect(r.revise).toEqual([]);
  });
});
