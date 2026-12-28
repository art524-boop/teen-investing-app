// Browser test: a tour never takes anyone off a screen.
//
// Teen: the check for "have they seen the tour?" is held back 8 seconds on purpose. Meanwhile the teen
// opens Tasks. The offer waits for the garden, "Not now" is remembered, and nothing starts by itself.
// Parent: they start the tour themselves ("Show me around the app"). With unsaved input it stays on
// the screen they are using and offers "Back to the tour".
//
// Needs a confirmed parent with no authenticator yet (a fictional e2e-…@example.com test parent):
//   APP_URL (default http://localhost:4173), E2E_PASSWORD, E2E_PARENT_C, PW_CHROMIUM (optional), SHOTS (optional)
import './lib/guard.mjs'
import { chromium, devices } from '@playwright/test'
import { createHmac } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { makeFamily, sql } from './lib/family.mjs'
import { signedIn } from './lib/session.mjs'
import { noTour } from './lib/tour.mjs'

const APP = process.env.APP_URL ?? 'http://localhost:4173'
const PW = process.env.E2E_PASSWORD
const EMAIL = process.env.E2E_PARENT_C
const SHOTS = process.env.SHOTS
const DELAY = 8_000
if (!PW || !EMAIL) throw new Error('Set E2E_PASSWORD and E2E_PARENT_C')
if (!/^e2e-.+@example\.com$/.test(EMAIL)) throw new Error('E2E_PARENT_C must be a fictional e2e-…@example.com test parent')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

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
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 10000 }).catch(() => {}) }
const seen = (locator, timeout = 10000) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
const X = 'Pause the tour (resume it from Help)'
const path = (pg) => new URL(pg.url()).pathname

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const errors = []

try {
  // ---------------- a new teen, with the tour check held back
  const fam = await makeFamily()
  sql(`delete from public.tour_progress where user_id = '${fam.teens[0].id}'`)
  const tctx = await signedIn(browser, await fam.teenSession(), { ...devices['Pixel 7'] })
  const held = { asked: 0, answered: 0 }
  await tctx.route(/\/rest\/v1\/tour_progress/, async (route) => {
    if (route.request().method() !== 'GET') return route.continue()
    held.asked++
    await new Promise((r) => setTimeout(r, DELAY))
    await route.continue().catch(() => {})
    held.answered++
  })
  const t = await tctx.newPage()
  t.on('pageerror', (e) => errors.push(`teen: ${e.message}`))
  await t.goto(`${APP}/teen`)
  await t.getByRole('heading', { name: "Mia's garden" }).waitFor({ timeout: 20000 })
  await t.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Tasks/ }).click()
  await t.getByRole('tab', { name: /To do/ }).waitFor()
  check(held.asked > 0 && held.answered === 0, 'teen: the tour check is still held back while they are on Tasks', JSON.stringify(held))
  const t0 = Date.now()
  while (held.answered === 0 && Date.now() - t0 < DELAY + 15000) await t.waitForTimeout(250)
  await t.waitForTimeout(1500)
  check(path(t) === '/teen/tasks' && await t.locator('.tour-offer, .tour-bubble').count() === 0, 'teen: a late answer changes nothing on Tasks (no offer, no tour)', path(t))
  await t.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Garden/ }).click()
  check(await seen(t.locator('#tour-no'), 8000), 'teen: back in the garden, a look around is offered')
  await shot(t, 'late-1-offer')
  await t.locator('#tour-no').click()
  await t.reload()
  await t.getByRole('heading', { name: "Mia's garden" }).waitFor({ timeout: 20000 })
  await noTour(t, 'teen, after "Not now" and a reload', check, 3000)
  await tctx.close()

  // ---------------- a new parent signs in: nothing starts by itself
  const ctx = await browser.newContext({ ...devices['iPhone 13'] })
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`parent: ${e.message}`))
  await p.goto(`${APP}/parent/login`)
  await p.getByLabel('Email').fill(EMAIL)
  await p.getByLabel('Password').fill(PW)
  await p.getByRole('button', { name: 'Log in' }).click()
  await p.getByRole('heading', { name: 'Set up two-step verification' }).waitFor()
  await p.getByLabel(/6-digit code/).fill(totp((await p.locator('.secret').textContent()).trim()))
  await p.getByRole('button', { name: 'Continue' }).click()
  await p.getByRole('heading', { name: /^Welcome, Sam/ }).waitFor({ timeout: 20000 })
  await noTour(p, 'parent', check)
  await p.locator('#look-around').click()
  await p.locator('#show-me').click()
  check(await seen(p.locator('.tour', { hasText: 'Step 1 of 7' }), 15000), '"Show me around the app" starts at step 1 (Add your teen)')
  await shot(p, 'late-2-tour-started')

  // ---------------- with unsaved input, the tour never changes screens by itself
  await p.getByRole('textbox', { name: 'Nickname', exact: true }).waitFor()
  check(path(p) === '/parent/add-teen', 'the tour opens Add teen for step 1', path(p))
  await p.getByRole('textbox', { name: 'Nickname', exact: true }).fill('Ava')
  // Typing shrinks the tip to a pill; open it again, then skip the step.
  const pill = p.getByRole('button', { name: /Show tip/ })
  if (await seen(pill, 3000)) await pill.click()
  await p.getByRole('button', { name: 'Skip step' }).click()
  const back = await seen(p.getByRole('button', { name: 'Back to the tour' }), 5000)
  await p.waitForTimeout(1500)
  await shot(p, 'late-3-unsaved-input')
  check(path(p) === '/parent/add-teen', 'with unsaved input the tour stays on this screen (no jump to the next step)', path(p))
  check(await p.getByRole('textbox', { name: 'Nickname', exact: true }).inputValue() === 'Ava', 'the unsaved nickname is kept')
  check(back, 'it offers "Back to the tour" instead')
  await p.getByRole('button', { name: 'Back to the tour' }).click()
  await p.waitForURL(/\/parent\/tasks\/new$/, { timeout: 10000 }).catch(() => {})
  check(path(p) === '/parent/tasks/new', 'tapping "Back to the tour" opens the next step (Add a first task)', path(p))
  check(await seen(p.locator('.tour', { hasText: 'Step 2 of 7' })), 'the tour shows step 2')
  await shot(p, 'late-4-next-step')
  await p.getByRole('button', { name: X }).first().click()
  check(await p.locator('.tour-bubble, .tour-pill, .tour-hole').count() === 0, 'the tour can still be paused')
  check(errors.length === 0, 'no page errors', errors.join(' | '))
} catch (e) {
  check(false, 'browser flow crashed', e.message.split('\n')[0])
}

await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} passed`)
process.exit(passed === results.length && results.length > 0 ? 0 : 1)
