// Owner screen: an owner (app_metadata.role = 'owner', set by SQL) logs in with password + authenticator
// (required again from Stage 14, migration 054; the server refuses every owner call without it)
// and sees Feedback (mark done), Usage numbers and app Errors; the owner can't open parent screens.
//
// Needs a confirmed owner login with no authenticator yet (README.md, "Owner account") and:
//   APP_URL (default http://localhost:4173), E2E_PASSWORD, E2E_OWNER, and the local database (one old safety message is made and removed)
// Run: npm run build && npm run preview, then node tests/e2e/owner-ui.mjs
import './lib/guard.mjs'
import { chromium, devices } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { createHmac } from 'node:crypto'
import { sql } from './lib/family.mjs'

const APP = process.env.APP_URL ?? 'http://localhost:4173'
const PW = process.env.E2E_PASSWORD
const EMAIL = process.env.E2E_OWNER
if (!PW || !EMAIL) throw new Error('Set E2E_PASSWORD and E2E_OWNER')

function base32(s) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += abc.indexOf(c).toString(2).padStart(5, '0')
  const out = []
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
function totp(secret) {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const h = createHmac('sha1', base32(secret)).update(buf).digest()
  const o = h[h.length - 1] & 15
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0')
}
const results = []
const check = (ok, name, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${info}` : ''}`) }
const seen = (l, timeout = 10000) => l.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const p = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage()
try {
  await p.goto(`${APP}/parent/login`)
  await p.getByLabel('Email').fill(EMAIL)
  await p.getByLabel('Password').fill(PW)
  await p.getByRole('button', { name: 'Log in' }).click()
  await p.getByRole('heading', { name: 'Set up two-step verification' }).waitFor()
  check(true, 'owner must set up the authenticator first')
  const secret = (await p.locator('.secret').textContent()).trim()
  await p.getByLabel(/6-digit code/).fill(totp(secret))
  await p.getByRole('button', { name: 'Continue' }).click()
  await p.getByRole('heading', { name: 'Owner', level: 1 }).waitFor()
  check(p.url().endsWith('/owner'), 'with the authenticator the owner lands on /owner')
  check(await seen(p.locator('#owner-today')), 'the owner starts on Today (what needs a look)')
  await p.getByLabel('Section', { exact: true }).selectOption('feedback')
  const fb = p.getByRole('button', { name: /Mark as (not )?done/ })
  await fb.or(p.getByText('No feedback yet.')).first().waitFor({ timeout: 15000 })
  const fam = p.getByText(/^From a (parent|teen)/)
  if (await fam.count()) {
    const lbls = await fam.allTextContents()
    check(lbls.every((t) => /· family code ([0-9A-F]{6}|DEMO)$/.test(t)), 'feedback shows a short family code', lbls[0])
    check(!(await p.getByText(/E2E The Parkers/).count()), 'feedback shows no family names')
  }
  if (await fb.count()) {
    // done items move to the bottom (greyed), so count the "not done" buttons rather than reading one card
    const undo = p.getByRole('button', { name: 'Mark as not done' })
    const mark = p.getByRole('button', { name: 'Mark as done', exact: true })
    if (!(await mark.count())) { await undo.first().click(); await p.waitForTimeout(2000) } // everything was done: reopen one
    const before = await undo.count()
    await mark.first().click()
    await p.waitForTimeout(2000)
    check(await undo.count() === before + 1, 'feedback: "Mark as done" moves it to done')
    await undo.last().click()
    await p.waitForTimeout(2000)
    check(await undo.count() === before, 'feedback: "Mark as not done" reopens it')
  } else check(await seen(p.getByText('No feedback yet.')), 'feedback tab (empty)')
  const a1 = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze()
  check(!a1.violations.some((v) => ['serious', 'critical'].includes(v.impact)), 'axe: owner feedback', a1.violations.map((v) => v.id).join())
  await p.getByLabel('Section', { exact: true }).selectOption('usage')
  check(await seen(p.locator('.kv').getByText('Families', { exact: true })) && await seen(p.getByRole('table')), 'usage: numbers and the weekly table')
  check(!(await p.getByText('Demo family', { exact: true }).count()), 'usage leaves the demo family out')
  await p.getByLabel('Section', { exact: true }).selectOption('errors')
  check(await seen(p.getByText(/in total\. Messages have emails, ids and long numbers blanked out/)), 'errors tab')
  const a2 = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa']).analyze()
  check(!a2.violations.some((v) => ['serious', 'critical'].includes(v.impact)), 'axe: owner usage/errors', a2.violations.map((v) => v.id).join())
  // A safety message nobody has looked at for a year: the owner is asked if it's still needed
  sql(`with c as (insert into public.support_cases (ref, kind, category, who, status, due_on, created_at, closed_at) values ('TI-E2E1', 'help', 'other', 'teen', 'closed', current_date, now() - interval '2 years', now() - interval '2 years') returning id),
            m as (insert into public.support_messages (case_id, body, at) select id, 'E2E test message, nobody is in danger.', now() - interval '2 years' from c)
       insert into private.safety_cases (case_id, how, marked_at) select id, 'chosen', now() - interval '2 years' from c`)
  try {
    await p.getByLabel('Section', { exact: true }).selectOption('messages')
    await p.getByRole('group', { name: 'Which messages' }).getByRole('button', { name: /^Safety/ }).click()
    await p.locator('#case-TI-E2E1 summary').first().click()
    const ask = p.locator('#case-TI-E2E1 #safety-year')
    check(await seen(ask.getByText('Nobody has looked at this for a year')), 'a kept safety message comes up again after a year')
    if (process.env.SHOT) await p.locator('#case-TI-E2E1').screenshot({ path: process.env.SHOT })
    await ask.getByRole('button', { name: 'Still needed' }).click()
    check(await seen(p.locator('#case-TI-E2E1').getByText('Looked at again: still needed.')) && !(await ask.count()), 'and "Still needed" is written in its record')
  } finally { sql(`delete from private.safety_cases where case_id in (select id from public.support_cases where ref = 'TI-E2E1'); delete from public.support_cases where ref = 'TI-E2E1'`) }
  await p.goto(`${APP}/parent`)
  await p.waitForTimeout(2500)
  check(!/\/parent$/.test(p.url()) || !(await p.getByRole('heading', { name: /^Hi / }).count()), 'the owner cannot open the parent Home', p.url())
} catch (e) {
  check(false, 'owner flow crashed', e.message.split('\n').slice(0, 4).join(' '))
}
await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} passed`)
process.exit(passed === results.length ? 0 : 1)
