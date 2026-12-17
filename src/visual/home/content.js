// The homepage's example content: a sample debate, its judgment and the propositions' figures.
// Illustration only (from design-lab/shared/data.js); the criteria match supabase/functions/ai-judge.

export const CRITERIA = [
  { key: 'clarity', name: 'Clarity', test: 'Is the argument unambiguous, with key terms used intelligibly?', levels: ['Low', 'Medium', 'High'],
    quote: 'Everything that can be said can be said clearly.', by: 'Wittgenstein' },
  { key: 'relevance', name: 'Relevance', test: 'Does it address the proposition rather than a tangent?', levels: ['Off-topic', 'Tangential', 'On-topic'],
    quote: 'The essence of reasoning is to relate statements to the issue at hand.', by: 'Toulmin' },
  { key: 'coherence', name: 'Coherence', test: 'Is it free of contradiction, with premises that support the conclusion?', levels: ['Contradictory', 'Incomplete', 'Logical'],
    quote: 'The hallmark of truth is coherence.', by: 'Hegel' },
  { key: 'responsiveness', name: 'Responsiveness', test: 'Does it engage the opponent’s strongest claims?', levels: ['Ignored', 'Avoided', 'Engaged'],
    quote: 'Dialogue is only possible when we listen and respond.', by: 'Buber' },
  { key: 'justification', name: 'Justification', test: 'Are claims supported with reasons or evidence?', levels: ['Unsupported', 'Partial', 'Well-supported'],
    quote: 'To assert is not to prove.', by: 'Aristotle' },
  { key: 'logical_validity', name: 'Logical validity', test: 'Does the conclusion follow, free of fallacies?', levels: ['Invalid', 'Questionable', 'Valid'],
    quote: 'A valid argument is one where the conclusion follows necessarily from the premises.', by: null },
];

/* ------------------------------------------------------------------ */
/* Round two: a full-length example debate and its judgment.          */
/* Same proposition and players as SAMPLE, written out to the end.    */
/* clock = seconds that side had left when the turn was sent.         */
/* ------------------------------------------------------------------ */

export const DEBATE = {
  proposition: 'Language is a necessary condition for thought.',
  minutes: 5,
  affirm: { name: 'ines_r', elo: 1555 },
  negate: { name: 'kwame.a', elo: 1398 },
  // How it ended: Affirm was writing turn 13 when their clock ran out.
  ending: { side: 'affirm', reason: 'time' },
  turns: [
    { side: 'affirm', clock: 262,
      text: 'Thought, in the sense worth arguing about, is holding a proposition as true or false. That needs concepts with fixed edges: “dog” has to exclude wolves, “tomorrow” has to exclude today. Perception gives resemblances that shade into one another. A shared language is what draws the edges. Without language there are impressions and reactions, but no judgments, and without judgments there is no thought.' },
    { side: 'negate', clock: 248, replyTo: 'only a shared language draws the edges',
      text: 'My opponent has defined thought as judgment, and judgment as something only speakers do, then concluded that thought needs speech. The conclusion is inside the premise. Take the New Caledonian crow that bends a straight wire into a hook to reach food it has never seen hooked. It plans, tests, fails and revises. If that isn’t thinking, the word has been narrowed until only humans qualify.' },
    { side: 'affirm', clock: 221, replyTo: 'It plans, tests, fails and revises.',
      text: 'Problem-solving isn’t judgment, and the distinction isn’t a trick. The crow acts on what it perceives. It never entertains “this hook will work” as a claim that might be false, and it can’t hold that claim apart from the act of trying it. That distance between a thought and its use is what language supplies. A sentence can be doubted and negated. A bent wire can’t.' },
    { side: 'negate', clock: 203, replyTo: 'A bent wire can’t.',
      text: 'Then consider people. Patients with global aphasia lose almost all ability to produce or understand language, yet in Varley and Siegal’s studies they still solved arithmetic, played chess and passed false-belief tests. A false-belief test is negation in action: she thinks the ball is in the box, and it isn’t. The judgment survived. The language didn’t.' },
    { side: 'affirm', clock: 170, replyTo: 'The judgment survived. The language didn’t.',
      text: 'Aphasia damages a system that was already built. Those patients used language for decades before the stroke, and the conceptual structure it laid down doesn’t vanish with the ability to speak. You can lose a ladder after you’ve climbed it. My claim is about what it takes to have thoughts of this kind at all, not whether they persist once they’re acquired.' },
    { side: 'negate', clock: 158, replyTo: 'You can lose a ladder after you’ve climbed it.',
      text: 'The ladder concedes my point. If thought stands after language is removed, language is at most a cause of how thought developed, not a condition of its existing. Those are different claims, and “necessary condition” means no thought without language, ever. We have the reverse case too: infants of five months track number and expect hidden objects to persist, long before their first word.' },
    { side: 'affirm', clock: 119, replyTo: 'infants of five months track number',
      text: 'Expectation isn’t thought. An infant who stares longer at an impossible event shows surprise, a mismatch between prediction and input. A thermostat predicts too. What the infant can’t do is think “there were two dolls, now there is one, so someone took one.” That “so” is the mark of inference, and language makes inference possible by giving premises a form that can be combined.' },
    { side: 'negate', clock: 104, replyTo: 'A thermostat predicts too.',
      text: 'A thermostat doesn’t generalise to new cases. Infants do, and so do the crows from my first turn. My opponent keeps moving the line: first thought, then judgment, now explicit inference. Each time the evidence reaches the line, the line moves. Meanwhile Hadamard and Einstein both reported doing their best reasoning in images and felt tension, with words arriving only afterwards.' },
    { side: 'affirm', clock: 66, replyTo: 'Each time the evidence reaches the line, the line moves.',
      text: 'I have held one line throughout: thought is content that can be true or false. Hadamard’s reports are introspection, which is poor evidence about how a mind works. A mathematician thinking in images still works inside a symbolic system he learned through language. Images don’t come with their own rules for combining. Notation does.' },
    { side: 'negate', clock: 63, replyTo: 'Images don’t come with their own rules for combining.',
      text: 'Maps do. A map is accurate or wrong about where the river runs, and it combines by rules of position, not grammar. Navigation research on bees and rats shows non-verbal minds building and using map-like representations. Can be true or false, combinable, and not linguistic: that is thought by my opponent’s own definition.' },
    { side: 'affirm', clock: 9, replyTo: 'that is thought by my opponent’s own definition',
      text: 'A map is only accurate to someone who can read it as a claim. Bees don’t read their maps; they are steered by them. The question isn’t whether information can be structured without words. It’s whether a mind can treat that structure as something that could have been otherwise, and nothing offered here shows that happening without language.' },
    { side: 'negate', clock: 31, replyTo: 'something that could have been otherwise',
      text: 'That is a new criterion in the final minute: now thought requires reflecting on whether a representation could be false. Plenty of human thought doesn’t meet that either. My case hasn’t changed. Aphasic patients reason, infants infer, animals plan, and maps carry truth without grammar. Language makes thought richer and easier to share. It is not what thought requires.' },
  ],
};

export const JUDGMENT = {
  winner: 'negate',
  summary: 'Negate wins. The aphasia evidence went unanswered, and Affirm’s definition of thought narrowed each time it was tested.',
  paragraphs: [
    { text: 'Both debaters were clear and stayed on the proposition throughout. The exchange was unusually responsive: nearly every turn answered the one before it.', turns: [] },
    { text: 'The debate turned on the aphasia evidence. Affirm’s reply, that language builds a structure which survives its loss, was inventive, but as Negate pointed out it concedes that thought can exist without language, which is what the proposition denies. Affirm did not recover from this.', turns: [4, 5, 6] },
    { text: 'Affirm drew the line between perception and judgment well at the start. Later the criterion for thought narrowed from judgment to inference to reflection on possible falsity, and Negate was right to name the pattern. Each narrowing was asserted rather than defended.', turns: [1, 3, 7, 8, 11, 12] },
    { text: 'Negate’s map argument met Affirm’s own definition directly and was answered only by a further change of terms. Negate’s evidence was specific and correctly applied. Affirm’s clock ran out during the final turn; that had no bearing on this assessment, which considers only what was written.', turns: [10, 11] },
  ],
  // Levels 1..3, indexing CRITERIA[i].levels.
  affirm: { clarity: 3, relevance: 3, coherence: 2, responsiveness: 3, justification: 2, logical_validity: 2 },
  negate: { clarity: 3, relevance: 3, coherence: 3, responsiveness: 3, justification: 3, logical_validity: 3 },
  // The judge's notes against particular sentences of the transcript.
  notes: [
    { turn: 4, quote: 'A false-belief test is negation in action', criterion: 'justification', side: 'negate',
      note: 'Specific evidence that meets Affirm’s definition on its own terms.' },
    { turn: 5, quote: 'You can lose a ladder after you’ve climbed it.', criterion: 'coherence', side: 'affirm',
      note: 'A vivid image, but it grants that thought can outlast language.' },
    { turn: 8, quote: 'Each time the evidence reaches the line, the line moves.', criterion: 'responsiveness', side: 'negate',
      note: 'Answers the pattern in Affirm’s replies, not just the latest one.' },
    { turn: 10, quote: 'that is thought by my opponent’s own definition', criterion: 'relevance', side: 'negate',
      note: 'Turns Affirm’s own definition against the proposition.' },
    { turn: 11, quote: 'something that could have been otherwise', criterion: 'logical_validity', side: 'affirm',
      note: 'A third criterion for thought, introduced without argument.' },
  ],
};

export const LEADERBOARD = [
  { rank: 34, name: 'theo.v', elo: 1502 },
  { rank: 35, name: 'oskar.l', elo: 1497 },
  { rank: 36, name: 'sana.q', elo: 1491 },
  { rank: 37, name: 'mara_k', elo: 1486, you: true },
  { rank: 38, name: 'anselm', elo: 1479 },
  { rank: 39, name: 'priya.d', elo: 1474 },
];

/* ------------------------------------------------------------------ */
/* Round three: a faster debate for the autonomous example.           */
/* Same proposition and players. Turns shorten as the clocks run      */
/* down; Affirm's clock runs out in the middle of turn 33.            */
/* replyTo is always an exact phrase from the turn before it.         */
/* ------------------------------------------------------------------ */

const T = DEBATE.turns;
export const RAPID = {
  proposition: DEBATE.proposition,
  minutes: 5,
  affirm: DEBATE.affirm,
  negate: DEBATE.negate,
  turns: [
    { side: 'affirm', clock: 262, text: T[0].text },
    { side: 'negate', clock: 248, replyTo: 'A shared language is what draws the edges.', text: T[1].text },
    { side: 'affirm', clock: 221, replyTo: 'It plans, tests, fails and revises.', text: T[2].text },
    { side: 'negate', clock: 203, replyTo: 'A bent wire can’t.', text: T[3].text },
    { side: 'affirm', clock: 176, replyTo: 'The judgment survived. The language didn’t.', text: T[4].text },
    { side: 'negate', clock: 166, replyTo: 'You can lose a ladder after you’ve climbed it.', text: T[5].text },
    { side: 'affirm', clock: 148, replyTo: 'infants of five months track number',
      text: 'Expectation isn’t thought. An infant who stares longer at an impossible event shows surprise: a prediction failed. A thermostat predicts too. What the infant can’t do is think “there were two dolls, now there is one, so someone took one.” That “so” is inference, and inference needs premises with a form that can be combined.' },
    { side: 'negate', clock: 150, replyTo: 'A thermostat predicts too.',
      text: 'A thermostat doesn’t generalise to new cases. Infants do. And notice the line moving: first thought, then judgment, now explicit inference. Each time the evidence reaches the line, the line moves.' },
    { side: 'affirm', clock: 131, replyTo: 'Each time the evidence reaches the line, the line moves.',
      text: 'One line throughout: thought is content that can be true or false. Inference is what such content does when two of them meet.' },
    { side: 'negate', clock: 138, replyTo: 'thought is content that can be true or false',
      text: 'Then maps are thought. A map is right or wrong about where the river runs, and maps combine by position, not grammar. Bees and rats build them.' },
    { side: 'affirm', clock: 117, replyTo: 'A map is right or wrong about where the river runs',
      text: 'A map is only right or wrong to someone who reads it as a claim. Bees don’t read their maps. They are steered by them.' },
    { side: 'negate', clock: 129, replyTo: 'They are steered by them.',
      text: 'Steered? A displaced bee flies a shortcut home it has never flown. That is using a map to reach a conclusion nobody trained into it.' },
    { side: 'affirm', clock: 104, replyTo: 'a shortcut home it has never flown',
      text: 'A new route is a computed output, not a conclusion. A calculator produces new outputs too.' },
    { side: 'negate', clock: 121, replyTo: 'A calculator produces new outputs too.',
      text: 'So does your visual cortex. Is seeing calculation or thought? You can’t answer without assuming your conclusion.' },
    { side: 'affirm', clock: 95, replyTo: 'Is seeing calculation or thought?',
      text: 'Seeing isn’t thought. Judging that what you see is so: that is thought. That gap is the whole debate.' },
    { side: 'negate', clock: 115, replyTo: 'That gap is the whole debate.',
      text: 'Then name one judgment that needs words to be made. Not reported. Made.' },
    { side: 'affirm', clock: 86, replyTo: 'name one judgment that needs words to be made',
      text: '“It is not raining.” Nothing in perception corresponds to an absence. Negation needs a symbol for not.' },
    { side: 'negate', clock: 110, replyTo: 'Negation needs a symbol for not.',
      text: 'The aphasic patients passed false-belief tests. She thinks the ball is in the box; it isn’t. Negation, without words.' },
    { side: 'affirm', clock: 78, replyTo: 'The aphasic patients passed false-belief tests.',
      text: 'Learned with words, kept after words. The ladder again.' },
    { side: 'negate', clock: 106, replyTo: 'The ladder again.',
      text: 'Then infants. No ladder yet. They expect a hidden toy to persist and are surprised when it isn’t there.' },
    { side: 'affirm', clock: 71, replyTo: 'surprised when it isn’t there',
      text: 'Surprise is a mismatch signal, not a negation.' },
    { side: 'negate', clock: 103, replyTo: 'Surprise is a mismatch signal',
      text: 'On your account every judgment is a mismatch signal until a sentence is attached. That is the circle.' },
    { side: 'affirm', clock: 63, replyTo: 'That is the circle.',
      text: 'Not a circle. A criterion: true or false, combinable, revisable.' },
    { side: 'negate', clock: 101, replyTo: 'true or false, combinable, revisable',
      text: 'Maps: true or false. Combinable. Revised when the river moves. Your criterion, met.' },
    { side: 'affirm', clock: 52, replyTo: 'Revised when the river moves.',
      text: 'Revised by the animal, or by evolution? A bee that cannot doubt its map has no beliefs about it.' },
    { side: 'negate', clock: 98, replyTo: 'A bee that cannot doubt its map',
      text: 'Most people never doubt most of their beliefs. Doubt isn’t required to believe.' },
    { side: 'affirm', clock: 41, replyTo: 'Doubt isn’t required to believe.',
      text: 'Not doubt. The capacity for doubt. That needs a representation of the representation.' },
    { side: 'negate', clock: 95, replyTo: 'a representation of the representation',
      text: 'A fifth test. Judgment, inference, negation, doubt, now representing representations.' },
    { side: 'affirm', clock: 30, replyTo: 'A fifth test.',
      text: 'The same test, spelled out. Content that could have been otherwise, and is known to be.' },
    { side: 'negate', clock: 93, replyTo: 'and is known to be',
      text: 'Known by whom? Chimpanzees track what a rival has and hasn’t seen, and act on it. Hare, Call and Tomasello, 2001.' },
    { side: 'affirm', clock: 19, replyTo: 'track what a rival has and hasn’t seen',
      text: 'Tracking where another animal is looking isn’t representing a mind.' },
    { side: 'negate', clock: 91, replyTo: 'isn’t representing a mind',
      text: 'Apes look ahead to where an actor wrongly believes an object is. Krupenye, 2016. Not where it is: where she thinks it is.' },
    // Never sent: the clock reaches zero here.
    { side: 'affirm', clock: 0, replyTo: 'where she thinks it is', unfinished: true,
      text: 'Anticipating where someone will look is still predicting behaviour. To think that she believes falsely you need the concept of belief, and that concept is' },
  ],
};

export const RAPID_JUDGMENT = {
  winner: 'negate',
  delta: 23, // an Elo update of K = 32 for 1398 beating 1555
  summary: 'The aphasia and infant evidence went unanswered, and Affirm’s test for thought changed each time it was met.',
  paragraphs: [
    { text: 'Both debaters were clear and stayed on the proposition. Nearly every turn answered the one before it, usually by quoting it.', turns: [] },
    { text: 'The debate turned on the aphasia evidence. Affirm’s reply, that language builds a structure which survives its loss, concedes that thought can exist without language, which is exactly what the proposition denies. Affirm returned to the same image later without answering what it concedes.', turns: [4, 5, 6, 19] },
    { text: 'Affirm’s first position was defensible: thought is content that can be true or false. But the test moved, from judgment to inference to negation to the capacity for doubt. Negate named the pattern twice. Affirm’s answer, that each was the same test spelled out, was asserted rather than shown.', turns: [7, 8, 17, 27, 28, 29] },
    { text: 'Negate’s evidence, from bees, infants and great apes, was specific and correctly applied, and the map argument met Affirm’s own criterion directly. Affirm’s clock ran out during the final turn. That has no bearing on this assessment, which considers only what was written.', turns: [10, 12, 24, 30, 32] },
  ],
  affirm: { clarity: 3, relevance: 3, coherence: 2, responsiveness: 3, justification: 2, logical_validity: 2 },
  negate: { clarity: 3, relevance: 3, coherence: 3, responsiveness: 3, justification: 3, logical_validity: 3 },
  // One finding per criterion, with the turns it rests on.
  findings: {
    clarity: { text: 'Both sides stated their claims plainly, even with seconds left.', turns: [1, 2, 23, 24] },
    relevance: { text: 'Every turn was about whether thought requires language.', turns: [9, 10] },
    coherence: { text: 'Affirm’s ladder reply grants that thought can outlast language, which the proposition denies.', turns: [5, 6, 19] },
    responsiveness: { text: 'Nearly every turn quoted the one before it and answered it.', turns: [8, 16, 22] },
    justification: { text: 'Negate brought evidence from aphasia, infants, bees and apes. Affirm answered with distinctions, not evidence.', turns: [4, 12, 20, 30, 32] },
    logical_validity: { text: 'Affirm’s test for thought changed four times, with no argument for any change.', turns: [7, 15, 17, 27, 29] },
  },
  notes: [
    { turn: 4, quote: 'A false-belief test is negation in action', criterion: 'justification', side: 'negate',
      note: 'Specific evidence that meets Affirm’s definition on its own terms.' },
    { turn: 19, quote: 'Learned with words, kept after words.', criterion: 'coherence', side: 'affirm',
      note: 'Restates the ladder without answering what it concedes.' },
    { turn: 22, quote: 'every judgment is a mismatch signal until a sentence is attached', criterion: 'responsiveness', side: 'negate',
      note: 'Shows that Affirm’s reply would rule out too much.' },
    { turn: 24, quote: 'Your criterion, met.', criterion: 'relevance', side: 'negate',
      note: 'Turns Affirm’s own definition against the proposition.' },
    { turn: 27, quote: 'The capacity for doubt.', criterion: 'logical_validity', side: 'affirm',
      note: 'A further test for thought, introduced without argument.' },
  ],
};

// Round three homepage propositions, each with its own illustration (see figures.js).
export const PROP_FIGURES_3 = [
  { kind: 'causes', text: 'Free will is an illusion.', tension: 'If every choice has a cause, the chain of causes runs back past you.' },
  { kind: 'plumb', text: 'Morality is objective.', tension: 'Some things would be wrong even if everyone agreed to them. Or nothing would.' },
  { kind: 'mesh', text: 'Consciousness cannot be reduced to physical processes.', tension: 'Map every connection in the brain, and something may still be missing: what it is like to be you.' },
  { kind: 'arc', text: 'Death gives life its meaning.', tension: 'With forever ahead of you, would any choice be urgent?' },
];
