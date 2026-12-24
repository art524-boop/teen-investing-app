# Stage 15, part D: learning, the garden and quality

Status: built and tested on a local copy with made-up data. Not live. Security items are named by ID only.

## Needs Yesh
- **The Netlify badge** makes one console error on every page. If the plan allows it, switch it off in Netlify (Project configuration, Netlify badge). We never loosen the app's security for it.
- **Two real phones for half an hour**: the list is in `docs/coverage.md`. iPhone install and alerts can't be proved here.

## What changed
| Area | IDs |
|---|---|
| 300 questions, 25 a lesson, each with an explanation; ten drawn per try, fresh ones on a retake | T2 |
| A quiz is kept on the server: closing the app, clearing the phone or changing phone carries on | S10 |
| The parent picks 3, 5 or 10 credits a lesson | T3 |
| "Talk about it": one family question after each lesson | T7 (part) |
| A pack of earning ideas for tasks | T8 (part) |
| A plainer home for 16 and 17, money first | T9 |
| One teen at a time in the weekly summary; side by side only if the parent asks | T10 |
| The teen's goal on the garden sign, checked words, the parent can take it down | G3 |
| Only the next bed shows when it opens | G3, G4 |
| No fund names in a teen's garden, rewards or alerts | F4 |
| The owner edits a fund: look first, say why, history kept | F6 |
| The first garden game: a sound switch in plain view | T1 |
| Offline: says how old the numbers are, and money buttons say nothing was sent | C7 |
| A size limit on every pull request (first open 98 KB zipped, limit 120) | Q4 |
| 44 screens checked for accessibility on every pull request; charts as tables; a statement of what doesn't work yet | Q6 |
| What has been tried on which phones; the words we use | Q7, Q11 |
| A single-colour push badge; tour tests wait for the right signal | Q9, T11 |

## How it was checked
- 47 new database checks (`rls_stage15d`), 28 new browser checks (`stage15d-learn`). All 37 browser suites pass. Eight failed on the first full run; each was fixed and run again alone.
- A helper answered all 180 new questions without the key and agreed with every answer. Its wording points were applied.
- A reviewer who hadn't seen the work: 15 findings (1 high, 6 medium, 8 low). All fixed. The high one: a finished quiz could get stuck if the answer was lost on the way back.
- **A real crash found by the tests:** moving quickly between screens could leave a blank page. The cause was in the Preact library and its newer version fixes it.

## Known limits
- The right answer is the longest one in 105 of 180 new questions, which a sharp teen could notice. To be evened out.
- Cold-open times on a real phone and 4G were not measured, only size and a slowed processor.

## Undo
Migration 072 only adds columns, tables and functions. Version 0.10.0 keeps working on it, and shows "3 credits" when a family has chosen 5 or 10.
