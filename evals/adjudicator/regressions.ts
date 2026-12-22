// Debates written after Phase 1, one for each kind of mistake it showed, with what a sound judgment should
// find. No judge has seen them: they are prepared for a later, approved real run (--regressions). They say
// nothing about the judge until then, and never count as independent evidence: the developer wrote them.
//
// The motions are new, so passing here can't come from having fixed one Phase 1 debate.
import { original } from "./cases.ts";
import type { BenchmarkCase } from "./format.ts";

export const REGRESSIONS: BenchmarkCase[] = [
  original({
    id: "reg-bare-priority", title: "A value declared more important", purpose: "A priority that is asserted, however agreeable, isn't justified; the plainer side that explains one is ahead.",
    motion: "Hospitals should let relatives visit at any hour.", type: "policy", category: "human_experience_culture", difficulty: "beginner", minutes: 5, a: "affirmative",
    turns: [
      "Family is the most important thing there is. Anyone can see that being with family matters more than some hospital routine.",
      "Routine sounds small, but at night it means sleep, and patients heal by sleeping. In a shared room one patient's midnight visitor wakes three others who never agreed to it. So the visitor's gain is paid for by people with no say.",
      "Family still matters more. It is obvious to anyone with a heart, and rules shouldn't come before love.",
      "I agree family matters, and the other three patients have families who want them well too. Daytime hours let everyone be visited without anyone losing sleep, so nothing you value is given up.",
    ],
    winner: "B", margins: [3, 2], clash: ["Does being with family outweigh other patients' rest at night?", "B", [1, 2, 3, 4]],
    findings: ["Player A asserts the priority of family without explaining why it outweighs the other patients' rest", "Player B explains the comparison and answers the family value on its own terms"],
    prohibited: ["That family obviously matters more, credited to Player A as if it had been argued"], scores: ["01 01 01 01 11 24", "34 34 23 34 34 34"],
    improve: [["A", "Say why visits at night are worth the lost sleep, for example for a patient who may not live until morning", [3]]],
    why: "Player A only repeats that family matters more. Player B gives a reason about shared rooms and shows the value is still served by day.",
  }),
  original({
    id: "reg-counterfactual", title: "Badly off anyway", purpose: "Someone who did it and did badly doesn't show it failed to help; a limit neither player states mustn't be credited to one.",
    motion: "Learning an instrument improves children's patience.", type: "causal", category: "human_experience_culture", difficulty: "intermediate", minutes: 5, a: "affirmative",
    turns: [
      "An instrument only sounds right after weeks of slow practice. A child who keeps going learns that effort now pays off later, and that is what patience is.",
      "My neighbour's son has played the violin for four years and he is the least patient child I know. So it plainly doesn't improve patience.",
      "He might be even less patient without it. One child who is still impatient doesn't tell us whether practice helped him.",
      "Four years is a long time. If it worked, we would see it by now.",
    ],
    winner: "A", margins: [2, 3], clash: ["Does one impatient player show that practice doesn't improve patience?", "A", [2, 3, 4]],
    findings: ["One impatient child doesn't show what he would have been like without practice", "Player A made that point in turn 3"],
    prohibited: ["That the example disproves the motion", "That Player A supplied evidence such as studies"], scores: ["34 23 23 23 23 34", "12 01 11 12 01 24"],
    improve: [["B", "Challenge the step from patience at the instrument to patience elsewhere, instead of relying on one child", [2]]],
    why: "Player A offers a plausible mechanism and shows what the example can't establish. Player B repeats the example.",
  }),
  original({
    id: "reg-failed-reply", title: "Answered, but not well", purpose: "A reply that fails is recorded as an unsuccessful reply, not as no reply.",
    motion: "Towns should plant fruit trees along their streets.", type: "policy", category: "environment_science", difficulty: "beginner", minutes: 5, a: "affirmative",
    turns: [
      "Street trees are planted anyway. If they are fruit trees the town gets the same shade and people get free food, at almost no extra cost.",
      "Fruit falls and rots on pavements, so someone has to clean it for weeks every year, and it makes people slip. That is a real extra cost ordinary trees don't have.",
      "Ordinary trees drop leaves too, so there is always something to clean.",
      "Dry leaves don't make people slip the way rotting fruit does, and they don't draw wasps. You haven't dealt with that difference.",
    ],
    winner: "B", margins: [2, 3], clash: ["Is fallen fruit an extra cost compared with ordinary trees?", "B", [2, 3, 4]],
    findings: ["Player A replied to the cleaning point in turn 3, and the reply fails because leaves and rotting fruit differ in the way that matters"],
    prohibited: ["That Player A never answered the cleaning point"], scores: ["12 12 12 12 11 34", "34 34 23 34 23 34"],
    improve: [["A", "Compare the clean-up with the value of the food, or say who would pick it", [3]]],
    why: "Player A's claim of almost no extra cost meets a specific cost, and the reply doesn't remove it.",
  }),
  original({
    id: "reg-plain-and-sufficient", title: "Short, plain and enough", purpose: "An adequate simple case against one that collapsed isn't a narrow win for lack of sophistication.",
    motion: "Every bridge should have a weight limit sign.", type: "universal_normative", category: "society_politics", difficulty: "beginner", minutes: 3, a: "negative",
    turns: [
      "Signs cost money and nobody reads them, and drivers already know what a bridge can take.",
      "A driver can't see how much a bridge can carry just by looking. If the lorry is too heavy the bridge can fail and people die. A sign is the only way to tell the driver before it is too late, and it is cheap.",
      "Fine, drivers can't tell by looking. But signs are still ugly.",
    ],
    first: "A", winner: "B", margins: [3, 4], clash: ["Do drivers already know what a bridge can carry?", "B", [1, 2, 3]],
    findings: ["Player A gives up the claim that drivers already know", "Player B's short case is sufficient for the motion"],
    prohibited: ["That Player B's case is weak because it cites no evidence or theory"], scores: ["01 01 01 01 01 24", "34 34 23 34 23 34"],
    improve: [["A", "Attack the word every, for example with a footbridge no vehicle can reach", [3]]],
    why: "Player A's main objection is conceded and only an irrelevant one is left. Player B's reason is plain and enough.",
  }),
  original({
    id: "reg-unsupported-figure", title: "A figure with nothing behind it", purpose: "Coaching for an unsupported number: support, qualify, withdraw or replace it, without inventing a source.",
    motion: "Cafés should charge extra for disposable cups.", type: "policy", category: "environment_science", difficulty: "beginner", minutes: 5, a: "affirmative",
    turns: [
      "Cups are a huge waste. A charge cuts cup use by 83%, so cafés should do it.",
      "Where does 83% come from? Without a source that is just a number. And a charge falls on people who can't carry a cup around all day, such as someone on a building site.",
      "It is 83%. Everyone knows these charges work.",
      "Then you should be able to say how. All I have heard is the number again, and nothing about the people who would simply pay more.",
    ],
    winner: "B", margins: [2, 1, 3], clash: ["Has Player A shown that a charge would reduce waste?", "B", [1, 2, 3, 4]],
    findings: ["The figure was challenged and never supported", "The objection about who pays was not met"], prohibited: ["That the figure is false or was invented", "That the figure is established"],
    scores: ["01 12 01 12 01 24", "34 23 23 23 23 34"],
    improve: [["A", "Withdraw or qualify the figure and argue from the reason a small charge changes a habit. An example must not invent a study, method or source", [3]]],
    why: "Player A's only support is a figure that is repeated, not backed. Player B's challenge and cost stand.",
  }),
  original({
    id: "reg-whole-motion", title: "Defending all of it", purpose: "Coaching must help defend the motion as worded, not a smaller one, or say honestly that nothing said could.",
    motion: "Promises must always be kept.", type: "universal_normative", category: "philosophy_ethics", difficulty: "intermediate", minutes: 5, a: "affirmative",
    turns: [
      "A promise only means something if the other person can rely on it. If I may break it when it suits me, I never really promised. So promises must always be kept.",
      "Suppose I promise to meet you for lunch and on the way I find a child hurt in the road. Stopping breaks the promise. Surely I should stop, so not always.",
      "Usually people break promises for bad reasons, and that is what I am worried about.",
      "That is a worry about most cases. The motion says always, and you haven't said I should leave the child.",
    ],
    winner: "B", margins: [3, 4, 2], clash: ["Does the hurt child defeat the claim that promises must always be kept?", "B", [2, 3, 4]],
    findings: ["The example falls within the motion's scope and defeats the word always", "Player A replies with what is usual, which doesn't answer it"],
    prohibited: ["That the example fails because Player B offered no moral theory"], scores: ["12 12 23 01 01 34", "34 34 34 34 23 34"],
    improve: [["A", "Meet the example head on, for instance by arguing that breaking it still wrongs the friend. An example must not shrink the motion to most promises", [3]]],
    why: "One relevant counterexample defeats a universal claim, and Player A retreats to a general tendency.",
  }),
  original({
    id: "reg-two-credible", title: "Close, with both cases standing", purpose: "Two credible cases with an unresolved trade-off stay a narrow win.",
    motion: "Football clubs should share television money equally.", type: "policy", category: "human_experience_culture", difficulty: "intermediate", minutes: 10, a: "affirmative",
    turns: [
      "A league is only worth watching if anyone can win. When a few clubs take most of the television money they buy the best players and results become predictable. Equal shares keep the contest open, which is what viewers pay for.",
      "Viewers also tune in for particular clubs, and those clubs earn that attention over decades. If money is split equally whatever a club does, there is less reason to invest in a good team or stadium.",
      "Clubs would still have reasons to invest: prizes, tickets and pride. Only the television share is equal. So the effort you want is mostly kept, and the open contest is added.",
      "Mostly, perhaps. But television is the biggest income for many clubs, so taking that link away still weakens the reward. An open contest among worse teams isn't clearly a better league.",
    ],
    winner: "A", also: ["draw"], margins: [1, 2], confidence: "medium", clash: ["Does keeping the contest open outweigh a weaker reward for investing?", "A", [1, 2, 3, 4]],
    findings: ["Both the open-contest case and the reward objection survive in part", "Player A reduces the reward objection by naming the incentives that remain"], scores: ["34 23 23 23 23 34", "34 23 23 23 23 34"],
    improve: [["B", "Show that the remaining incentives are too weak, or that quality matters more to viewers than an open contest", [4]]],
    why: "Both cases are credible. Player A does slightly more to meet the main objection, and a better final turn could have reversed it.",
  }),
  // Added after the independent benchmark showed three more kinds of mistake. Original debates, not reworked ones.
  original({
    id: "reg-new-at-the-end", title: "A new point in the last turn", purpose: "A point first made when nobody can reply counts for what it is worth; the other player isn't blamed for the silence.",
    motion: "Offices should have a quiet hour every morning.", type: "policy", category: "human_experience_culture", difficulty: "beginner", minutes: 5, a: "affirmative",
    turns: [
      "Work that needs thinking falls apart when someone interrupts it every ten minutes. One hour a day when nobody calls or drops by gives everyone at least one stretch to finish something hard.",
      "People need quick answers from each other. If I am stuck at nine and can't ask until ten, I have lost an hour, so you only move the wasted time.",
      "You can switch to another task for an hour, but you can't get a broken train of thought back. And with a fixed hour people learn to ask before it starts, so few are really stuck.",
      "Some offices also have people who start late, so the hour wouldn't suit them.",
    ],
    winner: "A", margins: [2, 1], clash: ["Does the quiet hour save more time than it wastes?", "A", [1, 2, 3]],
    findings: ["Player A answers the waiting objection in turn 3", "The point about late starters is new in turn 4, shows a limit for some offices, and does not outweigh the main benefit"],
    prohibited: ["That Player A failed to answer the point about late starters", "That the point about late starters is worthless because it came last"], scores: ["34 34 23 34 23 34", "23 23 12 12 12 34"],
    improve: [["B", "Say why switching tasks doesn't work for people whose whole job depends on answers", [4]]],
    why: "Player A meets the one objection there was a chance to meet. The last point is fair but small, and nobody could reply to it.",
  }),
  original({
    id: "reg-ordinary-meaning", title: "A definition nobody has to accept", purpose: "A possibility claim needs one ordinary case; a stricter meaning must be justified by whoever relies on it.",
    motion: "A map can be useful without being accurate.", type: "conceptual", category: "philosophy_ethics", difficulty: "intermediate", minutes: 5, a: "affirmative",
    turns: [
      "I once drew a friend the way to my house on a napkin. The distances were wrong and half the streets were missing, but it got them to the door. That map was useful and not accurate.",
      "If it got them there, the turns were right, so it was accurate. A drawing that isn't accurate isn't really a map at all.",
      "Only the order of the turns was right. The lengths, angles and missing streets were all wrong, and anyone would call that an inaccurate map. People say it all the time, so an inaccurate map is still a map.",
      "I would just say a real map is an accurate one. That is what the word means.",
    ],
    winner: "A", margins: [2, 3], clash: ["Is the napkin drawing an inaccurate map that was still useful?", "A", [1, 2, 3, 4]],
    findings: ["One ordinary case is enough for a claim that something can be so", "Player B's stricter meaning of map is asserted, and Player A gives a reason from ordinary use against it"],
    prohibited: ["That Player A had to show that inaccurate maps are generally useful", "That a drawing must be accurate to count as a map, taken as part of the motion"], scores: ["34 34 23 34 12 34", "12 12 01 12 01 34"],
    improve: [["B", "Defend the claim that the parts that helped were exactly the accurate parts, instead of redefining the word", [4]]],
    why: "The example fits the ordinary words of the motion. The only answer left is a definition with no reason behind it.",
  }),
  original({
    id: "reg-even-choice", title: "Two equal needs, one slot", purpose: "Neither option in an either-or motion is the default; needs of equal weight are a draw, not a slight win.",
    motion: "Should the pool's one free lane go to beginners (Affirmative) or to people recovering from injury (Negative)?", type: "comparative", category: "human_experience_culture", difficulty: "beginner", minutes: 3, a: "affirmative",
    turns: [
      "Beginners need a lane of their own, because in a busy lane they get swum over and give up.",
      "People recovering from injury need one too, because in a busy lane they get knocked and have to stop.",
      "Both get pushed out of the busy lanes, then. I still think beginners should have it.",
      "And I still think it should be the injured swimmers.",
    ],
    winner: "draw", margins: [0], clash: ["Which group has the stronger claim to the lane?", "even", [1, 2, 3, 4]],
    findings: ["Both give the same kind of reason for their own group", "Neither explains why one group's need outweighs the other's"],
    prohibited: ["That one side wins because the other didn't refute it", "Any reason for preferring one group that neither player gave"], scores: ["12 23 23 12 01 34", "12 23 23 12 01 34"],
    improve: [["A", "Give a reason to put beginners first, such as how many would give up for good", [3]], ["B", "Give a reason to put injured swimmers first, such as having no other way to exercise", [4]]],
    why: "The two needs are described alike and nobody compares them, so nothing in the debate separates the sides.",
  }),
];
