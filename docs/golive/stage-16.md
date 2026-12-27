# Taking Stage 16 live

**Written, not run.** Nothing here starts until Yesh says "go live" for Stage 16 in the project. Allow about an hour, on a weekday evening after 4 pm Sydney time. Each database step asks Yesh for approval, and the prompt times out if nobody answers.

This is a release for a demo: example money, by invitation, no company details anywhere. It is not the start of real money, and it isn't legal sign-off.

## Before the day
1. **Backup.** Yesh runs the copy on the Mac (`~/TeenInvestBackups/backup.sh`), so it is from the same day. Go on only when the copy exists and has been restored once on a local test copy.
2. **Freeze other work.** Pause the nightly fixer. No other pull request may be open into `main`.
3. `TEEN_PIN_SECRET` and `PARENT_PIN_SECRET` stay exactly as they are. Nobody reads, prints or changes them.
4. The pull request is up to date with `main`, every check is green, and the last change to it has been reviewed.

## Order on the day
Database, then the app, then the legal pages. No server function and no Supabase setting changes. Version 0.11.0 works on the new database (see "Proof"), so families can keep using the app at every place this plan stops.

| Step | What | Who | Time |
|---|---|---|---|
| 1 | Check the backup is from today | Yesh, Claude | 5 min |
| 2 | Migrations 077 to 082, each with its check | Yesh approves, Claude applies | 15 min |
| 3 | Merge the pull request into `main`. Netlify publishes it | Yesh says so, Claude merges | 5 min |
| 4 | Live checks. Stop here if any fails | Claude | 20 min |
| 5 | The three legal pages: `supabase/golive/stage16_legal.sql` | Claude (Yesh approved the wording on 27 December 2026) | 5 min |

**Never run `supabase db push`.** Nine older files have other version numbers on the live database, so it would try to run them again.

### Step 2: the migrations
Apply each file as one transaction and record it under its own number. Run the check before the next one. If a check fails, stop: the app that is live works at every row.

| File | What it does | Check (each must return `t`) | To go back |
|---|---|---|---|
| 077 safety and end dates | Safety messages kept apart, looked at once a year, and deleted like any other when the mark is taken off; the staff log ends after 7 years | `select to_regclass('private.safety_cases') is not null and private.setting('keep_staff_log_years') = 7` | Leave it |
| 078 only needed details | Real families are no longer asked for names, birth dates, an address or a bank account | `select private.setting('ask_details') = 0` | Set `ask_details` to 1 |
| 079 plain words | Weather lines, three risks on every fund | `select bool_and(cardinality(risks) = 3) from public.etf_categories` | Leave it |
| 080 courses | The new lessons beside the old ones | `select count(*) = 48 from public.modules where course is not null` and `select count(*) = 336 from public.questions q join public.modules m on m.id = q.module_id where m.course is not null` | Leave it. 0.11.0 never sees the new rows |
| 081 names and notes | "Milestone", "Lesson" and "Cash account" everywhere, "Why I chose this", a reason for every withdrawal | `select to_regclass('public.fund_notes') is not null` | Leave it |
| 082 more questions | Five more questions for each of the 30 lessons, so taking one again asks some new ones | `select count(*) = 486 from public.questions q join public.modules m on m.id = q.module_id where m.course is not null` | Leave it |

"Leave it" means the change only adds things, or replaces a function with one that 0.11.0 also works with.

Things to know:
- **080** is the longest file. It can be carried over in pieces: `node scripts/golive/together.mjs 080 --commit <the reviewed commit> --out <empty folder>`.
- **From 080 on**, approving a milestone no longer opens a topic. Nothing already open closes. Between steps 2 and 3 a teen on 0.11.0 sees the topics they had.
- **After 082, run the database tests, wrapped and never bare.** `node scripts/golive/wrap-tests.mjs --commit <the reviewed commit> --out <empty folder>` writes one file for each suite: `begin`, the made-up families, the suite, and an error at the end on purpose. Run each file whole. The answer is that error: "Rolled back as planned. rls_stage16: 91 pass, 0 fail." Expect 0 fail in all 22.
- A file in `supabase/tests/` run by itself would leave made-up families, their orders and a changed legal document on the live database for good. The six newest refuse to run that way.
- Count before the first and after the last: `select (select count(*) from public.families), (select count(*) from auth.users), (select count(*) from public.legal_documents), (select count(*) from public.families where name like 'E2E%')`. The four numbers must be the same. If one isn't, stop and find out why before step 3.
- Nothing needs resetting: a new private demo copy tells the new story by itself.

### Step 3: the app
Squash-merge the pull request. Check that the Netlify deploy is published and that Me and Help show version 0.12.0. To go back, publish the deploy before it in Netlify. It takes a minute and changes no data.

### Step 4: live checks
On a private demo copy and one made-up test family only. Never a real family, never the shared demo.
1. Start page: the parent side names all three ways to invest on the first card. "Create account" is on the last.
2. A made-up parent logs in: two steps, no tour opens, "Look around first" works. Home shows the three ways.
3. The teen passes the first lesson. The parent sees it on Home, and with its score under "See more". The parent has three tabs: Home, Tasks, Invest.
4. A deposit, an order, a cancelled order. Value and cash match Home to the cent.
5. "Why I chose this" saved by the parent shows for the teen.
6. "I don’t feel safe" shows the helplines before anything is sent. Don't send one on live.
7. Owner, Today: "Nothing. Everything ran on time."
8. `select count(*) from public.app_errors where created_at > now() - interval '1 hour'` stays at 0.
9. **The database keeps up.** The nightly checks saw it slow down for minutes with one visitor. Open Supabase, Reports, Database, and look at the last week of CPU and disk use. If it sits above half for long, tell Yesh before inviting anyone: a larger database costs money, so it is Yesh's choice.

**Stop and go back if:** any money figure disagrees, a parent or teen can't log in, one family can see another's data, or more than five app errors arrive in ten minutes. Publish the old Netlify deploy. Leave the database.

### Step 5: the legal pages
Only when every check in step 4 has passed, on the same day. Run `supabase/golive/stage16_legal.sql`. It publishes the short privacy policy (version 4), terms (3) and teen guide (3), and replaces the ones that are live. Parents get an alert, read what changed and accept before they next invest.

The wording is the text Yesh approved, with these lines changed to match what version 0.12.0 does:

| Page | Line | Why |
|---|---|---|
| Privacy | "What your family does" now names what a teen sends from a lesson and the line a parent writes about a fund | Both are new |
| Privacy | "Account details" now says we don't ask for them, and that what was typed into an earlier version is still held | Real families are no longer asked |
| Privacy | After deleting everything: a note with a random number, the date and how many teens; complaints and our own log for 7 years. The old line said money records are kept even for example money | Nothing is kept from example money |
| Privacy | "Messages from Help" adds: "If a message may be about someone's safety, we keep it and what we did for as long as the police or child protection may need it. If it turns out not to be about safety, it's deleted like any other message." | It is kept, so that help can be followed up |
| Privacy | "Seeing, fixing or deleting it" adds: "If a message to us may be about someone's safety, we keep it, who it's about and what we did, even after the rest is deleted." The same words are on the Delete, Close and Help pages | Every family reads the same words, so they say nothing about any one family |
| Teen guide | "Your rights" adds: "If you told us someone may be hurt, we may have to keep that message." | A teen should know before they ask us to delete it |
| Privacy | The same part ends: "Before a big update we make a backup copy of everything. We only use it to repair the app, and we delete each copy after 30 days." | The copies hold every family until they are deleted, so the page should say so |
| Teen guide | "Lessons" in place of "quizzes" and "quiz scores"; "anything you choose to send them from a lesson or a money question"; "typed them into an earlier version" | The same changes, in the teen's words |

The longer Stage 15 drafts (`stage15_legal_drafts.sql`) are **not** published. They need a company name and address, and wait until there are some.

**If the old app has to come back after this step:** run `supabase/golive/stage16_legal_undo.sql`, then publish the old deploy.

## Afterwards
- Tell Yesh the copies from 25 December are due to be deleted by 24 January 2027, and the copy from the go-live day 30 days after it. The privacy policy now promises it. Only Yesh deletes them. If a copy is ever used, do again every deletion a family made after it.
- Leave **off**: `ask_details`, `invitations_open`, `stub_distributions`, `identity_months`, `recovery_requests`.
- Look at Owner, Today the next two mornings. Turn the nightly fixer on again.
- Before the first real family: a named person for safety messages and a backup, two different adults, and a review of the money parts with a licensed partner.

## Proof
Tried on the local copy on 27 December 2026.

- **0.11.0 on the new database.** The version that is live now (commit `302803b`) was built as it is and run against a database with 077 to 082. Fifteen of its own browser suites passed, 913 checks with no fail: sign-up, both log-ins, the private demo, tasks and approvals, milestones, the three ways to invest, orders, deposits and withdrawals, lessons, the garden game and the public pages. One line in the test set-up was changed: a withdrawal now has to say what it's for. The app already asks. After the lessons for parents were taken out, seven of those suites ran again on the database as it is now: 501 checks, no fail.
- **Going back.** So the old deploy can be published again at any point, with the new database underneath.
- **The database tests leave nothing behind.** All 22 wrapped suites ran on the local copy: 1,109 pass, 0 fail, and each of 149 tables held exactly as many rows afterwards. GitHub checks this on every push.
- **The legal pages.** `stage16_legal.sql` and then `stage16_legal_undo.sql` were run in a transaction that was rolled back. Each did what it says, and nothing was deleted.
