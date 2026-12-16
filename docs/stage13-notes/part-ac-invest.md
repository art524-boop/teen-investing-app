# Stage 13 Parts A and C: ordering feels like planting, three ways to invest (plus G1 on Invest and Money)

Branch `s13-invest` (merged with `stage-13` at 2c02192 before the last runs). Part A item 5 (the teen's garden
sprout and "Alex planted $100 in Global Shares") is in `s13-garden`, not here.

New files: `src/lib/fundInside.ts`, `src/lib/sources.ts`, `src/components/plant13.tsx`, `src/components/plant13.css`,
`src/components/SourceSplit.tsx`, `src/components/ShowMe.tsx`, `tests/unit/stage13.test.mjs`,
`tests/e2e/stage13-order.mjs`, `tests/e2e/stage13-three-ways.mjs`.
Changed: `src/pages/p/Invest.tsx`, `src/pages/t/Money.tsx`, `src/pages/t/Learn.tsx` (tip position only),
`src/components/FirstTip.tsx` + `firsttip.css`, `src/garden/useGardenModel.ts`, `src/garden/model.ts`,
`src/garden/LiveGarden.tsx` (one line), `src/tour/tours.ts`, `src/tour/Tour.tsx`, `src/pages/p/Home.tsx`,
`src/pages/Owner.tsx`, `tests/e2e/stage12-tours.mjs`, `tests/e2e/stage12-help.mjs`.

## What I built

### Part A: ordering feels like planting
1. **Fund plants.** The fund list, the fund page, the Invest overview rows and the review all show the fund's garden
   plant (`FundPlant`, from `src/garden/art.ts`) instead of colour dots. The fund page says "Grows as a gum tree in
   the garden".
   **What's inside** (fund page, before Key facts): "About 1,500 companies", where in the world, 50 squares (2% each)
   by kind with a key, the three biggest parts described (never named), what is left out (ethical funds), and "This
   is a made-up fund … General information only, not advice". The data is a client table keyed by ETF code
   (`src/lib/fundInside.ts`, all 31 seeded codes, a unit test checks each adds to 100%).
2. **Seed preview.** The amount step shows a seed that grows as the amount is typed, by fixed steps:
   under $50 "Needs at least $50", $50–99 "A small seed", $100–499 "A seedling", $500 and up "A sprout". The $50
   minimum and the wallet check still apply.
3. **One review card:** plant, fund, code and type, amount, "about 2.60 units at $23.11 each", "From Jamie's
   practice wallet, $890.00 free now · $830.00 after", and **When** in plain words: "Buys now", or "Buys when the
   market opens today / tomorrow / Monday 10am" with the countdown, "You can cancel it until then" and "The made-up
   price may be different at the open".
4. **Planting.** After Confirm, a 1.4 s planting scene (transform and opacity only) with a "Skip the planting
   animation" button. Under reduced motion it is a still picture. Market open: title "Planted", "$100.00 planted in
   World Shares", the price paid. Market closed: title "Ready to plant", the seed resting in the soil with a small
   clock, "It'll be planted when the market opens Monday 10am." Confirm can't place two orders on a double tap.
6. **Calm endings.** Cancel: "Order cancelled. $60.00 is back in the wallet." Failed orders stay on the review with
   "Nothing was bought. The wallet has $10.00 free. Add $50.00…" (plus Add practice money), "Nothing was bought: the
   app couldn't reach the server…" or "Nothing was bought and no practice money moved." No confetti anywhere here.

### Part C: the three ways to invest
2. Choose a fund, Steady plan and Milestones each start with one plain sentence and a "How this works" link that
   opens 3 short steps and Words to know.
3. **Parent tour** (now 7 steps): Milestones begins with "Tap Show me to watch a level fill up. Nothing is saved."
   The investment step has a new amount beat ("Type an amount. The seed shows what you would plant.") and "Review
   it, then confirm. Nothing is bought until you confirm." New step "See the steady plan" with "Show me how it builds
   up" (dates and a running total, saves nothing) and where to turn it on. The Home checklist and Owner funnel use
   the steps by key.
4. **Teen tour** (now 8 steps): "Where your money comes from" on Money, pointing at the split.
5. **Teen money by source:** Money has "Where your money came from" with "Earned by you (milestones)", "Steady plan"
   and "Extras from Alex", each with the value now and the money put in, adding up to the total. Each plant's "How
   it was fed" shows the same split for that plant, and each deposit row is labelled by source.
6. **First-run tips cover nothing.** The Invest tip (which covered the Milestones row) and the Money, Orders and
   Learn tips now sit in the page near the top. A floating tip, if used again, checks every button and row
   (including the row holding its target) once its real size is known, and falls back to the page if no spot is clear.

### Part G1 on Invest and Money
Grey placeholders in the real layout (no "Loading…", no "$0.00", "Off", "No orders yet" or "Add your teen first" for
a moment) on Invest, Choose a fund, the fund page (and its chart), Holdings, Orders, Steady plan, Milestones and teen Money.
If the investing data can't load, these screens say "Couldn't load this screen … Nothing has changed" with Try again,
instead of an empty state. Teen Money's placeholders take the numbers' own lines and heights: layout shift is now
0.000–0.003 (was 0.29 in the lead's run, 0.14 in mine).

## Decisions I made on my own, and why
- **No public holidays** in "when it buys": CLAUDE.md rule 6 says weekends only, and the server's market clock is
  shared. Words come from the server's `next_open`, so they will follow once holidays exist there.
- **The seed preview stops at a sprout.** In the garden, plants grow with time held, not with the amount. A tree for
  a big amount would teach the wrong thing (and nudge bigger orders). The hint says so.
- **What's inside is a made-up client table** (no real company names), like the made-up prices. It carries the
  general-information note.
- **The split by source shows today's value, plus the money put in**, worked out from the teen's filled order lines
  (units × price). A rounding cent goes to the largest part so the three add up to the total exactly.
- **All first-run tips sit in the page.** No floating spot is clear on every size above a sticky Invest button. In-page
  is predictable and causes no layout shift. The Money tip has one text for both cases ("Every dollar invested for
  you is here, and where it came from.") so it can show from the first paint.
- **Steady plan "wallet too short" doesn't apply:** the steady plan adds new practice money on the due day and never
  uses the wallet. Step 1 of "How this works" says so.
- **There is no selling in the app** (no sell function), so Part A6 covers cancelled and failed orders only.
- **Milestone amounts** are capped at $100,000,000 by the server. I treat that as "no upper limit" for practice.
- **"Show me" never calls the server.** The tours wait for it or for a real save, whichever comes first.

## Bugs found and fixed (with test)
| Bug | Fix | Test |
|---|---|---|
| Invest tip covered the Milestones row | tip in the page at the top | stage12-help "Invest tip covers no button or row" |
| Orders tip covered a waiting order's Cancel button; Learn tip covered the next topic | in the page; floating tips re-check once measured, and count the target's own row | stage12-help, all 6 sizes |
| Escape didn't always hide an in-page tip (listener attached after paint) | listener attached before paint | stage12-help "Escape dismisses the tip" |
| Inline tip overlapped the ⓘ button's 44 px area on Orders | 10 px top margin | stage12-help Orders at 6 sizes |
| Fund chart pushed the range buttons down 14 px when prices arrived | placeholder with the chart's margins | stage13-order "range chips stay put" |
| Teen Money showed "Extras from your parent" then the name | split waits for the family too | stage13-order "never 'your parent' for a moment" |
| Orders showed "No orders yet" while loading; Steady/Milestones/fund showed "Loading…" | grey card placeholders | stage13-order "grey cards while it loads" |
| A server timeout showed "Add your teen first" / "No steady plan for this teen" | "Couldn't load this screen" + Try again | stage13-order load-problem checks (6 screens) |
| Holdings showed "$0.00" and an empty list, then jumped (0.29 at 320×568) | placeholders in the rows' places, Try again on error | stage13-order "Holdings at 320×568: layout shift" + G1 list |
| Teen Money layout shift 0.14–0.29 on load | placeholders in the numbers' own places; tip at the top | stage13-order "teen Money: layout shift … (under 0.05)" |
| Steady "Show me" started at $0 though $50 was saved | starts from the saved amount | stage13-order Show me |
| Waffle could show 52 squares; source swatches looked like switch knobs (`.sw` clash); dots clashed with badges | largest remainder; `.srcsw`, `.smd` | unit test, screenshots |

## Improvements from extra loops
- Loop 1 (6 sizes, slow network, offline, reduced motion, landscape): a review card at 320 and 844×390, the
  seed preview inside the screen, 44 px controls, offline and slow-network order flow (all in stage13-order).
- Loop 2 (server timeouts from the shared database): misleading empty states replaced with "Couldn't load" + Try again.
- Loop 3 (the lead's layout-shift finding): teen Money placeholders matched line by line; Orders, Learn and Money
  tips moved into the page.

## Tests (suite: result)
Final run on the merged build, one suite at a time, against `vite preview` on port 4183:
- unit (all, incl. stage13): 20/20 pass. `tsc -b` clean, `oxlint` no new warnings, `npm run build` OK.
- stage13-order: 91/91 (after the Holdings and Money layout-shift checks were added).
- stage13-three-ways: 52/52 before the merge. After the merge, the run stopped at 35 checks (all passing) when
  `approve_milestone` hit a server statement timeout (HTTP 500, code 57014). Several suites were using the
  shared database at once. The rerun was stopped at the lead's request, with 23 checks passing so far.
- stage12-tours: 61/61 (ALL PASSED, 7 parent / 8 teen steps). One earlier run failed while saving a task under the
  same database load.
- stage12-help: 100/100 (tips at 6 sizes, no tip covers a button or row).
- stage12-buy-wait: 17/17 before the merge. After the merge, 16/16 checks passed, then the script crashed in its own
  teardown (`route.fetch: Request context disposed`, at stage12-buy-wait.mjs:35). That is a race in the test, not a
  check failing.
- stage10-demo: 118/118 before the merge, 116/118 after. The two failures are Home "Growth since start" and "This
  week". They are on the parent Home screen, read 1.2 s after navigation while the data is still loading. They are
  not in this part's files.
- demo-ui: 9/9.
- Lead's stage13-screens (SIZES=320x568,390x844,430x932): 23/24. Holdings and teen Money are now under 0.1. The
  failure is /parent/activity at 320×568 (0.11), which is outside this part.

## Screenshots (paths)
Folder: `/tmp/claude-0/-home-user-teen-investing-app/2a37763a-9897-5fa5-86e4-91b8a9aa8ae4/scratchpad/shots13/part-ac/`
(2× scale unless noted)
- Fund picker: `a1-fund-picker.png`. What's inside: `a1-fund-whats-inside.png`.
- Amount with seed preview: `a2-amount-seed-preview.png`. Review: `a3-review.png`, weekend `review-weekend.png`.
- Planting animation: `a4-planting-animation.png`, `a4-planting-mid.png`, `a4-planted.png`. Ready to plant: `a4-ready-to-plant.png`.
- Failed (offline): `a6-failed-offline.png`. Milestone approval, wallet short: `milestone-wallet-short.png`.
- How this works: `c2-how-invest-now.png`, `c2-how-steady.png`, `c2-how-milestones.png`.
- Show me: `c3-showme-steady.png`, `c3-showme-milestones.png`.
- Tour steps: `tour-milestone-showme.png`, `tour-order-amount.png`, `tour-steady-showme.png`, `tour-teen-money.png`.
- Teen Money split: `c5-teen-money-split.png`. A plant's How it was fed: `c5-plant-how-it-was-fed.png`.
- Sizes: `size-review-320x568.png`, `size-review-844x390.png`, `loop1/` (320, 844×390, 1280 at 1×).
- Tips: `help/tip-invest-320.png`, `help/tip-learn-320.png`, `help/tip-money-390.png`, `help/tip-orders-390.png`.

## Server needs
Nothing here needs a server change to work. These would make it better:
1. **Skip one steady deposit.** No function exists. Sketch:
   ```sql
   create function public.skip_steady_deposit(p_teen uuid) returns jsonb language plpgsql security definer as $$
   declare p plans%rowtype;
   begin
     perform private.require_parent();
     select * into p from public.plans where teen_id = p_teen and kind = 'steady'
       and family_id = private.jwt_family_id() for update;
     if not found or not p.active then raise exception 'No active steady plan.'; end if;
     update public.plans set next_due = next_due + case p.frequency when 'weekly' then interval '7 days'
       when 'fortnightly' then interval '14 days' else interval '1 month' end where id = p.id;
     insert into public.audit_log (family_id, actor, action, amount, details) values (p.family_id, auth.uid(),
       'steady_skip', p.amount, jsonb_build_object('teen', p_teen, 'skipped', p.next_due));
     return jsonb_build_object('next_due', (select next_due from public.plans where id = p.id));
   end $$;  -- sketch: check column names against the plans table before use
   ```
2. **Clear a steady plan** (delete or reset to "never set up"): no function exists; pausing is the only way out.
3. **Money saved in a paused steady plan** (`wallets.steady_cash`) stays put until the plan is turned on again.
   Consider moving it to the free wallet on pause (with an audit row), or say so on the paused screen.
4. **Public holidays:** a `market_holidays(date)` table read by the market clock and `private.steady_tick`.
5. The milestone cap (`<= 100,000,000`) could be lifted if "no upper limit" is meant literally.
6. `invest_snapshot` sometimes hit statement timeouts (HTTP 500) when several test runs used the shared database
   at once. The client now says so with Try again. Worth a look at its plan under load.

## Not done / blocked
- Selling: no sell function exists, so there is nothing to make calm beyond cancel and failure.
- Weekend steady deposits, 9 am timing and auto-invest can't be moved in time from the browser. They are covered by
  `supabase/tests/rls_stage4.sql` (unchanged).
- stage10-ui not run (the lead runs it).
