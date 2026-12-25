# Privacy policy, terms and teen guide: the new wording

**Draft. Needs legal review. Not published, and not on any screen.** The full text is in
`supabase/golive/stage15_legal_drafts.sql`. At go-live it is loaded into Owner, Documents, where only Yesh can publish it.
Every version is kept, and parents are asked to accept the new one. It takes in everything from pull request 26, so that one
can be closed once this is approved.

## What changes
| Document | Change |
|---|---|
| Privacy policy | What is kept after deleting, and for how long. New details: account purpose, source of money, other names, public role, logged-in phones, help messages, invitation emails. Decisions made by a program (checklist, rule 16). Seeing and correcting information. Complaints. Companies overseas, with countries |
| Terms | Closing and deleting. The extra account questions. Waits on withdrawals |
| Financial services guide | Complaints: from Help, and no outside service is named until we belong to one |
| Teen guide | What stays after deleting. Phones and help messages. Where it is kept. How to ask or complain |

The text follows what the code does: `private.keep_records` (069), `private.forget_records` and `private.housekeeping` (071, 073), and
`docs/compliance/data-map.md`. Change one, change all.

## Questions for the lawyer
1. Is the list of kept records right and complete, and is it 7 years? (`keep_records_years`)
2. Complaints are kept 7 years with no login or family attached. Right?
3. How much notice do the new terms need? The plan says at least 14 days. Until they start, the old terms still say deleting removes the family's records, while the new privacy policy already says what is kept.
4. Countries: Netlify lists the United States and "global"; Supabase lists the United States, Singapore, and one Hungarian company for feature settings, which we left out because it doesn't appear to handle family records. Lists read on 24 December 2026: netlify.com/legal/subprocessors, supabase.com/legal/subprocessors. Is that enough?
5. Contact is "write to us from Help", which works without logging in. Must an email or postal address be there too?
6. Are holding a withdrawal and pausing log-ins "significant" enough to describe? They are listed to be open.
7. A visitor's complaint keeps the email address they gave, for 7 years. Our staff log keeps a short family code and the reason for looking, with no end date. Are both right?
8. The financial services guide still has blanks: licensee and insurance. Its complaints section names an outside service once there is one.
