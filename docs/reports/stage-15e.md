# Stage 15, part E: front door, compliance drafts and the investor pack

Status: built and tested on a local copy with made-up data. Not live. Security items are named by ID only.

## Needs Yesh
- **Collect parents' emails before the licence?** The page is built and switched off. It also needs an email sender.
- **Read the drafts with a lawyer:** `docs/compliance/privacy-draft.md`, `childrens-code.md`, `dark-patterns.md`.
- **Read the tax drafts with an accountant:** `docs/compliance/tax-wording.md`, with five questions.
- **The blanks:** licence details, contact email, final name and address. Nothing was made up to fill them.

## What changed
| Area | IDs |
|---|---|
| Public pages: how it works, safety with "we will never ask", what it costs, about us | W7, C5 |
| Asking for an invitation: off. Confirmed by email, deleted from a link in the email, a list for the owner | W1 |
| An honest hand-over at the end of the teen's start game | W2 |
| Shared links show a title, a line and a picture. Search engines are asked to stay away until the app is listed | W3 |
| The demo button says a code is needed | W4 |
| Name and address in one file, with a check that nothing else types them in | W5 |
| When opening an account: what it's for and where the money comes from | L8 |
| Drafts: privacy additions and automated decisions, a readiness map for the children's privacy code, tax wording, a dark-pattern self-check | L1, L2, L3, L7, L9 |
| Load test: 5,000 made-up families, no failed job. See `docs/load-test.md` | Q5 |
| Threat model and self-check, kept private | S12 |
| Investor pack and two recordings, kept private | W8 |
| No invented company, licence, partner, phone number, users or returns | X5 |

## How it was checked
- 26 new database checks (`rls_stage15e`) and 19 new browser checks (`stage15e-public`), with an accessibility check of each
  public page on a phone and a wide screen.
- A reviewer who hadn't seen the work: 15 findings (2 high, 7 medium, 6 low). All fixed. The high ones: "your email is deleted"
  wasn't true while a copy waited in the email queue, and the safety page promised a PIN that is optional.

## Known limits
- A family that opened its account before this isn't asked the two new questions.
- The load test ran on a bigger machine than the live database has.
- Making the two questions compulsory on the server waits until version 0.10.0 is no longer in use.

## Undo
Migration 073 only adds. Turning `invitations_open` to 0 closes the page at once.
