-- DRAFT. NEEDS LEGAL REVIEW. Publishes nothing.
-- Puts new wording for the privacy policy, the terms, the teen guide and the financial services guide into Owner, Documents as drafts. No family can
-- see a draft. Yesh reads them there, changes what the lawyer wants changed, and taps Publish. Parents then read what
-- changed and accept the new versions (all but the teen guide) before they next invest.
-- Run it after migration 071, after the new app is live AND after the live checks pass: version 0.10.0 has no link to
-- accept a new version. If 0.10.0 ever has to come back later, run stage15_legal_undo.sql.
-- It stops if a draft is already there, so it can never write over Yesh's own edits.
-- Replaces the draft in pull request 26 (its sections are included here).
begin;
do $$ begin
  if to_regclass('private.legal_drafts') is null then raise exception 'Apply migration 071 first.'; end if;
  if exists (select 1 from private.legal_drafts where kind in ('privacy', 'terms', 'teen_guide', 'fsg')) then raise exception 'There are drafts in Owner, Documents already. Publish or clear them first.'; end if;
  if (select max(version) from public.legal_documents where kind = 'privacy') <> 3 or (select max(version) from public.legal_documents where kind = 'terms') <> 2
     or (select max(version) from public.legal_documents where kind = 'teen_guide') <> 2
     or (select max(version) from public.legal_documents where kind = 'fsg') <> 2 then raise exception 'The live documents are not the versions this was written from.'; end if;
end $$;

insert into private.legal_drafts (kind, title, summary, changes, body) values
('privacy', 'Privacy policy', 'What we collect, why, who can see it, how to see, correct or delete it, and how to complain.',
$t$We now say exactly what we keep after an account is deleted, and for how long. If your family ever added money, money records and who they belong to are kept for 7 years.
We list the new details we ask for: what the account is for, where the money comes from, other names, and whether you hold an important public role. We also list phones you've logged in on and messages you send us.
We explain how to see or correct your information, how to complain, which decisions a program makes, and which companies overseas handle information.$t$,
$t$## Summary
We collect what we need to open and run your family's investment account, and to keep it secure. We never sell your information, show ads or use third-party trackers.

## About you (the parent)
- Your name, email address, password (stored scrambled by our sign-in provider, never seen by us) and the authenticator app link used for two-step sign-in.
- **For account opening:** your legal name, any other names you've used, date of birth, residential address, mobile number and tax residency.
- **For safety checks financial businesses make:** what the account is for, where the money comes from, and whether you hold an important public role. You choose from lists.
- **Identity check:** the result (pending, verified, needs more information or failed) and when it happened.
- **Bank account for PayTo and withdrawals:** the account name, BSB and the last 3 digits of the account number only. The full number never leaves your phone.
- **Parent PIN and backup codes:** scrambled copies (hashes) only.
- **Phones you've logged in on:** the kind of phone and browser, and when it was last used, so you can spot someone else.
- The documents you accepted, which version, and when.

## About your teen
- In the app your teen has a nickname, age band (13 to 17), avatar, username and PIN (turned into a scrambled password on our server).
- **For the account (entered by you, never shown to your teen):** your teen's legal name, date of birth and your relationship to them.
- **Tax file number:** we do not store tax file numbers. We only record whether you plan to provide one.
- **Phones your teen has logged in on**, in the same way as yours. You can see these and log them out.
- Your teen's app asks only for a nickname, age band, avatar, username and PIN. It doesn't ask your teen for an email address, phone number, photos or location.

## What your family does in the app
Tasks and approvals, notes, shout-outs and task ideas, credits, quiz answers and scores, deposits, withdrawals and what each one is for, orders, holdings, milestones and plans, garden choices, and a log of every approval and money action (who, what, when and how much).

## When you write to us
Help messages, complaints and feedback from you or your teen. We don't show you what your teen wrote, or your teen what you wrote. If you write without logging in, we keep the email address you give us so we can answer.

If you ask for an invitation, we keep your email address until you ask us to remove it, or for one year. If you don't confirm it, we delete it after 7 days.

## Notifications
If you or your teen turn on notifications, we keep the phone's push address. Notifications are delivered through Apple, Google or Mozilla's push services, which see the message we send. We also keep a weekly summary for parents.

## Records that keep the app safe
App errors (with emails, ids and long numbers blanked out), and records of wrong invite codes, PINs or demo codes from a device or network, used to block guessing for 15 minutes and deleted after 24 hours. App errors are deleted after 90 days.

When you or your teen log in, our sign-in service keeps the IP address, the kind of phone and browser, and the time, to spot someone else using your account. We remove what we hold when your family's data is deleted. The companies listed below also keep request records of their own, including IP addresses, for security, for as long as their own rules say.

## Where it's stored, and who handles it overseas
Your family's records are stored in Sydney, Australia, by Supabase. Some information is handled outside Australia by these companies, only to run the service:
- **Netlify** delivers the app to your phone. It is based in the **United States**, and it and its providers keep request and security records there, including IP addresses. Some requests pass through its servers in other countries, near the person using the app.
- **Supabase** runs our database and sign-in. Your records stay in Sydney, but it is based in the **United States** and its staff there can reach them for support and security. It also uses support staff in **Singapore**. Emails from its sign-in service, such as password resets, are sent from the **United States**.
- **Apple, Google or Mozilla** deliver notifications, only if you or your teen turn them on. They receive the text of each one. These services are run from the **United States**.

We'll update this list before we add a company or a country.

## Who can see it
- **You** see everything for your family, except what your teen writes to us from Help.
- **Your teen** sees their own tasks, credits, learning, garden and investments in dollars. They can't see legal, tax or bank details.
- **Other families** can't see anything about yours.
- **{{app_name}} staff** can access the database to run the app and check identities. We look at family data only when needed for support, safety or the law. The app records each time one of us opens a family.
- **Service providers** (Supabase, Netlify, and later our payments, identity-check and broker partners) process data only to run the service.

## Decisions made by a program
Some decisions in the app are made by a computer program, using the information named here:
- **Checking who you are.** We compare the legal name, date of birth and address you gave us, and the result can be yes, no, or that we need more information. A no is never final.
- **Holding a withdrawal.** Withdrawals wait for a while after you change your bank account or replace a lost authenticator. A large withdrawal soon after you set both a new PIN and a new bank account waits until a person has looked at it. This uses those dates and the amount.
- **Pausing log-ins.** Too many wrong codes pause log-ins for a while. This uses the number of wrong tries.

You can ask a person to look at any of these, from Help. No program chooses your investments, and we don't score or rank families or teens.

## Seeing and correcting your information
- You can see most of your family's information in the app, and download your records from Account.
- To get a copy of anything else we hold about you or your teen, or to correct something that's wrong, out of date or incomplete, write to us from Help. You don't need to be logged in.
- We'll check who you are before we share or change anything, and reply within 30 days. There's no charge to ask.
- If we say no, we'll tell you why in writing and how to complain. You can also ask us to keep a note with the information saying you think it's wrong.
- Your teen can ask too, from Help in their own app.

## Complaints
If you think we've mishandled your or your teen's information, tell us from Help and choose a complaint.
- We'll confirm we've received it within 1 business day.
- We'll answer in writing within 30 days, saying what we found and what we'll do.

If you're not happy with our answer, or 30 days have passed, you can complain to the Office of the Australian Information Commissioner at oaic.gov.au or on 1300 363 992. It usually needs to be within 12 months of what happened.

## Deleting your data, and what we keep
In Account, "Delete our family's data" removes your logins, your teens' logins and your family's information from the app, and signs out every phone. Closing your account does the same after the money is paid out. When a teen takes over their account at 18, it leaves your family in the same way.

**If your family never added money,** we keep a note that a family was deleted: a random number, the date and how many teens there were. If one of us ever opened your family to help you, our own staff log keeps that it happened and why, under a short code instead of your name.

**If your family ever added money,** we also keep these for 7 years, the time financial businesses are generally asked to keep records:
- orders, deposits, withdrawals, payments from funds, statements, and the log of money actions
- which documents you accepted, and when
- who the records belong to: your and your teens' legal names and dates of birth, your home address, and the name, BSB and last 3 digits of your bank account.

They are locked away from the app, used only if the law or a question about your account needs them, and deleted after 7 years. We don't keep your email, mobile, nicknames, tasks, credits, lessons or garden.

**If you ever made a complaint,** we keep what was written for 7 years after it is closed, or after our last answer. When your family's data is deleted, your login and family are taken off it. If you complained without logging in, the email address you gave us stays with it. Other help messages go when your family's data is deleted, or a year after our last answer. If you wrote without logging in, that is a year after our last answer too.

## Questions
Write to us from Help. You don't need to be logged in.$t$),
('terms', 'Terms and conditions', 'The agreement between you and {{app_name}} for your teen''s account.',
$t$Your teen's account is a trust. Money you add is a gift to your teen, withdrawals are only for your teen, and you say what each one is for.
From 18, your teen can take over the account without your approval.
Closing your account: money records, and who they belong to, are kept for 7 years if your family ever added money.
We may ask what the account is for and where the money comes from.
Withdrawals wait for a while after a change of bank account or authenticator.$t$,
$t$## Who can open an account
You must be 18 or older, live in Australia, and be the parent or legal guardian of the teen. Your teen must be 13 to 17. You open the account as trustee for your teen: the account name is "[your name] ATF [your teen's name]".

## Whose money it is
Your teen's account is a trust. You are the trustee: you hold the account and make the decisions. Everything in it belongs to your teen.
- **Money you add is a gift to your teen.** You can't take it back for yourself.
- **You act for your teen's benefit.** You choose the funds, and you decide when to buy, sell or withdraw, for them.
- **At 18 it is theirs to take over.** See "When your teen turns 18".

## Checking your identity
We must verify your identity before money can move. You give us your legal name, date of birth, residential address, mobile number and tax residency, and tell us what the account is for and where the money comes from. Until the check is complete, deposits wait as "pending" and withdrawals are not available.

## Your cash account
Each teen's account has a cash account. Money you add arrives there once it clears, and you can invest it, or withdraw it for your teen.

## Adding money
- **PayTo:** you agree to us taking the amount from your nominated bank account. It usually clears within minutes.
- **Bank transfer:** you send money using the account details and reference shown in the app. It clears once it arrives.
- A deposit can be requested, pending, cleared or failed. A failed deposit moves no money.

## Withdrawals
Money you withdraw must be used for your teen, like a school trip, a course, health costs or savings in their own name. Don't use it for things you'd have to pay for anyway, like food and housing. We ask what each withdrawal is for and keep your answer with the record.

Withdrawals are paid only to your nominated bank account. We store its name, BSB and the last 3 digits of the account number. If a withdrawal fails, the money returns to the cash account. Withdrawals wait for a while after you change your bank account or replace a lost authenticator, and we may look at a large one before it is paid.

## Orders
- Orders buy during market hours: Monday to Friday, 10 am to 4 pm Sydney time. Outside those hours an order waits for the next open.
- You can cancel a waiting order until it buys. Milestone orders can't be cancelled.
- Each fund in an order must be at least the minimum shown in the app.
- Orders buy at the market price at the time they fill, which may differ from the price you saw.

## Fees
The brokerage fee is shown before you confirm an order and on its confirmation. It is currently $0. Fund managers charge fees inside their funds, shown in each PDS. We will tell you at least 30 days before any fee goes up.

## Credits and milestones
Credits are points your teen earns for tasks and learning. They are not money and can't be withdrawn. A credit stands for $1 of your own pledge: when your teen reaches a milestone and you approve it, that amount is invested from the cash account. You decide every amount.

## Your teen's access
Your teen logs in with a username and PIN and can see their investments in dollars. They can't buy, sell, add money, withdraw or see your legal, tax or bank details.

## When your teen turns 18
From their 18th birthday, your teen can move the account into their own name. They make their own login, we check their identity, and they accept these terms themselves. They don't need your approval. Nothing is sold.

We tell you both before the birthday, and we tell you when they start. Once they start, money can't be withdrawn until the account has moved. Until your teen takes over, you stay the trustee.

## Closing your account
You can close the account at any time from Account. The app takes you through selling and withdrawing first. That money still belongs to your teen. "Delete our family's data" is for a family with no money left in the account.

Both remove your family's information from the app. If your family ever added money, we keep the money records and who they belong to for 7 years, the time financial businesses are generally asked to keep records. Our privacy policy lists exactly what is kept.

## Changes to these terms
We will tell you before we change these terms. You will be asked to accept the new version before you next invest.$t$),
('teen_guide', 'Teen privacy guide', 'A short guide for teens about what the app keeps.',
$t$We say what stays after your family's data is deleted, where your information is kept, and how to ask about it.$t$,
$t$## What the app knows about you
- Your nickname, age band, avatar, username and PIN. Your PIN is scrambled, so nobody can read it.
- What you do in the app: tasks, notes, credits, quizzes and your garden.
- Your parent also gave us some details to open your investment account, like your legal name and date of birth. Your parent can see these. They aren't shown in your app.
- The kind of phone you log in on, and when. Your parent can see this and log a phone out.
- Messages you send us from Help. Your parent can't see what you wrote.

## Whose money it is
It's yours. Your parent looks after it until you're 18, and can only take money out for you. Money they add is a gift to you.

## What you see
You can see every dollar in your account: what your funds are worth, what was put in, and every order. Only your parent can buy, sell, add money or change plans.

## What the app asks you for
Only your nickname, age band, avatar, username and PIN. It doesn't ask for your email address, phone number, photos or location.

## Notifications
If you turn them on, messages go through your phone's notification service (Apple, Google or Mozilla).

## Who can see your stuff
You and your parent, except messages you send us from Help: only we read those. Other families can't see anything. We only look if we need to fix something or keep someone safe.

## Where it's kept
In Sydney, Australia. Some companies that help run the app, like Netlify and Supabase, and your phone's notification service if you turn it on, are based in the United States, so some information goes there too.

## Seeing it, fixing it or complaining
You can see most of it in the app. To get a copy, fix something that's wrong or complain, write to us from Help, or ask your parent. We'll answer within 30 days. If you're still not happy, you can contact the Office of the Australian Information Commissioner at oaic.gov.au.

## Deleting
Your parent can delete your family's data. Your garden, tasks, credits, lessons, nickname and login all go.

If money was ever added, some things stay locked away for 7 years, because that's how long financial businesses are generally asked to keep records: the money records, and the legal names and birth dates they belong to. Nobody can see them in the app, and then they are deleted too.

## At 18
From your 18th birthday you can move your account into your own name. You don't need your parent's approval. Look in Me, under "When I turn 18".$t$),
('fsg', 'Financial Services Guide', $t$Who we are, what we do, how we are paid and how to complain.$t$,
$t$Complaints: we aren't a member of an outside complaints service yet, so the guide no longer sends you to one. You can now make a complaint from Help.
We say plainly that we don't hold a licence yet, so prices are examples and no real money moves.$t$,
$t$## About this guide
This Financial Services Guide (FSG) explains who provides {{app_name}}, what the service will do once licensed, how we and others are paid, and what to do if you have a complaint. You don't need to accept it.

## Who provides the services
{{app_name}} is a family investing app. A parent or legal guardian opens an account as trustee for their teen and invests in exchange-traded funds (ETFs) for them.

**Licence:** We don't hold an Australian financial services licence yet. Until a licence is in place, prices in the app are examples and no real money moves. This guide describes how the service is planned to work. We'll replace it before real money is handled, with the name and contact details of the licence holder.

## What the service will do once licensed
- It will arrange for you to buy units in the ETFs listed in the app, through a broker, for your teen's account.
- It will hold your cash and investments with a custodian, in the account name "[your name] ATF [your teen's name]".
- It will take deposits by PayTo or bank transfer, and pay withdrawals to your nominated bank account.
- It will give general information and education about investing. It will never give personal advice.

## General advice only
Anything we tell you is general information. It does not take into account your or your teen's objectives, financial situation or needs. Before you invest in a fund, read its Product Disclosure Statement (PDS) and Target Market Determination (TMD), which are linked on each fund's page.

## Documents you will receive
- A PDS and TMD for each fund.
- A trade confirmation for each order that buys.
- A monthly statement and an annual tax summary for each teen's account.

## How we are paid
- **Brokerage fee:** charged on each order you place. It is shown before you confirm and on the trade confirmation. It is currently $0.
- **Fund fees:** each fund's manager charges a management fee inside the fund, shown on the fund page and in its PDS. We do not receive any part of it.
- We do not pay or receive commissions for recommending a fund.

## Complaints
Tell us first: choose "Make a complaint" in Help. You don't need to be logged in. We will acknowledge your complaint within 1 business day and aim to resolve it within 30 days.

We're not yet a member of an outside complaints service. We'll name it here before real money is handled.

## Compensation arrangements
We'll describe the licence holder's insurance here before real money is handled.

## Your privacy
Our privacy policy explains what personal information we collect and how we handle it.$t$);
commit;
