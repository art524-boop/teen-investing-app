# Stage 13: engagement, clarity and polish

Branch `stage-13`, preview only (draft PR). Version 0.9.0.

## Ground rule for server changes
The preview and the live site share one Supabase database, so every database and Edge Function change
in this stage is **additive and switched off for the live app** until "go live":
- new tables, columns with safe defaults, new functions, new Edge Functions;
- existing functions keep their behaviour for v0.8.1 phones;
- the parent PIN check only applies to parents who have set a PIN (only possible in 0.9.0);
- push only reaches devices that subscribed (only possible in 0.9.0).

## Plan
**Part A: ordering feels like planting.**
- The fund picker shows each fund's plant.
- The fund sheet has a "What's inside" picture.
- The amount step has a growing seed preview.
- One review card says when the order buys, in plain words.
- A planting animation (tap to skip; a still image with reduced motion), and "Ready to plant" when the market is closed.
- On fill, the teen sees a sprout and "Alex planted $100 in Global Shares".
- Sell, cancel and failed orders are calm, with no celebration.

**Part B: garden animals.**
- Smoother motion: transform and opacity only, eased, paused when hidden, still with reduced motion.
- Reactions:
  - task approved: a bird carries a seed to the jar;
  - module passed: an owl lands;
  - milestone reached: a kookaburra laughs and the plants grow;
  - money planted: bees or butterflies visit the new plant.
- A new native visitor arrives at each level, listed in Me → My garden → Garden visitors with how it was earned.
- Tap an animal for a money fact (no advice).
- Sounds only when Garden sounds is on.
- Decorative layers never take taps.

**Part C: the three ways to invest.**
- End-to-end tests of Invest now, the steady plan and milestones, fixing whatever breaks.
- One plain sentence on each screen, plus "How this works" (3 steps).
- Parent tour steps for each way, with a "Show me" that saves nothing.
- Teen tour step "How your money gets invested".
- The teen Money tab splits the total by source; each plant's "How it was fed" uses the same split.
- First-run tips never cover a row or button.

**Part D: start screen.**
- A "For parents" / "For teens" switch.
- Interactive cards: how it works, three ways, you stay in control (what we collect and never collect), watch it grow.
- Teen cards: earn, learn, your garden, grow. (Replaced in Stage 13b by the one-minute "build your garden" mini-game; see the Stage 13b notes below.)
- Sticky buttons stay visible at 320×568.

**Part E: push, approve all, trusted tasks, weekly summary.**
- Push:
  - Web push using VAPID keys made and kept on the server (Vault), never printed.
  - Subscriptions per device (`push_subscriptions`), preferences per user (`notification_prefs`), and an outbox (`push_outbox`) filled by database triggers and sent by the `push-dispatch` Edge Function (every minute via pg_cron + pg_net, and nudged straight away by the app).
  - On/off per type; no dollar amounts on the lock screen by default.
  - An iPhone tip to add the app to the Home Screen first.
- Approve all, with the total shown first.
- Trusted tasks approve themselves (still recorded in Activity and the audit log).
- Weekly summary on Sunday at 6 pm Sydney time, in-app and by push.

**Part F: parent PIN.**
- A 6-digit PIN per phone after the full log-in; easy PINs are refused.
- The app locks after it was closed or after 5 minutes idle.
- Money, approvals and settings need an unlock in the last 5 minutes.
- The `parent-pin` Edge Function hashes with PARENT_PIN_SECRET.
- The server refuses guarded calls without a recent unlock.
- 5 wrong PINs turns the PIN off and requires a full log-in.
- "Forgot PIN?", and "Lock parent side" in the menu.
- If the secret isn't readable, the PIN feature stays off.

**Part G: glitches.**
- Placeholders instead of $0.00, "Off" or "No funds yet" flashes.
- No layout jumps between screens.
- Offline handling and the live-update catch-up re-checked on every screen.
- The full device list.
- Slow garden start: "Taking longer than usual…" with Retry after 8 s; opens over 10 s are recorded in `app_errors` with a request timeline; look for the cause.

## Decisions made without asking (and why)
See the "Decisions" section of the PR and the morning report. Each one fits CLAUDE.md and the stage 13 rules.

## Stage 13b: fixes and the teen mini-game (v0.9.1)

1. **Parent PIN check fails closed.** One shared database gate (`private.pin_gate`, migrations 043 and 044) is used by the request hook and by the new tasks trigger. For a parent who has a PIN (on, or switched off after 5 wrong tries), an error in the unlock check refuses the request with "Something went wrong. Try again." (hint `pin_check_failed`). Parents without a PIN, teens and server jobs are never affected: if we can't even tell whether a PIN exists, the request goes ahead, as before. The three Edge Functions that need the PIN use the same rule (`_shared/pinDecision.ts`). The phone logs `pin check failed: <path>` with no ids or personal data; the database logs a warning with the error code (SQLSTATE) only.
2. **Trusted tasks behind the PIN.** "Trust this task" (`set_task_trusted`) and changing a task's credits need the PIN, enforced by the hook and by a `BEFORE UPDATE OF credits, trusted` trigger on `tasks`, so a direct table write can't skip it. Renaming or changing the due date doesn't need the PIN.
3. **Start screen wording.** The parent cards now say "Jamie ticked off 'Mow the lawn'" (Jamie is the teen).
4. **Paused steady plan.** The parent's steady plan screen and the teen's Money card say the money saved so far stays in the plan until it's turned back on.
5. **Test password.** The made-up test password was replaced for every `e2e-…@example.com` test parent. It lives only in a private scratch file and is never printed.
6. **Teen mini-game.** "For teens" on the start page is now a 60-second "build your garden" game (`src/pages/start/`): make it yours, earn, learn, plant, grow, finish. Taps work everywhere (dragging is optional), every step has screen-reader labels, reduced motion shows still images, sounds play only after a tap, and the first name never leaves the phone.

Tests: `supabase/tests/rls_stage13b.sql` (22 checks), `tests/unit/stage13b.test.mjs`, new checks in `stage13-api`, `stage13-ui` and `stage13-three-ways`, and `tests/e2e/stage13b-game.mjs`.
