# Taking Stage 15 live

**Written, not run.** Nothing here starts until Yesh says "go live" in the project. Allow about two hours, on a weekday evening after 4 pm Sydney time, when the market is closed. Yesh needs to be there: each database step asks for approval, and the prompt times out if nobody answers.

Security items are named by ID only. The words for what they fix are published after they are live.

## Before the day
1. **Backup.** The Free plan has none. Either move the Supabase organisation to Pro (listed at US$25 a month) and wait for the first daily backup, or let Claude take a full copy with `pg_dump` into a folder only Yesh can open. Go on only when a copy exists **and** has been restored once on the local test copy (`scripts/local-stack/up.sh`, then `pg_restore`).
2. **Freeze other work.** Pause the nightly fixer. No other pull request may be open into `main`.
3. **Supabase settings** (Authentication): shortest password 10. **Leave "Secure password change" off for now.** With it on, version 0.10.0 can't change a password on a phone that logged in more than a day ago, because it would need an emailed code.
4. **Function setting** `APP_ORIGINS`: only if the nightly checks open the app from a local address. Leave it unset otherwise.
5. `TEEN_PIN_SECRET` and `PARENT_PIN_SECRET` stay exactly as they are. Nobody reads, prints or changes them.
6. **Legal wording.** Yesh has read the three drafts in `supabase/golive/stage15_legal_drafts.sql` (privacy policy, terms, teen guide), had a lawyer look, and said yes. They describe this release, so they go out with it. **Without this yes, don't start.**
7. PR 31 is up to date with `main`, every check is green, and the last change to it has been reviewed.

## Order on the day
Database first, then server functions, then the app, then one small switch-on script. Version 0.10.0 works on the new database (see "Proof"), so families can keep using the app at every place this plan stops.

| Step | What | Who | Time |
|---|---|---|---|
| 1 | Check the backup is from today | Claude, Yesh | 5 min |
| 2 | Migrations 062 to 076, each with its check. 066 to 069 go in as one step | Yesh approves, Claude applies | 45 min |
| 3 | Server functions | Claude | 10 min |
| 4 | Merge PR 31 into `main`. Netlify publishes it | Yesh says so, Claude merges | 5 min |
| 5 | `supabase/golive/stage15a_golive.sql` | Yesh approves | 2 min |
| 6 | Live checks. Stop here if any fails | Claude | 30 min |
| 7 | Legal wording: run the drafts script, then Yesh taps Publish on each. Same day | Yesh | 10 min |

**Never run `supabase db push`.** Nine older files have other version numbers on the live database, so it would try to run them again.

### Step 2: the migrations
Apply each file from `supabase/migrations/` as one transaction and record it under its own number. Run the check before the next one. If a check fails, stop there: the app that is live works at every row of this table.

**066, 067, 068 and 069 are one row, and must never be applied one by one.** Between them the live app can't buy, take deposits or run steady plans. `node scripts/golive/together.mjs 066 067 068 069 --commit <the reviewed commit> --out <empty folder>` writes about a dozen short files. Run them in the order of their names. The first makes a locked holding table, the next ones carry the four migrations over in pieces, and the last checks each file's fingerprint and applies all four in one transaction, or none, then removes the holding table. A piece that arrives changed is refused: run it again. Nothing is fetched from GitHub, so this works with a private repository. Never put a GitHub token in SQL.

A single long file (070, 071 or 072) can be carried over the same way, one number at a time.

| Part | File | Check (each must return `t`) | To go back |
|---|---|---|---|
| A | 062 jobs and quotes | `select count(*) = 1 from cron.job where jobname = 'minute-tick'` and, two minutes later, `select count(*) = 0 from private.job_problems()` | Schedule the three old jobs again (their lines are at the top of 062), then `cron.unschedule('minute-tick')` |
| A | 063 protection | `select private.setting('teen_login_tries_phone') = 10` | Leave it |
| A | 064 animals | `select count(*) > 0 from supabase_migrations.schema_migrations where version = '20261225010200'` | Leave it |
| B | 065 notices and providers | `select to_regclass('public.notifications') is not null` | Leave it |
| B | **066 to 069 together: market and orders, payments, records, closing and owner** | All four: `select to_regclass('private.parcels') is not null`, `select to_regclass('public.payto_agreements') is not null`, `select private.setting('recon_stuck_days') = 3`, `select private.setting('close_cooling_days') = 7` | Leave it |
| C | 070 accounts | `select private.setting('recovery_wait_hours') = 72` | Leave it |
| C | 071 support and owner | `select to_regclass('public.support_cases') is not null` and `select has_table_privilege('postgres', 'auth.audit_log_entries', 'delete')` | Leave it |
| D | 072 learning | `select count(*) = 300 from public.questions` | Leave it |
| E | 073 front door | `select private.setting('invitations_open') = 0` | Leave it |
| Rounds | 074 fair answers | `select count(*) = 1 from public.questions where id = 'm1-q02' and options[3] = 'A list of all the things you would like to buy this year'` | Leave it |
| Rounds | 075 alerts | `select bool_and(late_after = interval '26 hours') from private.job_health where job in ('birthdays', 'identity')` | Leave it |
| Wording | 076 blanks and Sydney | `select pg_get_functiondef('public.owner_document_publish(text, date, boolean)'::regprocedure) like '%FILL IN%' and pg_get_functiondef('private.push_kick()'::regprocedure) like '%ap-southeast-2%'` | `supabase/golive/stage15g_undo.sql` |

"Leave it" means the change only adds things or replaces a function with one that 0.10.0 also works with. Taking it out would risk more than keeping it.

Things to know while it runs:
- **062:** no phone alert is sent from here until step 5. They wait, then go out.
- **066 to 069:** from this moment a steady plan collects only from a saved bank account. A parent whose plan is on without one is warned once. The warning is written now, but it reaches their phone only at step 5, and shows in the app from step 4. Count them first: `select count(distinct pl.family_id) from public.plans pl join public.families f on f.id = pl.family_id where pl.kind = 'steady' and pl.active and not f.is_demo and not exists (select 1 from public.nominated_accounts n where n.family_id = pl.family_id)`. If it isn't 0, tell those families yourself before you start.
- **071:** if the second check says `f`, the sign-in service's own log can't be cleared when a family is deleted. Go on, but take the sentence "We remove what we hold when your family's data is deleted" out of the privacy draft first.
- **070:** adds triggers on Supabase's own log-in tables. If the live database refuses them, stop there. A to B can stand alone without C, but the new app can't go out until C is in.
- **After 076**, run the database tests wrapped, never bare: `scripts/golive/wrap-tests.mjs` writes files that always roll back (corrected 27 December 2026: the files in `supabase/tests/` don't do it by themselves). Expect no FAIL: they were run on a copy set up as live is at this moment, with no email service and the step 5 switches off.

### Step 3: server functions
Deploy every folder in `supabase/functions` except `_shared`: account-security, create-teen, delete-family, demo-login, email-dispatch, new-invite, own-name, parent-pin, parent-reset, provider-webhook, push-dispatch, reset-teen-pin, signup-code, teen-join, teen-login, visitor-help. Shared code changed, so all sixteen go, not only the new ones. Keep `verify_jwt` off, as in `supabase/config.jsonc`: each one checks its own caller.

Then `node scripts/golive/regions.mjs https://<project>.supabase.co/functions/v1`: all sixteen must say `ap-southeast-2`. It asks a harmless question and changes nothing. Version 0.10.0 doesn't ask for Sydney, so a phone still on it uses the nearest server until it updates.

Check: a wrong PIN on the demo copy says the PIN is wrong, and not "something went wrong". To go back, deploy the same folders from the commit `main` was on before, **except `demo-login`**: the old one can't read the codes the new one saves.

### Step 4: the app
Squash-merge PR 31. Check that the Netlify deploy is published and that Me and Help show version 0.11.0. To go back, publish the deploy before it in Netlify. It takes a minute and changes no data.

### Step 5: switch on
Run `supabase/golive/stage15a_golive.sql`. Check: `select private.setting('garden_2027') = 1`, and that one test alert reaches a phone. To go back, run `stage15a_golive_undo.sql`.

### Step 6: live checks
On a private demo copy and one made-up test family only. Never a real family, never the shared demo.
1. Start page, How it works, Safety, Cost, Help: open, no errors in the console.
2. Parent logs in with the authenticator, sets a PIN, adds a task, approves it.
3. Teen logs in with a PIN, marks a task done, answers one quiz question.
4. Add $100 by bank transfer, buy a fund, see the order wait or fill, cancel it if it waits.
5. Open a statement. Value and cash match Home to the cent.
6. Owner, Today: "Nothing. Everything ran on time."
7. Home answers in under a second with the database warm. Database use stays under 50% for 15 minutes.
8. **Every server function runs in Sydney.** Three checks, because three things start them:
   - The app: `regions.mjs` from step 3 passes again, and in the browser's network list a teen log-in and a parent PIN each have `forceFunctionRegion` in the address and answer `x-sb-edge-region: ap-southeast-2`.
   - The scheduled job: after a test alert, `select headers ->> 'x-fn-region' from net._http_response order by id desc limit 5` says `ap-southeast-2`.
   - Provider messages: no provider is connected, so `regions.mjs` is the only check. When one is, give it the whole address from `docs/architecture.md`, and look at the answer to its first test message.
9. `select count(*) from public.app_errors where created_at > now() - interval '1 hour'` stays at 0.

**Stop and go back if:** any money figure disagrees, a parent or teen can't log in, one family can see another's data, or more than five app errors arrive in ten minutes. Go back in this order: Netlify deploy, then the undo script, then server functions. Leave the database.

### Step 7: legal wording
**Only when every check in step 6 has passed, and on the same day.** Version 0.10.0 has no link for accepting a new version, so after this step going back needs one more script (below). Don't leave it for tomorrow.
1. Run `supabase/golive/stage15_legal_drafts.sql`. It publishes nothing. It puts the three drafts in Owner, Documents. If every function ran in Sydney (step 6), run `supabase/golive/stage15_legal_sydney.sql` too: it takes the "nearest server" sentence out of the privacy draft. If not, leave the sentence in.
2. Yesh reads each one there, types the real details in place of every `[FILL IN`, changes anything the lawyer changed, and taps Publish. The server refuses to publish while a `[FILL IN` is left. Those details never go in the repository:
   - **Privacy policy and teen guide:** leave "Starts on" empty, so they start today. They describe what the app already does.
   - **Terms:** choose a day at least 30 days ahead, or what the lawyer says. The live terms promise to tell families before they change, and the new ones promise 30 days.
   - **Financial services guide:** not published. It belongs to a licence holder, so it stays out of the app, and nobody is asked to accept it, until a licence is in place.
3. Parents get an alert, read what changed, and accept the privacy policy before they next invest. The terms are asked for from their start day. Steady plans wait until each one is accepted.

A phone that still has 0.10.0 open can't buy until it loads the new version. Closing the app and opening it again does that.

To correct the wording later: a published version is never edited. Publish the next version.

**If the old app has to come back after this step:** run `supabase/golive/stage15_legal_undo.sql` first, then publish the old Netlify deploy. It moves the start day of the new versions far ahead, so buying carries on. The line that starts them again is at the top of that file.

## Afterwards
- **Don't send invitation codes to real families yet.** That waits for a later release, where account details are asked for only when a partner needs them.
- When a licence is in place, and not before: set `licensed` to `true` in `app.config.json` and in `supabase/functions/_shared/licensed.ts`, fill in the marked company details in `Public.tsx` and `Money.tsx`, set `licensed` to 1 in `app_settings`, then, in the same sitting, publish the licence holder's financial services guide (until then the old version 2 would be shown again). The line "Example prices. No real money moves yet." goes away.
- Leave **off** until an email sender is connected: requests for a new authenticator (`recovery_requests`). The warning email is what lets the real owner stop a thief. Until then the app says so, and offers a backup code, another logged-in phone, or Get help. To turn on: connect the sender, send one test email, then set `recovery_requests` to 1.
- Turn on "Secure password change" (Supabase, Authentication) once the new app has been live for a week and an email sender is connected. The new app works with it on: a parent whose log-in is older than a day can still change the password, and is then asked to log in again on every phone.
- Leave **off** until Yesh decides: invitation requests (`invitations_open`), example distributions (`stub_distributions`), repeat identity checks (`identity_months`).
- Look at Owner, Today the next two mornings.
- Turn the nightly fixer on again. Its checks need a fresh private copy and the local test copy.
- Publish what the security items were.
- An older installed app shows "3 credits" for a lesson if the family chose 5 or 10, until it updates itself.

## Proof
Version 0.10.0, the one families use now, was built from `main` and run on a local copy of the new database (062 to 075, new server functions, `garden_2027` at 0, as between steps 2 and 5). It passed 12 browser suites: sign-up, account opening, deposits and withdrawals, orders, waiting orders, milestones, tasks, quizzes, the teen's screens and the demo. The suites' expected words were updated where the server's own wording changed on purpose.

066 to 069 were rehearsed as one step on a local database stopped at 065: a changed file was refused and left everything as it was, and the real step took under a second. With today's app **and today's server functions**, the database was then stopped after 065, 069, 070, 071 and 075 in turn. At every stop the sign-up, log-in, demo, buying, deposit and withdrawal suites passed. The one check that differs is the wording after five wrong PINs, below.

Two differences a family could notice before step 4:
- After too many wrong PINs, a teen reads "a login rests for 15 minutes" instead of the old sentence.
- The parent's Teens page no longer shows "Locked" for that teen. Reset PIN still works.

Not proved: the same steps on the live database itself, its size, or its log-in tables' owner rights (070). That is why each file has a check and a place to stop.
