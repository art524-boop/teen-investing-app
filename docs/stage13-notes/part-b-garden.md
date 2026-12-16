# Stage 13 Part B: smoother, more rewarding garden animals (teen garden)

Branch `s13-garden`. Part B plus Part A item 5 (the teen's side of a filled order). Preview only.
No database or Edge Function changes.

## What I built (by item number)

1. **Smoother movement.** New idle loops for the rosella (hop with squash and a head turn), the bee
   (an orbit with eased turns, so it always faces where it's flying) and the echidna (a shuffle).
   Each visitor has its own idle too: wren tail flick, lorikeet head tilt, koala blink, glider look
   round, platypus paddle, frogmouth blink, wombat and wallaby small shifts. The galah and bee that
   cross the scene now follow eased paths and turn smoothly. Everything animates transform and opacity
   only. The garden pauses while the app is hidden (the full-jar glow, which sits outside the garden,
   now pauses too). Reduced motion shows still animals.
2. **Animals react to real progress, once per event** (`src/garden/reactions.ts`, read from the live
   family and investing data). Played events are remembered per teen on each phone
   (`garden-reacted:<teenId>` in localStorage, wrapped in try/catch with an in-memory fallback). The
   first open on a phone is quiet: what's already there is marked as seen, not replayed.
   - Task approved (and shout-outs with credits) → a finch flies in carrying a seed and drops it in
     the jar: "“Water the plants” approved — a finch brought a seed to your jar".
   - Lesson passed → an owl lands on the fence near the middle of the view, blinks and turns its head:
     "Lesson passed: Banks, cards and staying safe — an owl came to see".
   - Milestone level approved → a kookaburra lands and laughs ("ha" bubbles), every plant gives a
     small cheer (visual only), and the level's visitor flies in: "Level 4 approved — the kookaburra
     is laughing. A koala came to stay!" The bird lands clear of the "ready to plant" tag.
   - Money planted (a filled order of any kind: milestone, steady plan, invest now) → the garden pans
     to the plant, which sprouts if it's new (or gives a small cheer if it already grew there). Three
     bees visit it, or two butterflies on a sunny day. Line: "Alex planted $50.00 in Australian 200"
     (parent's display name, fund friendly names). The line stays inside the screen and wraps onto two
     lines when it's long (checked at 390×844, 320×568 and 844×390).
   - Part A item 5: the teen's reward card for a filled order says "Alex planted $50.00 in Australian
     200. It's growing in your garden." A waiting order says "Ready to plant when the market opens
     Thu 10:00 am · in 6h 18m" (banner) and "ready to plant Thu 10:00 am" (tray tag). Selling and
     cancelling are never celebrated.
3. **Earned, never bought.** Eight Australian native visitors, one per level (`src/garden/visitors.ts`):
   superb fairy-wren (L1), rainbow lorikeet (L2), wombat (L3), koala (L4), sugar glider (L5),
   platypus (L6, by the pond if there is one), tawny frogmouth (L7), wallaby (L8). Me → My garden →
   **Garden visitors** (`/teen/me/visitors`): "In your garden (n of 8)" with "Arrived at Level 2 —
   earned with 120 credits" and the date, plus "Still to come" as dark silhouettes: "Arrives at
   Level 4". The Me row reads "5 of 8 arrived" ("…" while loading).
4. **Tap an animal → a money fact.** 30 short, friendly facts with no advice and no products. Each
   teen cycles through all 30 in a shuffled order before any repeat, and a new round never starts
   with the fact just shown (`garden-facts:<teenId>`). The sheet says "The koala says: …" to screen
   readers (aria-live), plus "General information, not advice."
5. **Sounds** only when Garden sounds is on, and never before a real tap or key press on the page.
   The sounds are short chirp, hoot, laugh and buzz tones made in the browser (no sound files).
6. **Never block taps.** Effects sit in `.gl-fx` (pointer-events: none). Visitors are ordinary
   garden buttons with tap pads that never overlap anything else; when the favourite spots are
   full, they look for any free bit of fence, then any free bit of lawn.

## Decisions I made on my own, and why

- **Visitor list:** I left out kookaburra and echidna because they are already topic creatures.
  Wallaby is the last one. Upcoming visitors are unnamed silhouettes ("A surprise visitor" after the next one), so arriving feels like a surprise.
- **Shout-outs with credits** also bring the finch: they put credits in the jar just like a task.
- **Several tasks or lessons at once make one visit** ("3 tasks approved — …"), not a queue of
  identical birds.
- **Only the last 3 days** of events can react, so a phone that has been away for weeks isn't
  flooded.
- **Reward card first, garden second.** The garden waits while a reward card is open, then plays
  the reaction, so the two never compete.
- **Facts replace the creature sheet's topic tip,** and its lesson button is gone: tapping an animal
  is now always a money fact.
- **Sounds wait for a tap on this page.** `navigator.userActivation` isn't used: headless Chrome
  reports it as active with no tap, so in some browsers it can't be trusted.
- **Outside market hours the test plays the fill.** It answers the app's next investing and garden
  loads with the order filled. No server change is needed, and the real order is cancelled afterwards.
- **The size budget now counts the art and visitors** (60 KB gzip, now 54.0 KB). Before, `art`
  wasn't counted.
- **Me layout:** to keep Me on one 390×844 screen with the new row, the app version moved under the
  Help card, group headings are 4 px tighter, and the header line while a level waits is shorter
  ("Level 6 · waiting for approval") and never wraps.
- `tests/e2e/stage10-ui.mjs`: the waiting-order regex now also accepts "market opens". This was a
  deliberate wording change.

## Bugs found and fixed (each with test)

- Visitors had no free spot in a busy garden (koala and lorikeet missing at Level 4). They now fall back to any free fence or lawn spot. Test: stage13-garden "the koala stays in the garden".
- A plant reaction could wait forever for its plant: the wait blocked the queue that brings the plant. Waits now give way to the queue. Test: stage13-garden "money planted … bees visit".
- A sound could play before any tap (userActivation true in headless). Fixed to use real taps only. Test: "sounds on, but nothing plays before the first tap".
- The Me row showed "0 of 8 arrived" while loading. It now shows "…". Test: row equals the level.
- The planted line was clipped on both sides (fixed 240 px, nowrap). It now fits the screen and wraps. Test: "the planted line fits the screen" at 3 sizes.
- The "ha ha" overlapped the "ready to plant" tag. The bird now lands clear of the tag's screen position. Test: "the laugh keeps clear of the tag".
- The full-jar glow kept running while the app was hidden. It now pauses. Test: stage11-perf "hidden app: garden paused".
- Me overflowed 390×844 after the new row (876 px) and with a waiting level (849 px). Test: stage13-garden and stage12b fit checks.

## Improvements from extra loops

- Finch played after the seed shower and was tiny → it now comes first and is 1.9× bigger. The owl now replaces the old "Lesson passed" flash.
- "ha" bubbles spread out, so they don't stack. The wren no longer sits behind the gum tree (fence spots reordered).
- Art fixes: clipped frogmouth, koala, glider, wombat and wren drawings enlarged; eyelids no longer cover the eyes.
- The Garden visitors page uses the same loading screen as the other Me pages (TeenLoading).

## Tests (suite: result)

- Unit (`npm run -s test:unit`): 20/20 (new `tests/unit/visitors.test.mjs`).
- `npx tsc -b`: clean. `npx oxlint src tests`: 0 errors (no new warnings in my files).
- `npm run build`: OK.
- `tests/e2e/stage13-garden.mjs` (new): 68/68 on the integrated build (stage-13 merged at ecc4cbd).
- `tests/e2e/stage11-perf.mjs` (extended: finch, owl, bees, level/kookaburra): 12/12, all 55.8–60 fps
  at 4× CPU. The hidden-app pause check failed once (full-jar glow), was fixed, and passed on the rerun.
- `tests/e2e/stage11-taps.mjs` (plan now includes approved tasks): stopped early at the lead's request
  (shared database). Partial: 8 PASS, 1 FAIL. At 320×568 the "Fairy lights" item was covered by an SVG
  ellipse (other art). 390×844 passed. 430×932 and 844×390 were not reached.
- `stage11-home.mjs`, `stage12b.mjs`: not run by me (handed to the lead's sequential full run).

## Screenshots (paths)

Folder: `/tmp/claude-0/-home-user-teen-investing-app/2a37763a-9897-5fa5-86e4-91b8a9aa8ae4/scratchpad/shots13/part-b/`
- reaction-task-finch.png, reaction-lesson-owl.png, reaction-level-kookaburra.png
- reaction-planted-bees.png, reaction-planted-bees-320×568.png, reaction-planted-bees-844×390.png
- reaction-task-reduced-motion.png, visitors-list.png, animal-fact.png

## Server needs

None. Everything is built from what `family_snapshot`, `invest_snapshot` and `garden_state` already
return.

## Not done / blocked

- **Open: stage11-taps at 320×568.** "Fairy lights" was covered by an SVG ellipse at its centre. Likely
  cause: a visitor's drawing (or a plant) that is larger than its tap pad, after a visitor moved to a
  fallback spot near the lights in the small, crowded garden. Next step: give the visitor's art
  `pointer-events: none` like the other drawings, or count the visitor's whole art box in `take()`.
  Then re-run taps.

- Market hours: the real fill path (an order filling during 10:00–16:00) wasn't run tonight. The test
  takes it automatically when the market is open.
- iPhone Safari frame rate can't be measured from here.
- For real (non-demo) families, Me also shows a Notifications row from stage-13. Me fit at 390×844
  was checked on demo copies only.
