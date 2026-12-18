# Stage 13 Part D: the start screen

> Stage 13b: the teen side described below was replaced by the "build your garden" mini-game (`src/pages/start/Game.tsx`, tested by `tests/e2e/stage13b-game.mjs`). The parent cards are unchanged.


Branch `s13-start`. Files: `src/pages/Start.tsx`, `src/pages/start.css`, `src/pages/Owner.tsx` (start-card counts),
`tests/e2e/stage12-start.mjs` (rebuilt), `tests/e2e/README.md` (row updated).

## What I built
1. **"For parents" / "For teens" switch** at the top: a real tabs pattern (`role=tablist`, two `tab`s, one `tabpanel`
   each, roving tabindex, ←/→/↑/↓/Home/End), default "For parents". The choice is kept for the visit in
   `sessionStorage` (`start-side`), every read and write wrapped in try/catch (works with storage blocked). Switching is
   announced politely ("Showing the cards for teens. Card 1 of 4."). Each side keeps its own place and progress.
2. **Parent cards** (all interactive except the facts card):
   - **How it works:** a note "Alex ticked off 'Mow the lawn'", a jar at 90 credits and an empty bed. One button walks
     the four steps: *Approve "Mow the lawn"* → credits fly to the jar (100, full, milestone) → *Approve the $100
     milestone* → a seed flies to the bed, a seedling grows ("$100 · practice"), the jar starts again. The four steps
     are an ordered list with the current step marked (`aria-current="step"`); "See it again" restarts.
   - **Three ways to invest:** Steady plan / Milestones / Invest now buttons (`aria-pressed`). Each plays a short
     mini garden using the real garden art (`src/garden/art.ts`: watering can, bed, jar, pot, gum tree):
     steady plan = a can adds $25 a week to a bucket until $100, then it is invested automatically and a plant grows;
     milestone = the jar fills 0 → 35 → 70 → 100 credits, you approve, $100 is invested and the jar starts again;
     invest now = one pot carried to the bed once. One plain sentence per way (same wording as Part C).
   - **You stay in control:** three facts (you approve every task and every dollar; a PIN locks the parent side on
     your phone; practice money only, no bank details, no real trades), "What we collect about your teen" (Nickname,
     Age band, Avatar, Username) and "What we never collect" (Teen email, Phone, Birth date, Photos, Location) as two
     labelled lists, over a small sample teen profile picture.
   - **Watch it grow:** the existing 0–24 month slider, with an "Example" tag on the picture, "An example, not a
     promise. … Dollar values can go down as well as up." and the general-information note.
3. **Teen cards:** Earn (tick a task, unchanged), Learn (one quiz question, unchanged), **Your garden** (four plants
   from the real art: gum tree, wattle, bottlebrush, saltbush; tap one to see its kind of fund in plain words, e.g.
   "Wattle: Australian shares. Small pieces of lots of Australian companies."; the name also shows on the picture;
   general-information note; "Your parent chooses the funds."), Grow (slider, unchanged).
4. **Sticky buttons:** I'm a parent / I'm a teen / Try the demo family are a bar along the bottom on phones held
   upright (as before) **and now in landscape too** (one row). At 320×568, 390×844, 430×932, 844×390 the first card's
   main button is on screen without scrolling, and the bar stays whole while scrolling. No trust slogans.
5. **Fast:** no new dependencies. The teen deck is only built when "For teens" is chosen. The Three ways animation
   runs only while its card is on screen (it waits at beat 0 otherwise); looping animations on cards that are not on
   screen are paused. Start chunk: 27 KB raw / 9.6 KB gzip (was 15.5 KB raw). Reduced motion: no flying coins or
   seeds, the Three ways pictures show their finished state, plants don't sway. Works offline; needs nothing from
   the server (slow-server test: cards show in well under 2.5 s with every server call held 3 s).
6. Next / Back / dots / swipe / keyboard work as before on both decks (each deck has its own carousel).

## Decisions I made on my own, and why
- **Kept the h1 "Earn. Learn. Invest. Grow."** for both sides: it is the app's one-line story and existing tests and
  tours rely on a single h1. At very short phones (≤ 620 px tall) the slogan and subtitle are read out but not shown,
  so the first card's button fits above the button bar.
- **Kept the month slider (0–24 months)** for "Watch it grow" — the brief says "the existing year slider"; the
  existing one is in months, which shows the plants growing in steps. Labelled "Example" and "not a promise".
- **The control card counts as done when shown** (it's facts to read), so its dot ticks and Next is emphasised like
  the other cards. It has no button to play; I chose plain facts over a gimmick, as the brief asks for plain facts.
- **"A PIN locks the parent side on your phone."** is stated as a fact because Part F builds it. If Part F ships with
  the PIN switched off (secret not readable), the lead should change this one line in `ControlCard` (e.g. "Two-step
  sign-in protects the parent side.") until the PIN is on.
- **Plants → kinds of fund** use the v6 `FCAT` mapping (gum tree = Global shares, wattle = Australian shares,
  bottlebrush = Property, saltbush = Bonds), the same names the real garden's description uses. Wording is general
  information only; no fund is named, so no ETF note is needed, but the general-information line is shown anyway.
- **How it works step lines are short** ("Milestones invest practice money.") so each fits on one line at 320 px and
  the button stays on screen; the full rule is in the button labels and the done line.
- **Funnel counts:** `start_card` steps are now the card keys (`how`, `ways`, `control`, `watch`, `earn`, `learn`,
  `garden`, `grow`) — all match the server's `^[a-z_-]{0,24}$`, so no server change. `start_cards_done` is sent once per
  visit, after the last card of either side. Owner → Onboarding lists the eight cards (and the old 0.8 "Invest" card
  only while it has counts).
- **Landscape header:** the name, slogan and switch share one row so a whole card fits above the button bar.
- **Default side stays "For parents"** even when the phone last had a teen signed in (brief says default For parents);
  the "I'm a teen" button still goes to the teen log-in in that case, as before.

## Bugs found and fixed (each with the test that covers it)
- Hills on short phones stopped short of both edges (the picture kept its shape and left gaps). Hills now stretch to
  the picture; garden pictures draw their lawn past the edges. Covered visually; `card words stay inside` checks.
- The first card's main button was under the button bar at 320×568 and in landscape → shorter step lines, smaller
  picture on very short phones, one-row header in landscape. Test: "`<size>`: "Approve “Mow the lawn”" is on screen
  without scrolling".
- Landscape: the buttons scrolled away (only portrait was sticky). Test: "the buttons stay on screen while scrolling"
  at 844×390 and 568×320.
- Swaying plants moved their own tap targets (hard to tap; Playwright saw them as "not stable"). The sway is now on
  the picture inside a still button. Test: Garden taps at every size.
- Switching ways mid-animation could ask for a beat the new way doesn't have (blank caption). The beat now resets
  with the way. Test: "tapping the shown way again plays it again", Milestones "starts at 0 of 100 credits".
- After the milestone was invested the jar still looked full with "Invested" (confusing next to an empty milestone
  jar in Three ways). It now empties ("0 credits"). Test: "the jar starts again for the next level".
- Landscape note was cut off with "…" → it wraps. Test: card words stay inside their cards (all sizes).

## Improvements from extra loops
- Loop 1 (parent and teen walk-through at all sizes): the How button keeps focus as its label changes (one button,
  `aria-disabled` while things fly, so no double taps and no lost focus); "See it again"; Next emphasised after each
  card; control card ticks its dot.
- Loop 2: the tapped plant's name and kind of fund show at the top of the garden picture, so the answer is visible
  on small phones without scrolling (test at every phone size); landscape demo button kept to one line.
- Loop 3: the milestone jar empties after investing in both cards (consistent story); Three ways says which ways are
  left ("Try it: tap Milestones and Invest now.") and ticks the ones seen.

## Tests
- `tests/e2e/stage12-start.mjs` (rebuilt and extended): **253/253 PASS** (was 108) — both decks played end to end,
  switch (tabs, keys, sessionStorage, blocked storage, reload, new tab), lazy deck and lazy animation, funnel counts,
  axe ×4 (fresh, parents played, teens played, reduced motion), keyboard, reduced motion, 8 sizes (320×568, 390×844,
  430×932, 844×390, 568×320, 768×1024, 1024×1366, 1280×800), offline, slow server, no page errors.
- `tests/e2e/stage12-signup.mjs`: **82/82 PASS**.
- `tests/e2e/demo-ui.mjs` (private demo copy): **9/9 PASS** (Start → Try the demo family → typed code works).
- `npm run test:unit`: 9/9. `npx tsc -b`: clean. `npx oxlint src tests`: no new warnings.
- `tests/e2e/stage1-ui.mjs` not run (needs a fresh real test parent); its start-screen check ("Card 1 of 4" group and
  the teen button) still holds — "Card 1 of 4: How it works" — and is covered by the start test.

## Screenshots
`/tmp/claude-0/-home-user-teen-investing-app/2a37763a-9897-5fa5-86e4-91b8a9aa8ae4/scratchpad/shots13/part-d/`
- `cards/` — every card, both sides, at 390×844, 320×568 and 844×390 (24 images, `parents-1-how-390x844.png` …).
- `played/` — How it works (jar full, invested), Three ways (steady week 3 and invested, milestone full and invested,
  invest now), Watch it grow at 24 months, Earn done, Learn "Not quite", Your garden (Wattle), Grow at 24 months.
- `start-at-load-320x568.png`, `start-at-load-844x390.png`, `start-reduced-motion-390x844.png`.

## Server needs
None. The new `start_card` step names fit the existing `track_onboarding` check.

## Not done / blocked
- Nothing blocked. Tablets and desktops (≥ 700 px wide and tall) keep the buttons below the cards (not sticky), as
  before; on 1280×800 the visitor scrolls a little to reach them.
