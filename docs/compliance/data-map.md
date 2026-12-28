# Data map

Every kind of personal information the app holds: why, who can see it, where it goes, and when it goes.
Kept with the code so a change to one is a change to both.

Everything is stored in the database's Sydney region. "Server only" means no phone can read it, not even the parent's.

| What | Why | Who can see it | Where it goes | When it is deleted |
|---|---|---|---|---|
| Parent's email, first name | Logging in, writing to them | The parent; the owner sees a masked email | The email sender, once there is one | With the family |
| Password, authenticator secret | Logging in | Nobody. Stored scrambled or encrypted by the sign-in service | Nowhere | With the login |
| Parent PIN, backup codes | Quick unlock; getting back in | Nobody. Only a scrambled copy is kept | Nowhere | When replaced, or with the family |
| Teen's nickname, age, avatar, username | The teen's own space | The teen, their parent | Nowhere | With the family |
| Teen's PIN | Logging in | Nobody. Only a scrambled copy is kept | Nowhere | When replaced, or with the family |
| Parent's legal name, birth date, address. Not asked for now (`ask_details` is off) | We'll need this to open an investment account | The parent. The owner sees results, not details | The identity checker, once there is one | 7 years after closing, if money was ever added. Otherwise with the family |
| Parent's other names, mobile, tax countries, public role | The same | The same | The same | With the family |
| Teen's legal name and birth date. Not asked for now | The account is held for them | The parent | The broker, once there is one | 7 years after closing, if money was ever added. Otherwise with the family |
| What the account is for, where the money comes from | Safety checks financial businesses make | The parent | The licensee, once there is one | With the family |
| Email of someone asking for an invitation | Sending an invite code. Switched off for now | The owner | The email sender | Not confirmed in 7 days, after a year, or at once with the link in the email |
| Tax file number | Not collected. Only the choice "given", "later" or "not provided" | The parent | Nowhere | With the family |
| Bank account name, BSB, last 3 digits. Not asked for now | Paying money out | The parent | The payment provider holds the full number | 7 years after closing |
| What a withdrawal is for | The money belongs to the teen | The parent | Nowhere | With the money record |
| Tasks, notes, ideas, shout-outs, credits | What the app is for | The family | Nowhere | With the family |
| Lesson attempts and scores | Showing progress | The family | Nowhere | With the family |
| A parent's own lesson results | Taking the lessons their teen takes | The parent. Their teen sees which lessons they passed, never a score | Nowhere | With the family |
| "Explain it back" and questions sent from Learn | A reason to talk about it | The teen, their parent | Nowhere | With the family |
| "Why I chose this": a parent's line about a fund | The teen can read the reason | The family | Nowhere | With the family |
| Orders, payments, statements, tax parcels | Money records | The family; the owner by reference | The broker and payment provider, once there are ones | 7 years after closing |
| History of actions | Showing who did what | The parent | Nowhere | With the family, except money records |
| Signed-in phones: type and browser, last used | Spotting someone else | The parent | Nowhere | When logged out; a phone not seen for a year is forgotten |
| Help messages | Answering | The person who wrote, the owner | The email sender, if they weren't logged in | With the family, or a year after they are closed or last answered. Complaints: 7 years, without login or family once the family is deleted; a visitor's email stays with theirs |
| Messages that may be about someone's safety, and what was done about them | Getting help to someone, and showing what we did | The person who wrote; the people named to answer them. Not the parent | The police or child protection, if someone is in danger or they ask for it | As long as the police or child protection may need it, also when the family's data is deleted, with who it was about. The owner is asked once a year if it's still needed. If it wasn't about safety, a year after our last answer, like any other message |
| What was sent to and heard from payment, identity and broker providers: our ids, amounts, results | Matching their answers to ours | Server only | The provider, once there is one | With the family or teen |
| Log-in records: IP address, phone and browser, time | Spotting someone else | Server only | The sign-in service (Supabase), which also keeps request records of its own | Ours: with the login. Theirs: by their own rules |
| Staff log: which family was opened and why, under a short code | Showing who on our side looked | The owner | Nowhere | 7 years |
| Alerts | Telling people | The person | The phone's push service, encrypted: it can't read the message, only that one was sent, when and to which phone | 1 year |
| Emails waiting or sent | Telling people | Server only | The email sender | 90 days |
| Sign-in limits: scrambled phone or network address | Stopping guessing | Server only | Nowhere | 1 day |
| App errors, with names, amounts and addresses taken out | Fixing faults | The owner | Nowhere | 90 days |

**Never collected:** a teen's email, phone, photo or location; contacts; advertising ids. No outside analytics.

## Deleting
A parent can delete everything from Account, Privacy. Money is closed first, then the logins and family records go.
If the family ever added money, its money records move to a locked table: orders, deposits, withdrawals, statements, documents
accepted, and who they belong to (legal names, birth dates, home address, BSB and last 3 digits of the bank account).
No nickname, email, mobile, other names, tax countries, public role, account purpose, source of money, tasks or lessons. The number of years is a setting (`keep_records_years`, now 7). Jobs delete the rest on time by themselves.

## Backup copies
The rule: a backup copy is deleted after 30 days, and is only used to repair the whole app. Anything a family deleted after the copy was made is then deleted again before the app opens.

## Companies involved
| Company | What for |
|---|---|
| Supabase | Database and sign-in. Records and backups in Sydney; service logs in the European Union |
| Netlify | Serves the app's files. Holds no family data |
| Apple, Google, Mozilla or Microsoft, by phone and browser | Deliver alerts, encrypted |
| Identity, payment, broker, price and email providers | Not chosen yet |
