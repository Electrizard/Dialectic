# Dialectic: the product

This page describes what Dialectic is and how it feels to use, with no technical detail. Use it for
pitches, landing-page copy, briefing a designer or writer, or giving another AI the context.
For the code, see `README.md`. For what's done and what's next, see `roadmap.md`.

Last updated: 2026-12-19.

## In one line

Live one-on-one debates on a clock, judged by AI, with an Elo rating.

*(This line is a placeholder and may change. See the roadmap item "Revisit the description line".)*

## In a paragraph

Dialectic matches you with a real opponent on a hard question. One of you argues for it, the
other against. You take turns writing arguments against a chess-style clock. When the debate ends,
an AI judge reads every word and assesses both sides on six criteria: clarity, relevance,
coherence, responsiveness, justification and logical validity. It then decides who won and
explains why. Ranked debates move your rating, so you climb by reasoning well. Being louder,
longer or more popular doesn't help.

## What it is, and what it isn't

- **It is** structured practice in arguing: one opponent, one proposition, fair turns, a clock,
  and a judge who explains the decision.
- **It is** competitive, with a rating, a leaderboard and a history of your debates.
- **It isn't** a chatbot. You argue against a person. The AI only judges.
- **It isn't** a public forum or social feed. Debates are one to one. There are no likes, no
  followers and no audience.

## Who it's for

People who enjoy hard questions and want to get better at arguing them: students, debate club
members, philosophy and ethics enthusiasts, and anyone who likes testing what they believe
against someone who disagrees. No audience research has been done yet, so this is the intended
audience, not a validated one.

## How a debate works (the player's view)

1. **Pick a way in.** From the dashboard, choose a proposition and a side (for, against, or "either"),
   or let Dialectic choose one for you.
2. **Find an opponent.** Dialectic looks for someone who wants the same debate, preferring a
   player near your rating.
3. **Match found.** A short opening moment shows who you're facing and who argues first. Nobody's
   clock runs during it.
4. **Argue.** Players take turns. Each argument can be up to 2,000 characters. Only your own
   turns use your clock, as in chess. Ranked debates give each player five minutes. You can draft
   while your opponent is writing, and pin phrases from their arguments to answer later. Your
   notes are private: they stay on your device and the judge never sees them.
5. **The debate ends** when a clock runs out, both players agree to end, or someone concedes.
   A player can also cancel before sending their first argument, and then nobody wins or loses.
6. **The verdict.** The judge weighs both sides and the result appears as a scale tipping towards
   the winner, with the judge's reasoning and your rating change.
7. **The full judgment** shows the transcript next to the judge's assessment of each criterion,
   each side's strengths, and what the loser could improve.

## Ways to play

- **Ranked.** Against a matched opponent, on one of 30 curated propositions in six fields:
  Philosophy & Ethics; Society & Politics; Technology & Future; Environment & Science; Human
  Experience & Culture; and Linguistics & Philosophy of Language. Five propositions each, for
  example "Morality can exist without God", "Privacy is a fundamental human right" and "Language
  is a necessary condition for thought". Results move your rating.
- **Private debate.** Write any proposition you like, choose a side and a clock (one, three or five
  minutes each), and send the link to one person. The link works for 24 hours. The debate is
  judged the same way but never changes anyone's rating.

## Rating, leaderboard and history

- Everyone starts at **1200**. Beating a stronger player gains you more than beating a weaker one,
  as in chess.
- The **leaderboard** shows the top 50 players who have played at least three rated debates, plus
  your own position.
- Your **history** lists every finished debate with its result, rating change and a link to the
  judgment.

## Free and Premium

- **Free:** five ranked debates a day. Private debates are always unlimited.
- **Premium:** unlimited ranked debates for **$15 a month**. Before paying, players see the price,
  the monthly renewal and how to cancel, and tick a box to agree. Cancelling keeps Premium to the
  end of the month already paid for.

## Accounts and safety

- Players must be 13 or older and live in the US; 13 to 17 year olds need a parent's permission.
  Sign-up has one checkbox for this and the Terms and Privacy Policy. No birthday is asked, except
  where a state's law requires an age question (none switched on yet).
- The Terms of Service and Privacy Policy are at `/terms` and `/privacy`, linked from sign-up,
  checkout, the footer and the account page. When they change, players accept the new version
  before playing again.
- The account page (from the account menu) shows the plan and how to cancel, blocked players, and
  **Close my account** (password needed). Closing removes the email and sign-in; past debates stay
  with a neutral name in place of the username.
- Players can **report or block** an opponent from the debate room's menu, the result and the
  judgment. Neither is shown to the other player. Blocked players are never matched again.
- Usernames are 3 to 24 letters, numbers or underscores. Email addresses and phone numbers can't be
  posted in arguments or propositions; links can.
- The judge sees the players only as "Player 1" and "Player 2". Arguments and verdicts also go
  through an automatic safety check that flags things for review without changing results.

## The judge

The judge is an AI that reads the whole transcript and assesses each side on six questions:

| Criterion | The question it asks |
| --- | --- |
| Clarity | Is the argument unambiguous, with key terms used intelligibly? |
| Relevance | Does it address the proposition rather than a tangent? |
| Coherence | Is it free of contradiction, with premises that support the conclusion? |
| Responsiveness | Does it engage the opponent's strongest claims? |
| Justification | Are claims supported with reasons or evidence? |
| Logical validity | Does the conclusion follow, free of fallacies? |

It decides a winner or a draw and explains the decision in plain words. Everything shown on the
judgment page comes from the judge; the app adds no generic commentary of its own.

## Look and feel

- **Mood:** dark, quiet, serious and a little cinematic. It should feel like a place for thinking,
  not like an arcade.
- **Brand mark:** a black hole with a lit rim, crossed by a line between two points, standing for
  the two sides of a debate. The black hole ("the void") appears throughout the app.
- **Type:** Cormorant Garamond (a classical serif) for the name and headlines, and IBM Plex Sans for
  everything else.
- **Colour:** black, white and greys. The only accent is cobalt blue, and it always means the side
  arguing *against*. There's no green for good or red for bad.
- **Voice:** plain, calm and exact. Short sentences, no hype and no exclamation marks. Homepage
  examples: "Argue one side of a hard question against a real opponent, on the clock. A judge weighs
  the reasoning, not the volume." "Every debate begins with a sentence someone believes."
  "What do you believe?"

## Where things stand (December 2026)

- Live at https://dialectic-delta.vercel.app.
- **The AI judge is currently down.** Its model was retired by OpenAI in October 2026, so finished
  debates end as "no contest" until a new judge is designed.
- **Payments are in test mode.** Stripe is set up and working in its sandbox but doesn't take real
  money yet.
- **No ads.** Nothing in the product shows ads, and nothing should promise an ad-free plan.
- **Emails** (sign-up confirmation, password reset) use the hosting provider's default sender,
  which handles only a few emails an hour. A branded sender is planned.
