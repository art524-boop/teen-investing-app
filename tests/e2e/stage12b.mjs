// Stage 12b: forgot password, teen usernames, the teen Me menu and the parent Home wallet chip.
//   DEMO_CODE=<the demo code> [APP=http://localhost:4173] [OUT=<folder for screenshots>] node tests/e2e/stage12b.mjs
// Optional full password reset (a fictional, unused e2e-…@example.com parent):
//   RESET_EMAIL=e2e-parent-…@example.com E2E_PASSWORD=<its password> RESET_DIR=<scratch folder>
// The reset part sets up an authenticator for that parent, then writes RESET_DIR/plant.sql (a
// one-time reset link for that test address only; test addresses never get a real email) and
// waits for RESET_DIR/planted. Run plant.sql with database access (e.g. the SQL editor), then
// create the file `planted`. Nothing is printed that could sign in: no password, code or token.
// Private demo copies only (never the shared demo family, never a real family).
import './lib/guard.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { createHmac, randomBytes } from 'node:crypto'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { demoCopy, env, rpcAs, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
const OUT = process.env.OUT
const { url: SB, key: KEY } = env()
let fails = 0
const check = (ok, name, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${info && !ok ? `\n       ${info}` : ''}`) }
const seen = (loc, timeout = 10000) => loc.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
const text = async (loc) => (await loc.first().innerText({ timeout: 10000 }).catch(() => '')).replace(/\s+/g, ' ').trim()
const shot = async (page, name) => { if (OUT) await page.screenshot({ path: path.join(OUT, `${name}.png`) }) }
const axe = async (page, name) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('#top-banner').analyze()
  check(r.violations.length === 0, `axe: ${name}`, r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 2).join(', ')}`).join(' | '))
}

function base32(s) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += abc.indexOf(c).toString(2).padStart(5, '0')
  const out = []
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
function totp(secret, step = 0) {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + step))
  const h = createHmac('sha1', base32(secret)).update(buf).digest()
  const o = h[h.length - 1] & 15
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0')
}
/** Waits until a new 30-second code window has at least 8 seconds left. */
async function freshCode(secret) { while ((Date.now() / 1000) % 30 > 22) await new Promise((r) => setTimeout(r, 500)); return totp(secret) }
/** A code from the next 30-second window (a code can be used once only). */
async function nextCode(secret) { const w = Math.floor(Date.now() / 30000); while (Math.floor(Date.now() / 30000) === w) await new Promise((r) => setTimeout(r, 500)); return totp(secret) }

async function auth(p, { method = 'POST', token, body } = {}) {
  const r = await fetch(`${SB}/auth/v1/${p}`, { method, headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${token ?? KEY}` }, body: body ? JSON.stringify(body) : undefined })
  const t = await r.text()
  let j = null; try { j = t ? JSON.parse(t) : null } catch { /* not JSON */ }
  return { status: r.status, j }
}
const passwordLogin = (email, password) => auth('token?grant_type=password', { body: { email, password } })
async function fn(name, body, token) {
  const r = await fetch(`${SB}/functions/v1/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${token ?? KEY}` }, body: JSON.stringify(body) })
  return { status: r.status, j: await r.json().catch(() => null) }
}

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const errors = []
async function page(opts = {}, session) {
  const o = { viewport: { width: opts.w ?? 390, height: opts.h ?? 844 }, hasTouch: true, isMobile: (opts.w ?? 390) < 900, deviceScaleFactor: OUT ? 2 : 1, ...(opts.ctx ?? {}) }
  const ctx = session ? await signedIn(b, session, o) : await b.newContext(o)
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  return { ctx, p }
}

// ------------------------------------------------------------------ e/g. log in, forgot password
{
  const { ctx, p } = await page()
  await p.goto(`${APP}/parent/login`)
  const email = p.getByRole('textbox', { name: 'Email' })
  await email.waitFor()
  const hint = await p.evaluate(() => { const i = document.querySelector('input[type=email]'); return (i?.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ') })
  check(/Use the email you signed up with/.test(hint), 'log in: "Use the email you signed up with" under Email, read with the field', hint)
  const link = p.getByRole('link', { name: 'Forgot password?' })
  check(await seen(link), 'log in: "Forgot password?" link')
  check(((await link.boundingBox())?.height ?? 0) >= 44, 'log in: the link is a 44px tap target')
  await shot(p, 'reset-1-login')
  await link.click()
  await p.getByRole('heading', { name: 'Forgot your password?' }).waitFor()
  check(/\/parent\/forgot$/.test(p.url()), 'Forgot password? opens /parent/forgot')
  await shot(p, 'reset-2-forgot')
  await axe(p, 'Forgot password')
  // A bad email is caught on the phone.
  await p.getByRole('textbox', { name: 'Email' }).fill('not-an-email')
  await p.getByRole('button', { name: 'Send reset link' }).click()
  check(await seen(p.getByText('Enter the email you signed up with.')), 'Forgot: a bad email asks for the sign-up email')
  // Unknown address: the same message as a known one.
  const unknown = `e2e-nobody-${randomBytes(4).toString('hex')}@example.com`
  await p.getByRole('textbox', { name: 'Email' }).fill(unknown)
  const t0 = Date.now()
  await p.getByRole('button', { name: 'Send reset link' }).click()
  const sent = p.locator('#reset-sent')
  check(await seen(sent, 15000), 'Forgot: an unknown email still shows the sent screen')
  const tUnknown = Date.now() - t0
  const msgUnknown = await text(sent)
  check(/If that email has an account, we’ve sent a link\.|If that email has an account, we've sent a link\./.test(msgUnknown), 'Forgot: "If that email has an account, we\'ve sent a link."', msgUnknown)
  check(/authenticator/i.test(msgUnknown), 'Forgot: the steps say the authenticator code is still needed')
  await shot(p, 'reset-3-sent')
  await axe(p, 'Forgot: sent')
  // A known (test) address gives exactly the same answer, in about the same time.
  await p.getByRole('button', { name: 'Use a different email' }).click()
  await p.getByRole('textbox', { name: 'Email' }).fill(process.env.RESET_KNOWN ?? 'e2e-parent-s12a@example.com')
  const t1 = Date.now()
  await p.getByRole('button', { name: 'Send reset link' }).click()
  await seen(sent, 15000)
  const tKnown = Date.now() - t1
  check(await text(sent) === msgUnknown, 'Forgot: a known email shows the same words as an unknown one')
  // The answer comes before the account is looked up, so the only difference is a cold start.
  check(Math.abs(tKnown - tUnknown) < 1000, `Forgot: both answers take about as long (${tUnknown} ms vs ${tKnown} ms)`)
  // The server answers the same way, including when the address is asked for too often.
  const r1 = await fn('parent-reset', { action: 'request', email: unknown, redirect: `${APP}/parent/reset` })
  const r2 = await fn('parent-reset', { action: 'request', email: process.env.RESET_KNOWN ?? 'e2e-parent-s12a@example.com', redirect: 'https://evil.example/steal' })
  check(r1.status === 200 && r2.status === 200 && JSON.stringify(r1.j) === JSON.stringify(r2.j), 'server: unknown, known and too-soon requests all answer {"ok":true}', `${r1.status} ${JSON.stringify(r1.j)} / ${r2.status} ${JSON.stringify(r2.j)}`)
  const r3 = await fn('parent-reset', { action: 'complete', password: 'whatever-long-1' })
  check(r3.status === 401, 'server: setting a password without the email link is refused', String(r3.status))
  // Reset page without a link, and with an expired link.
  await p.goto(`${APP}/parent/reset`)
  check(await seen(p.getByText('Open the link in the email we sent you')), 'reset page without a link: "Open the link in the email…"')
  await p.goto('about:blank') // a new page load, as when the link is opened from the email
  await p.goto(`${APP}/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`)
  check(await seen(p.getByText(/This link has expired or was already used/)) && await seen(p.getByRole('link', { name: 'Ask for a new link' })), 'expired link (landing on the home page): says so, with "Ask for a new link"')
  await shot(p, 'reset-4-expired')
  // Help answer.
  await p.goto(`${APP}/help#forgot-password`)
  const qa = p.locator('#forgot-password')
  await qa.waitFor()
  const qaText = await text(qa)
  check(await qa.evaluate((d) => d.open) && /I forgot my password/.test(qaText) && /Forgot password\?/.test(qaText) && /code/.test(qaText), 'Help: "I forgot my password." explains the steps (opens from #forgot-password)', qaText.slice(0, 200))
  check(await seen(p.getByText('My teen forgot their username.')), 'Help: "My teen forgot their username."')
  // f. Teen log-in line.
  await p.goto(`${APP}/teen/login`)
  check(await seen(p.getByText('Forgot your username or PIN? Ask your parent.')), 'teen log in: "Forgot your username or PIN? Ask your parent."')
  await ctx.close()
}

// ------------------------------------------------------------------ e. full reset (optional)
if (process.env.RESET_EMAIL && process.env.E2E_PASSWORD && process.env.RESET_DIR) {
  const EMAIL = process.env.RESET_EMAIL, OLD = process.env.E2E_PASSWORD, DIR = process.env.RESET_DIR
  if (!/^e2e-.+@example\.com$/.test(EMAIL)) throw new Error('RESET_EMAIL must be a fictional e2e-…@example.com test parent')
  fs.mkdirSync(DIR, { recursive: true })
  // 1. An authenticator for this parent (a test secret kept in memory only).
  const s = await passwordLogin(EMAIL, OLD)
  if (s.status !== 200) throw new Error(`could not sign in as the test parent (${s.status})`)
  const at = s.j.access_token
  const me = await auth('user', { method: 'GET', token: at })
  if ((me.j?.factors ?? []).some((f) => f.status === 'verified')) throw new Error('RESET_EMAIL already has an authenticator; use an unused test parent')
  const en = await auth('factors', { token: at, body: { factor_type: 'totp', friendly_name: `e2e-${Date.now()}` } })
  const secret = en.j?.totp?.secret
  const code1 = await freshCode(secret)
  const ch = await auth(`factors/${en.j?.id}/challenge`, { token: at, body: {} })
  const ve = await auth(`factors/${en.j?.id}/verify`, { token: at, body: { challenge_id: ch.j?.id, code: code1 } })
  check(ve.status === 200, 'test parent has an authenticator app set up', String(ve.status))
  // A second phone, signed in before the reset (it should be logged out afterwards).
  const other = await passwordLogin(EMAIL, OLD)
  // 2. A one-time reset link for the test address (planted in the database, like the email would).
  const token = randomBytes(28).toString('hex')
  fs.writeFileSync(path.join(DIR, 'plant.sql'), `with u as (update auth.users set recovery_token='${token}', recovery_sent_at=now() where email='${EMAIL}' returning id, email)
insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to, created_at, updated_at)
select gen_random_uuid(), id, 'recovery_token', '${token}', email, now(), now() from u
on conflict (user_id, token_type) do update set token_hash = excluded.token_hash, created_at = now(), updated_at = now()
returning token_type;\n`)
  try { fs.unlinkSync(path.join(DIR, 'planted')) } catch { /* none */ }
  console.log(`WAIT | run ${path.join(DIR, 'plant.sql')}, then create ${path.join(DIR, 'planted')}`)
  const until = Date.now() + 10 * 60_000
  while (!fs.existsSync(path.join(DIR, 'planted')) && Date.now() < until) await new Promise((r) => setTimeout(r, 1000))
  fs.unlinkSync(path.join(DIR, 'plant.sql'))
  const verifyUrl = `${SB}/auth/v1/verify?token=${token}&type=recovery&redirect_to=${encodeURIComponent(`${APP}/parent/reset`)}`
  const v = await fetch(verifyUrl, { redirect: 'manual', headers: { apikey: KEY } })
  const loc = v.headers.get('location') ?? ''
  const hash = loc.slice(loc.indexOf('#'))
  check(v.status === 303 && /type=recovery/.test(hash), 'the email link opens with a reset session')
  const recoveryToken = new URLSearchParams(hash.slice(1)).get('access_token')
  // The server refuses to change the password with only the link (no authenticator code).
  const early = await fn('parent-reset', { action: 'complete', password: 'Another-long-pass-1' }, recoveryToken)
  check(early.status === 403 && early.j?.error === 'needs_two_step', 'server: the link alone can’t set a password (needs the authenticator code)', `${early.status} ${JSON.stringify(early.j)}`)
  // The same link again does nothing.
  const again = await fetch(verifyUrl, { redirect: 'manual', headers: { apikey: KEY } })
  check(/error_code=otp_expired|error=/.test(again.headers.get('location') ?? ''), 'the link works once only')

  // 3. In the app: wherever the link lands (the site root when that address isn't allowed yet),
  // it goes to "Set a new password".
  const { ctx, p } = await page()
  await p.goto(`${APP}/${hash}`)
  await p.locator('#reset-password').waitFor({ timeout: 20000 })
  check(/\/parent\/reset/.test(p.url()), 'a link that lands on the home page still opens "Set a new password"')
  await shot(p, 'reset-5-new-password')
  await axe(p, 'Set a new password')
  const NEW = `E2e-${randomBytes(9).toString('base64url')}`
  await p.getByLabel('New password').fill('short')
  await p.getByLabel('Enter it again').fill('short')
  await p.getByRole('button', { name: 'Next' }).click()
  check(await seen(p.getByText('at least 10 characters', { exact: false }).nth(1)), 'a short password is refused')
  await p.getByLabel('New password').fill(NEW)
  await p.getByLabel('Enter it again').fill(`${NEW}x`)
  await p.getByRole('button', { name: 'Next' }).click()
  check(await seen(p.getByText('The two passwords don’t match.')), 'passwords that don’t match are refused')
  await p.getByLabel('Enter it again').fill(NEW)
  await p.getByRole('button', { name: 'Next' }).click()
  await p.locator('#reset-code').waitFor()
  check(true, 'after the new password, the app asks for the authenticator code')
  check((await passwordLogin(EMAIL, NEW)).status !== 200, 'the new password isn’t saved before the code')
  await shot(p, 'reset-6-code')
  await axe(p, 'Enter your code')
  await p.getByLabel(/6-digit code/).fill(totp(secret, -10))
  await p.getByRole('button', { name: 'Save new password' }).click()
  check(await seen(p.getByText('That code didn’t match.', { exact: false })), 'a wrong code is refused')
  check((await passwordLogin(EMAIL, NEW)).status !== 200, 'still not saved after a wrong code')
  await p.getByLabel(/6-digit code/).fill(await freshCode(secret))
  await p.getByRole('button', { name: 'Save new password' }).click()
  check(await seen(p.locator('#reset-done'), 15000), '"Password changed" after the right code')
  await shot(p, 'reset-7-done')
  check(await seen(p.getByText('Any other phone signed in to your account has been logged out.')), 'says other phones were logged out')
  await p.getByRole('button', { name: 'Go to Home' }).click()
  await p.waitForURL(/\/parent(\/|$|\?)/, { timeout: 15000 }).catch(() => {})
  check(!/two-step|login/.test(p.url()), 'Go to Home opens the parent side (code already given)', p.url())
  await ctx.close()
  // 4. Old password no longer works; the new one does (and still needs the code to reach aal2).
  check((await passwordLogin(EMAIL, OLD)).status !== 200, 'the old password no longer works')
  const n = await passwordLogin(EMAIL, NEW)
  check(n.status === 200, 'the new password works')
  const amr = n.j ? JSON.parse(Buffer.from(n.j.access_token.split('.')[1], 'base64url').toString()).aal : ''
  check(amr === 'aal1', 'logging in with the new password still needs the code (aal1 until the code)')
  const ref = await auth('token?grant_type=refresh_token', { body: { refresh_token: other.j?.refresh_token } })
  check(ref.status !== 200, 'the phone signed in before the reset was logged out', String(ref.status))
  // 5. The audit log has the reset (read as the parent, after the code).
  const code2 = await nextCode(secret)
  const ch2 = await auth(`factors/${en.j?.id}/challenge`, { token: n.j.access_token, body: {} })
  const v2 = await auth(`factors/${en.j?.id}/verify`, { token: n.j.access_token, body: { challenge_id: ch2.j?.id, code: code2 } })
  check(v2.status === 200, 'with the new password and the code, the parent is fully signed in', `${ch2.status} ${v2.status} ${v2.j?.error_code ?? ''} ${v2.j?.msg ?? ''}`)
  const log = await fetch(`${SB}/rest/v1/audit_log?select=action,details&action=in.(password_reset,password_reset_email)&order=created_at.desc&limit=5`, { headers: { apikey: KEY, Authorization: `Bearer ${v2.j?.access_token}` } }).then((r) => r.json()).catch(() => [])
  check(Array.isArray(log) && log.some((r) => r.action === 'password_reset' && r.details?.two_step === true), 'audit log: "password_reset" with two_step true', JSON.stringify(log).slice(0, 200))
  // Put the test parent back as it was (test password, no authenticator) so the next run can use it.
  const back = await auth('user', { method: 'PUT', token: v2.j?.access_token, body: { password: OLD } })
  const del = await auth(`factors/${en.j?.id}`, { method: 'DELETE', token: v2.j?.access_token })
  check(back.status === 200 && del.status === 200, 'test parent put back as it was', `${back.status} ${del.status}`)
}

// ------------------------------------------------------------------ private demo copy: f, h, i
const { session: parent, visit } = await demoCopy('parent')
const { session: teen } = await demoCopy('teen', { visit })
const snap = await rpcAs(parent, 'family_snapshot')
const T = snap.teens[0]

// f. Usernames on "Your teens", next to Reset PIN and New invite code.
{
  const { ctx, p } = await page({ ctx: { permissions: ['clipboard-read', 'clipboard-write'] } }, parent)
  await p.goto(`${APP}/parent/teens`)
  const box = p.locator(`#uname-${T.id}`)
  check(await seen(box, 15000), 'Your teens: a Username box for the teen')
  check((await text(box.locator('.uname-v'))) === T.username, `Your teens: shows the teen's username (${T.username ? 'matches' : 'missing'})`)
  const card = box.locator('xpath=ancestor::*[.//button[normalize-space()="Reset PIN"]][1]')
  check(await card.getByRole('button', { name: 'Reset PIN' }).count() === 1 && await card.getByRole('button', { name: /New invite code/ }).count() === 1, 'Your teens: username sits with Reset PIN and New invite code')
  await box.getByRole('button', { name: `Copy ${T.nickname}'s username` }).click()
  check(await seen(box.getByRole('button', { name: `Copied ${T.nickname}'s username` })), 'Copy shows "Copied"')
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => '')
  check(clip === T.username, 'the username is on the clipboard')
  await axe(p, 'Your teens with usernames')
  await shot(p, 'teens-username')
  await ctx.close()
}

// i. Cash chip on parent Home.
{
  const { ctx, p } = await page({}, parent)
  await p.goto(`${APP}/parent`)
  const chip = p.locator('#wallet-chip')
  await chip.waitFor({ timeout: 20000 })
  const inv = await rpcAs(parent, 'invest_snapshot')
  const free0 = Number(inv.wallets.find((w) => w.teen_id === T.id)?.free_cash ?? 0)
  const fmt = (n) => `$${n.toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  await p.waitForFunction((t) => document.querySelector('#wallet-chip')?.textContent?.includes(t), fmt(free0), { timeout: 10000 }).catch(() => {})
  check((await text(chip)) === `Cash ${fmt(free0)}`, `Home: cash chip "Cash ${fmt(free0)}"`, await text(chip))
  const pos = await p.evaluate(() => { const c = document.querySelector('#wallet-chip')?.getBoundingClientRect(), n = document.querySelector('.teenbar b')?.getBoundingClientRect(), h = document.querySelector('.hero')?.getBoundingClientRect(); return { beside: !!c && !!n && Math.abs((c.top + c.bottom) / 2 - (n.top + n.bottom) / 2) < 40, above: !!c && !!h && c.bottom <= h.top, tall: c?.height ?? 0 } })
  check(pos.beside && pos.above && pos.tall >= 44, 'Home: the chip is at the top, beside the teen\'s name, 44px tall', JSON.stringify(pos))
  // Stage 13 loop 3: the level line has its own line under the name, so a long one ("Level 12 reached ·
  // waiting for approval") never gets squeezed beside the chip into a column broken mid-word.
  const bar = await p.evaluate(() => { const b = document.querySelector('.teenbar')?.getBoundingClientRect(), l = document.querySelector('.teenbar .tb-level')?.getBoundingClientRect(); return { bar: Math.round(b?.height ?? 0), line: Math.round(l?.height ?? 0), w: Math.round(l?.width ?? 0) } })
  check(bar.bar > 0 && bar.bar <= 110 && bar.line <= 42 && bar.w >= 200, 'Home: the teen bar stays compact; the level line is full width, at most two lines', JSON.stringify(bar))
  check(/cash account/i.test((await chip.getAttribute('aria-label')) ?? ''), 'Home: the chip has a screen-reader label')
  await shot(p, 'home-wallet-chip')
  await chip.click()
  const sheet = p.getByRole('dialog', { name: 'Cash account' })
  check(await seen(sheet), 'tapping the chip opens the cash account')
  check(/Withdraw/.test(await text(sheet)) && !/practice/i.test(await text(sheet)), 'the cash account offers Withdraw, no "practice" wording')
  await shot(p, 'home-wallet-sheet')
  await p.locator('#wallet-add').click()
  const add = p.getByRole('dialog', { name: /Add money/ })
  await add.waitFor()
  for (const d of ['2', '5']) await add.getByRole('button', { name: d, exact: true }).click()
  await add.getByRole('button', { name: /^Add \$25/ }).click()
  await p.waitForFunction((t) => document.querySelector('#wallet-chip')?.textContent?.includes(t), fmt(free0 + 25), { timeout: 10000 }).catch(() => {})
  check((await text(chip)) === `Cash ${fmt(free0 + 25)}`, 'the chip goes up straight after adding $25', await text(chip))
  await p.getByRole('button', { name: 'Done', exact: true }).click()
  // Invested from another phone: the chip follows.
  const etf = inv.etfs?.[0]?.code ?? 'EX07'
  await rpcAs(parent, 'invest_now', { p_teen: T.id, p_lines: [{ etf_code: etf, amount: 50 }], p_idempotency_key: `e2e-${Date.now()}` })
  const after = Number((await rpcAs(parent, 'invest_snapshot')).wallets.find((w) => w.teen_id === T.id)?.free_cash ?? 0)
  const ok = await p.waitForFunction((t) => document.querySelector('#wallet-chip')?.textContent?.includes(t), fmt(after), { timeout: 15000 }).then(() => true, () => false)
  check(ok && after === free0 + 25 - 50, 'the chip goes down straight after investing $50', `${await text(chip)} vs ${fmt(after)}`)
  // Invest keeps its cash account.
  await p.goto(`${APP}/parent/invest`)
  check(await seen(p.locator('.walletchip').filter({ hasText: 'free' })), 'Invest still has its cash account')
  await ctx.close()
}

// h. Teen Me: a short menu, a page per part.
{
  const { ctx, p } = await page({}, teen)
  await p.goto(`${APP}/teen/me`)
  await p.locator('#me-logout').waitFor({ timeout: 20000 })
  await p.waitForFunction(() => ![...document.querySelectorAll('.me-tile b')].some((b) => b.textContent === '…'), null, { timeout: 15000 }).catch(() => {})
  await p.waitForTimeout(500)
  const fit = await p.evaluate(() => ({ sh: document.scrollingElement.scrollHeight, ih: innerHeight, sw: document.scrollingElement.scrollWidth, iw: innerWidth }))
  check(fit.sw <= fit.iw, 'Me has no sideways scroll at 390×844', JSON.stringify(fit))
  const head = await text(p.locator('.me-head'))
  check(head.includes(T.nickname) && /\d+ of \d+ to Level \d+|waiting for approval/.test(head) && !/credits to Level/.test(head) && await p.locator('.me-head [role=progressbar]').count() <= 1, 'top: avatar, nickname and level progress', head)
  check(await seen(p.getByRole('link', { name: 'Edit avatar and nickname' })), 'top: "Edit" (read as "Edit avatar and nickname")')
  const tiles = await p.getByRole('navigation', { name: 'My numbers' }).getByRole('link').allInnerTexts()
  check(tiles.length === 3 && /^Reached/.test(tiles[0]) && /Badges\s+\d+ of 6/.test(tiles[1]) && /All credits\s+\d+/.test(tiles[2]), `three tiles: ${tiles.map((t) => t.replace(/\s+/g, ' ')).join(' | ')}`)
  const groups = await p.locator('.me-gh').allInnerTexts()
  check(groups.join('|') === 'My progress|My garden|Account|Help', `groups: ${groups.join(', ')}`)
  const rows = (await p.locator('.me-groups li').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim())
  const want = ['Levels and perks', 'Badges', 'Credits history', 'Garden sign', 'Garden visitors', 'Decorations', 'Garden sounds', 'Username', 'Alerts', 'When I turn 18', 'What your parent can see', 'Log out', 'Take the tour again', 'Help', 'Send feedback']
  check(want.every((w, i) => rows[i]?.startsWith(w)), `rows in order: ${rows.join(' | ')}`)
  check((await text(p.locator('#me-username'))).includes(T.username) && /Forgot PIN\? Ask your parent/.test(await text(p.locator('#me-username'))), 'Account: shows the username and "Forgot PIN? Ask your parent"')
  check(await seen(p.getByRole('switch', { name: 'Garden sounds' })), 'My garden: "Garden sounds" switch')
  check(/App version \d/.test(await text(p.locator('.me-ver'))), 'app version at the bottom')
  const small = await p.evaluate(() => [...document.querySelectorAll('.me-groups a, .me-groups button, .me-groups label.row-link, .me-tiles a, #me-edit')].filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent))
  check(small.length === 0, 'every tap target is at least 44px', small.join(', '))
  await axe(p, 'teen Me menu')
  await shot(p, 'me-390x844')

  // Each row and tile opens its page, with a back arrow to Me.
  for (const [loc, url, marker, label] of [
    ['#tile-level', '/teen/me/levels', '#levels', 'Level tile → Levels and perks (perk card first)'],
    ['#row-levels', '/teen/me/levels', '.perk', 'Levels and perks → perk card'],
    ['#tile-badges', '/teen/me/badges', '.badges', 'Badges tile → Badges'],
    ['#tile-credits', '/teen/me/credits', '#lifetime', 'Credits tile → Credits history (chart)'],
    ['#row-credits', '/teen/me/credits', '#all-credits', 'Credits history → the full list'],
    ['#row-garden-name', '/teen/me/garden-name', '#gname', 'Garden name → its page'],
  ]) {
    await p.locator(loc).click()
    const ok = await seen(p.locator(marker), 10000)
    check(ok && new URL(p.url()).pathname === url, label, p.url())
    if (url === '/teen/me/levels' && loc === '#tile-level') {
      const order = await p.evaluate(() => { const a = document.querySelector('.perk'), b = document.querySelector('#levels'); return !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) })
      check(order, 'Levels and perks: the perk card comes first')
      await shot(p, 'me-levels')
    }
    if (url === '/teen/me/credits' && loc === '#row-credits') await shot(p, 'me-credits')
    await p.locator('.rd-flowtop').getByRole('button', { name: 'Back' }).click()
    await p.locator('#me-logout').waitFor()
  }
  check(new URL(p.url()).pathname === '/teen/me', 'the back arrow returns to Me')

  // Garden name: save, see it on the row, put it back.
  const before = (await text(p.locator('#row-garden-name'))).replace(/^Garden name\s*/, '')
  await p.locator('#row-garden-name').click()
  await p.locator('#gname').fill('E2E Test Patch')
  await p.getByRole('button', { name: 'Save', exact: true }).click()
  await p.locator('#me-logout').waitFor()
  check(await seen(p.locator('#row-garden-name', { hasText: 'E2E Test Patch' })), 'garden name saves and shows on the row', await text(p.locator('#row-garden-name')))

  // The same, when a garden load starts before the save and only answers after it (an older
  // answer must not be kept): the screens are told to fetch again, the load is held back 3 s.
  await p.waitForLoadState('networkidle')
  let hold = true, held = Promise.resolve()
  await ctx.route('**/rest/v1/rpc/garden_home', async (route) => {
    if (!hold) return route.continue()
    hold = false
    held = (async () => {
      const res = await route.fetch()
      await new Promise((r) => setTimeout(r, 3000))
      await route.fulfill({ response: res }).catch(() => {})
    })()
    await held
  })
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await p.locator('#row-garden-name').click()
  await p.locator('#gname').fill('E2E Late Patch')
  await p.getByRole('button', { name: 'Save', exact: true }).click()
  await p.locator('#me-logout').waitFor()
  check(await seen(p.locator('#row-garden-name', { hasText: 'E2E Late Patch' }), 8000), 'a garden load that answers after the save does not bring the old name back', await text(p.locator('#row-garden-name')))
  await held // the held answer is handed over before the route is removed
  await ctx.unroute('**/rest/v1/rpc/garden_home')
  await p.locator('#row-garden-name').click(); await p.locator('#gname').fill(before || `${T.nickname}'s garden`); await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.locator('#me-logout').waitFor()

  // Edit avatar and nickname.
  await p.locator('#me-edit').click()
  await p.locator('#me-edit-form').waitFor()
  await p.locator('.rd-toast').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {})
  await axe(p, 'Edit avatar and nickname')
  const pressed = await p.locator('.av-opt[aria-pressed="true"]').count()
  check(pressed === 1, 'Edit: the current avatar is marked (aria-pressed)')
  await p.getByLabel('Nickname').fill('E2E Jay')
  await p.getByRole('button', { name: 'Owl' }).click()
  check((await p.getByRole('button', { name: 'Owl' }).getAttribute('aria-pressed')) === 'true', 'Edit: picking an avatar marks it')
  await shot(p, 'me-edit')
  await p.getByRole('button', { name: 'Save' }).click()
  await p.locator('#me-logout').waitFor()
  check(await seen(p.locator('.me-head', { hasText: 'E2E Jay' })) && await seen(p.locator('.me-head [aria-label="Owl"]')), 'Edit: new nickname and avatar show on Me')
  const snap2 = await rpcAs(parent, 'family_snapshot')
  check(snap2.teens[0].nickname === 'E2E Jay' && snap2.teens[0].avatar === 'owl', 'Edit: the parent sees the new nickname and avatar')
  await rpcAs(teen, 'teen_update_profile', { p_nickname: T.nickname, p_avatar: T.avatar })
  // The server keeps the rules.
  const bad = await rpcAs(teen, 'teen_update_profile', { p_nickname: 'x'.repeat(31), p_avatar: 'owl' }).then(() => 'saved', (e) => e.message)
  check(bad !== 'saved', 'server: a 31-character nickname is refused')
  const bad2 = await rpcAs(teen, 'teen_update_profile', { p_nickname: 'Ok', p_avatar: 'dragon' }).then(() => 'saved', (e) => e.message)
  check(bad2 !== 'saved', 'server: an avatar not on the list is refused')
  const bad3 = await rpcAs(parent, 'teen_update_profile', { p_nickname: 'Parent', p_avatar: 'owl' }).then(() => 'saved', (e) => e.message)
  check(bad3 !== 'saved', 'server: only the teen can change their own profile')

  // Decorations opens the garden in arrange mode (the same as ✎ → Arrange).
  await p.goto(`${APP}/teen/me`); await p.locator('#me-logout').waitFor()
  await p.locator('#row-decorations').click()
  check(await seen(p.locator('.th.arranging'), 20000) && !/arrange=1/.test(p.url()), 'Decorations opens the garden ready to arrange')

  // Sounds switch: saves.
  await p.goto(`${APP}/teen/me`); await p.locator('#me-logout').waitFor(); await p.waitForLoadState('networkidle')
  const sw = p.getByRole('switch', { name: 'Garden sounds' })
  const was = await sw.isChecked()
  await sw.click(); await p.waitForTimeout(1200)
  await p.reload(); await sw.waitFor(); await p.waitForLoadState('networkidle'); await p.waitForTimeout(800)
  check((await sw.isChecked()) === !was, 'Garden sounds switch saves')
  await sw.click(); await p.waitForTimeout(800)

  // Help group.
  await p.locator('#me-feedback').click()
  check(await seen(p.getByLabel('Your feedback')), 'Send feedback opens the feedback sheet')
  await p.keyboard.press('Escape')
  await p.locator('#me-tour').click()
  check(await seen(p.locator('.tour-bubble, .tour-pill'), 15000), 'Take the tour again starts the tour')
  await ctx.close()

  // Other sizes: 320, 430 and landscape.
  for (const [w, h, fits] of [[320, 568, false], [430, 932, true], [844, 390, false]]) {
    const { ctx: c2, p: q } = await page({ w, h }, teen)
    await q.goto(`${APP}/teen/me`); await q.locator('#me-logout').waitFor({ timeout: 20000 }); await q.waitForTimeout(600)
    const m = await q.evaluate(() => ({ sh: document.scrollingElement.scrollHeight, ih: innerHeight, sw: document.scrollingElement.scrollWidth, iw: innerWidth, clip: [...document.querySelectorAll('.me-tile b, .me-rows .grow')].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== 'ellipsis') }))
    check(m.sw <= m.iw && !m.clip, `Me at ${w}×${h}: no sideways scroll or cut-off words`, JSON.stringify(m))
    await shot(q, `me-${w}x${h}`)
    await c2.close()
  }

  // Log out.
  const { ctx: c3, p: r } = await page({}, teen)
  await r.goto(`${APP}/teen/me`); await r.locator('#me-logout').click()
  check(await seen(r.getByRole('heading', { name: 'Welcome back' }), 15000), 'Log out returns to the teen log in')
  await c3.close()
}

check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '))
await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
