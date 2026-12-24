# Taking Stage 15 live

**Written, not run.** Nothing here starts until Yesh says "go live" in the project. Allow about two hours, on a weekday evening after 4 pm Sydney time, when the market is closed. Yesh needs to be there: each database step asks for approval, and the prompt times out if nobody answers.

Security items are named by ID only. The words for what they fix are published after they are live.

## Before the day
1. **Backup.** The Free plan has none. Either move the Supabase organisation to Pro (listed at US$25 a month) and wait for the first daily backup, or let Claude take a full copy with `pg_dump` into a folder only Yesh can open. Go on only when a copy exists **and** has been restored once on the local test copy (`scripts/local-stack/up.sh`, then `pg_restore`).
2. **Freeze other work.** Pause the nightly fixer. No other pull request may be open into `main`.
3. **Supabase settings** (Authentication): shortest password 10, secure password change on. Needs no code.
4. **Function setting** `APP_ORIGINS`: only if the nightly checks open the app from a local address. Leave it unset otherwise.
5. `TEEN_PIN_SECRET` and `PARENT_PIN_SECRET` stay exactly as they are. Nobody reads, prints or changes them.
6. PR 31 is up to date with `main`, every check is green, and the last change to it has been reviewed.

## Order on the day
Database first, then server functions, then the app, then one small switch-on script. Version 0.10.0 works on the new database (see "Proof"), so families can keep using the app at every point.

| Step | What | Who | Time |
|---|---|---|---|
| 1 | Check the backup is from today | Claude, Yesh | 5 min |
| 2 | Migrations 062 to 075, one at a time, each with its check | Yesh approves, Claude applies | 45 min |
| 3 | Server functions | Claude | 10 min |
| 4 | Merge PR 31 into `main`. Netlify publishes it | Yesh says so, Claude merges | 5 min |
| 5 | `supabase/golive/stage15a_golive.sql` | Yesh approves | 2 min |
| 6 | Live checks below | Claude | 30 min |

**Never run `supabase db push`.** Nine older files have other version numbers on the live database, so it would try to run them again.

### Step 2: the migrations
Apply each file from `supabase/migrations/` as one transaction and record it under its own number. Run the check before the next one. If a check fails, stop: the app that is live still works on everything applied so far.

| Part | File | Check (each must return `t`) | To go back |
|---|---|---|---|
| A | 062 jobs and quotes | `select count(*) = 1 from cron.job where jobname = 'minute-tick'` and, two minutes later, `select count(*) = 0 from private.job_problems()` | Schedule the three old jobs again (their lines are at the top of 062), then `cron.unschedule('minute-tick')` |
| A | 063 protection | `select private.setting('teen_login_tries_phone') = 10` | Leave it |
| A | 064 animals | `select count(*) > 0 from supabase_migrations.schema_migrations where version = '20261225010200'` | Leave it |
| B | 065 notices and providers | `select to_regclass('public.notifications') is not null` | Leave it |
| B | 066 market and orders | `select to_regclass('private.parcels') is not null` | Leave it |
| B | 067 payments | `select to_regclass('public.payto_agreements') is not null` | See the warning below |
| B | 068 records | `select private.setting('recon_stuck_days') = 3` | Leave it |
| B | 069 closing and owner | `select private.setting('close_cooling_days') = 7` | Leave it |
| C | 070 accounts | `select private.setting('recovery_wait_hours') = 72` | Leave it |
| C | 071 support and owner | `select to_regclass('public.support_cases') is not null` | Leave it |
| D | 072 learning | `select count(*) = 300 from public.questions` | Leave it |
| E | 073 front door | `select private.setting('invitations_open') = 0` | Leave it |
| Rounds | 074 fair answers | `select count(*) = 1 from public.questions where id = 'm1-q02' and options[3] = 'A list of all the things you would like to buy this year'` | Leave it |
| Rounds | 075 alerts | `select bool_and(late_after = interval '26 hours') from private.job_health where job in ('birthdays', 'identity')` | Leave it |

"Leave it" means the change only adds things or replaces a function with one that 0.10.0 also works with. Taking it out would risk more than keeping it.

Things to know while it runs:
- **062:** no phone alert is sent from here until step 5. They wait, then go out.
- **067:** from this moment a steady plan collects only from a saved bank account. Families without one see "Add your bank account to start", and nothing is taken. Tell families first if any real family has a plan on.
- **070:** adds triggers on Supabase's own log-in tables. If the live database refuses them, stop there. A to B can stand alone without C, but the new app can't go out until C is in.
- **After 075**, run every `supabase/tests/rls_*.sql` file read-only style (each rolls itself back). Expect no FAIL.

### Step 3: server functions
Deploy every folder in `supabase/functions` except `_shared`: account-security, create-teen, delete-family, demo-login, email-dispatch, new-invite, own-name, parent-pin, parent-reset, provider-webhook, push-dispatch, reset-teen-pin, signup-code, teen-join, teen-login, visitor-help. Shared code changed, so all sixteen go, not only the new ones. Keep `verify_jwt` off, as in `supabase/config.jsonc`: each one checks its own caller.

Check: a wrong PIN on the demo copy says the PIN is wrong, and not "something went wrong". To go back, deploy the same folders from the commit `main` was on before.

### Step 4: the app
Squash-merge PR 31. Check that the Netlify deploy is published and that Me and Help show version 0.11.0. To go back, publish the deploy before it in Netlify. It takes a minute and changes no data.

### Step 5: switch on
Run `supabase/golive/stage15a_golive.sql`. Check: `select private.setting('garden_2027') = 1`, and that one test alert reaches a phone. To go back, run `stage15a_golive_undo.sql`.

## Live checks
On a private demo copy and one made-up test family only. Never a real family, never the shared demo.
1. Start page, How it works, Safety, Cost, Help: open, no errors in the console.
2. Parent logs in with the authenticator, sets a PIN, adds a task, approves it.
3. Teen logs in with a PIN, marks a task done, answers one quiz question.
4. Add $100 by bank transfer, buy a fund, see the order wait or fill, cancel it if it waits.
5. Open a statement. Value and cash match Home to the cent.
6. Owner, Today: "Nothing. Everything ran on time."
7. Home answers in under a second with the database warm. Database use stays under 50% for 15 minutes.
8. `select count(*) from public.app_errors where created_at > now() - interval '1 hour'` stays at 0.

**Stop and go back if:** any money figure disagrees, a parent or teen can't log in, one family can see another's data, or more than five app errors arrive in ten minutes. Go back in this order: Netlify deploy, then the undo script, then server functions. Leave the database.

## Afterwards
- Leave **off** until Yesh decides: invitation requests (`invitations_open`), example distributions (`stub_distributions`), repeat identity checks (`identity_months`).
- Look at Owner, Today the next two mornings.
- Turn the nightly fixer on again. Its checks need a fresh private copy and the local test copy.
- Publish what the security items were.
- An older installed app shows "3 credits" for a lesson if the family chose 5 or 10, until it updates itself.

## Proof
Version 0.10.0, the one families use now, was built from `main` and run on a local copy of the new database (062 to 075, new server functions, `garden_2027` at 0, as between steps 2 and 5). It passed 12 browser suites: sign-up, account opening, deposits and withdrawals, orders, waiting orders, milestones, tasks, quizzes, the teen's screens and the demo. The suites' expected words were updated where the server's own wording changed on purpose.

Two differences a family could notice before step 4:
- After too many wrong PINs, a teen reads "a login rests for 15 minutes" instead of the old sentence.
- The parent's Teens page no longer shows "Locked" for that teen. Reset PIN still works.

Not proved: the same steps on the live database itself, its size, or its log-in tables' owner rights (070). That is why each file has a check and a place to stop.
