# Stage 15: the complete app

Morning report, 25 December 2026, 7:30 am Melbourne. **Parts A to D are finished. Part E and the improvement rounds are not.** Nothing is live: the live site and its database were not touched, for reading or writing. Security items are named by ID only.

## 1. What works now that didn't yesterday
On a local copy with made-up families, a parent can open an account, add and withdraw money, buy, sell, cancel orders, set a steady plan, and get statements, a tax summary and records. They can recover a lost authenticator, close an account and hand it to the teen at 18. A teen has a richer garden with a game, 300 quiz questions, a goal, tasks with ideas, and a plainer view for 16 and 17.

It is good enough to show an investor from a local copy or the recordings. It is **not yet at the standard set for tonight**: an independent score of 23 screens averages 2.9 out of 5, and the goal is 4.2.

Payments, identity checks and orders still run through stubs, and prices are examples.

## 2. Needs Yesh
| What | Where | Why |
|---|---|---|
| Say "go live", and choose the backup | This project. Supabase Pro is listed at US$25 a month | The free plan has no automatic backups. A backup comes before 12 database changes |
| Approve each database change | The approval prompt, one file at a time | Only Yesh may change the live database |
| Password minimum 10, secure password change, an email sender | Supabase, Authentication settings | The first two are switches. Emails to real families need a sender |
| A second Supabase project | Supabase dashboard | Previews need a database that isn't the live one before anyone can click through them. Both free projects are in use, so this may cost money |
| A rule protecting `main` | GitHub, Settings, Rules | Stops a change going live without its checks |
| Final name, web address, help and complaints email | Tell this project | They sit in one settings file, and in the legal drafts |
| Collect parents' emails before the licence? | Yes or no | The page is built and switched off |
| What records are kept after a family closes, and for how long (now 7 years) | A lawyer | Screens tell families this list |
| Complaint, help and privacy wording and time limits | A lawyer | Drafts only |
| Tax summary wording and method, and tax at the handover at 18 | An accountant | Drafts only |
| Opening balances for families from before Stage 14 | Yes or no | Their old money has no deposit record, so Money and Tax look empty for it |
| Two real phones for half an hour | List in `docs/coverage.md` | Installing and alerts on iPhone can't be proved here |
| Pay example distributions on the live app? | Yes or no | Built and off. They'd make the money story fuller, but they are made up |
| An outside security test | Before real money | Ours is not independent |

## 3. Parts
| Part | Status | Link |
|---|---|---|
| A: foundations, design system, security | Finished, merged into `stage-15` | [PR 32](https://github.com/art524-boop/teen-investing-app/pull/32), [report](stage-15a.md) |
| B: money | Finished, merged into `stage-15` | [PR 33](https://github.com/art524-boop/teen-investing-app/pull/33), [report](stage-15b.md) |
| C: accounts, help and the owner's tools | Finished, merged into `stage-15` | [PR 34](https://github.com/art524-boop/teen-investing-app/pull/34), [report](stage-15c.md) |
| D: learning, garden and quality | Finished. PR open, one GitHub check group still running at the time of writing | [PR 35](https://github.com/art524-boop/teen-investing-app/pull/35), [report](stage-15d.md) |
| E: front door, compliance drafts, investor pack | Under way | Branch `stage-15e`, no PR yet |
| Improvement rounds | Scored once, no fixes made yet | |
| Go-live plan | Not written yet | |

Everything together: [PR 31](https://github.com/art524-boop/teen-investing-app/pull/31), a draft into `main`.

**Part E done:** public pages (how it works, safety, cost, about), link previews, invitation requests (switched off), and the investor pack.
**Part E left:** the owner's screen for invitations, account-purpose questions, privacy and children's-code drafts, tax wording, a self-check against dark patterns, a load test, a threat model, its browser tests, an outside review.

## 4. Tests
| Group | Result |
|---|---|
| Database | Stage 15 suites all pass: 15a 54, 15b 125, 15c 98, 15d 47, 15e 20. On PR 35 the whole database group passes |
| Unit | 31 pass |
| Browser, 37 suites | On the one full run, 8 suites had problems. Each was fixed and passed when run alone. The full set was not run a second time in one go here; GitHub runs it on the pull request |
| Lint, types, size | Pass. First open is 98 KB zipped, limit 120 |
| On GitHub, PR 35 | Lint and unit, database, money and screens pass. The accounts group first failed because the test machine couldn't start its mail service. It was started again |
| Part E in the browser | **Not run yet.** Some older tests need new words, because buttons were renamed |

## 5. Choices made
- Credits a lesson: the parent picks 3, 5 or 10, and 3 is the default.
- Invitation requests, and example distributions, are built but switched off.
- A steady plan needs a bank account to collect from. **Older families' plans will stop collecting until they add one**, from the moment the database change is applied.
- Teens' garden, rewards and alerts no longer name funds.

Nothing is parked.

## 6. What wasn't checked
- Scores come from Claude, not from real parents or teens.
- The live site was not touched, so none of this has been tried there. Previews on pull requests talk to the live database, so new screens fail on them until go-live. That is expected.
- No real phone, no real push alert, no real 4G.
- No load test yet, so there is no figure for how many families it can carry.
- Right answers are the longest option in 105 of 180 new questions, which a sharp teen could notice.
