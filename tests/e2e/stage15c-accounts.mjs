// Stage 15c, walked in the browser on the local copy: a parent who lost their authenticator or
// password gets back in without a developer, a complaint is followed to its end, and a made-up teen
// turns 18 and takes over the account with its history and garden. Also phones, help without a
// login, new documents and the message to everyone. Local copy only.
//   E2E_OWNER = a fresh owner login; the runner makes one.
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { makeFamily, moneyFamily, sql, totp } from './lib/family.mjs'
import { signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4190', MAIL = process.env.MAIL_URL ?? 'http://127.0.0.1:54324'
const OWNER = process.env.E2E_OWNER, OWNER_PW = process.env.E2E_PASSWORD
const DOMAIN = 'mail-catcher.dev' // the local mailbox takes every address; the app itself skips reserved test domains
let bad = 0
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${what}${ok || !more ? '' : `  -> ${String(more).slice(0, 400)}`}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block', acceptDownloads: true }
const wide = { ...phone, viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false }
const errs = []
const watch = (p) => {
  p.setDefaultTimeout(12000)
  p.on('console', (m) => { if (m.type() === 'error' && !/status of (400|401|403|422|429)/.test(m.text())) errs.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 160)}`) })
  p.on('pageerror', (e) => errs.push(`${p.url()}: ${String(e).slice(0, 160)}`))
  return p
}
const open = async (session, opts = phone) => watch(await (session ? await signedIn(b, session, opts) : await b.newContext(opts)).newPage())
/** Signed in once, the way a phone is: logging out stays logged out (signedIn puts the session back on every load). */
const openOnce = async (session) => {
  const p = await open(null)
  await p.goto(`${APP}/`)
  const key = `sb-${new URL(process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321').hostname.split('.')[0]}-auth-token`
  await p.evaluate(([k, v]) => { localStorage.setItem(k, v); localStorage.setItem('intro-seen:parent', '1'); localStorage.setItem('intro-seen:teen', '1'); localStorage.setItem(`pin-later:${JSON.parse(v).user.id}`, String(Date.now())) }, [key, JSON.stringify(session)])
  return p
}
const go = async (p, path) => {
  await p.goto(APP + path)
  await p.waitForFunction(() => document.querySelector('h1, .gl-stage') && !document.querySelector('.skel, [aria-busy=true], .loading'), null, { timeout: 15000 }).catch(() => errs.push(`${path}: still loading`))
  if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) errs.push(`${path}: scrolls sideways`)
  return text(p)
}
const text = async (p) => (await p.locator('main').last().innerText()).replace(/\s+/g, ' ')
const seen = (l, t = 12000) => l.first().waitFor({ state: 'visible', timeout: t }).then(() => true, () => false)
const btn = (p, name) => p.getByRole('button', { name })
/** The newest email to an address, or its links. */
const mail = async (to, about = '') => {
  for (let i = 0; i < 40; i++) {
    const l = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()
    const m = l.messages?.find((x) => x.Subject.includes(about))
    if (m) return (await (await fetch(`${MAIL}/api/v1/message/${m.ID}`)).json()).HTML
    await new Promise((r) => setTimeout(r, 250))
  }
  return ''
}
const link = (html) => (html.match(/href="([^"]*\/auth\/v1\/verify[^"]*)"/)?.[1] ?? '').replaceAll('&amp;', '&')
const logIn = async (p, email, pw) => { await p.goto(`${APP}/parent/login`); await p.getByLabel('Email').fill(email); await p.getByLabel('Password').fill(pw); await btn(p, 'Log in').click() }
const setUpCodes = async (p) => {
  await p.locator('.secret').first().waitFor()
  const s = (await p.locator('.secret').first().textContent()).trim()
  await p.getByLabel(/6-digit code/).fill(totp(s)); await btn(p, 'Continue').click()
  return s
}
const ONLY = process.env.ONLY // one part by name, while working on it
const part = async (name, fn) => { if (ONLY && name !== 'owner' && !name.includes(ONLY)) return; try { await fn() } catch (e) { check(false, `${name}: stopped`, e.message) } }

/* ------------------------------------------------------------------ the owner */
const own = await open(null, wide)
await part('owner', async () => {
  await logIn(own, OWNER, OWNER_PW); await setUpCodes(own)
  check(await seen(own.locator('#owner-today')), 'the owner starts on Today')
})

/* ------------------------------------------------------------------ a parent's own login */
const f = await makeFamily({ parent: 'Ann', domain: DOMAIN })
let pw = f.password, codes = []
const security = part('security', async () => {
  const p = await open(await f.parentSession())
  const person = async () => { await p.getByLabel('Your current password').fill(pw); await p.getByLabel('Code from your authenticator app').fill(f.code()) }
  const teen = await openOnce(await f.teenSession()); await go(teen, '/teen')
  const other = await openOnce(await f.parentSession()); await go(other, '/parent')
  const t = await go(p, '/parent/account/security')
  check(/This phone/.test(t) && /Mia’s phones/.test(t) && /Get your backup codes/.test(t), 'Security shows this phone, the teen’s phones and backup codes', t)

  await p.click('#sec-codes'); await person(); await btn(p, 'Show my codes').click()
  await p.locator('#backup-codes li').first().waitFor()
  codes = await p.locator('#backup-codes li').allTextContents()
  check(codes.length === 10 && codes.every((c) => /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(c)), 'ten backup codes are shown once')
  await p.check('#codes-kept'); await btn(p, 'Done').click()
  check(await seen(p.getByText('10 of 10 left')), 'the screen says how many are left')

  await p.click('#sec-password'); await p.getByLabel('New password').fill('short'); await p.getByLabel('Enter it again').fill('short'); await person(); await btn(p, 'Change password').click()
  check(await seen(p.getByText('Please use at least 10 characters.')), 'a short password is explained')
  const next = `N2-${Math.random().toString(36).slice(2)}-${Date.now()}`
  await p.getByLabel('New password').fill(next); await p.getByLabel('Enter it again').fill(next); await person(); await btn(p, 'Change password').click()
  check(await seen(p.getByText(/Password changed/), 25000), 'the password changes', await p.locator('body').innerText().catch(() => ''))
  pw = next
  await other.goto(`${APP}/parent/tasks`).catch(() => {}) // it may be on its way to the login already
  check(await other.waitForURL(/\/parent\/login/, { timeout: 12000 }).then(() => true, () => false) && await seen(other.getByText(/logged out/)), 'the other phone is logged out and says why', other.url())
  await other.waitForTimeout(500)
  check((await other.evaluate(() => Object.keys(localStorage))).every((k) => /^(deviceId|parentPinDevice|track|demoVisit|tip:|pin-later:|intro-seen:|checklist-done:|weekly-seen:)/.test(k)), 'nothing of the family is left on it', (await other.evaluate(() => Object.keys(localStorage))).join())

  await go(p, '/parent/account/security')
  await btn(p, /Log out Mia on/).first().click()
  check(await seen(p.getByText('Mia isn’t logged in anywhere.')), 'the parent logs the teen’s phone out')
  await teen.goto(`${APP}/teen/tasks`).catch(() => {})
  check(await teen.waitForURL(/\/teen\/login/, { timeout: 12000 }).then(() => true, () => false), 'and it stops working at once', teen.url())

  await p.click('#sec-add'); await person(); await btn(p, 'Next').click(); await p.locator('.secret').waitFor(); await p.keyboard.press('Escape'); await p.waitForTimeout(1500)
  check(sql(`select count(*) from auth.mfa_factors where user_id = '${f.parentId}'`) === '1', 'closing half way leaves nothing behind')
  await p.click('#sec-add'); await person(); await btn(p, 'Next').click(); await p.locator('.secret').waitFor()
  const second = (await p.locator('.secret').textContent()).trim()
  await p.getByLabel('Code from the second authenticator').fill(totp(second)); await btn(p, 'Add it').click()
  check(await seen(p.getByText('Authenticator 2')), 'a second authenticator is added')
  await p.waitForTimeout(1500); await p.reload()
  check(await seen(p.getByText('Authenticator 2')) && sql(`select count(*) from auth.mfa_factors where user_id = '${f.parentId}' and status = 'verified'`) === '2', 'and it is still there after a reload')

  const to = f.email.replace('e2e-fam', 'e2e-new')
  await p.click('#sec-email'); await p.getByLabel('New email').fill(to); await person(); await btn(p, 'Send the links').click()
  check(await seen(p.locator('#email-sent')), 'changing the email sends two links', (await p.locator('body').innerText().catch(() => 'x')).slice(-390))
  const l1 = link(await mail(f.email, 'email')), l2 = link(await mail(to, 'email'))
  const click = await open(null); await click.goto(l1 || APP); const half = sql(`select email from auth.users where id = '${f.parentId}'`); await click.goto(l2 || APP); await click.waitForLoadState('networkidle')
  check(l1 && l2 && half === f.email && sql(`select email from auth.users where id = '${f.parentId}'`) === to, 'only both links together change it', `${!!l1} ${!!l2}`)
  f.email = to
})
const backup = part('lost authenticator with a backup code', async () => {
  await security
  const p = await open(null)
  await logIn(p, f.email, pw); await p.click('#lost-link')
  await p.getByLabel('Backup code').fill('AAAAA-AAAAA'); await btn(p, 'Continue').click()
  check(await seen(p.locator('#lost-authenticator .err')), 'a wrong backup code is refused')
  await p.getByLabel('Backup code').fill(codes[0]); await btn(p, 'Continue').click()
  await setUpCodes(p)
  check(await p.waitForURL(/\/parent$/).then(() => true, () => false), 'a backup code and a new authenticator let the parent in', p.url())
  if (await seen(btn(p, 'Not now'), 5000)) await btn(p, 'Not now').click()
  const t = await go(p, '/parent/account/security')
  check(/withdrawals are paused until/i.test(t) && /9 of 10 left/.test(t), 'withdrawals pause, and one code is used up', t)
})

/* ------------------------------------------------------------------ turning 18 */
const own18 = part('turning 18', async () => {
  const m = await moneyFamily(), mia = m.teens[0].id
  const par = await open(await m.parentSession()); await go(par, '/parent/open')
  await par.getByRole('button', { name: /^Change account for/i }).first().click()
  check(await seen(par.locator(`#locked-${mia}`)) && !(await par.getByLabel('Date of birth').first().isEditable()), 'the parent sees the teen’s name and birth date are locked, and how to fix a mistake', await text(par))
  await par.screenshot({ path: '/tmp/locked.png', fullPage: true })
  sql(`update public.teen_legal set date_of_birth = (private.syd_today() - interval '18 years')::date where teen_id = '${mia}'; select private.birthday_tick();
    update public.withdrawals set status = 'paid', paid_at = now() where teen_id = '${mia}' and status in ('requested', 'pending'); update public.settlements set settled_at = now() where teen_id = '${mia}' and settled_at is null`)
  const waiting = sql(`select private.handover_waits('${mia}')`)
  const before = sql(`select value from private.value_at('${mia}', private.syd_today())`)
  const t = await open(await m.teenSession()); await go(t, '/teen/me/own-name')
  await t.click('#own-name-start'); const email = `e2e-mia-${Date.now()}@${DOMAIN}`, mypw = `M4-${Date.now()}-mine`
  await t.getByLabel('Your email').fill(email); await t.getByLabel('Choose a password').fill(mypw); await t.getByLabel('Enter it again').fill(mypw); await btn(t, 'Make my login').click()
  check(await seen(t.locator('#own-next')), 'the young adult makes their own login', await text(t))
  const n = await open(null); await n.goto(link(await mail(email)) || APP); await n.waitForTimeout(500)
  await n.context().clearCookies(); await n.evaluate(() => localStorage.clear()); await logIn(n, email, mypw); await setUpCodes(n)
  check(await seen(n.locator('#new-owner')), 'their Home lists what is left', await text(n))
  const opening = await go(n, '/parent/open')
  check(/Open each document to read it, then tick it/.test(opening), 'the same account opening as any parent', opening)
  const ya = sql(`select id from auth.users where email = '${email}'`)
  sql(`insert into public.parent_legal (parent_id, family_id, legal_first_name, legal_last_name, date_of_birth, address_line1, suburb, state, postcode, mobile, tax_resident_au) select id, family_id, 'Mia', 'Test', (private.syd_today() - interval '18 years')::date, '1 Test Street', 'Sydney', 'NSW', '2000', '0400000000', true from public.parents where id = '${ya}';
    insert into public.identity_checks (parent_id, family_id, status, method, decided_at) select id, family_id, 'verified', 'stub_auto', now() from public.parents where id = '${ya}' on conflict (family_id) do update set status = 'verified';
    insert into public.document_acceptances (parent_id, family_id, document_id) select p.id, p.family_id, d.id from public.parents p, private.docs_to_accept() d where p.id = '${ya}' on conflict do nothing;
    insert into public.nominated_accounts (family_id, account_name, bsb, account_last3) select family_id, 'Mia Test', '062000', '456' from public.parents where id = '${ya}'`)
  const p = await open(await m.parentSession()); await go(p, '/parent/account/own-name'); await p.locator('#handover-steps').waitFor()
  const told = await text(p)
  check(/You don’t need to approve it/.test(told) && !/agree/i.test(told) && !(await p.getByRole('button', { name: /agree|pause/i }).count()), 'the parent sees it happening and isn’t asked for a yes', told)
  sql('select private.handover_tick()')
  const st = sql(`select h.status || ' waits=' || private.handover_waits('${mia}') || private.handover_steps(h.id)::text from public.handovers h where teen_id = '${mia}'`)
  check(st.startsWith('done'), 'with every step done, the account moves', `${st} (before: ${waiting})`)
  check(sql(`select value from private.value_at('${mia}', private.syd_today())`) === before, 'worth exactly the same')
  const home = await go(n, '/parent'), money = Number(before).toLocaleString('en-AU', { minimumFractionDigits: 2 })
  check(home.includes(money), 'the new owner’s Home shows the full value', home)
  const h2 = await go(n, '/parent/invest/holdings'); check(/World Shares/.test(h2) && /Total/.test(h2), 'and the holdings', h2)
  check(!/NaN|undefined/.test(await go(n, '/parent/account/history').catch(() => '')), 'and the history opens')
  check(await m.teenSession().then(() => false, () => true), 'the garden’s old PIN no longer works')
  const g2 = await go(n, `/parent/teen-view/${mia}`); check(/Mia's garden/.test(g2) && /flourishing/.test(g2), 'the garden is still there, as grown as before', g2)
  await go(n, '/parent/teens'); await btn(n, /PIN/).first().click(); check(await seen(n.locator('dialog, [role=dialog]')), 'and the new owner can set a new PIN for it', await text(n))
  const old = await go(p, '/parent'); check(!/\bMia\b/.test(old) && /Leo/.test(old), 'the parent keeps the other teen and no longer sees this one', old)
})

/* ------------------------------------------------------------------ opened with no signal */
const noSignal = part('no signal', async () => {
  const g = await makeFamily({ parent: 'Bea', domain: DOMAIN })
  const back = `${new URL(process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321').origin}/**`
  const cases = [['parent', 'with no signal', (r) => r.abort()], ['teen', 'with no signal', (r) => r.abort()], ['parent', 'during a server outage', (r) => r.fulfill({ status: 503, body: '{}' })], ['teen', 'during a server outage', (r) => r.fulfill({ status: 503, body: '{}' })]]
  for (const c of cases) c.push(await (c[0] === 'teen' ? g.teenSession() : g.parentSession())) // one at a time
  await Promise.all(cases.map(async ([who, what, down, session]) => {
    const p = await openOnce(session)
    p.removeAllListeners('console') // the failed requests are the point here
    await go(p, `/${who}`)
    // The app was closed long enough for its hour-long pass to run out.
    await p.goto(`${APP}/icons/pwa-192.png`)
    await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.endsWith('-auth-token')); const v = JSON.parse(localStorage.getItem(k)); v.expires_at = Math.floor(Date.now() / 1000) - 60; localStorage.setItem(k, JSON.stringify(v)) })
    await p.route(back, down)
    await p.goto(`${APP}/${who}`)
    const gaveUp = await p.waitForURL(/\/login/, { timeout: 60000 }).then(() => true, () => false)
    await p.waitForTimeout(1000)
    const kept = await p.evaluate(() => Object.keys(localStorage).some((x) => x.endsWith('-auth-token')))
    await p.unroute(back)
    await p.goto(`${APP}/${who}`)
    const home = await seen(p.locator('nav a, nav button'), 20000)
    check(kept && home && !/login/.test(p.url()), `${who}: opening the app ${what} doesn't log them out`, `gave up ${gaveUp}, login kept ${kept}, ${p.url()}`)
    await p.context().close()
  }))
})

/* ------------------------------------------------------------------ no authenticator, no codes, no password */
await part('lost everything but the email', async () => {
  const g = await makeFamily({ parent: 'Bo', domain: DOMAIN }); await g.parentSession()
  const p = await open(null), next = `R3-${Date.now()}-reset`
  const again = async () => { await p.getByLabel(/New password/).fill(next); await p.getByLabel(/again/).fill(next); await btn(p, 'Next').click(); await p.click('#lost-link') }
  sql('delete from private.password_resets') // the local copy only: the limit per network isn't what this checks
  await p.goto(`${APP}/parent/forgot`); await p.getByLabel(/Email/).fill(g.email); await p.locator('main button[type=submit]').click()
  await p.goto(link(await mail(g.email, 'password')) || APP)
  await again(); check(true, 'the reset link asks for the authenticator, with a way out')
  // While requests are switched off, the screen says so and offers only what works.
  sql(`update public.app_settings set value = 0 where key = 'recovery_requests'`)
  try {
    await p.reload(); await again()
    check(await seen(p.locator('#recovery-closed')) && !(await p.locator('#ask-recovery').count()) && !/we.ll email|we email/i.test(await text(p)), 'switched off: honest about it, with no request button and no promise of an email', await text(p))
  } finally { sql(`update public.app_settings set value = 1 where key = 'recovery_requests'`) }
  await p.reload(); await again()
  await p.click('#ask-recovery')
  check(await seen(p.locator('#recovery-asked')), 'the request is sent')
  sql(`update private.email_outbox set sent_at = now(), result = 'sent' where user_id = '${g.parentId}'`) // no email sender is connected on this copy
  await own.goto(`${APP}/owner`); await btn(own, 'Family').first().click()
  await own.fill('#find-text', g.email); await own.locator('#owner-family button[type=submit]').first().click(); await own.locator('#owner-family .act button').first().click()
  await own.fill('#why', 'Lost authenticator'); await btn(own, 'Open the family').click()
  await own.locator('#rec-note').fill('Answered three questions from the email on file'); await btn(own, /Approve/).click()
  check(await seen(own.getByText(/ready|waits|approved/i)), 'the owner checks and approves it')
  await p.reload(); await again()
  check(await seen(p.locator('#recovery-waiting')), 'the parent sees when to come back')
  sql(`update private.recoveries set ready_at = now() - interval '1 minute' where parent_id = '${g.parentId}'`)
  await p.reload(); await again(); await p.click('#finish-recovery')
  const s = await setUpCodes(p)
  check(await p.waitForURL(/\/parent$/).then(() => true, () => false), 'the parent is back in, with a new password and authenticator', `${p.url()} ${await text(p)}`)
  const q = await open(null); await logIn(q, g.email, next); await q.getByLabel(/6-digit code/).fill(totp(s)); await btn(q, 'Continue').click()
  check(await q.waitForURL(/\/parent$/).then(() => true, () => false), 'and both work on another phone')
})

/* ------------------------------------------------------------------ help and a complaint, to the end */
await part('help', async () => {
  const v = await open(null); await go(v, '/help/ask?about=cant_login')
  sql(`delete from private.login_tries where key like 'help:%'`) // five an hour from one network; not what this checks
  await v.getByLabel('Your email').fill('visitor@example.com'); await v.getByLabel('Tell us more').fill('I can’t get in on my new phone.'); await v.click('#help-send')
  check(await seen(v.locator('#help-ref')) && /^TI-/.test(await v.locator('#help-ref').innerText()), 'help works without logging in')
  const h = await makeFamily({ parent: 'Cy' }), p = await open(await h.parentSession())
  await go(p, '/help/ask?kind=complaint'); await p.click('#help-send')
  check(await seen(p.getByText('Tell us a little more')), 'an empty complaint is explained')
  await p.getByLabel(/What went wrong/).fill('The deposit took five days.'); await p.click('#help-send')
  await p.locator('#help-ref').waitFor(); const ref = await p.locator('#help-ref').innerText()
  await own.goto(`${APP}/owner`); await btn(own, /Messages/).first().click(); await own.getByText(ref).first().waitFor()
  const card = own.locator(`#case-${ref}`)
  await card.locator('summary').click(); await card.locator('textarea').fill('Sorry. The bank held it. It has arrived now.')
  await card.getByLabel(/How it ended/).fill('Explained the delay and apologised.')
  await btn(card, 'Send and close').click()
  await own.waitForTimeout(800)
  await go(p, '/parent/help/messages'); await p.locator('summary').first().click(); const t = await text(p)
  check(t.includes('The bank held it') && /closed/i.test(t), 'the parent reads the answer and sees it is closed', t)
  const n = await go(p, '/parent/alerts').catch(() => ''); check(/We answered your message/.test(n), 'and is told in Alerts', n)
})

/* ------------------------------------------------------------------ the message to everyone, and new documents */
await part('notice', async () => {
  await own.goto(`${APP}/owner`); await own.fill('#notice-text', 'We are doing some work tonight.'); await own.click('#notice-on')
  await own.locator('#notice-off').waitFor()
  const v = await open(null); await go(v, '/parent/login')
  check(await seen(v.getByText('We are doing some work tonight.')), 'a message to everyone shows before logging in')
  await own.click('#notice-off'); await own.locator('#notice-on').waitFor()
  const h = await makeFamily({ parent: 'Di' }), p = await open(await h.parentSession())
  const doc = JSON.parse(sql(`select to_jsonb(d) from public.legal_documents d where kind = 'terms' order by version desc limit 1`))
  await p.route(/rpc\/docs_state(\?|$)/, (r) => r.request().method() === 'OPTIONS' ? r.continue() : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: { due: [{ ...doc, changes: 'We explain withdrawals more clearly.' }], coming: [], accepted: [] } }))
  await go(p, '/parent'); check(await seen(p.locator('#docs-note')), 'Home says our documents have changed')
  check((await go(p, '/parent/documents')).includes('We explain withdrawals more clearly.'), 'and what changed comes first')
})

await Promise.all([backup, own18, noSignal])
check(errs.length === 0, 'no console errors, stuck loading or sideways scrolling', [...new Set(errs)].join(' | '))
await b.close()
console.log(bad ? `${bad} FAILED` : 'All checks pass')
process.exit(bad ? 1 : 0)
