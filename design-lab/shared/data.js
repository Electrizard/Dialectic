// Mock content for the prototypes. Propositions and categories match the live
// debate_topics table; criteria and rating levels match the AI judge's prompt.
// Players, debates and ratings are invented.

export const CATEGORIES = [
  'Philosophy & Ethics',
  'Society & Politics',
  'Technology & Future',
  'Environment & Science',
  'Human Experience & Culture',
  'Linguistics & Philosophy of Language',
];

export const TOPICS = [
  ['Philosophy & Ethics', 'Can morality exist without God?', 'Morality can exist without God.'],
  ['Philosophy & Ethics', 'Does free will exist independently of determinism?', 'Free will exists independently of determinism.'],
  ['Philosophy & Ethics', 'Is suffering essential to human growth?', 'Suffering is essential to human growth.'],
  ['Philosophy & Ethics', 'Is truth objective and discoverable?', 'Truth is objective and discoverable.'],
  ['Philosophy & Ethics', 'Is happiness the highest good of human life?', 'Happiness is the highest good of human life.'],
  ['Society & Politics', 'Is democracy the most just form of government?', 'Democracy is the most just form of government.'],
  ['Society & Politics', 'Is privacy a fundamental human right?', 'Privacy is a fundamental human right.'],
  ['Society & Politics', 'Is censorship justified to protect social order?', 'Censorship is justified to protect social order.'],
  ['Society & Politics', 'Should freedom of speech have no legal limits?', 'Freedom of speech should have no legal limits.'],
  ['Society & Politics', 'Is universal basic income necessary in the age of automation?', 'Universal basic income is necessary in the age of automation.'],
  ['Technology & Future', 'Will artificial intelligence surpass human intelligence in this century?', 'Artificial intelligence will surpass human intelligence in this century.'],
  ['Technology & Future', 'Does technology do more to divide humanity than to unite it?', 'Technology does more to divide humanity than to unite it.'],
  ['Technology & Future', 'Is social media harmful to democratic societies?', 'Social media is harmful to democratic societies.'],
  ['Technology & Future', 'Does surveillance technology inevitably lead to authoritarianism?', 'Surveillance technology inevitably leads to authoritarianism.'],
  ['Technology & Future', 'Will virtual reality become preferable to physical reality?', 'Virtual reality will become preferable to physical reality.'],
  ['Environment & Science', 'Is climate change the greatest threat to humanity?', 'Climate change is the greatest threat to humanity.'],
  ['Environment & Science', 'Is nuclear energy essential for solving the energy crisis?', 'Nuclear energy is essential for solving the energy crisis.'],
  ['Environment & Science', 'Should space exploration take priority over solving problems on Earth?', 'Space exploration should take priority over solving problems on Earth.'],
  ['Environment & Science', 'Is genetic engineering of humans morally acceptable?', 'Genetic engineering of humans is morally acceptable.'],
  ['Environment & Science', 'Should animals be granted rights equal to humans?', 'Animals should be granted rights equal to humans.'],
  ['Human Experience & Culture', 'Does art have greater power to shape society than politics?', 'Art has greater power to shape society than politics.'],
  ['Human Experience & Culture', 'Is love a rational choice rather than an uncontrollable emotion?', 'Love is a rational choice, not an uncontrollable emotion.'],
  ['Human Experience & Culture', 'Does tradition hinder human progress?', 'Tradition hinders human progress.'],
  ['Human Experience & Culture', 'Does death give life its meaning?', 'Death gives life its meaning.'],
  ['Human Experience & Culture', 'Is the pursuit of knowledge more important than the pursuit of happiness?', 'The pursuit of knowledge is more important than the pursuit of happiness.'],
  ['Linguistics & Philosophy of Language', 'Is language a necessary condition for thought?', 'Language is a necessary condition for thought.'],
  ['Linguistics & Philosophy of Language', 'Does the meaning of a word depend entirely on its use in language?', 'The meaning of a word depends entirely on its use in language.'],
  ['Linguistics & Philosophy of Language', 'Can private language exist, or must all language be public?', 'Private language cannot exist; all language must be public.'],
  ['Linguistics & Philosophy of Language', 'Does language shape reality more than it reflects it?', 'Language shapes reality more than it reflects it.'],
  ['Linguistics & Philosophy of Language', 'Is meaning fundamentally stable, or always shifting with context?', 'Meaning is always shifting with context.'],
].map(([category, question, proposition]) => ({ category, question, proposition }));

export const FEATURED = [
  'Language is a necessary condition for thought.',
  'Free will exists independently of determinism.',
  'Artificial intelligence will surpass human intelligence in this century.',
  'Privacy is a fundamental human right.',
  'Death gives life its meaning.',
  'Genetic engineering of humans is morally acceptable.',
].map(p => TOPICS.find(t => t.proposition === p));

// The four propositions from the brief, for the homepages' contemplative stage.
export const HOME_PROPOSITIONS = [
  'Free will is an illusion.',
  'Morality is objective.',
  'Consciousness cannot be reduced to physical processes.',
  'Artificial intelligence can possess genuine understanding.',
];

export const SAMPLE = {
  proposition: 'Language is a necessary condition for thought.',
  minutes: 5,
  affirm: { name: 'ines_r', elo: 1555 },
  negate: { name: 'kwame.a', elo: 1398 },
  turns: [
    { side: 'affirm', clock: 251, text: 'Thought, in the sense that matters here, is holding a proposition as true or false. That needs concepts with fixed edges, and only a language gives concepts edges. Without words there are impressions, not judgments.' },
    { side: 'negate', clock: 232, text: 'Then explain the crow that bends a wire into a hook to reach food it has never seen. It plans, tests and revises. If that isn’t thought, the definition has been narrowed until only speakers qualify, which assumes the conclusion.' },
    { side: 'affirm', clock: 174, text: 'Solving a problem is not making a judgment. The crow acts on what it perceives; it never entertains “this hook will work” as a claim that could be false. Language is what lets a mind hold a thought at a distance from action.' },
    { side: 'negate', clock: 161, text: 'People with global aphasia lose language almost entirely, yet still play chess, do arithmetic and reason about what others believe. Those are judgments that can be wrong. Thought survives without language, so language cannot be its condition.' },
  ],
};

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

export const VERDICT = {
  winner: 'negate',
  reasoning: 'Negate met Affirm’s definition head-on and backed the rebuttal with evidence about aphasia that Affirm never answered. Affirm’s line between solving problems and making judgments was clear, but it was asserted rather than argued, and the closing position rested on a definition Negate had already shown to be circular.',
  // levels are 1..3, indexing CRITERIA[i].levels
  affirm: { clarity: 3, relevance: 3, coherence: 3, responsiveness: 2, justification: 2, logical_validity: 2 },
  negate: { clarity: 3, relevance: 3, coherence: 3, responsiveness: 3, justification: 3, logical_validity: 3 },
};

export const PLAYER = {
  username: 'mara_k',
  initials: 'MK',
  elo: 1486,
  weekDelta: 18,
  wins: 41, losses: 23, ties: 4,
  rank: 37,
  debatesToday: 2,
  dailyLimit: 5,
  premium: false,
  bestCategory: 'Philosophy & Ethics',
  history: [1402, 1415, 1409, 1421, 1433, 1427, 1440, 1436, 1449, 1461, 1455, 1468, 1459, 1471, 1466, 1478, 1470, 1484, 1475, 1486],
};

export const RECENT = [
  { when: '14 Dec', result: 'won', opponent: 'theo.v', oppElo: 1502, mode: 'Ranked', delta: +16,
    proposition: 'Truth is objective and discoverable.',
    excerpt: 'Affirm separated the existence of truth from our access to it, which Negate’s argument from disagreement never touched.' },
  { when: '13 Dec', result: 'lost', opponent: 'ines_r', oppElo: 1555, mode: 'Ranked', delta: -9,
    proposition: 'Death gives life its meaning.',
    excerpt: 'Negate relied on a single example of a long-lived person and did not answer the argument from scarcity.' },
  { when: '12 Dec', result: 'won', opponent: 'anselm', oppElo: 1431, mode: 'Ranked', delta: +11,
    proposition: 'Privacy is a fundamental human right.',
    excerpt: 'Both sides were on topic; Affirm’s distinction between secrecy and privacy decided the debate.' },
  { when: '11 Dec', result: 'no-contest', opponent: 'oskar.l', oppElo: 1467, mode: 'Ranked', delta: 0,
    proposition: 'Censorship is justified to protect social order.',
    excerpt: null },
  { when: '10 Dec', result: 'draw', opponent: 'june.h', oppElo: null, mode: 'Custom', delta: null,
    proposition: 'Tradition hinders human progress.',
    excerpt: 'Neither side met the minimum standard for justification; no clear winner.' },
];

export const RESULT_LABEL = { won: 'Won', lost: 'Lost', draw: 'Draw', 'no-contest': 'No contest' };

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

// Homepage propositions with the tension each one carries, for illustrated treatments.
export const PROP_FIGURES = [
  { text: 'Free will is an illusion.', tension: 'If every choice has a cause, the chain of causes runs back past you.' },
  { text: 'Morality is objective.', tension: 'Some things would be wrong even if everyone agreed to them. Or nothing would.' },
  { text: 'Consciousness cannot be reduced to physical processes.', tension: 'Describe every neuron, and something may still be missing: what it is like to be you.' },
  { text: 'Artificial intelligence can possess genuine understanding.', tension: 'Giving the right answer, or knowing why it is right. Is there a difference?' },
];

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

/* ------------------------------------------------------------------ */
/* Round six: the game loop, from the player's side. You are mara_k,  */
/* arguing for; theo.v argues against. DEBATE's turns are reused, so  */
/* the judgment below cites the same turn numbers (1-based).          */
/* ------------------------------------------------------------------ */

export const ME = { name: 'mara_k', elo: 1486, initials: 'MK' };
export const OPP = { name: 'theo.v', elo: 1502 };

export const ROOM = {
  proposition: DEBATE.proposition,
  category: 'Linguistics & Philosophy of Language',
  minutes: 5,
  me: { ...ME, side: 'affirm' },
  opp: { ...OPP, side: 'negate' },
  // replyTo is always an exact phrase of the turn before (DEBATE's second turn paraphrases it).
  turns: DEBATE.turns.map((t, i) => (i === 1 ? { ...t, replyTo: 'A shared language is what draws the edges.' } : t)),
};

// Every way a debate can end, as the result screen shows it. delta is the rating change for a ranked game.
export const OUTCOMES = {
  won: { word: 'Won', line: 'The judge found for you.', delta: +17, judged: true },
  lost: { word: 'Lost', line: 'The judge found for theo.v.', delta: -15, judged: true },
  draw: { word: 'Draw', line: 'The judge found no clear winner.', delta: +1, judged: true },
  'opp-forfeit': { word: 'Won', line: 'theo.v forfeited.', delta: +17, judged: false },
  'you-forfeit': { word: 'Forfeited', line: 'You forfeited. It counts as a loss.', delta: -15, judged: false },
  aborted: { word: 'Aborted', line: 'The debate was aborted before both sides had argued. No result was recorded.', delta: null, judged: false, void: true },
  'no-contest': { word: 'No contest', line: 'The judge couldn’t assess this debate, so no result was recorded. Your rating is unchanged.', delta: null, judged: false, void: true },
};

// The judge's full output for ROOM, in the shape of ai-judge's JSON (levels 1..3 index CRITERIA[i].levels).
export const FULL_JUDGMENT = {
  winner: 'negate',
  reasoning: 'theo.v wins. The aphasia evidence went unanswered, and mara_k’s definition of thought narrowed each time it was tested.',
  overall: JUDGMENT.paragraphs,
  strengths: {
    affirm: 'Drew a clear line between perception and judgment in the opening, and answered every turn directly, usually by quoting it.',
    negate: 'Brought specific evidence (aphasia, infants, bees, maps) and applied it to mara_k’s own definition of thought rather than to a weaker one.',
  },
  weaknesses: {
    affirm: 'Narrowed the test for thought three times without arguing for the change, and the ladder reply conceded the central point.',
    negate: 'Leaned on Hadamard’s and Einstein’s reports without addressing whether introspection is good evidence.',
  },
  affirm: JUDGMENT.affirm,
  negate: JUDGMENT.negate,
  standards: { affirm: true, negate: true },
  findings: {
    clarity: { text: 'Both sides stated their claims plainly and defined their terms in the opening turns.', turns: [1, 2] },
    relevance: { text: 'Every turn was about whether thought requires language; the map exchange met the proposition head-on.', turns: [9, 10] },
    coherence: { text: 'mara_k’s ladder reply grants that thought can outlast language, which the proposition denies.', turns: [5, 6] },
    responsiveness: { text: 'Nearly every turn answered the one before it. theo.v answered the pattern in mara_k’s replies, not just the latest one.', turns: [6, 8] },
    justification: { text: 'theo.v brought evidence from aphasia, infants and navigation. mara_k answered with distinctions, not evidence.', turns: [4, 6, 10] },
    logical_validity: { text: 'mara_k’s test for thought moved from judgment to inference to reflection, with no argument for either change.', turns: [7, 9, 11] },
  },
  notes: JUDGMENT.notes,
};

// Round three homepage propositions, each with its own illustration (see figures.js).
export const PROP_FIGURES_3 = [
  { kind: 'causes', text: 'Free will is an illusion.', tension: 'If every choice has a cause, the chain of causes runs back past you.' },
  { kind: 'plumb', text: 'Morality is objective.', tension: 'Some things would be wrong even if everyone agreed to them. Or nothing would.' },
  { kind: 'mesh', text: 'Consciousness cannot be reduced to physical processes.', tension: 'Map every connection in the brain, and something may still be missing: what it is like to be you.' },
  { kind: 'arc', text: 'Death gives life its meaning.', tension: 'With forever ahead of you, would any choice be urgent?' },
];
