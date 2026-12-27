# Teen Investing App (working name) — project guide for Claude Code

A family investing app for Australian teens. A parent invests for their teen; the teen earns credits by doing tasks and passing lessons, and credits unlock milestone investments. In one line: parents invest, teens learn how it works. It is built as the real product. Until there is a licence, payments, identity checks and orders run through stubs behind interfaces, and prices are examples. No real money moves.

The first design is `reference/prototype-v6.html`. Where a later decision differs, the decision wins.

## Read first
- `docs/decisions.md`: Yesh's product, engagement and security decisions. **They win over this file wherever the two differ.**
- `docs/handoff.md`: where things stand, how we work, how to test.
- `docs/architecture.md`: the parts, the data map, the jobs, the provider contracts and the settings.
- Stage prompts live in `docs/stages/` (now: `docs/stages/stage-16.md`). Every stage, review and checker report goes in `docs/reports/`.

## Stack
- React + TypeScript + Vite, built as an installable web app (PWA: manifest, service worker, icons).
- Supabase: Auth, Postgres with row-level security (RLS), Realtime, Edge Functions. Region: Sydney (ap-southeast-2).
- Netlify hosting, deployed from GitHub. Each pull request gets a preview link.
- Plain CSS (or CSS modules) with the v6 colour variables. No UI framework unless asked.

## Working rules
- Plan first, then build. Show the plan and wait for "go" before large changes.
- Build in stages (see "Stages"). Finish and verify one stage before starting the next.
- All database changes are SQL migrations in `supabase/migrations/`. Never edit tables by hand in the dashboard.
- Every table has RLS on. Write an RLS test for each table (a parent from family A cannot read family B; a teen cannot write money or credit tables).
- All money and credit changes happen in server code (Postgres functions or Edge Functions), never directly from the phone.
- Secrets live in Supabase/Netlify environment variables. Nothing secret in the repo. Commit `.env.example`, never `.env`.
- Ask before creating anything that costs money (paid plans, SMS providers, custom domains).
- Accessibility: 44px tap targets, visible focus, labels on every input, reduced-motion support, works with a screen reader.
- Never say "practice", "demo-only" or "pre-launch" to a real family. Until a licence is in place, public pages, sign-up and money screens carry "Example prices. No real money moves yet." (`licensed` in `app.config.json`). Wherever an ETF is named, show a short general-information note.
- Test on the local copy (`scripts/local-stack/up.sh`), never on the live database.

## Autopilot
Autopilot: on. The Non-negotiable fixer may merge code-only fixes that pass every gate, including the change auditor's Pass. The change auditor may revert only code-only autopilot merges. Stage work, database changes, settings, secrets, legal documents and spending still need Yesh. When real money starts, money and security fixes go back to needing Yesh's approval.

## Users and logins (one app, two logins)
- **Parent:** email + password, plus two-step verification with an authenticator app (Supabase MFA, TOTP). SMS codes come later; they cost money.
- **Teen:** no email. Joins once with a parent's invite code, then logs in with a username + 6-digit PIN.
  - Each teen is a Supabase Auth user with `app_metadata.role = 'teen'` and `family_id`, created only by an Edge Function.
  - The teen's auth email is synthetic and non-routable (`<teen_id>@teens.invalid`). The auth password is `HMAC(server_secret, PIN)`, computed only inside the Edge Function, so the PIN alone can never be used against Supabase Auth directly.
  - The `teen-login` Edge Function checks the username, counts failures (lock for 15 minutes after 5 wrong PINs), then signs in and returns the session.
  - The parent can reset a teen's PIN (Edge Function).
- Parents have `app_metadata.role = 'parent'`. RLS policies use the role and `family_id` from the JWT.

## Key rules (from v6)
1. Credits are points; 1 credit stands for $1 of the milestone amount the parent chooses. Earned from tasks, shout-outs and passed lessons. **No cap** on credits.
2. "Not yet" never costs anything; the teen sees the reason and can retry.
3. Milestones: the parent sets the amount (at least $100, **no upper limit**). Each level needs that many credits. On parent approval, that amount moves from the cash account into the milestone plan. A milestone never opens or closes a course.
4. Steady plan: parent sets amount, frequency (weekly, fortnightly, monthly), ETF split, and an auto-invest amount (at least $100). The deposit is collected on the due day at 9 am Sydney time and invested once the auto-invest amount is reached.
5. Invest now: buy any listed ETF with free cash from the cash account. Minimum $50 per ETF (one setting). Money arrives by deposit with one Add-money sheet (keypad, no presets).
6. Market hours: Mon–Fri 10:00–16:00 Sydney time. Inside: fill instantly at the current price. Outside: wait for the next open with a countdown. Waiting orders can be cancelled, except milestone orders. Trading days are weekdays that aren’t public holidays.
7. Prices: examples, one per ETF per trading day, created by a scheduled server job using v6's `priceSource` logic. The app only reads prices from its own database.
8. Learning is open-ended: no screen a teen sees says how many courses or lessons there are, how many are done or what is left. A topic (a `course` in the code: five lessons, two scenarios, a case study) opens when the one before is passed; nothing already open closes. A lesson's check draws 10 of its 15 questions: pass at 8/10 with at least one hard one right (a case study: 5/6). Credits on the first pass only: the parent picks 3, 5 or 10. Scenarios have no score and no credits. Parents have no lessons: they see how their teen is going, scores included.
9. Teen view: teens always see everything about their own investments in dollars (read-only): value, money put in, growth, each fund, every order, cash account, steady plan and milestone amounts. The garden never shrinks. Weather updates monthly.
10. Audit log: every approval and money action is recorded (who, what, when, how much). Never edited or deleted.

## Data model
The current tables are in `docs/architecture.md`. The first 20 were:
families, parents, teens, invites, tasks, task_submissions, task_ideas, shoutouts, credit_ledger, module_attempts, module_progress, milestones, plans, wallets, orders, order_lines, etfs, prices, audit_log, feedback.
Field lists are in `docs/scope.md`. Holdings are calculated from order_lines. Module questions and the made-up ETF list are seeded from the v6 code.

## Engagement policy (permanent)
- No streaks, no leaderboards, no prize draws, no rewards tied to prices or to the number of orders.
- Celebrate effort, learning, milestones and holding over time. Never celebrate selling or trading often.
- No copy that pushes parents to buy more (no "buy for birthdays", no "invest more now" nudges).
- The parent chooses the funds. Teens don't pick funds.
- Every task earns credits (no unpaid task type).
- Facts only: never what to hold, buy or sell. One name for each thing (`docs/words.md`), one filled button per screen.
- No tour opens by itself. The three ways to invest are shown before milestones.

## Privacy
- Teen data: nickname, age band (13–17), avatar, username, PIN. No email, phone, photos or location. The legal name and birth date a licensed account needs are entered by the parent and kept in a locked table. Real families aren't asked for them while money is only an example (`ask_details` is off).
- Parent consent is ticked when a teen is added and saved with the date.
- A message that may be about someone's safety shows the helplines before it is sent, is kept apart, and only the people named to answer it can read it.
- No ads, no third-party trackers or analytics, no chat, no public profiles.
- A "Delete our family's data" button removes everything, including auth users. Only if the family ever had money in the app, its money records and the names, birth dates and address they belong to are kept in a locked table for the years the law asks (lawyer to confirm).

## Stages
1. Logins and family setup
2. Tasks, approvals, "Not yet", shout-outs, task ideas — live sync between phones
3. Learn modules and credits
4. Practice wallet, prices, Invest now, market hours, steady plan, milestones
5. Garden, Journey, Home portfolio
6. Audit log screen, delete-data, privacy pages, feedback, PWA polish
7. Teens see their investments
8–12. Polish, living garden, onboarding (see git history)
13. Engagement, clarity and polish: order flow, garden animals, three ways explained, start screen, push, approve all, trusted tasks, weekly summary, parent PIN
14. The real version: account opening, deposits and withdrawals, statements, legal documents, invite-only sign-up
15. The complete app, in five parts (`docs/stages/stage-15.md`)
16. The final build: new lessons, a clearer first visit, the stats for parents, safety messages, compliance wording (`docs/stages/stage-16.md`)
