-- Part of taking Stage 16 live. NOT before Yesh says "go live" for Stage 16.
-- Publishes the short privacy policy, terms and teen guide for the app as it is today: example money, by invitation.
-- Yesh approved publishing them with Stage 16 on 27 December 2026. They need no company name, address or email.
-- Parents read what changed and accept the new privacy policy and terms before they next invest. The teen guide needs
-- no acceptance.
-- Run it after migrations 077 to 082, after the new app is live and after the live checks pass: the pages describe
-- version 0.12.0. The longer Stage 15 drafts (stage15_legal_drafts.sql) are not published.
-- To go back: stage16_legal_undo.sql.
begin;
do $$ begin
  if to_regclass('public.fund_notes') is null then raise exception 'Apply migrations 077 to 082 first.'; end if;
  if exists (select 1 from public.legal_documents where body like '%is an early project%') then raise exception 'These pages are already published.'; end if;
  if (select max(version) from public.legal_documents where kind = 'privacy') <> 3 or (select max(version) from public.legal_documents where kind = 'terms') <> 2
     or (select max(version) from public.legal_documents where kind = 'teen_guide') <> 2 then raise exception 'The live documents are not the versions these replace.'; end if;
end $$;

with d (kind, title, summary, changes, body) as (values
('privacy', 'Privacy policy', $t$What we collect, why, who can see it, how to see, correct or delete it, and how to complain.$t$,
$t$This version is shorter. It describes the app as it is today, with example money only. It says how to see, correct or delete information, and how to complain. It corrects what we keep after a deletion and who can see your teen's legal name.$t$,
$t$## Who we are
{{app_name}} is an early project in Australia. It isn't run by a company yet and doesn't hold a financial services licence. Prices are examples and no real money moves. Write to us any time from [Help](/help/ask). You don't need to be logged in.

## The short version
- We never sell information, show ads or use third-party trackers.
- The example family is made up. Please don't type real bank details, tax file numbers or anything private into it.
- Family accounts are by invitation only.

## If you look around without an account
- **The start game:** the first name and animal you pick stay on your phone. We count how many people reach each step, without names.
- **The example family:** you get your own copy for 24 hours.
- **Security records:** the companies that run our servers keep request records, including internet (IP) addresses. Wrong demo codes and invite codes are counted against a scrambled phone or network address, and deleted after 24 hours.
- **Messages from Help:** what you write, and the email you give so we can answer. We delete them a year after our last answer. Complaints are kept for 7 years after they close. If a message may be about someone's safety, we keep it and what we did for as long as the police or child protection may need it. If it turns out not to be about safety, it's deleted like any other message.

## If you have a family account
**About the parent:** name, email, scrambled password, authenticator link, phones you've logged in on, log-in times and IP addresses, and the documents you accepted.
**About the teen:** nickname, age band, avatar, username, scrambled PIN and the phones they've logged in on. We don't ask teens for an email, phone number, photo or location.
**What your family does:** tasks, notes, credits, lessons and results, what your teen sends you from a lesson, the line you write about why you chose a fund, the garden, example orders and deposits, and a log of approvals.
**Account details:** we don't ask for legal names, birth dates, addresses, bank accounts or tax file numbers. If your family typed any of these into an earlier version, we still hold what you typed. Your teen can't see it in the app. You can ask us to delete it.

We use all this only to run the app, keep it safe and answer you.

## Notifications
They're off unless you turn them on. Then we keep your phone's push address. Apple, Google, Mozilla or Microsoft delivers each message. The message is scrambled, so they can't read it.

## Where it's kept
Family records are stored in Sydney by Supabase. Netlify, in the United States, delivers the app. Both use other companies, mostly in the United States, and Supabase keeps some service logs in the European Union.

## Who can see it
You see everything for your family except your teen's PIN and what your teen writes to us. Your teen sees their own tasks, lessons, garden and example investments. When you pass a lesson, your family sees that you passed, not your score. Other families see nothing of yours. We look at a family only for support, safety or the law, and the app records each time.

## Seeing, fixing or deleting it
You or your teen can ask to see, correct or delete anything we hold, from [Help](/help/ask?kind=privacy). Your teen doesn't need to ask you first. We'll check who you are and answer within 30 days. It's free. If we say no, we'll tell you why.

A parent can also delete everything in Account, Family settings. We then keep a note with a random number, the date and how many teens there were. We also keep any complaint, and our own log if one of us opened your family to help, each for 7 years. If a message to us may be about someone's safety, we keep it, who it's about and what we did, even after the rest is deleted.

Before a big update we make a backup copy of everything. We only use it to repair the app, and we delete each copy after 30 days.

## Complaints
Tell us from [Help](/help/ask?kind=complaint). We'll answer in writing within 30 days. If you're not happy, you can contact the Office of the Australian Information Commissioner at oaic.gov.au or on 1300 363 992. Some small projects are outside the Privacy Act, so they may not be able to act, but you can always ask.

## Changes
We'll update this page before anything here changes, and long before any real money moves.$t$),
('terms', 'Terms and conditions', $t$What this early project is and isn’t, how to use it, and what to expect.$t$,
$t$These replace the longer terms while the app only uses example money. The longer ones described accounts that aren't open yet.$t$,
$t$## What this is
{{app_name}} is an early project that shows how a family investing app could work. Prices, payments, accounts and orders are examples. You can't buy a real investment here, and no money leaves your bank.

## What it isn't
We don't hold an Australian financial services licence. Nothing here is financial, tax or legal advice, or an offer to sell you anything. The lessons and fund pages are general information.

## Using it
- You must be 18 or older to make a family account, and be the parent or guardian of the teen you add. Teens are 13 to 17.
- Use made-up details in the example family. Don't enter real bank details, tax file numbers or ID.
- Never send us money. We'll never ask for it.
- Don't try to break in, copy other people's information or upset other people.

## Credits
Credits are points for tasks and lessons. They aren't money. They can't be bought, sold or cashed out.

## If something goes wrong
It's an early project, so screens may change, stop working or be reset. We'll take care, but we can't promise it's always available or free of mistakes. Nothing here takes away rights you have under Australian law.

## Stopping
You can stop at any time and delete your family's data in Account. We may close an account that's misused, and we'll tell you why unless that would put someone at risk.

## Before real money
We would write new terms, name who holds the money, and ask you to read and accept them first. Nothing you've accepted here signs you up for that.

## Questions and complaints
Write to us from [Help](/help/ask). Australian law applies.$t$),
('teen_guide', 'Teen privacy guide', $t$What we know about you, what your parent can see, and your rights.$t$,
$t$It's shorter, and says plainly what your parent can and can't see.$t$,
$t$## What this is
{{app_name}} is an early project. The money and prices are examples.

## What we know about you
- Your nickname, age band, avatar, username and PIN. Your PIN is scrambled, so nobody can read it.
- What you do here: tasks, notes, credits, lessons and your garden.
- The kind of phone you log in on, when, and its internet address. That helps us spot someone else using your login.
- What you write to us from Help.
- Your legal name and birth date, only if your parent typed them into an earlier version. Your parent can see those.

## What your parent can see
Your tasks, notes, credits, lesson results, garden and example investments, and anything you choose to send them from a lesson or a money question. They can set you a new PIN and log out your phones.
**They can't see** your PIN, what you write to us from Help, where you are, or anything else on your phone.

## If you need help
In danger now? Call **000**. To talk to someone any time, call **Kids Helpline on 1800 55 1800**. We aren't a crisis service and may not read messages straight away. If you tell us someone is being hurt, we may have to tell people who can help.

## Your rights
Ask us from [Help](/help/ask?kind=privacy) to see, fix or delete what we know about you. You don't have to ask your parent first. We'll answer within 30 days. If you told us someone may be hurt, we may have to keep that message. If you're not happy, you can contact the Office of the Australian Information Commissioner at oaic.gov.au.

## No tricks
No ads, no trackers, no chat with strangers. Notifications are off unless you turn them on.$t$)
), new as (
  insert into public.legal_documents (kind, version, title, summary, body, needs_acceptance, changes, effective_on)
  select d.kind, (select max(l.version) + 1 from public.legal_documents l where l.kind = d.kind), d.title, d.summary, d.body, d.kind <> 'teen_guide', d.changes, private.syd_today() from d
  returning kind, version, title, needs_acceptance
)
select kind, version, private.push_parents(f.id, 'terms', 'We''ve updated our ' || lower(new.title), 'Tap to see what changed.', null, '/parent/documents')
  from new left join public.families f on new.needs_acceptance and not f.is_demo and exists (select 1 from public.document_acceptances a where a.family_id = f.id);

-- Each must be true.
select kind, version, position('[FILL IN' in upper(body)) = 0 as no_blanks, body !~* 'practice|pre-launch|pledge' as plain
  from public.legal_documents l where version = (select max(version) from public.legal_documents x where x.kind = l.kind) and kind in ('privacy', 'terms', 'teen_guide');
commit;
