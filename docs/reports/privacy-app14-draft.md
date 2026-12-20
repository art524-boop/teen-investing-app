# Privacy policy: APP 1.4 sections (draft, needs legal review)

20 Dec 2026. Asked for by Yesh as a separate pull request after Stage 14 went live.

## Needs Yesh

1. **Read the wording** in `supabase/pending/060_privacy_app14_draft.sql` (the full text of both
   documents is below). It is a draft and needs legal review before it is published.
2. **Fill the placeholders:** the contact email (`[contact email to be added]`, also used by the
   live policy), and confirm the overseas countries against Netlify's and Supabase's current
   subprocessor lists.
3. **To publish:** say so, and a thread moves the file into `supabase/migrations/`, applies it with
   the Supabase tool (Yesh approves the prompt), and removes the two "[Draft, needs legal review]"
   lines first if the review is done. Until then nothing changes in the live app.

## What was missing

APP 1.4 (Privacy Act 1988 Sch 1; OAIC APP Guidelines ch 1, para 1.15) requires the policy to say
(d) how to access and correct personal information, (e) how to complain and how complaints are
handled, (f) whether information is likely to go to overseas recipients and (g) in which countries.
Live privacy policy version 3 and teen guide version 2 had none of (d) or (e), and said only that
"some requests are handled outside Australia" for (f) and (g). Found by the nightly fixer on 20 Dec.

## What the draft adds

Privacy policy version 4 (copied from version 3, only these parts change):

- **Seeing and correcting your information** (new): see most of it in the app; email or Feedback
  for a copy or a correction; identity check; reply within 30 days; no charge; reasons in writing
  if refused, plus a note kept with the information if a correction is refused (APP 12.9, 13.3 to
  13.4); teens can ask too.
- **Complaints** (new): email or Feedback; acknowledged within 1 business day (same as the FSG);
  answer in writing within 30 days; then the OAIC (oaic.gov.au, 1300 363 992). The OAIC asks people
  to give the organisation 30 days first.
- **Where it's stored, and who handles it overseas** (rewritten): records stored in Sydney
  (Supabase); Netlify, Supabase and the push services (Apple, Google, Mozilla) named, each with
  what it handles and the country (**United States**), plus a placeholder to confirm the countries.
- A one-line "[Draft, needs legal review ...]" note under the summary, and a longer summary line.

Teen privacy guide version 3 (copied from version 2): two short sections, "Seeing, fixing or
complaining" and "Where it's kept", and a "[Draft, needs legal review.]" line.

Sources: Netlify subprocessors (all listed in the US): https://www.netlify.com/legal/subprocessors/ .
Supabase's list is a PDF linked from https://supabase.com/legal/subprocessors (not read here; the
countries for Supabase are to confirm). OAIC complaint steps:
https://www.oaic.gov.au/privacy/privacy-complaints/before-you-lodge-a-privacy-complaint-with-us

## How it was checked

- The file is in `supabase/pending/`, not `supabase/migrations/`, and was **not** applied.
- Read-only query of the live database: the newest versions are privacy 3 and teen guide 2, and
  their text matches what the draft looks for.
- Ran on a throwaway local Postgres after migrations 052, 053 and 055: it adds privacy 4 and teen
  guide 3 with the text below, a second run changes nothing, and it stops with an error if the text
  it replaces isn't found.
- No app code changes: the app already shows the newest version of each document and asks parents
  to accept a new privacy version.

## Full text: privacy policy version 4 (new and changed sections)

### Where it's stored, and who handles it overseas
Your family's records are stored in Sydney, Australia, by Supabase. Some of your information is handled outside Australia by these providers, only to run the service:
- **Netlify** (delivers the app to your phone): requests to the app, including your IP address, can pass through Netlify's servers outside Australia, and Netlify and its providers keep request and security records in the **United States**.
- **Supabase** (database and sign-in): your records stay in Sydney, but Supabase is based in the **United States**, and its staff and providers can reach them from there for support and security. Sign-in emails, like password resets, are sent through Supabase's email service in the **United States**.
- **Apple, Google or Mozilla** (only if you or your teen turn on notifications): your phone's push service receives the notifications we send, including their text. These services are run from the **United States**.

[Countries to confirm against each provider's current list: netlify.com/legal/subprocessors and supabase.com/legal/subprocessors.]

We'll update this list before we add a provider or a country.

### Seeing and correcting your information
- You can see most of your family's information in the app: your details in Account, and each teen's tasks, credits, learning and investments.
- To get a copy of the information we hold about you or your teen, or to ask us to correct anything that's wrong, out of date or incomplete, email [contact email to be added] or use the Feedback button.
- We'll check who you are before we share or change anything, and reply within 30 days. There's no charge to ask.
- If we can't give you access or make a correction, we'll tell you why in writing and how to complain. If we don't make a correction, you can ask us to keep a note with your information saying you think it's wrong.
- Your teen can ask too, through you or by email.

### Complaints
If you think we've mishandled your or your teen's personal information, or haven't followed the Australian Privacy Principles, tell us by email at [contact email to be added] or with the Feedback button.
- We'll confirm we've received it within 1 business day.
- We'll look into it, and may ask you for more details.
- We'll give you our answer in writing within 30 days, saying what we found and what we'll do.

If you're not happy with our answer, or we haven't answered within 30 days, you can complain to the Office of the Australian Information Commissioner (OAIC) at oaic.gov.au or on 1300 363 992.

## Full text: teen privacy guide version 3 (new sections)

### Seeing, fixing or complaining
You can see most of what the app knows about you in the app. To get a copy, fix something that's wrong, or complain about how we've handled your information, ask your parent, use the Feedback button, or email [contact email to be added]. We'll answer within 30 days. If you're still not happy, you can contact the Office of the Australian Information Commissioner at oaic.gov.au.

### Where it's kept
In Sydney, Australia. Some of the companies that help run the app, like Netlify and Supabase, and your phone's notification service if you turn it on, are based in the United States, so some information goes there too.
