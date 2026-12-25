# Stage 15: the complete app

Final report, 25 December 2026, Melbourne. **All five parts and six improvement rounds are finished and merged into `stage-15`. Nothing is live.** The live site and its database were not touched, for reading or writing. Security items are named by ID only.

## 1. What works now that didn't yesterday
On a local copy with made-up families:
- **A parent** can open an account, add and withdraw money, buy, sell, cancel an order, set a steady plan, and get statements, a tax summary and records. They can get back in with a backup code after losing their authenticator, close an account, and hand it to the teen at 18.
- **A teen** has a richer garden with a game, 300 quiz questions, a goal, tasks with ideas, and a plainer view at 16 and 17.
- **The owner** has a daily page with alerts in plain words.
- **A visitor** can read how it works, what it costs and how it is kept safe.

It is ready to show an investor from a local copy or the recordings. Payments, identity checks and orders still run through stand-ins, and prices are examples.

**One goal was missed.** The screens score 3.89 out of 5, up from 2.9. The goal was 4.2. Claude gave the scores from pictures, not real parents or teens.

## 2. Needs Yesh
Kept in the project's own files, not here, because this repository is public.

## 3. Parts
| Part | Link |
|---|---|
| A: foundations, design, security | [PR 32](https://github.com/art524-boop/teen-investing-app/pull/32), [report](stage-15a.md) |
| B: money | [PR 33](https://github.com/art524-boop/teen-investing-app/pull/33), [report](stage-15b.md) |
| C: accounts, help and the owner's tools | [PR 34](https://github.com/art524-boop/teen-investing-app/pull/34), [report](stage-15c.md) |
| D: learning, garden and quality | [PR 35](https://github.com/art524-boop/teen-investing-app/pull/35), [report](stage-15d.md) |
| E: front door, compliance drafts, investor pack | [PR 36](https://github.com/art524-boop/teen-investing-app/pull/36), [report](stage-15e.md) |
| Improvement rounds | [PR 37](https://github.com/art524-boop/teen-investing-app/pull/37) |
| Go-live plan, written and not run | [stage-15.md](../golive/stage-15.md) |

Everything together: [PR 31](https://github.com/art524-boop/teen-investing-app/pull/31), a draft into `main`.

## 4. Scores
Average of 25 screens (23 in round 0), out of 5.

| Round | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|---|
| Average | 2.9 | 3.26 | 3.50 | 3.77 | 3.87 | 3.90 | 3.89 |

Work stopped by the rule set for this stage: six full rounds, or two in a row that add less than 0.1. Both were true. The highest are the teen's tasks (4.14) and selling (4.13). The lowest are the owner's page (3.71), and holdings, milestones, money and the steady plan (3.75 each).

After round 6, a last walk through the app as six different people found 3 serious points and about 10 smaller ones. The serious ones are fixed:
- "Why it moved" could name the wrong month.
- The same note said nothing is lost unless you sell. A fund may not recover, and it now says so.
- A teen's fund chart showed a sale as if the price had crashed.

The screens were not scored again after those fixes.

## 5. Tests
The full set ran again after the last changes, on the local copy. Two suites were run a second time: one hit a leftover test server, one missed a single key press and passed on the repeat.

| Group | Result |
|---|---|
| Browser, 38 suites | 1,926 checks pass. Two suites stopped in the full run. One still expected the old address of the invite-code function, and its test was corrected. The other missed one card on a busy machine and passed all 73 twice after that |
| Database, 21 suites | 1,018 checks pass, none fail, on a freshly built database |
| Unit | 35 pass |
| Lint, types, size | Pass. First open is 102 KB zipped, limit 120 |
| The live version (0.10.0) on the new database | 12 browser suites pass. See the proof section of the [go-live plan](../golive/stage-15.md) |

### After the first go-live review
The review found three things that had to change first. All three are fixed on this branch:
1. **Legal wording.** New drafts match what this release does and take in pull request 26. They wait for Yesh and a lawyer.
2. **Database changes 066 to 069** go in as one step, all or nothing. The plan now says where it is safe to stop.
3. **Lost authenticator.** A parent who missed the week to finish can ask again. Requests are switched off until an email sender is connected, and the screen says so.

Also: parents with a steady plan and no bank account are told before a payment is missed, and deleting a family now removes its help messages.

### After the second go-live review
1. **Wording and clean-up now match.** Answered help messages go after a year even if nobody closed them. Deleting a family also removes provider records and the sign-in log. The privacy draft covers log-in IP addresses, visitors' complaints and our staff log. A test searches every table for anything left behind.
2. **Live checks come before the legal documents**, and a tested undo script covers going back afterwards. The terms start later (now at least 30 days).
3. **The database checks pass on a copy set up like the live one**, with no email service and the switches off.
4. **Tax and complaints wording** was checked against the ATO, OAIC and ASIC pages and corrected: when fund payments count, what the gains figures include, whose tax file number is asked for, and how long records are kept.

### Before the third go-live review
Yesh answered two questions on 25 December, and the wording check was finished.
1. **"Example prices. No real money moves yet."** shows on public pages, sign-up and every money screen, and in emails. Screens that said real money had moved now say what happened, for example "Example payment recorded. No money has left your bank." The bank transfer screen asks people not to send any money. `licensed` in `app.config.json` turns it all off once a licence is in place.
2. **Each teen's account is a real trust.** Adding money says it is a gift to the teen. A withdrawal asks what it is for and keeps the answer. From 18 the teen moves the account into their own name without the parent's yes; the parent is told and sees the steps. While that happens the parent can't withdraw or close the account, and the parent's own freeze, a stopped withdrawal or an unpaid deposit can't hold it back. Identity, authenticator and security checks stay. The terms, teen guide and help say the same.
3. **No blanks for families.** Pages and statements no longer show "[Licensee name]". The Financial Services Guide draft says there is no licence yet, and nobody is asked to accept it until there is one.
4. **Wording** about why details are asked for and how long records are kept was updated in the app and in the draft documents.

5. **Going live works with a private repository.** The four database changes that must go together are now carried over in checked pieces instead of being read from GitHub. A changed or missing piece was refused in testing, and nothing was applied.

### After the third go-live review
1. **Adding a second authenticator now sticks.** Before, the app said it was added and then removed it. The test now reads the database and reloads the page.
2. **A new authenticator is always announced** to the parent, also when it replaces the only one.
3. **A phone logged out from another one** is cleared fully and says why.
4. **Opening the app with no signal**, or while our server is down, never logs anyone out. A new browser test covers it for parents and teens.

### During the third go-live review
Yesh asked for changes to the draft documents. They are still drafts for legal review.
1. **Terms:** PayTo agreements, tax file numbers, what happens if a parent dies, can't make decisions or separates, pausing and closing, what we're responsible for, documents sent electronically, complaints with a link, and which law applies. Changes need 30 days' notice, and closing costs nothing. The new terms start at least 30 days after they are published.
2. **Privacy policy:** why each kind of information is asked for and what happens without it, and a corrected list of overseas companies.
3. **Notifications** are encrypted before they leave us, so the policy and teen guide now say the companies that deliver them can't read them.
4. **The Financial Services Guide** is out of the app until a licence is in place. It isn't listed, asked for or published.

5. **The move at 18 can't be put off.** The reviewer found that a parent could change the teen's birth date or legal name and stop it. Both are now locked once the account is set up or used, at 18, and once the move has started. A real mistake goes through Help: the owner chooses "Fix their details", the parent types the right ones, and the young adult is told.
6. The example-prices line also shows on the parent's Activity screen, and the go-live plan says no invitation codes go to real families yet.

### After the third go-live review
Yesh corrected the three drafts and said yes to four changes (25 December). Nothing is published.
1. **The drafts** in `supabase/golive/stage15_legal_drafts.sql` are Yesh's text, word for word, with each `[FILL IN` left for Yesh to type in Owner, Documents.
2. **No "pledge" any more.** Parents read "the milestone amount you choose", teens "the milestone amount your parent chooses". `docs/words.md` says the same.
3. **Publish is refused** by the server while a title, summary, "What changed" or text still has "[FILL IN". Owner, Documents says so too. Migration 076, undo `supabase/golive/stage15g_undo.sql`.
4. **Every server function is asked to run in Sydney,** including the ones the scheduled job starts and the address a provider will be given. Each answer says where it ran. It can only be proven on the live service, so it is a live check (`scripts/golive/regions.mjs`). The privacy draft keeps its "nearest server" sentence until all sixteen pass.
5. **Milestones aren't extra money.** It is in `docs/decisions.md`. Words changed on: the glossary, the first-run cards, How it works, and the teen's Money, Levels and perks, Simple view, plant sheet, level message and tour. "Earned by you (milestones)" is now "Invested at milestones".
6. **The data map** now follows the code on what is kept after closing.
7. Four new checks prove what the policy promises about a teen's deletion request, an open order, and the last day of kept records.

## 6. Choices made
- Credits a lesson: the parent picks 3, 5 or 10, and 3 is the default.
- Invitation requests, and example distributions, are built but switched off.
- A steady plan needs a bank account to collect from. **Older families' plans stop collecting until they add one**, from the moment that database change is applied.
- Teens' garden, rewards and alerts no longer name funds.
- Two optional features were **not built**: passkeys (S14) and dark mode (Q8).

## 7. What wasn't checked
- The region each server function runs in: only the live service can show it.
- Nothing was tried on the live site. Previews on pull requests talk to the live database, so new screens fail on them until go-live. That is expected.
- No real phone, real push alert or real 4G.
- The load test (5,000 made-up families, no failed job) ran on a bigger machine than the live database has.
- The payments list shows the day money was asked for, and statements the day it cleared. Around a month's end the two can look different.
- Small points from the last walk that are still open: keyboard users reach the menu last on each page, and an old or mistyped tax-year link shows an error page.
