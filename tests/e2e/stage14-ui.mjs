// Stage 14 browser test, one made-up family on a phone (390×844): the "Finish setting up your
// account" card, account opening step by step (with the authenticator-code sheet when the
// sign-in is older than 5 minutes), add money by PayTo (bank account first) and by bank transfer,
// withdraw, money in and out, statements (monthly statement, tax summary, trade confirmation) with
// a PDF download, legal pages, fund PDS/TMD links, the invite-code step of sign-up, the teen's
// "Move this account into your name" page, and no "practice" or "made-up" wording anywhere.
//
// Needs one confirmed, never-used made-up parent (@example.com) and APP (the built app),
// E2E_PASSWORD, E2E_PARENT_A, S14_CODE_UI (an open invite code). SHOTS=<dir> saves screenshots.
// FILL_WAIT=<file>: outside market hours the test order waits. With FILL_WAIT set, the test writes
// the order id to <file>.id and waits (up to 5 minutes) for <file> to appear, which you create once
// the order has been filled by hand in the database for the made-up family; it then checks the
// trade confirmation and its PDF.
// Never prints PINs, tokens, passwords or codes.
import './lib/guard.mjs'
import fs from 'node:fs'
import { chromium } from 'playwright'
import { createClient } from '@supabase/supabase-js'
import { createHmac, randomUUID } from 'node:crypto'
import { env, signedIn } from './lib/session.mjs'

const { url: URL, key: KEY } = env()
const APP = process.env.APP ?? 'http://localhost:4173'
const PW = process.env.E2E_PASSWORD
const A = process.env.E2E_PARENT_A
const CODE = process.env.S14_CODE_UI
const SHOTS = process.env.SHOTS
if (!PW || !A || !CODE) throw new Error('Missing E2E_PASSWORD / E2E_PARENT_A / S14_CODE_UI')
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })

const results = []
const check = (ok, name, info = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${String(info).slice(0, 300)}` : ''}`)
}
const shot = async (p, name, full = false) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full }).catch(() => {}) }
const seen = (loc, timeout = 10000) => loc.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
function base32(s) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += abc.indexOf(c).toString(2).padStart(5, '0')
  const out = []
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
function totp(secret, t = Date.now()) {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(Math.floor(t / 30000)))
  const h = createHmac('sha1', base32(secret)).update(buf).digest()
  const o = h[h.length - 1] & 15
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0')
}
const client = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
async function fn(name, body, token, device) {
  const headers = { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${token ?? KEY}` }
  if (device) headers['x-device-id'] = device
  const r = await fetch(`${URL}/functions/v1/${name}`, { method: 'POST', headers, body: JSON.stringify(body) })
  return { status: r.status, body: await r.json().catch(() => ({})) }
}
const noPractice = async (p, where) => {
  const t = await p.locator('body').innerText()
  check(!/practice money|made-up|made up|not real money|\bbeta\b|pre-launch/i.test(t), `${where}: no "practice", "made-up" or "beta" wording`, (t.match(/.{0,40}(practice money|made-up|made up|not real money|beta|pre-launch).{0,40}/i) ?? [''])[0])
}

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, acceptDownloads: true }

// ------------------------------------------------------------------ sign-up: the invite-code step (signed out)
{
  const ctx = await browser.newContext(phone)
  const p = await ctx.newPage()
  // The final account creation is answered here: the login service refuses made-up addresses.
  await p.route(/\/auth\/v1\/signup/, (r) => r.fulfill({ status: 200, json: { id: randomUUID(), email: 'x@example.com', identities: [{}] } }))
  await p.goto(`${APP}/parent/signup`)
  check(await seen(p.getByRole('heading', { name: 'Your invite code' })), 'sign-up starts with "Your invite code"')
  await noPractice(p, 'sign-up')
  await shot(p, 'signup-1-invite-code') // before any code is typed: a real code never ends up in a screenshot
  await p.getByRole('textbox', { name: 'Invite code' }).fill('ABCD2345')
  await p.getByRole('button', { name: 'Next' }).click()
  check(await seen(p.getByText("That invite code didn't work. Check it and try again.")), 'a wrong code: one plain message')
  await shot(p, 'signup-1-invite-code-wrong')
  await p.getByRole('textbox', { name: 'Invite code' }).fill(CODE.toLowerCase())
  check((await p.getByRole('textbox', { name: 'Invite code' }).inputValue()) === CODE, 'the code is shown in capitals as it is typed')
  await p.getByRole('button', { name: 'Next' }).click()
  check(await seen(p.getByRole('heading', { name: 'Create your family account' }), 15000), 'a good code moves on to step 2 of 4')
  let sent = null
  p.on('request', (rq) => { if (/\/auth\/v1\/signup/.test(rq.url())) sent = rq.postDataJSON() })
  await p.getByLabel('Your name').fill('Alex'); await p.getByLabel('Email').fill('alex@example.com')
  await p.getByRole('button', { name: 'Next' }).click()
  await p.getByLabel('Family name').fill('The Smiths'); await p.locator('.su-consent input').check()
  await p.getByRole('button', { name: 'Next' }).click()
  await p.getByLabel('Password').fill('a-long-test-pass-1')
  await p.getByRole('button', { name: 'Create account' }).click()
  check(await seen(p.getByRole('heading', { name: 'Check your email' }), 15000) && /^[0-9a-f]{64}$/.test(sent?.data?.signup_ticket ?? ''), 'the sign-up sends the ticket from the checked code (not the code itself)')
  await ctx.close()
}

// ------------------------------------------------------------------ a made-up family, signed in
const pc = client()
{ const { error } = await pc.auth.signInWithPassword({ email: A, password: PW }); if (error) throw new Error(`sign in: ${error.message}`) }
const { data: en } = await pc.auth.mfa.enroll({ factorType: 'totp', friendlyName: `e2e-${Date.now()}` })
await pc.auth.mfa.challengeAndVerify({ factorId: en.id, code: totp(en.totp.secret) })
const session = (await pc.auth.getSession()).data.session
const ct = await fn('create-teen', { nickname: 'Jamie', age_band: 14, avatar: 'owl', consent: true }, session.access_token)
const teenId = ct.body.teen?.id
const jn = await fn('teen-join', { code: ct.body.invite?.code, username: `e2e_u14_${Date.now().toString(36).slice(-6)}`, pin: '480916' }, null, randomUUID())
check(!!teenId && jn.status === 200, 'made-up family ready (parent + teen who joined)')

const ctx = await signedIn(browser, session, phone)
await ctx.addInitScript(() => { try { localStorage.setItem('tour-paused', '1'); for (const k of Object.keys(localStorage)) if (k.startsWith('checklist-done')) localStorage.removeItem(k) } catch { /* */ } })
const p = await ctx.newPage()
const errors = []
p.on('pageerror', (e) => errors.push(String(e)))
const later = async () => {
  const b = p.getByRole('button', { name: 'Not now' })
  if (await seen(b, 4000)) await b.click()
  const x = p.getByRole('button', { name: 'Pause the tour (resume it from Help)' }).first()
  if (await x.isVisible().catch(() => false)) await x.click().catch(() => {})
}

// ---- Home: the finish card
await p.goto(`${APP}/parent`)
await later()
check(await seen(p.locator('#finish-card'), 15000), 'Home: "Finish setting up your account" card')
await shot(p, 'home-finish-card')
await noPractice(p, 'Home')

// ---- account opening
await p.locator('#finish-go').click()
check(await seen(p.getByRole('heading', { name: 'About you' })), 'opening step 1: About you')
await p.getByRole('button', { name: 'Continue' }).click()
check(await seen(p.locator('#open-err')), 'an empty step explains what is missing')
await p.getByLabel('First name').fill('Alex')
await p.getByLabel('Last name').fill('Smith')
await p.getByLabel('Date of birth').fill('1984-02-03')
await p.getByLabel('Mobile number').fill('0412 345 678')
await shot(p, 'open-1-you')
await p.getByRole('button', { name: 'Continue' }).click()
check(await seen(p.getByRole('heading', { name: 'Your home address' })), 'step 2: address')
await p.getByLabel('Street address').fill('1 Test Street')
await p.getByLabel('Suburb').fill('Sydney')
await p.getByLabel('State or territory').selectOption('NSW')
await p.getByLabel('Postcode').fill('2000')
await shot(p, 'open-2-address')
await p.getByRole('button', { name: 'Continue' }).click()
check(await seen(p.getByRole('heading', { name: 'A few questions we have to ask' })), 'step 3: tax residency')
await shot(p, 'open-3-tax')
await p.getByRole('group', { name: /resident for tax/ }).getByLabel('Yes').check()
await p.getByRole('group', { name: /important public role/ }).getByLabel('No').check()
await p.getByLabel('What is the account mostly for?').selectOption({ label: 'Study costs' })
await p.getByLabel('Where will the money mostly come from?').selectOption({ label: 'Savings' })
// The sign-in is now a few seconds old; the save goes straight through.
await p.getByRole('button', { name: 'Continue' }).click()
check(await seen(p.getByRole('heading', { name: 'Your teen' }), 15000), 'step 4: your teen (your details saved)')
await p.getByLabel('Legal first name').fill('Jamie')
await p.getByLabel('Legal last name').fill('Smith')
await p.getByLabel('Date of birth').fill(new Date(Date.now() - 14.5 * 365.25 * 864e5).toISOString().slice(0, 10))
await p.getByLabel('Parent', { exact: true }).check()
check(await seen(p.getByText('Alex Smith ATF Jamie Smith')), 'the account name shows as it is typed: "Alex Smith ATF Jamie Smith"')
await shot(p, 'open-4-teen')
await p.getByRole('button', { name: 'Continue' }).click()
check(await seen(p.getByRole('heading', { name: 'Tax file number' }), 15000), 'step 5: tax file number')
check(await seen(p.getByText("We only save whether you plan to give one")), 'TFN: says only the choice is saved')
await p.getByLabel('Don’t provide a TFN').check()
await shot(p, 'open-5-tfn')
await p.getByRole('button', { name: 'Continue' }).click()
check(await seen(p.getByRole('heading', { name: 'Read and accept' }), 15000), 'step 6: documents')
check(!/\{\{/.test(await p.locator('main').innerText()), 'the documents name the app, with no gaps left to fill')
check(await p.getByText('Financial Services Guide').count() === 0, 'no licence yet: the FSG isn’t asked for')
await p.getByRole('button', { name: /^Read Terms and conditions/ }).click()
check(await seen(p.getByRole('dialog', { name: 'Terms and conditions' }).locator('.docbody h3')), 'the terms open in a sheet')
await shot(p, 'open-6-terms')
await p.getByRole('dialog', { name: 'Terms and conditions' }).getByRole('button', { name: 'Close' }).last().click()
for (const box of await p.locator('.ack input').all()) await box.check()
await shot(p, 'open-6-documents', true)
await p.getByRole('button', { name: 'Continue' }).click()
check(await seen(p.getByRole('heading', { name: 'Check and submit' }), 15000), 'step 7: check and submit')
await shot(p, 'open-7-check', true)
await p.getByRole('button', { name: 'Submit' }).click()
check(await seen(p.getByRole('heading', { name: 'Your account is set up' }), 15000), 'submitted: "Your account is set up" (made-up family, verified by the stub)')
check(await seen(p.locator('#open-result', { hasText: 'Verified' })), 'identity check: Verified')
await shot(p, 'open-8-result')
await noPractice(p, 'account opening')
await p.locator('#open-done').click()
check(await p.locator('#finish-card').count() === 0, 'Home: the finish card is gone once complete')

// ---- add money: PayTo needs the bank account first
await p.goto(`${APP}/parent/invest/money`)
await later()
check(await seen(p.locator('#cash-card'), 15000), 'Money in and out: cash account card')
await p.locator('#money-add').click()
const add = p.locator('dialog', { has: p.locator('#addmoney-go, #deposit-result') }) // the title changes once a payment is made
check(await seen(add.getByRole('radio', { name: 'PayTo' })) && await seen(add.getByRole('radio', { name: 'Bank transfer' })), 'Add money: PayTo or bank transfer')
for (const k of ['2', '5', '0']) await add.getByRole('button', { name: k, exact: true }).click()
await shot(p, 'money-1-add-payto')
await add.locator('#addmoney-go').click()
const bank = p.getByRole('dialog', { name: 'Add your bank account' })
check(await seen(bank), 'PayTo without a bank account: asks for it first')
await bank.getByLabel('Account name').fill('Alex Smith')
await bank.getByLabel('BSB').fill('062000')
await bank.getByLabel('Account number').fill('12345678')
check((await bank.getByLabel('BSB').inputValue()) === '062-000', 'BSB shown as 062-000')
await shot(p, 'money-2-bank-account')
let bankSent = null
p.on('request', (rq) => { if (/rpc\/save_nominated_account/.test(rq.url())) bankSent = rq.postDataJSON() })
await bank.locator('#bank-save').click()
await bank.waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {})
check(bankSent && bankSent.p_last3 === '678' && !JSON.stringify(bankSent).includes('12345678'), 'only the last 3 digits of the account number leave the phone')
await add.locator('#addmoney-go').click()
check(await seen(p.locator('#deposit-status', { hasText: 'Cleared' }), 15000), 'PayTo $250: Cleared')
await shot(p, 'money-3-payto-cleared')
await add.getByRole('button', { name: 'Done' }).click()
// bank transfer: requested, with the details to pay to
await p.locator('#money-add').click()
await add.getByRole('radio', { name: 'Bank transfer' }).click()
for (const k of ['7', '5']) await add.getByRole('button', { name: k, exact: true }).click()
await add.locator('#addmoney-go').click()
check(await seen(p.locator('#transfer-details'), 15000), 'bank transfer: shows where to send it, with a reference')
check(await seen(p.locator('#deposit-status', { hasText: 'Requested' })), 'bank transfer: Requested')
await shot(p, 'money-4-bank-transfer-requested')
await add.getByRole('button', { name: 'Done' }).click()
// a declined payment (made-up families: an amount ending in 13 cents)
await p.locator('#money-add').click()
await add.getByRole('radio', { name: 'PayTo' }).click()
for (const k of ['1', '0', '.', '1', '3']) await add.getByRole('button', { name: k === '.' ? 'Decimal point' : k, exact: true }).click()
await add.locator('#addmoney-go').click()
check(await seen(p.locator('#deposit-status', { hasText: 'Failed' }), 15000), 'a declined payment: Failed, nothing added')
await shot(p, 'money-5-payto-failed')
await add.getByRole('button', { name: 'Done' }).click()
// withdraw
await p.locator('#money-withdraw').click()
const wd = p.getByRole('dialog', { name: 'Withdraw' })
check(await seen(wd.getByText(/ending 678/)), 'Withdraw: to the nominated account ending 678')
for (const k of ['4', '0']) await wd.getByRole('button', { name: k, exact: true }).click()
await shot(p, 'money-6-withdraw')
check(await wd.locator('#withdraw-go').isDisabled(), 'the money is the teen’s, so a withdrawal says what it is for')
await wd.getByLabel('What is it for?').selectOption({ label: 'School or study' })
await wd.locator('#withdraw-go').click()
check(await seen(p.locator('#withdraw-result', { hasText: 'Requested' }), 15000), 'withdraw $40: Requested')
await shot(p, 'money-7-withdraw-requested')
await p.getByRole('dialog', { name: 'Withdrawal requested' }).getByRole('button', { name: 'Done' }).click()
await p.waitForFunction(() => document.querySelectorAll('#money-moves li').length >= 4, null, { timeout: 15000 }).catch(() => {})
check((await p.locator('#money-moves li').count()) >= 4, 'Money in and out lists every payment with its state')
await shot(p, 'money-8-list', true)
await noPractice(p, 'Money in and out')
// wait for the payments job to finish the bank transfer and withdrawal. Nothing reloads the page:
// the list must follow the server live (Yesh's bug: it stayed "Pending" while the balance moved on).
await p.evaluate(() => {
  const w = window
  w.__cash = []; w.__pills = []
  const cash = document.querySelector('#cash-card')
  const list = document.querySelector('#money-moves')
  let lastCash = cash?.textContent; let lastPills = [...document.querySelectorAll('#money-moves .pill')].map((x) => x.textContent).join(',')
  new MutationObserver(() => { const t = cash?.textContent; if (t !== lastCash) { lastCash = t; w.__cash.push(performance.now()) } }).observe(cash, { subtree: true, childList: true, characterData: true })
  new MutationObserver(() => { const t = [...document.querySelectorAll('#money-moves .pill')].map((x) => x.textContent).join(','); if (t !== lastPills) { lastPills = t; w.__pills.push(performance.now()) } }).observe(list, { subtree: true, childList: true, characterData: true })
})
let states = ''
for (let i = 0; i < 20; i++) {
  await sleep(10_000)
  states = await p.locator('#money-moves .pill').allTextContents().then((x) => x.join(','))
  if (!/Requested|Pending/.test(states)) break
}
check(!/Requested|Pending/.test(states), `the payments job finishes them, with no reload: ${states}`)
{
  // Each time the cash balance moved, the list had changed within 2 seconds (live, not the 5-second poll).
  const { cash, pills } = await p.evaluate(() => ({ cash: window.__cash, pills: window.__pills }))
  const lag = cash.map((c) => Math.min(...pills.map((x) => Math.abs(x - c)))).map((x) => Math.round(x))
  check(cash.length > 0 && lag.every((x) => x <= 2000), `the list changes together with the cash balance (lags ms: ${lag.join(', ') || 'no balance change seen'})`)
}
await shot(p, 'money-9-list-settled', true)

// ---- the cash account, on Invest
await p.goto(`${APP}/parent`)
// a new family starts on the getting-started list; skip it to see the usual Home
const skip = p.getByRole('button', { name: 'Skip the list and show Home' })
if (await seen(skip, 8000)) await skip.click()
await p.goto(`${APP}/parent/invest`)
check(await seen(p.locator('.walletchip', { hasText: 'Cash account' }), 15000), 'Invest: it is called the cash account')
await shot(p, 'home-cash-chip')

// ---- an order (waits outside market hours) with the $0 fee line
await p.goto(`${APP}/parent/invest/etf/EX07`)
check(await seen(p.locator('#fund-docs a[href="/legal/fund/EX07/pds"]'), 15000) && await seen(p.locator('#fund-docs a[href="/legal/fund/EX07/tmd"]')), 'fund page: PDS and TMD links')
await noPractice(p, 'fund page')
await p.locator('#fund-docs a[href="/legal/fund/EX07/pds"]').click()
check(await seen(p.getByRole('heading', { name: 'EX07: what a PDS tells you' })), 'PDS page for the fund')
await shot(p, 'fund-pds')
await p.goto(`${APP}/parent/invest/etf/EX07`)
await p.getByRole('button', { name: 'Buy' }).click()
await p.getByRole('button', { name: 'Review' }).click()
check(await seen(p.locator('#order-fee', { hasText: '$0.00' })), 'order review: fee line $0.00')
await shot(p, 'order-review-fee')
const tick = p.locator('.ack input')
if (await tick.isVisible().catch(() => false)) await tick.check()
await p.getByRole('button', { name: /^Confirm/ }).click()
await sleep(3000)
const { data: ord } = await pc.from('orders').select('id,status').eq('teen_id', teenId).order('placed_at', { ascending: false }).limit(1)
const orderId = ord?.[0]?.id
console.log(`NOTE | test order ${orderId ?? '?'} is ${ord?.[0]?.status ?? '?'}`)
const FILL_WAIT = process.env.FILL_WAIT
if (orderId && (ord[0].status === 'filled' || FILL_WAIT)) {
  if (ord[0].status !== 'filled') {
    fs.writeFileSync(`${FILL_WAIT}.id`, orderId)
    for (let i = 0; i < 150 && !fs.existsSync(FILL_WAIT); i++) await sleep(2000)
  }
  await p.goto(`${APP}/parent/statements/confirmation/${orderId}`)
  check(await seen(p.locator('#statement', { hasText: 'Trade confirmation' }), 15000), 'trade confirmation opens')
  check(await seen(p.locator('#statement', { hasText: 'Alex Smith ATF Jamie Smith' })) && await seen(p.locator('#statement', { hasText: /Brokerage|Fee/ })), 'trade confirmation: account name and fee line')
  await shot(p, 'trade-confirmation', true)
  const [dl0] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }).catch(() => null), p.locator('#pdf-download').click()])
  const path0 = dl0 ? await dl0.path() : null
  const pdf0 = path0 ? fs.readFileSync(path0) : Buffer.alloc(0)
  check(pdf0.subarray(0, 5).toString() === '%PDF-', `trade confirmation: Download PDF (${pdf0.length} bytes)`)
  if (SHOTS && path0) fs.copyFileSync(path0, `${SHOTS}/trade-confirmation.pdf`)
}

// ---- statements
await p.goto(`${APP}/parent/statements`)
check(await seen(p.locator('#month-list a'), 15000) && await seen(p.locator('#tax-list a')), 'Statements: monthly statements and tax summaries')
await shot(p, 'statements-list', true)
await p.locator('#month-list a').first().click()
check(await seen(p.locator('#statement', { hasText: 'Alex Smith ATF Jamie Smith' }), 15000), 'monthly statement: account name')
check(await seen(p.locator('#statement', { hasText: 'PayTo' })), 'monthly statement: the payments')
await shot(p, 'statement-monthly', true)
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }).catch(() => null), p.locator('#pdf-download').click()])
const path1 = dl ? await dl.path() : null
const pdf1 = path1 ? fs.readFileSync(path1) : Buffer.alloc(0)
check(pdf1.subarray(0, 5).toString() === '%PDF-' && /\/Type \/Page\b/.test(pdf1.toString('latin1')) && pdf1.toString('latin1').includes('ATF'), `monthly statement: Download PDF gives a real PDF (${pdf1.length} bytes)`)
if (SHOTS && path1) fs.copyFileSync(path1, `${SHOTS}/statement-monthly.pdf`)
await p.goto(`${APP}/parent/statements`)
await p.locator('#tax-list a').first().click()
check(await seen(p.locator('#statement', { hasText: 'Annual tax summary' }), 15000), 'tax summary opens')
await shot(p, 'statement-tax-summary', true)
const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }).catch(() => null), p.locator('#pdf-download').click()])
const pdf2 = dl2 ? fs.readFileSync(await dl2.path()) : Buffer.alloc(0)
check(pdf2.subarray(0, 5).toString() === '%PDF-', 'tax summary: Download PDF')
if (SHOTS && dl2) fs.copyFileSync(await dl2.path(), `${SHOTS}/tax-summary.pdf`)
await noPractice(p, 'statements')

// ---- investment account page, legal pages
await p.goto(`${APP}/parent/account/investing`)
check(await seen(p.locator('#identity-row', { hasText: 'Verified' }), 15000) && await seen(p.locator('#bank-row', { hasText: 'ending 678' })), 'Investment account: identity Verified, bank account ending 678')
await shot(p, 'investment-account', true)
await p.goto(`${APP}/legal/fsg`)
await p.waitForURL(/\/legal$/, { timeout: 10000 }).catch(() => {})
check(await seen(p.getByRole('link', { name: /Privacy policy/ })) && await p.getByText('Financial Services Guide').count() === 0, 'no licence yet: the FSG isn’t in the legal documents')
for (const k of ['advice_warning', 'terms', 'privacy', 'teen_guide']) {
  await p.goto(`${APP}/legal/${k}`)
  check(await seen(p.locator('article h1'), 15000) && await seen(p.getByText(/^Version \d+ · published/)), `legal page ${k}: title and version`)
  await noPractice(p, `legal ${k}`)
}
await p.goto(`${APP}/legal/privacy`)
const priv = await p.locator('article').innerText()
check(!/we never collect|we don't collect|we do not collect/i.test(priv), 'privacy policy: no "we never collect" claims')
check(/date of birth/i.test(priv) && /tax file number/i.test(priv) && /BSB/i.test(priv), 'privacy policy: lists legal name/date of birth, TFN choice and bank details')
await p.goto(`${APP}/legal/teen_guide`)
check(/notification/i.test(await p.locator('article').innerText()), 'teen guide: covers push notifications')
await p.goto(`${APP}/privacy`)
await p.waitForURL(/\/legal\/privacy$/, { timeout: 10000 }).catch(() => {})
check(/\/legal\/privacy$/.test(new globalThis.URL(p.url()).pathname), 'old /privacy address opens the privacy policy')
check(errors.length === 0, 'no page errors', errors.join(' | '))
await ctx.close()

// ---- teen: own-name page, nothing legal
{
  const tctx = await signedIn(browser, jn.body.session, phone)
  await tctx.addInitScript(() => { try { localStorage.setItem('tour-paused', '1') } catch { /* */ } })
  const t = await tctx.newPage()
  await t.goto(`${APP}/teen/money`)
  check(await seen(t.locator('#row-own-name'), 15000), 'teen Money: "When I turn 18" row')
  await t.locator('#row-own-name').click()
  check(await seen(t.getByRole('heading', { name: 'Move this account into your name' }), 15000), 'teen: "Move this account into your name"')
  check(await t.locator('#own-name-start').isDisabled(), 'teen: the button opens at 18')
  await shot(t, 'teen-own-name')
  await t.goto(`${APP}/teen/money`)
  await sleep(3000)
  const txt = await t.locator('body').innerText()
  check(!/ATF|Smith|062-000|BSB|tax file/i.test(txt), 'teen Money: no legal name, bank or tax details')
  await noPractice(t, 'teen Money')
  await tctx.close()
}

await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
