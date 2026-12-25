-- DRAFT. NEEDS LEGAL REVIEW. Publishes nothing.
-- Puts new wording for the privacy policy, the terms and the teen guide into Owner, Documents as drafts. No family can
-- see a draft. Yesh reads them there, changes what the lawyer wants changed, and taps Publish. Parents then read what
-- changed and accept the new versions (all but the teen guide) before they next invest.
-- Run it after migration 071, after the new app is live AND after the live checks pass: version 0.10.0 has no link to
-- accept a new version. If 0.10.0 ever has to come back later, run stage15_legal_undo.sql.
-- It stops if a draft is already there, so it can never write over Yesh's own edits.
-- Replaces the draft in pull request 26 (its sections are included here).
begin;
do $$ begin
  if to_regclass('private.legal_drafts') is null then raise exception 'Apply migration 071 first.'; end if;
  if exists (select 1 from private.legal_drafts where kind in ('privacy', 'terms', 'teen_guide')) then raise exception 'There are drafts in Owner, Documents already. Publish or clear them first.'; end if;
  if (select max(version) from public.legal_documents where kind = 'privacy') <> 3 or (select max(version) from public.legal_documents where kind = 'terms') <> 2
     or (select max(version) from public.legal_documents where kind = 'teen_guide') <> 2 then raise exception 'The live documents are not the versions this was written from.'; end if;
end $$;

insert into private.legal_drafts (kind, title, summary, changes, body) values
('privacy', 'Privacy policy', 'What we collect, why, who can see it, how to see, correct or delete it, and how to complain.',
$t$We now say who runs the app and how to reach us.
We say exactly what we keep after an account closes or is deleted, and for how long. If your family ever added money, money records and who they belong to are kept for 7 years from that day.
We list the new details we ask for: what the account is for, where the money comes from, other names, and whether you hold an important public role. We also list phones you've logged in on and messages you send us.
We say why we ask for each kind of information, and what happens if you don't give it.
We explain how you or your teen can see, correct or delete information, how to complain, which decisions a program makes, and which companies overseas handle information.
We correct what we said about notifications: the companies that deliver them can't read them.$t$,
$t$## Who we are
{{app_name}} is run by [FILL IN: legal name and ABN] ("we" and "us"). You can reach us from Help, by email at [FILL IN: email address] or by post at [FILL IN: postal address]. You don't need to be logged in.

{{app_name}} doesn't hold an Australian financial services licence yet. Until a licence is in place, prices are examples and no real money moves.

This policy is for parents. Teens have their own shorter guide.

## Summary
We collect what we need to open and run your family's investment account, and to keep it secure. We never sell your information, show ads or use third-party trackers.

## About you (the parent)
- Your name, email address, password (stored scrambled by our sign-in provider, never seen by us) and the authenticator app link used for two-step sign-in.
- **For account opening:** your legal name, any other names you've used, date of birth, residential address, mobile number and tax residency.
- **For safety checks financial businesses make:** what the account is for, where the money comes from, and whether you hold an important public role. You choose from lists.
- **Identity check:** the result (pending, verified, needs more information or failed) and when it happened.
- **Bank account for PayTo and withdrawals:** we keep the account name, BSB and the last 3 digits of the account number only. Today the full number isn't sent to us. When real payments start, it will go to our payments provider, because a payment can't be made without it. We'll name that provider here first.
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
Tasks and approvals, notes, shout-outs and task ideas, credits, quiz answers and scores, deposits, withdrawals and what each one is for, orders, holdings, milestones and plans, garden choices and the words on the garden sign, and a log of every approval and money action (who, what, when and how much).

## When you write to us
Help messages, complaints and feedback from you or your teen. We don't show you what your teen wrote, or your teen what you wrote. If you write without logging in, we keep the email address you give us so we can answer.

If you ask for an invitation, we keep your email address until you ask us to remove it, or for one year. If you don't confirm it, we delete it after 7 days.

## Notifications
If you or your teen turn on notifications, we keep the phone's push address. Apple, Google, Mozilla or Microsoft delivers it, depending on the phone and browser. Each message is scrambled (encrypted) before it leaves us, so they can't read it. They can see that a message was sent, when, roughly how long it was and which phone it was for. We also keep a weekly summary for parents.

## Records that keep the app safe
App errors (with emails, ids and long numbers blanked out), and records of wrong invite codes, PINs or demo codes from a device or network, used to block guessing for 15 minutes and deleted after 24 hours. App errors are deleted after 90 days.

When you or your teen log in, our sign-in service keeps the IP address, the kind of phone and browser, and the time, to spot someone else using your account. We remove what we hold when your family's data is deleted. The companies listed below also keep request records of their own, including IP addresses, for security, for as long as their own rules say.

## Why we ask, and what happens if you don't tell us
- **Your name, email, password and authenticator:** to log you in, keep other people out and reach you. Without them you can't have an account.
- **Your legal name, other names, date of birth, address, mobile and tax residency:** to check who you are and open the investment account. Without them we can't open it, so you can't add money or invest. Tasks, lessons and credits still work.
- **What the account is for, where the money comes from, and public roles:** safety checks that financial businesses make to stop crime. Without them we can't open the investment account.
- **Your teen's nickname, age band, avatar, username and PIN:** to run their space, suit it to their age and log them in. Without them we can't add your teen.
- **Your teen's legal name, date of birth, and your relationship to them:** to open the account in trust for them and let them take it over at 18. Without them we can't open it.
- **Whether you'll give a tax file number:** you must choose an answer, but giving a number is up to you. Without one, tax may be taken from some payments. The terms explain this.
- **Your bank account:** for PayTo and withdrawals. Without it you can still add money by bank transfer, but you can't use PayTo, a steady plan or withdraw.
- **What a withdrawal is for:** to have a record that the money was used for your teen. Without it the app doesn't send the withdrawal.
- **What your family does in the app:** to run it and keep correct records. Notes, ideas and shout-outs are up to you.
- **Phones, log-in records and app errors:** to spot someone else and fix faults. They are kept automatically, and the app can't run safely without them.
- **Messages you send us:** to answer you. If you write without logging in and leave no email address, we can't reply.
- **Notifications:** only if you turn them on. Everything else works without them.

## Where it's stored, and who handles it overseas
Your family's records are stored in Sydney, Australia, by Supabase. Some information is handled outside Australia by these companies, only to run the service:
- **Netlify** delivers the app to your phone. It is based in the **United States**, and it and its providers keep request and security records there, including IP addresses. Some requests pass through servers in other countries, near the person using the app. It doesn't hold your family's records.
- **Supabase** runs our database and sign-in. Your records and their backups are stored in Sydney. Some steps, such as a teen logging in or a parent setting a PIN, run on the Supabase server nearest to the person using the app. For someone overseas, that can be in another country. It has companies in the **United States** and **Singapore**, and support staff around the world who can reach records only when support or security needs it. It keeps its service logs, which can include IP addresses, in the **European Union**. Emails from its sign-in service, such as password resets, are sent from the **United States**.
- **Apple, Google, Mozilla or Microsoft** delivers notifications, only if you or your teen turn them on. They are based in the **United States**. They can't read the messages.

Netlify and Supabase use other companies to run their own services, nearly all in the United States. Each publishes its list, at netlify.com/legal/subprocessors and supabase.com/legal/subprocessors.

We'll update this list before we add a company or a country.

## Who can see it
- **You** see everything for your family, except your teen's PIN and what your teen writes to us from Help.
- **Your teen** sees their own tasks, credits, learning, garden and investments in dollars. They can't see legal, tax or bank details.
- **Other families** can't see anything about yours.
- **{{app_name}} staff** can access the database to run the app and check identities. We look at family data only when needed for support, safety or the law. The app records each time one of us opens a family.
- **Service providers** (Supabase, Netlify, and later our payments, identity-check and broker partners) process data only to run the service.

## Decisions made by a program
Some decisions are made by a computer program, or with its help. This is what each one uses.

**Made by a program on its own:**
- **Making withdrawals wait.** Withdrawals wait 24 hours after you change your bank account, and 72 hours after you replace a lost authenticator. This uses the time of the change.
- **Pausing log-ins.** Five wrong PINs pause a teen's log-in for 15 minutes, or until a parent unlocks it. Five wrong PINs turn off a parent's PIN until they log in in full. Too many wrong tries from one phone or network are paused for 15 minutes. This uses the number of wrong tries, and a scrambled phone or network address.

**A program does part of the work, and a person decides:**
- **Checking a large withdrawal.** If a large withdrawal is asked for soon after both a new PIN and a new bank account, a program holds it. One of us then looks at it and decides whether it is paid. This uses the dates of those changes and the amount.
- **Checking who you are.** Today one of us does this. When we use an identity-check company, its program will compare your legal name, date of birth and address with other records, and answer yes, no or that we need more information. A no is never final: one of us will look at it if you ask.

You can ask a person to look at any of these, from Help. No program chooses your investments, and we don't score or rank families or teens.

## Seeing, correcting or deleting your information
- You can see most of your family's information in the app, and download your records from Account.
- To get a copy of anything else we hold about you or your teen, to correct something that's wrong, out of date or incomplete, or to ask us to delete something, write to us from Help. You don't need to be logged in.
- We'll check who you are before we share, change or delete anything, and reply within 30 days. There's no charge to ask.
- If we say no, we'll tell you why in writing and how to complain. You can also ask us to keep a note with the information saying you think it's wrong.
- Your teen can ask for all of this too, including to have their information deleted, from Help in their own app. We answer them ourselves, within 30 days. If we have to keep something, such as money records, we tell them what and why.

## Complaints
If you think we've mishandled your or your teen's information, tell us from Help and choose a complaint.
- We'll confirm we've received it within 1 business day.
- We'll answer in writing within 30 days, saying what we found and what we'll do.

If you're not happy with our answer, or 30 days have passed, you can complain to the Office of the Australian Information Commissioner at oaic.gov.au or on 1300 363 992. It usually needs to be within 12 months of what happened.

## Deleting your data, and what we keep
In Account, "Delete our family's data" removes your logins, your teens' logins and your family's information from the app, and signs out every phone. It works once there is no money left in the account. If there is, close the account first: the app takes you through it, and it closes 7 days after you confirm.

**If your family never added money,** we keep a note that a family was deleted: a random number, the date and how many teens there were. If one of us ever opened your family to help you, our own staff log keeps that it happened and why, under a short code instead of your name.

**If your family ever added money,** we also keep these for 7 years from the day the account closes or your data is deleted. That is the time financial businesses are generally asked to keep records:
- orders, deposits, withdrawals and what each one was for, payments from funds, statements, and the log of money actions
- which documents you accepted, and when
- who the records belong to: your and your teens' legal names and dates of birth, your home address, and the name, BSB and last 3 digits of your bank account.

They are locked away from the app, used only if the law or a question about your account needs them, and deleted when the 7 years end. We don't keep your email, mobile, nicknames, tasks, credits, lessons or garden, or your answers about what the account is for, where the money comes from and public roles.

**If your teen takes over their account at 18,** it moves to their own login. We keep a copy of the same records from the years you were trustee, for 7 years from the day it moves.

**If you ever made a complaint,** we keep what was written for 7 years after it is closed, or after our last answer. When your family's data is deleted, your login and family are taken off it. If you complained without logging in, the email address you gave us stays with it. Other help messages go when your family's data is deleted, or a year after our last answer. If you wrote without logging in, that is a year after our last answer too.

## Questions
Write to us from Help or at [FILL IN: email address]. You don't need to be logged in.$t$),
('terms', 'Terms and conditions', 'The agreement between you and {{app_name}} for your teen''s account.',
$t$We say who runs the app, and that no real money moves until a licence is in place.
Your teen's account is a trust. Money you add is a gift to your teen, withdrawals are only for your teen, and you say what each one is for.
A milestone decides when money already in your teen's account is invested. It isn't extra money.
From 18, your teen can take over the account without your approval.
Closing your account: money records, and who they belong to, are kept for 7 years from the day it closes, if your family ever added money.
We may ask what the account is for and where the money comes from.
Withdrawals wait 24 hours after a change of bank account, and 72 hours after a lost authenticator is replaced.
We added: how selling works, how PayTo agreements work, tax file numbers, tax on the account, what happens if a parent dies, can't make decisions or separates, when we can pause or close an account, what we're responsible for, getting documents electronically, complaints, and which law applies.
We'll give at least 30 days' notice of changes to these terms, and you can close your account at no cost if you don't agree.$t$,
$t$## Who we are, and where things stand
These terms are between you and [FILL IN: legal name and ABN] ("we" and "us"), which runs {{app_name}}. You can reach us from Help, by email at [FILL IN: email address] or by post at [FILL IN: postal address].

{{app_name}} doesn't hold an Australian financial services licence yet. Until a licence is in place, prices are examples and no real money moves. Nothing is taken from your bank, no real fund units are bought and nothing is paid out. Please don't send us any money.

The parts of these terms about money, investing and tax describe how the account works. They cover real money only once a licence is in place and we've told you so.

## Who can open an account
You must be 18 or older, live in Australia, and be the parent or legal guardian of the teen. Your teen must be 13 to 17. You open the account as trustee for your teen: the account name is "[your name] ATF [your teen's name]".

## Whose money it is
Your teen's account is a trust. You are the trustee: you hold the account and make the decisions. Everything in it belongs to your teen.
- **Money you add is a gift to your teen.** You can't take it back for yourself.
- **You act for your teen's benefit.** You choose the funds, and you decide when to buy, sell or withdraw, for them.
- **At 18 it is theirs to take over.** See "When your teen turns 18".

## Checking your identity
We must verify your identity before money can move. You give us your legal name, any other names you've used, date of birth, residential address, mobile number and tax residency. You also tell us what the account is for, where the money comes from and whether you hold an important public role. Until the check is complete, deposits wait as "pending" and withdrawals are not available.

## Your cash account
Each teen's account has a cash account. Money you add arrives there once it clears, and you can invest it, or withdraw it for your teen.

## Adding money
- **PayTo:** we take the amount from your nominated bank account, under an agreement you approve. It usually clears within minutes.
- **Bank transfer:** you send money using the account details and reference shown in the app. It clears once it arrives.
- A deposit can be requested, pending, cleared or failed. A failed deposit moves no money.

## Your PayTo agreement
- The first time you use PayTo, or turn on a steady plan, we send an agreement to your bank. Nothing is taken until you approve it in your own banking app.
- It shows who is asking, the most that can be taken and how often. We never take more than that.
- We take only what you ask for: an amount you add in the app, or a steady plan deposit on its due day.
- You can see, pause or cancel it at any time, in Money or in your banking app. That stops new deposits and pauses a steady plan. It doesn't sell anything or close the account.
- To raise the limit or take money more often, we need your approval again.
- If there isn't enough in your bank account, the deposit fails. Your bank may charge you its own fee.
- If you think a payment was wrong, tell us from Help or tell your bank. If it was our mistake, we'll put it right.

## Withdrawals
Money you withdraw must be used for your teen, like a school trip, a course, health costs or savings in their own name. Don't use it for things you'd have to pay for anyway, like food and housing. We ask what each withdrawal is for and keep your answer with the record.

Withdrawals are paid only to your nominated bank account. We store its name, BSB and the last 3 digits of the account number. If a withdrawal fails, the money returns to the cash account. Withdrawals wait 24 hours after you change your bank account, and 72 hours after you replace a lost authenticator. We may look at a large one before it is paid.

## Buying and selling
- Only you can buy or sell. Your teen can't.
- Orders go through on trading days, from 10 am to 4 pm Sydney time. Trading days are Monday to Friday, except market holidays. The market closes early on a few days a year. Outside those hours an order waits for the next open.
- You can cancel a waiting order until it goes through. Milestone orders and reinvested fund payments can't be cancelled, so check the amount before you approve a milestone.
- Each fund in an order must be at least the minimum shown in the app.
- Orders go through at the market price at that time, which may differ from the price you saw.
- Sometimes an order can't be filled, or only part of it can. We tell you, and money that wasn't used goes back to the cash account.
- You can sell a fund your teen's account holds, in part or in full. Before you confirm, the app shows the fee and the day the money arrives. That is usually 2 business days after the sale, in the cash account. It still belongs to your teen.

## Fees
The brokerage fee is shown before you confirm an order and on its confirmation. It is currently $0. Fund managers charge fees inside their funds, shown in each PDS. We will tell you at least 30 days before any fee goes up.

## Tax file numbers
Giving a tax file number (TFN) is your choice. We don't store it. Once we're licensed, if the broker has no TFN or exemption for the account, it may have to take tax out of payments from the funds (distributions) at the top tax rate plus the Medicare levy. Tax taken this way can usually be claimed back in a tax return.

Whose number the account needs depends on how the trust is set up. We'll tell you which one before we ask for it, and before real money is handled. Some rules are different for children under 16, and they may not cover an account held in trust.

## Tax on the account
Payments from funds, and gains from selling, may need to go in a tax return, even if the money stays in the account. Whose tax return depends on who the investments really belong to and how the trust is set up. People under 18 can pay a higher rate of tax on some investment income.

We give you a tax summary each year to help. This is general information, not tax advice. The Australian Taxation Office (ato.gov.au) or a registered tax agent can tell you what applies to your family.

## Credits and milestones
Credits are points your teen earns for tasks and learning. They are not money and can't be withdrawn. You choose the amount for each milestone, and one credit stands for $1 of it. When your teen reaches a milestone and you approve it, that amount is invested from the cash account.

Money in the cash account already belongs to your teen. So a milestone decides when that money is invested. It isn't extra money, and your teen doesn't lose anything if a milestone takes longer.

## Your teen's access
Your teen logs in with a username and PIN and can see their investments in dollars. They can't buy, sell, add money, withdraw or see your legal, tax or bank details.

## When your teen turns 18
From their 18th birthday, your teen can move the account into their own name. They make their own login, we check their identity, and they accept these terms themselves. They don't need your approval. Nothing is sold.

Your teen's legal name and date of birth decide when this can happen. Once the account is set up you can't change them yourself. If one is wrong, ask us from Help and we'll fix it with you.

We tell you both before the birthday, and we tell you when they start. Once they start, you can't withdraw money or close the account until it has moved. Until your teen takes over, you stay the trustee.

## If something happens to you
If you die or can't make decisions for yourself, the money still belongs to your teen. When we're told, we pause withdrawals, and other parts of the account if that's needed to protect it. We ask for proof, such as a death certificate or a court order. We then work with the person the law allows to take over as trustee. If your teen is 18 by then, they can take over the account themselves.

If your teen dies, tell us from Help. What's in the account belongs to their estate. We pause it and explain what is needed.

## If parents separate or disagree
The parent or guardian who opened the account stays its trustee, and must still act only for the teen. If another parent or guardian gives us good reason to believe there is a dispute about the account, we may pause withdrawals while it is sorted out. We follow court orders. We can't decide family disputes.

## When we can pause or close an account
We may pause an account, or part of it, if we reasonably believe it is needed to:
- protect you or your teen
- stop fraud, or fix a wrong payment
- check your identity
- follow the law or a court order.

We pause only as much, and for as long, as we need to. We'll tell you why, unless the law stops us, and you can ask a person to look at it again.

We may close an account if you seriously break these terms and don't fix it after we ask, if the law requires it, or if we stop running the service. We'll give you at least 30 days' notice and help you move or withdraw the money for your teen, unless the law requires us to act sooner. What's in the account stays your teen's.

## Closing your account
You can close the account at any time from Account, at no cost. The app takes you through selling and withdrawing first. That money still belongs to your teen. The account closes 7 days after you confirm, and you can stop it before then. "Delete our family's data" is for a family with no money left in the account.

Both remove your family's information from the app. If your family ever added money, we keep the money records and who they belong to for 7 years from the day the account closes or your data is deleted. That is the time financial businesses are generally asked to keep records. Our privacy policy lists exactly what is kept.

## What we're responsible for
We must provide the service with due care and skill. If you or your teen lose money because we broke these terms, were careless or broke the law, we're responsible for that loss.

We aren't responsible for:
- investments going down in value, when we did what you asked
- a loss caused by something outside our reasonable control, if we took reasonable steps to prevent it and put it right
- the part of a loss that you caused, for example by sharing your password or PIN.

Consumer law, including the Australian Consumer Law and the ASIC Act, gives you rights that can't be taken away. Nothing in these terms excludes, limits or changes them.

## Getting documents electronically
You agree that we can give you documents and notices electronically: in the app, by email or by notification. This includes these terms, order confirmations, statements and notices of changes. Please keep your email address up to date. You can download your statements and records at any time.

You can change your mind or ask for a paper copy, from Help. We'll post you anything the law says you can have on paper.

## Changes to these terms
We may change these terms to follow the law, fix a mistake, keep the app secure, or change how the service works. We'll tell you in the app at least 30 days before a change starts, and say what is changing. We'll give less notice only if the law or your security needs it.

If you don't agree, you can stop using the service or close your account at no cost. You will be asked to accept the new version before you next invest. You can still withdraw for your teen without accepting it. A change never takes away what your teen already owns.

## Complaints
If something isn't right, tell us first: [make a complaint](/help/ask?kind=complaint). You can also email [FILL IN: email address]. You don't need to be logged in. We'll confirm we've received it within 1 business day and answer in writing within 30 days. It's free.

We're not yet a member of an outside complaints service, because we don't hold a licence yet. We'll name the service here before real money is handled. If your complaint is about personal information, our privacy policy says who else you can go to.

## Which law applies
These terms follow Australian law, including the law of the state or territory where you live. You can use the courts there. If a court finds that one part of these terms can't be used, the rest still applies.$t$),
('teen_guide', 'Teen privacy guide', 'A short guide for teens about what the app keeps.',
$t$We list what your parent can see and do. We say how you can see, fix or delete your information yourself, what stays after your family's data is deleted, and where your information is kept. We also say why we need your information, and that the companies that deliver notifications can't read them.$t$,
$t$## Who we are
{{app_name}} is run by [FILL IN: legal name]. You can write to us from Help any time.

## What the app knows about you
- Your nickname, age band, avatar, username and PIN. Your PIN is scrambled, so nobody can read it.
- What you do in the app: tasks, notes, credits, quizzes and your garden.
- Your parent also gave us some details to open your investment account, like your legal name and date of birth. Your parent can see these. They aren't shown in your app.
- The kind of phone you log in on, and when. We also keep your internet address (IP address) from when you log in, to spot someone else using your login.
- If you turn on notifications, an address for your phone, so they can reach it.
- Messages you send us from Help. Your parent can't see what you wrote.

## What your parent can see and do
**They can see:**
- your tasks, notes, ideas and shout-outs
- your credits, lessons and quiz scores
- your garden and the words on its sign
- the money in your account
- your username, and which phones you're logged in on.

**They can:**
- approve tasks, and choose what they're worth
- add money, buy, sell and take money out for you
- set you a new PIN, unlock your login and log out your phones
- take down the words on your garden sign
- close your account, or delete your family's data, once there's no money left in it.

**They can't see:**
- your PIN
- messages you send us from Help
- where you are, or anything else you do on your phone.

## Whose money it is
It's yours. Your parent looks after it until you're 18, and can only take money out for you. Money they add is a gift to you.

A milestone decides when that money is invested. It's yours either way.

Right now the prices are examples and no real money moves. We'll tell you when that changes.

## What you see
You can see every dollar in your account: what your funds are worth, what was put in, and every order. Only your parent can buy, sell, add money or change plans.

## What the app asks you for
Only your nickname, age band, avatar, username and PIN. It doesn't ask for your email address, phone number, photos or location.

## Why we need it
Your nickname, age band, avatar, username and PIN run your space and log you in. Without them you can't have one. Your legal name and date of birth are for opening your investment account. Notes, ideas and notifications are up to you.

## When a program decides
If you get your PIN wrong 5 times, a program pauses your login for 15 minutes. Your parent can unlock it sooner. If something doesn't look right, ask us from Help and a person will check.

No program scores you or compares you with other teens.

## Notifications
You choose whether to turn them on. Apple, Google, Mozilla or Microsoft delivers them, depending on your phone and browser. The messages are scrambled, so those companies can't read them. They can see that a message was sent, and when.

## Who can see your stuff
You, and your parent for the things listed above. Only we read the messages you send us from Help. Other families can't see anything. We only look if we need to help you, fix something, keep someone safe or follow the law.

## Where it's kept
In Sydney, Australia. Some companies that help run the app work from other countries, mostly the United States, so some information goes there too. The privacy policy lists them.

## Seeing it, fixing it, deleting it or complaining
You can see most of it in the app. To get a copy, fix something that's wrong, have something deleted or complain, write to us from Help. You can do this yourself. You don't have to ask your parent first.

We'll answer you within 30 days. If we can't do what you ask, we'll tell you why. For example, we have to keep some money records. If you're still not happy, you can contact the Office of the Australian Information Commissioner at oaic.gov.au.

## If your family's data is deleted
Your parent can delete your family's data once there's no money left in the account. Your garden, tasks, credits, lessons, nickname and login all go.

If money was ever added, some things stay locked away for 7 years from that day, because that's how long financial businesses are generally asked to keep records. They are the money records and who they belong to: legal names, birth dates, your home address and part of your parent's bank account number. If you or your parent ever made a complaint, we keep that too, for 7 years after it's closed, without your login. Nobody can see any of this in the app, and it's deleted when the time is up.

## At 18
From your 18th birthday you can move your account into your own name. You don't need your parent's approval. Look in Me, under "When I turn 18".$t$);
commit;
