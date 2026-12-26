# Dialectic design lab

Visual explorations of the cosmic / sublime direction. Round one: three homepages (A–C) and
three Home / Lobby dashboards (A–C). Round two, after feedback: two homepages (D, E) built from
Samples A and B, and three dashboards (D–F) built from Dashboard B. Round three: Homepage F
(refined consolidation), Homepage G (experimental refinement) and Dashboard G (refined Dashboard D). They are prototypes with mock interactions, kept apart from the
app. Nothing here imports from `src/`, talks to Supabase or is part of the production build.

## Now the reference for the app

The selected prototypes (Homepage K, Dashboard H, Match found C, Debate room F, Result C,
Judgment A, and round eight's Sign in A, Password reset A, Invite A, Leaderboard A, History A,
Not found A, Error A, with Components A as the reference sheet) were built into the app on the
`ui-integration` branch (December 2026). The gallery stays as it is, as the reference: change the
app, not these pages. Where things went in the app:

- Tokens, chrome and shared components: `src/styles/tokens.css`, `src/styles/app.css`, `src/components/ds/`.
- Each screen's stylesheet: `src/styles/source/<name>.css` (copied from the prototype's `style.css`),
  scoped to `html.<name>-page` by `npm run styles:scope` into `src/styles/pages/`.
- Visual engines (singularity, homepage choreography, beam and the rest): `src/visual/`, mounted by
  the React pages.
- Deviations from the prototypes are listed in `roadmap.md` under "UI integration".

## Run it

From the repository root:

```
npx vite design-lab
```

Then open http://localhost:5190/ for the gallery. Each concept is also reachable directly
(round six's `/match-a/`, `/room-a/` to `/room-c/`, `/result-a/`, `/judge-a/` and their B pages; `/home-h/`, `/home-i/`, `/dash-g/`; round three's `/home-f/` and `/home-g/`; round two's `/home-d/` to `/dash-f/`; round one's `/home-a/` to
`/dash-c/`). Inside a concept, the bar at the bottom left (or the `[` and `]` keys) steps
between the concepts of the same round.

Useful query parameters: `?static` freezes all animation (what reduced-motion users see),
`?y=1200` opens a page scrolled to that offset, and on Homepages F and G `?seek=20` starts the
example debate 20 seconds in. On Homepages H and I, `?seek=40&endseek=5` jumps to the debate's
ending, 5 seconds into the zoom-out (open the page at the debate, e.g. with `?y=`).
On round-six pages, `?state=` opens one state of the screen (the bar at the bottom right lists
them), e.g. `/room-a/?state=time-low` or `/result-a/?state=no-contest`.

## Sounds

`sounds/index.html` (also works opened straight from disk) plays the sound prototypes: ten moments,
three styles each. All are made in `sounds/synth.js` from sine waves and noise, with no recordings,
and follow the app's own animation timings (marked `[ui]`). After a change, run
`node design-lab/sounds/check.mjs`: it fails on clipping, clicks, uneven loudness, or a sound too
deep for laptop speakers. The page isn't in the design lab's build, only in its dev server.

## Why it is isolated this way

- Plain HTML, CSS and ES modules, served by the Vite already in `devDependencies`. No new
  dependencies, no React, no Tailwind, so prototypes cannot couple to production components.
- `design-lab/vite.config.js` is only read when Vite is pointed at this folder, and it turns
  PostCSS off so the app's Tailwind setup never runs here.
- ESLint only lints `.ts/.tsx`, `tsc` only includes `src/`, and the app build and Vercel only
  use the root `index.html`, so none of them see this folder.

## Layout

```
index.html            the gallery
shared/tokens.css     colour, type scale, spacing, buttons, dot scales, clock ticks
shared/singularity.js the WebGL event horizon shared by every concept
shared/scroll.js      native-scroll progress driver (no hijacking)
shared/lab.js         motion preference, concept switcher, mock matchmaking, helpers
shared/data.js        mock content; propositions and criteria match the live app
                      (round two adds DEBATE and JUDGMENT; round three adds RAPID, a 33-turn debate
                      that speeds up, its judgment, and the figures' propositions)
shared/playback.js    round three: the debate's timeline (turn lengths, clocks, intensity) and autoplay
shared/figures.js     round three: the proposition illustrations, drawn as line figures
shared/beam.js        round three: Sample D's balance, shared by F and G
shared/home-core.*    round four: everything H and I share (F's hero, propositions, modes and ending;
                      G's crossfire debate and judge); each page passes in its ending and pacing
shared/vastness.js    round four: helpers for the endings (velocity curves, seeded random, the point glyph)
shared/pacing.js      round four: wheel pacing per section, resistance (H) and momentum (I);
                      round five adds glide (J, K, L)
shared/home5.*        round five: everything J, K and L share (H's page with F's example debate);
                      each page passes in its ending, pacing and, for L, its own message placement
shared/deepfield.js   round five: passing stars, the shrinking point and the horizon's style as
                      the camera pulls away
shared/dash.css|js    dashboard chrome from round two, mock matchmaking, invite, drawer
shared/app.css|js     round six: Dashboard G's chrome for the rest of the app (top bar, buttons, fields,
                      clocks, tick loader, dialog, menu, toasts, sheet, transcript) and the state bar
shared/room.js        round six: the debate room's mock game (turns, clocks, end requests, theo.v)
shared/room-ui.js     round six: composer, More menu, forfeit dialog and clocks, shared by rooms A–C
shared/match.js|css   round six: the queue's void and search, shared by Matches A–C
shared/journey.js     round seven: links between Match C, Rooms D–F, Result C and Judgment A; the room entry (?enter) and whole-match previews (?flow)
shared/result.js      round six: every outcome kind, its copy, and the rating ticking over
shared/judge.js       round six: the judgment's fields, states and transcript
home-a…l/, dash-a…g/  one folder per concept: index.html, style.css, main.js
match-a|b/, room-a…c/, result-a|b/, judge-a|b/   round six's concepts, the same way
match-c/, room-d…f/, result-c/                    round seven's concepts
auth-a/, reset-a/, join-a/, board-a/, history-a/, notfound-a/, error-a/, sheet-a/   round eight's pages
dash-h/                                           round nine: Dashboard G with every state
```

## Decisions that apply to all six

- **The singularity** is one hand-written fragment shader, not Three.js: a true-black void, a
  warped ivory ring, a halftone field that thins outward, three layers of dust at different
  orbital speeds, and a slow lensing brightness drift. It renders only while on screen, caps its
  pixel count, renders one still frame under reduced motion, and falls back to a CSS eclipse
  without WebGL.
- **Circles belong to the singularity.** Buttons, avatars, panels and inputs are rectilinear.
  The only other circles are the three-dot scales that show the judge's three-level ratings,
  drawn as halftone dots.
- **Type:** IBM Plex Sans for the interface and Plex Mono only for clocks and ratings. Each
  direction has its own serif: Spectral (A, quiet), Gloock (B, dramatic), Newsreader (C, editorial).
- **Colour:** black and ivory throughout. A is monochrome (its dashboard adds a muted teal for
  live and positive states), B is deep navy with an atmospheric blue, C is muted violet used
  only for things you can act on.
- **The judge is shown honestly:** the six criteria and their three levels are the ones in
  `supabase/functions/ai-judge`, which assesses categories, not numeric scores.

## Round two

- **Both homepages keep Sample A's hero** (the horizon rising and contracting, same shader
  settings) and **Sample B's ending** (a pinpoint that opens into the full ring around
  "What do you believe?", with the same easing).
- **Homepage D, Continuous Descent:** one fixed singularity for the whole page. Each proposition
  changes its physics (drawn inward, perfectly still, coming apart, gridded). The example debate is
  twelve turns with reply quotes, a timeline of every turn and a word count, with the ring as the
  point between the clocks. Game modes are drawn as rating orbits and a thread with a tick per
  minute. The judge is a balance whose fulcrum is the ring, followed by a written judgment with
  numbered paragraphs. Glacial palette, Spectral.
- **Homepage E, Star Chart:** after the hero the ring recedes into a sky; each proposition is a
  constellation read along its lines, in a horizontal panorama driven by vertical scroll. In the
  debate, earlier arguments shrink to their first sentence so the exchange builds into a column inside
  the void, with vertical clocks and a bar per turn (width is time, height is words). Modes split into
  public (a leaderboard that moves when you win) and private (a sentence you complete). The judgment
  is a mirrored chart of the six criteria and the reasoning annotated against the transcript. Cobalt
  palette, Cormorant Garamond.
- **Dashboards D–F** share a 17px base, a 3rem minimum control height and a much larger void.
  D keeps Sample B's layout with featured propositions in orbit; E makes propositions a full left
  column; F writes the proposition inside the void and moves everything else to the corners.
- Palettes explored: B's navy (Dashboard D), glacial teal (Homepage D, Dashboard E) and cobalt
  (Homepage E, Dashboard F). Accent colour marks live state and the negative side only.

## Round three

- **Shared by F and G:** the hero is unchanged until the ring goes dark. Then a sentence grows out
  of the void: "Every debate begins with a sentence someone believes." The palette moves from the
  hero's black and ivory to cobalt in the middle, and back for Sample B's ending, which keeps its
  quick zoom. The propositions are line figures in one visual language: a tree of causes (free will),
  a plumb line (morality), a mesh with a hole (consciousness), and an arc of days with an end (death).
- **The example debate** in both is a new 33-turn exchange (RAPID) that plays on its own once in
  view, for about 36 seconds. It uses Sample D's clocks. Turns get shorter as the clocks run down,
  the last one is cut off mid-sentence, and then everything stops. There are no captions.
- **Modes and judge:** the modes use Sample E's split, without hover growth and with less scroll.
  The judge keeps Sample D's balance.
- **Homepage F, Refined Consolidation:** propositions sit in E's horizontal panorama over a low
  cobalt horizon.
  - Debate: each turn is written at the bottom, then spirals into the void as its first sentence.
    More turns fall at once as the pace rises, and the field speeds up.
  - Judge: D's balance with a ledger of all six criteria, then a written judgment with notes
    against the transcript (Sample B's presentation). Cormorant.
- **Homepage G, Experimental Refinement:** the sentence is passed through and the void opens
  around the page. Each figure is drawn and erased inside it.
  - Debate: two lanes typed live, with each reply's quote threaded back to the phrase it answers.
    The camera pulls back as the pace rises, until the whole exchange is too small to read. Then a
    hard cut to the one unfinished sentence.
  - Judge: the full transcript on the left, re-read criterion by criterion with the cited turns
    lit, before the verdict. Spectral.
- **Dashboard G, Refined Orbit:** Dashboard D at a 16.5px base, in the cobalt palette and
  Cormorant.
  - Six propositions drift around the void, one revolution every four minutes. The orbit pauses on
    hover and focus, while you choose a side, while the full list is open, and under reduced
    motion.
  - The void holds a real button; clicking the disc works too. While searching, the timer and
    Cancel search sit together inside it.

## Round four

- **Shared by H and I** (`shared/home-core.*`): F's hero, the transition into the propositions,
  the figures, the modes and Sample B's ending, unchanged. The debate is G's crossfire, which plays
  on its own once in view and speeds up, with D's clocks. The judge is G's re-reading of the
  transcript, without "The judgment, in full".
- **The debate's ending** runs on its own clock, not on scroll. It advances only while the debate
  fills the screen, and pauses if you scroll away. When the last sentence is cut off the clocks
  and the field freeze, then after a beat of silence the camera pulls away, faster and faster,
  until only a tiny singularity is left in open space. No captions. "Watch again" replays it.
- **Homepage H, Refined Consolidation:** the debate recedes into the event horizon as one plane,
  the void shrinks to a point, and stars stream past as the speed builds, then settle.
  - Pacing (resistance): the wheel is a little lighter over the hero and propositions, heavier over
    the modes, and grows heavy as the debate approaches. While the debate plays the wheel moves a
    fifth as far; a short pause near the debate settles the page onto it. Released when it ends.
- **Homepage I, Experimental Refinement:** the debate tilts back into the plane of the void and its
  own words become an accretion disc, turning faster near the hole. Then the pull: the disc narrows
  to a glint, the hole to a point, and a deep field of stars and galaxies opens.
  - Pacing (momentum): the wheel glides, with a different weight per section: heavier and slower
    over the debate, quick over the modes. An elastic edge holds the end of the debate until it
    finishes; pushing hard enough breaks through.
- Both pacing models act on the mouse wheel and trackpad only. Touch, keyboard and the scrollbar
  stay native, and reduced motion turns pacing off.
- **Dashboard G:** "Ranked" and "Quick play" in the void are set in Gloock again, as in Dashboard D.

## Round five

- **Shared by J, K and L** (`shared/home5.*`): H's hero, propositions, modes, judge and closing
  question, unchanged, with F's example debate (autoplay once in view, speeding up turn by turn,
  the clocks, no captions).
- **Why H and I seemed to zoom out twice:** G's debate already pulled the camera back while it
  played, then the ending held a silence and started a second pull. Now the debate stays still,
  and the ending is one curve of camera distance that starts at zero speed in the same frame the
  clocks stop, accelerates, and eases to rest. The debate plane, the horizon's size and halftone,
  its dust, the stars and the final point are all computed from that one distance, so nothing
  restarts, waits or hands over visibly. The singularity shader gained two uniforms for this,
  `scale` and `field`; their defaults leave every earlier page unchanged.
- **Homepage J, Faithful Refinement:** the debate shrinks into the horizon, the void becomes a
  point, and stars stream past until a tiny singularity holds near the centre.
  After round-five feedback, the pull-in of the debate's last seconds and the zoom-out are one
  movement: when the first clock reaches its last ~20 seconds, the dust starts to be drawn in and
  the camera starts to pull back at the same moment, so at zero (where the clocks and text still
  stop) the camera is already moving and keeps accelerating, while the pull-in and the swirl wind
  down over the next second or so. This uses an optional `lead` hook in `home5.js` that only J
  sets. J also sizes its drawing layer from its on-screen width: with a scrollbar, the old sizing
  drew the small point beside the singularity during the hand-over, so it looked like two.
- **The zoom-out launches with the pull-in** (J first, then K and L; `launchZoom` in `shared/vastness.js`): the camera starts when the dust starts drawing in
  (1.8 s before the clock hits zero) and leaps toward its top speed, reaching about three quarters
  of it within a second and 92% at zero, so it is already rushing back when the clocks stop (the
  debate is about a quarter of its size by then). The acceleration falls away as it nears the
  top; it rushes on and settles over the last 1.6 s, ending at a thirty-thousandth of the
  starting scale. (Replaced a steadily exponential speed, then a launch at zero instead of before it.)
  K uses the same launch and settles over its last 2 s. In L the clocks and proposition sit nearest
  the camera, so they have already receded by zero.
- **The debate can't be skipped by accident** (`glide(api, { twoStep: true })`, J, K and L): no single
  wheel or trackpad gesture can carry past the unfinished debate, however long or fast; a fling
  only stretches its edge and springs back. Meeting the edge shows "Scroll again to skip the
  debate" for six seconds, and a second, separate scroll (after a pause, once the hint has been up
  for at least 0.7 s) goes through. Keys, touch, the scrollbar and links are unchanged.
- **Cursor light** (`shared/glow.js`, J first, then K and L; styles in `shared/home5.css`): a faint glow in the singularity's
  current tint (silver in the hero and closing section, cobalt between; `cosmos.drawn.tint`), 300px across and painted with a smooth dithered falloff so it shows no rings, trails the
  mouse with a soft lag, swells slightly with speed, sits between the starfield and the text,
  and fades when the pointer leaves. None on touch or under reduced motion. The singularity
  swallows it: the void stays perfectly black, and the part of the horizon's ring nearest the
  light brightens a little. For this the page reads where the horizon is drawn (`cosmos.drawn`,
  and `mountHome5` now returns `{ cosmos }`).
- **K and L have the same fixes as J** (the joined pull-in and zoom-out, the swirl slowing
  instead of freezing, the drawing layer sized from its on-screen width). The pull-in peaks at
  -0.3, the debate's own strength: beyond about -0.35 the shader's innermost dust layer draws
  square blocks. L's distant arguments turn into lines of light gradually as the camera moves.
- **Homepage K, Cinematic Exploration:** the same movement, longer and much deeper. The debate tilts
  back and the frame rolls slightly; dust clouds pass the lens, then stars, then a far sky with
  galaxies, and the point ends with a faint lens flare.
- **Homepage L, Creative Exploration:** each argument arrives where it does in F and then steps
  back along two walls toward the void. The ending pulls back through that corridor; arguments pass
  on either side and thin into lines of light. No ring.
- **Pacing (glide)**, built on I's momentum: a spring follows the wheel with a weight blended
  across neighbouring sections, so there are no steps at section edges. A fling toward the debate
  settles on it instead of passing it; while it plays, an elastic edge holds it, and a second,
  separate scroll goes through (see above). Scrolling back up is never held. Once the debate has ended, the wheel moves
  freely. Touch, keyboard and the scrollbar stay native; reduced motion turns it off.
- Review aids: `?seek=40&endseek=3` opens the ending three seconds in; `window.__ending()` and
  `window.__glide()` report the ending's clock and the glide's state.

## Round six

The rest of the app, starting with the game loop, in Dashboard G's language. No homepage has
been picked yet, so these build on what J, K and L share with Dashboard G: cobalt on blue-black,
Cormorant Garamond for what people argue, Plex for the interface, Plex Mono only for clocks and
ratings, Gloock for the one dramatic word on a screen. Start a Debate, Choose Topic and the
Custom Game dialog get no prototypes; Dashboard G's drawer, side picker and private panel replace
them. Every screen has a state bar (bottom right, `?state=`) covering the states the app has.

- **Rules kept everywhere:** no green, red or yellow; a result is told by words, position and
  the ring, and cobalt means only live state and the side arguing against. No spinners: loading
  is a row of clock ticks lighting in turn. Every screen has one place where the void appears,
  and it means something there.
- **Match found A, Two Names at the Rim:** the search as on Dashboard G; when found, the names
  travel out to either side of the ring with their sides, and three seconds of ticks fill before
  the room opens. **B, Fall In:** the proposition is drawn into the void, the ring opens past the
  screen, and the room assembles on the far side. Both go to Room A (opened from the state bar,
  they hold at the end with a button instead).
- **Debate room** (all three share the mock game: theo.v answers after 5 to 8 seconds with
  DEBATE's turns; your clock runs in real seconds; abort only before your first argument;
  request end, which theo.v declines after nine seconds; forfeit with a confirmation; the
  2,000-character limit (round nine; it read 1,000 before); Ctrl + Enter sends). You can draft during theo.v's turn, which the app
  does not allow today; only Send waits.
  - **A, The Table:** one column of prose; theo.v's turns indented behind a cobalt rule; a small
    singularity between the clocks, drawn in under 30 seconds and still while you type.
  - **B, Crossfire:** two lanes, each turn lifted to start partway down the last; select a phrase
    of theo.v's latest turn to quote it, and threads join quotes to their sources through the
    gutter. Quoting would need the app to store the quoted phrase with the message.
  - **C, Descent:** the latest argument large above the composer; when the next arrives the
    previous falls into the void and its first sentence joins the orbit (the last eight). The
    transcript is a sheet.
- **Result A, Verdict in the Ring:** one Gloock word in the void; the ring's glow follows the
  result. **B, The Balance Settles:** the beam is masked where the void sits so it disappears into
  the horizon; dots drop in criterion by criterion. Both cover judging (which moves on to a loss
  after five seconds), won, lost, draw, either forfeit, aborted, no contest and a private game.
  `beamSVG` gained an optional `tilt` for forfeits; earlier pages are unchanged.
- **Judgment A, Re-reading** and **B, Ledger and Notes** use every field of ai-judge's output.
  The judge's "Affirm" and "Negate" are replaced by names, as the app's `withUsernames` does.
  States: decided, draw (both players' feedback, as in the app) and no detailed analysis.

## Round seven

The match, refined after the user's review of round six. Kept as chosen: Match A's queue and
meeting, Room A as the foundation, Result A's wait and Result B's weighing, and the judgment
screens unchanged. Letters continue in order (Match C, Rooms D–F, Result C).

- **One journey:** Match C opens the room with `?enter`; the room starts under the black of the
  opened ring, which closes back down onto the room's own void (the mini void in D and F, the
  horizon in E). The rooms end at Result C, which leads to Judgment A. The gallery's "Play the
  whole match" runs it all with `?flow=room-d|room-e|room-f`; in a preview theo.v agrees when you
  request an end, and the lab bar adds "Skip to the result".
- **Match found C, Through the Ring:** Match A until the ticks are nearly full, then Match B's fall
  in the same movement: the proposition is drawn in, the ring inhales and opens past the screen,
  the names ride the rim outward and the top bar fades. About 4.3 seconds from found to room.
- **Debate room D, The Table, Refined:** Room A set like a script: who, turn and time used hang in
  the left margin (inline on narrower screens), the argument holds the axis, the composer shares
  the grid, a sent argument travels up onto the record, a rule on the bench marks the running
  clock, and the composer's border turns ivory under twenty seconds.
- **E, Under the Horizon:** the singularity hangs over the room as a dome; the proposition is
  inside it, the clocks sit on its shoulders, a light gathers on the speaker's side, arguments
  scroll up under the rim, and a low clock lowers the horizon and darkens the edges. Dust is kept
  to the rim so nothing falls across the arguments; the dome stands still while you type.
- **F, The Working Table:** an outline on the left (turns, time each took, the one in view, turns
  with open notes, your pace) and private notes on the right: "To answer" pins (select a phrase in
  theo.v's argument, or Pin to notes on the turn), "Answer in my reply" starts a line of your
  draft and ticks the note off when you send, and a scratchpad. Notes are set in Plex, arguments
  in Cormorant. Alt + N opens them; below 1180px they slide over. Notes would be kept only on the
  player's device in the app; they are never sent or judged.
- **Result C, Read, Then Weighed:** Result A's ring while judging; then the void shrinks and rises
  into the fulcrum (0.15–1.0 s), the beam is drawn out of it, dots drop criterion by criterion, and
  the verdict, rating and judge's line appear when the beam rests (about 3 s). A click on the
  balance, Space, Enter or Escape skips to the end. Opened from the state bar, it starts with the
  void already in place.
- `room.js` gained `turnSeconds()` and records the real time of turns played on the page;
  `createRoom` and `mountRoom` take `agreeToEnd`, `resultUrl` and `menuExtra`. Rooms A–C behave as
  before.

## Round eight

Every other screen, one prototype each, on Dashboard G's chrome and round six's shared pieces
(`app.css` gained fields with show/hide, field and form errors, skeleton lines, empty states and a
plain page shell). Each new screen starts at letter A. Every page has the state bar.

- **Sign in A, In Front of the Horizon:** the dialog over the dimmed homepage hero. Sign in and
  Create account are one dialog with a switch; Forgot password, "Check your email" (with the spam
  hint) and the sign-up confirmation replace its contents. In the lab the dialog is non-modal so
  the lab bars stay usable; the app's would be modal. Try the password "wrong" for the error.
- **Password reset A, A Narrow Column:** choose and confirm a new password, passwords that differ,
  an expired or used link (which leads to Forgot password), and the same page signed in as
  Change password. The small singularity above brightens when it's done.
- **Invite A, An Open Seat:** Match A's meeting with your seat open. States: checking, open
  invite, signed out, your own invite (with the link to copy), can't be used, and joining, which
  opens Room D through Match C's entry.
- **Leaderboard A, The Ruled List:** top 50 in a ruled table; your row has the cobalt rule, and
  the void beside your rank in the head jumps to it. Also: below the top 50 (your row after a
  gap), not qualified yet (1 of 3 ranked debates), loading and failed.
- **History A, The Record:** grouped by month; proposition, sides, result word, rating change
  (cobalt only when gained; a dash for older debates that didn't record one) and the judgment.
  Show 20 more, loading more, more failed, all loaded, empty, loading and failed. The head holds
  a thin line of your rating over the last 20 rated debates.
- **Not found A, Nothing Here** and **Error A, Something Broke:** one frame. Not found: the whole
  singularity and one sentence (signed in, signed out, and a debate you can't open). Error: the
  singularity coming apart; Reload gathers it back. In a debate it says the debate and clock are
  still running; bug-report details are folded underneath.
- **Components A, The Sheet:** each shared piece with its one rule and its states: colour, type,
  top bar and account menu, buttons, fields, choices, clocks, the judge's levels, dialogs, the
  drawer, toasts, loading and empty, the allowance and upgrade prompt. The menu, password reveal,
  counter, segmented controls, dialog, drawer and toasts work. Meant as the reference for
  integration.

## Round nine

The states the earlier rounds left out, found by checking every screen against the app's code.

- **Dashboard H, Every State:** Dashboard G with nothing removed. Its state bar holds: free plan,
  all five used (the void offers unlimited debates and the upgrade dialog opens; private debates
  stay open), premium (the allowance becomes "Unlimited ranked debates" and the upgrade link
  goes), back from checkout, payment still confirming (with Check again), checkout didn't open,
  subscription page didn't open, first visit (1200, no recent debates yet), invite waiting (code,
  Copy link, Cancel invite), invite failed, loading and didn't load. The account menu now works:
  Change password, Manage subscription or Get unlimited debates, and Sign out. The private panel
  gains the side picker the app already has (For, Against, Either). Checkout and the subscription
  page are Stripe's own pages, so only the way out and back is designed.
- **Debate rooms A–F** gain three states: loading, didn't load (the clock keeps running), and an
  action that failed (shown as a toast).
- **Judgments A and B** gain three: still judging (resolves on its own), no judgment (aborted or
  no contest) and didn't load.
- **One meaning for cobalt:** cobalt is the side arguing against, wherever sides appear (clocks,
  arguments, the beam, the judge's levels, the names at the rim). Before, it also meant "live",
  but only the against clock ever turned cobalt, so the right side went grey to blue while the left
  stayed grey to white. Now each clock wears its side's colour all debate, dimmed while it waits
  and at full strength while it runs, on both sides. Changed in the shared clocks (every room and
  the sheet), Homepages J–L's shared stylesheet, Rooms D–F, Match C, Result C, History A and
  Leaderboard A. Inside a match, the "your turn" status, the composer's focus, Match C's
  countdown and Room F's notes are now ivory; rating gains everywhere are ivory with a plus sign;
  your leaderboard row has an ivory rule. Screens with no sides (dashboards, links, focus rings)
  keep cobalt as the interface accent.
- **2,000 characters:** every room, the shared room code and the component sheet now use the
  database's limit; they said 1,000 before.

Still open: the homepage's "Ads between debates" claim (the app shows no ads), and the Supabase
emails (confirm sign-up, reset password), which use Supabase's default templates.

## Notes for the next pass

- Scroll lengths on Homepages B and D–I were tuned on a 1440 × 900 screen. Phones were checked at
  390 × 844 in headless Chrome only.
- Homepage E builds its constellations for phone or desktop on load; resizing across 860px needs a reload.
- Fonts load from Google Fonts; a production build would self-host the chosen families.
- Wheel pacing on H and I could not be tested in headless Chrome; it needs a real mouse and trackpad.
- Not yet checked on real phones or on low-end GPUs; screenshots came from headless Chrome.
