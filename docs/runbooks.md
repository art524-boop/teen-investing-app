# Runbooks

Short steps for a bad day. Start with **Owner, Today**: it lists what needs a look. Write down the time you
started and each thing you do. Never paste a password, PIN, code, address or birth date into a note or a message.

"Freeze" stops money leaving. It never stops a parent seeing their account. A person can always take the
next step below without a developer, except where it says **developer**.

## 1. The app is down
1. Open the app on a phone with Wi-Fi off. Open `/rest/v1/rpc/health` for the database's own answer.
2. Owner, Today, "Message to everyone": say what isn't working and that money is safe. Set it to end by itself.
3. Look at the status pages of the host and the database. If one of them is down, wait and update the message each hour.
4. If it began right after an update: runbook 7.
5. When it is back: take the message down, check Today for late jobs (they catch up by themselves), and answer messages.

## 2. A data breach, or it looks like one
1. Stop it: freeze the families involved, log their phones out, and change the secret that leaked (**developer**).
2. Keep the evidence. Don't delete anything. Save the times, the pages and the audit rows.
3. Follow `docs/compliance/breach-plan.md`. The assessment has a time limit set by law.

## 3. A wrong price
1. Owner, Money, "Prices": hold the fund. Orders for it wait; nothing fills at a held price.
2. Compare with the price source. If the source is wrong, tell them and keep the hold.
3. Release the hold only when two sources agree. Waiting orders then fill at the new price.
4. If an order already filled at the wrong price, don't edit it. Write to each family. A correcting trade is the
   broker's step and needs the licensee's yes.

## 4. Deposits are failing
1. Owner, Money: one family, or many at once?
2. One family: the app has already told them why and what to do. Answer if they write.
3. Many: check the payment provider's status page, then put up a message (runbook 1). Failed deposits are tried again
   by themselves; never add money by hand.
4. If money left a bank but isn't in the app, look for the bank's reference in the daily check. It is matched, not typed in.

## 5. A parent lost their authenticator
1. With a backup code they get straight back in. Ask them to try that first.
2. Without one they tap "Lost your authenticator?" after their password. It appears in Messages as urgent.
3. Owner, Find a family, "Lost authenticator". Check that the warning email went out. Write **to the email on file**
   and ask two things only the real parent knows, such as the month they joined and the name of a task.
   Never use a phone number or address given in the request.
4. Write how you checked, then approve or refuse. An approved request waits 3 days, then works for 7.
5. Afterwards withdrawals stay paused for 3 days. If the parent says it wasn't them: runbook 6.

## 6. A suspicious withdrawal, or "this wasn't me"
1. Owner, Find a family: freeze money out. Do this first, ask questions second.
2. Ask the parent to change their password and tap "Log out every other phone".
3. Look at History for a new phone, a new bank account or a new authenticator just before it.
4. If the money has gone to the bank, tell the payment provider at once and give them its reference.
5. Unfreeze only after the parent answers from the email on file. If someone else got in: runbook 2.

## 7. Undo an update (**developer**)
1. Publish the last good deploy again. This takes a minute and changes no data.
2. Leave the database alone. Migrations only add things, and the version before still works on them.
3. If a `golive` script was run, its undo sits beside it in `supabase/golive/`.
4. Write down what broke, and add a test for it before trying again.

## 8. A provider stops working (bank, broker, prices, identity, email)
1. Nothing is lost: orders, payments and emails wait and are sent again, once each.
2. Put up a message if families will notice.
3. If it lasts more than a day, tell the licensee. Choosing another provider is a decision, not a runbook.

## 9. The founder isn't available
1. The person named in the licensee's plan takes over. They need their own login; never share one.
2. The app keeps running by itself: prices, plans, statements and reminders don't need a person.
3. Every day: look at Today and Messages, and answer anything urgent. Freeze if in doubt.
4. Don't publish documents, change fees or approve updates until the founder or the licensee says so.

## Practice runs
| Date | Which | What happened |
|---|---|---|
| 25 December 2026 | 5, lost authenticator | Walked on the local copy from the parent's phone and the owner's screen: asked, checked, approved, waited, finished. Found that the wait could be finished long after approval; approvals now run out after 7 days |
| 25 December 2026 | 1, message to everyone | Put up and taken down on the local copy. It shows before logging in |

Run one each quarter, and add a row.
