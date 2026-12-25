// Stage 13 browser test (parts E, F, G): parent PIN set-up, lock and unlock, the "enter your PIN"
// sheet when the server asks for it, Approve all, trusted tasks, notification settings, the weekly
// summary card, the "forgot PIN" note, the teen Notifications row and the slow-start Retry.
//
// Needs one confirmed, never-used made-up parent (@example.com) and APP (the built app, e.g.
// http://localhost:4190), E2E_PASSWORD, E2E_PARENT_A, PW_CHROMIUM. SHOTS=<dir> saves screenshots.
// Never prints PINs, tokens or secrets.
import './lib/guard.mjs'
import fs from 'node:fs'
import { chromium } from 'playwright'
import { createClient } from '@supabase/supabase-js'
import { createHmac, randomUUID } from 'node:crypto'
import { env, signedIn } from './lib/session.mjs'

const { url: URL, key: KEY } = env()
const APP = process.env.APP ?? 'http://localhost:4190'
const PW = process.env.E2E_PASSWORD
const A = process.env.E2E_PARENT_A
const SHOTS = process.env.SHOTS
if (!PW || !A) throw new Error('Missing E2E_PASSWORD / E2E_PARENT_A')
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })

const results = []
const check = (ok, name, info = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${String(info).slice(0, 300)}` : ''}`)
}
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {}) }
const seen = (loc, timeout = 10000) => loc.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)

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
const client = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
async function fn(name, body, token, device) {
  const headers = { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${token ?? KEY}` }
  if (device) headers['x-device-id'] = device
  const r = await fetch(`${URL}/functions/v1/${name}`, { method: 'POST', headers, body: JSON.stringify(body) })
  return { status: r.status, body: await r.json().catch(() => ({})) }
}

// ---- a made-up family: parent with two-step verification, one teen who has joined
const pc = client()
{ const { error } = await pc.auth.signInWithPassword({ email: A, password: PW }); if (error) throw new Error(`sign in: ${error.message}`) }
const { data: en, error: enErr } = await pc.auth.mfa.enroll({ factorType: 'totp', friendlyName: `e2e-${Date.now()}` })
if (enErr) throw new Error(`enroll: ${enErr.message}`)
{ const { error } = await pc.auth.mfa.challengeAndVerify({ factorId: en.id, code: totp(en.totp.secret) }); if (error) throw new Error(`verify: ${error.message}`) }
const parentSession = (await pc.auth.getSession()).data.session
const ct = await fn('create-teen', { nickname: 'Robin', age_band: 14, avatar: 'owl', consent: true }, parentSession.access_token)
const teenId = ct.body.teen.id
const j = await fn('teen-join', { code: ct.body.invite.code, username: `e2e_u13_${Date.now().toString(36).slice(-6)}`, pin: '480916' }, null, randomUUID())
const tc = client()
await tc.auth.setSession(j.body.session)
check(ct.status === 200 && j.status === 200, 'made-up family ready (parent + teen who joined)')

async function newTask(title, credits) {
  const { data, error } = await pc.from('tasks').insert({ teen_id: teenId, title, category: 'home', credits, repeats: 'none', proof_type: 'none' }).select('id').single()
  if (error) throw new Error(`task: ${error.message}`)
  return data.id
}
const submit = async (taskId) => (await tc.from('task_submissions').insert({ task_id: taskId, note: null }).select('id').single()).data.id
const t1 = await newTask('E2E dishes', 3), t2 = await newTask('E2E bins', 2), t3 = await newTask('E2E feed the cat', 4)
await submit(t1); await submit(t2)

const pinStatus = await fn('parent-pin', { action: 'status', device_id: 'probe0000000000000000' }, parentSession.access_token)
const PIN_ON = !!pinStatus.body.enabled
console.log(`NOTE | parent PIN feature on the server: ${PIN_ON ? 'on' : 'off (no PARENT_PIN_SECRET)'}`)

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
const ctx = await signedIn(browser, parentSession, { ...phone, askPin: true })
await ctx.addInitScript(() => { try { localStorage.setItem('tour-paused', '1') } catch { /* */ } })
const p = await ctx.newPage()
const pauseTourIfAny = async () => {
  const x = p.getByRole('button', { name: 'Pause the tour (resume it from Help)' }).first()
  if (await x.isVisible().catch(() => false)) await x.click().catch(() => {})
}
const PIN = '730946'

// ---- F: set a PIN right after a full log-in
await p.goto(`${APP}/parent/tasks?s=approve`)
if (PIN_ON) {
  check(await seen(p.getByRole('heading', { name: 'Set a PIN for this phone' }), 15000), 'after a full log-in the parent is offered a PIN for this phone')
  await shot(p, 'pin-1-setup')
  await p.getByLabel('New PIN (6 digits)').pressSequentially('123456')
  await p.getByRole('button', { name: 'Next' }).click()
  check(await seen(p.getByText('too easy to guess')), 'an easy PIN (123456) is refused with a clear reason')
  await p.getByLabel('New PIN (6 digits)').pressSequentially(PIN)
  await p.getByRole('button', { name: 'Next' }).click()
  await p.getByLabel('Type it again').pressSequentially(PIN)
  await shot(p, 'pin-2-confirm')
  await p.getByRole('button', { name: 'Save PIN' }).click()
  check(await seen(p.locator('#approve-all'), 15000), 'saving the PIN goes on to the screen the parent opened')
} else {
  check(await seen(p.locator('#approve-all'), 15000), 'PIN feature off: the parent side opens as before')
}
await pauseTourIfAny()

// ---- E: Approve all
{
  await shot(p, 'approve-all-1-card')
  check(await seen(p.getByText('2 tasks waiting')), 'Approve all card shows 2 tasks waiting')
  await p.locator('#approve-all').click()
  const dlg = p.getByRole('dialog', { name: 'Approve 2 tasks?' })
  check(await seen(dlg), 'Approve all opens a sheet listing what will be approved')
  check(await seen(dlg.getByText('+5 credits')), 'the sheet shows the total (+5 credits) before confirming')
  await p.waitForTimeout(500)
  await shot(p, 'approve-all-2-sheet')
  await p.evaluate(() => {
    window.__toasts = []
    new MutationObserver(() => document.querySelectorAll('.rd-toast').forEach((x) => { if (window.__toasts.at(-1) !== x.textContent) window.__toasts.push(x.textContent) }))
      .observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  await p.locator('#approve-all-go').click()
  const toastOk = await seen(p.locator('.rd-toast', { hasText: 'Approved 2 tasks' })) || (await p.evaluate(() => window.__toasts)).some((x) => x.includes('Approved 2 tasks'))
  check(toastOk, 'toast: Approved 2 tasks · +5 credits sent', JSON.stringify(await p.evaluate(() => window.__toasts)))
  check(await seen(p.getByText('All caught up'), 15000), 'the Approve list is empty afterwards')
  const { data: led } = await tc.from('credit_ledger').select('change').eq('teen_id', teenId)
  check(led.reduce((a, x) => a + x.change, 0) === 5, 'the teen got exactly 5 credits')
}

// ---- E: trusted task (with the "enter your PIN" sheet the first time, when the PIN is on)
{
  await p.goto(`${APP}/parent/tasks/${t3}`)
  const sw = p.locator('#trust-task')
  check(await seen(sw, 15000), 'the task screen has a "Trust this task" switch')
  let routed = false
  if (PIN_ON) {
    // The server's answer when the PIN wasn't entered in the last 5 minutes (tested for real in stage13-api).
    await p.route('**/rest/v1/rpc/set_task_trusted', async (r) => {
      if (routed) return r.continue()
      routed = true
      await r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', hint: 'pin_required', message: 'Enter your parent PIN to do this.', details: null }) })
    })
  }
  await sw.click()
  if (PIN_ON) {
    const sheet = p.getByRole('dialog', { name: 'Enter your PIN' })
    check(await seen(sheet), 'when the server asks, an "Enter your PIN" sheet appears')
    await p.waitForTimeout(700) // let the sheet finish sliding in before the picture
    await shot(p, 'pin-3-sheet')
    await sheet.getByLabel('Parent PIN (6 digits)').pressSequentially(PIN)
  }
  check(await seen(p.locator('.rd-toast', { hasText: 'Trusted' }), 15000), 'after the PIN the change goes through: task trusted')
  check(await sw.isChecked(), 'the switch shows on')
  await shot(p, 'trusted-1-on')
  const s3 = await submit(t3)
  await new Promise((r) => setTimeout(r, 1500))
  const { data: sub } = await tc.from('task_submissions').select('decision, credits_given').eq('id', s3).single()
  check(sub.decision === 'approved' && sub.credits_given === 4, 'the teen marks it done and it approves itself (+4)')
  await p.reload()
  check(await seen(p.getByText('Approved · +4 credits'), 15000), 'the task history shows the automatic approval')
  await p.unroute('**/rest/v1/rpc/set_task_trusted').catch(() => {})
}

// ---- F: lock and unlock
if (PIN_ON) {
  await p.goto(`${APP}/parent/account`)
  check(await seen(p.getByRole('link', { name: 'Parent PIN' }), 15000), 'Account shows "Parent PIN"')
  await p.locator('#lock-parent').click()
  check(await seen(p.getByRole('heading', { name: 'Enter your PIN' }), 10000), '"Lock parent side" shows the lock screen')
  await shot(p, 'pin-4-lock')
  await p.getByLabel('Parent PIN (6 digits)').pressSequentially('604913')
  check(await seen(p.getByText('4 tries left'), 10000), 'a wrong PIN says how many tries are left', (await p.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300))
  await shot(p, 'pin-5-wrong')
  await p.getByLabel('Parent PIN (6 digits)').pressSequentially(PIN)
  check(await seen(p.getByRole('link', { name: 'Parent PIN' }), 15000), 'the right PIN opens the parent side again')
  await p.goto(`${APP}/parent/account/pin`)
  check(await seen(p.getByRole('heading', { name: /PIN/ }), 10000), 'Parent PIN settings open')
  await p.locator('.skel, .skel-block').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  check(await p.locator('.skel').count() === 0, 'Parent PIN settings finish loading (no placeholders left)')
  await shot(p, 'pin-6-settings')
}

// ---- 13b: changing a task's credits asks for the PIN; a failed PIN check refuses with a plain message
if (PIN_ON) {
  await p.goto(`${APP}/parent/tasks/${t2}`)
  await p.getByRole('button', { name: 'Edit', exact: true }).click()
  const credits = p.getByLabel('Credits')
  check(await seen(credits, 10000), '13b: the Edit task sheet opens')
  await credits.fill('6')
  let asked = false
  await p.route('**/rest/v1/tasks?*', async (r) => {
    if (asked || r.request().method() !== 'PATCH') return r.continue()
    asked = true
    await r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', hint: 'pin_required', message: 'Enter your parent PIN to do this.', details: null }) })
  })
  await p.getByRole('button', { name: 'Save', exact: true }).click()
  const sheet = p.getByRole('dialog', { name: 'Enter your PIN' })
  check(await seen(sheet), "13b: changing a task's credits asks for the PIN when the server says so")
  await sheet.getByLabel('Parent PIN (6 digits)').pressSequentially(PIN)
  check(await seen(p.locator('.rd-toast', { hasText: 'Task saved' }), 15000), '13b: after the PIN the new credits are saved')
  await p.unroute('**/rest/v1/tasks?*').catch(() => {})
  const { data: t2row } = await pc.from('tasks').select('credits').eq('id', t2).single()
  check(t2row?.credits === 6, '13b: the server has the new credits (6)', JSON.stringify(t2row))

  // The server's PIN check itself errored for this parent (who has a PIN): refused, plain message, logged without ids.
  await p.goto(`${APP}/parent/tasks/${t2}`)
  const sw = p.locator('#trust-task')
  await seen(sw, 15000)
  await p.route('**/rest/v1/rpc/set_task_trusted', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', hint: 'pin_check_failed', message: 'Something went wrong. Try again.', details: null }) }))
  const logged = p.waitForRequest((r) => r.url().includes('/rpc/log_app_error'), { timeout: 10000 }).then((r) => r.postDataJSON(), () => null)
  await sw.click()
  check(await seen(p.locator('.rd-toast', { hasText: 'Something went wrong. Try again.' }), 10000), '13b: a failed PIN check shows "Something went wrong. Try again."')
  check(!(await p.getByRole('dialog', { name: 'Enter your PIN' }).isVisible().catch(() => false)), '13b: …and does not ask for the PIN or go ahead')
  check(!(await sw.isChecked()), '13b: the task stays not trusted')
  const lg = await logged
  check(!!lg && /pin check failed/.test(lg.p_message) && !/[0-9a-f]{8}-[0-9a-f]{4}-/.test(JSON.stringify(lg)) && !/@/.test(JSON.stringify(lg)), '13b: the failure is logged with no ids or personal data', JSON.stringify(lg))
  await shot(p, 'pin-7-check-failed')
  await p.unroute('**/rest/v1/rpc/set_task_trusted').catch(() => {})
}

// ---- E: notification settings
{
  await ctx.grantPermissions(['notifications'], { origin: APP }) // some browsers start with them blocked
  await p.goto(`${APP}/parent/account/notifications`)
  check(await seen(p.locator('#push-kinds'), 15000), 'parent Notifications shows the kinds to choose from')
  check(await seen(p.locator('#push-toggle')), 'a "Turn on" button for this phone')
  const weekly = p.getByRole('switch', { name: /Weekly summary/ })
  if (await weekly.count()) {
    await weekly.click()
    await new Promise((r) => setTimeout(r, 1500))
    const { data: pr } = await pc.from('notification_prefs').select('off')
    check(pr?.[0]?.off?.includes('weekly'), 'turning one kind off is saved', JSON.stringify(pr))
  } else check(false, 'a Weekly summary switch is listed')
  await shot(p, 'notifications-parent')
  // Some test browsers can't show notifications at all: the button is off and the screen says what to do.
  await p.waitForFunction(() => !/Checking/.test(document.querySelector('#push-toggle')?.closest('.card')?.textContent ?? 'Checking'), null, { timeout: 10000 }).catch(() => {})
  if (await p.locator('#push-toggle').isEnabled()) await p.locator('#push-toggle').click()
  const msg = p.locator('.ok-msg, .err').first()
  await msg.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {})
  const said = (await msg.textContent().catch(() => ""))?.trim() ?? ""
  console.log(`NOTE | headless Chromium "Turn on": ${said}`)
  check(!/Registration failed|DOMException/.test(said), "a refused notification permission is explained in plain words", said)
}

// ---- E: weekly summary card (the Sunday 6 pm summary; the data is faked here, the server part is in stage13-api)
{
  await p.route('**/rest/v1/rpc/weekly_summary', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ week_start: '2026-12-07', teens: [{ teen_id: teenId, nickname: 'Robin', credits: 12, tasks: 3, lessons: 1, planted: 50, levels: 0 }], starter: 'Ask what they’re proud of from this week.' }) }))
  await p.goto(`${APP}/parent?weekly=1`)
  await pauseTourIfAny()
  const card = p.locator('#weekly-card')
  const skip = p.getByRole('button', { name: 'Skip the list and show Home' })
  if (await seen(skip, 6000)) await skip.click()
  const shown = await seen(card, 15000)
  if (shown) {
    check(true, 'parent Home shows "Your week" with a conversation starter')
    check(await seen(card.getByText('Robin: +12 credits')), 'the summary shows each teen\'s week')
    check(await card.getByText(/practice money/i).count() === 0, 'weekly card: no "practice money" wording')
    await card.scrollIntoViewIfNeeded()
    await shot(p, 'weekly-card')
    await card.getByRole('button', { name: 'Got it' }).click()
    check(await card.isHidden(), '"Got it" hides the card')
  } else {
    const checklist = await p.getByText(/of \d done/).count()
    check(checklist > 0, 'weekly card waits until the getting-started list is done (Home shows the list instead)')
  }
  await p.unroute('**/rest/v1/rpc/weekly_summary')
}
await ctx.close()

// ---- F: "Forgot PIN" note on the log-in page
{
  const c2 = await browser.newContext(phone)
  const p2 = await c2.newPage()
  await p2.goto(`${APP}/parent/login?pin=forgot`)
  check(await seen(p2.locator('#pin-forgot-note'), 15000), 'log-in page explains what to do after "Forgot PIN"')
  await shot(p2, 'pin-7-forgot')
  await c2.close()
}

// ---- teen: Notifications row, and the slow-start Retry (requests held back for 12 s)
{
  const teenSession = (await tc.auth.getSession()).data.session
  const c3 = await signedIn(browser, teenSession, phone)
  const p3 = await c3.newPage()
  await p3.goto(`${APP}/teen/me`)
  const x = p3.getByRole('button', { name: 'Pause the tour (resume it from Help)' }).first()
  if (await x.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) await x.click()
  check(await seen(p3.locator('#row-notifications'), 15000), 'teen Me has a Notifications row')
  // The teen's "First task" badge (from the approvals above) pops up first: close it like a teen would.
  for (let i = 0; i < 4; i++) {
    const r = p3.locator('.reward[role="dialog"]').first()
    if (!(await r.isVisible().catch(() => false))) { await p3.waitForTimeout(800); if (!(await r.isVisible().catch(() => false))) break }
    await r.getByRole('button').last().click().catch(() => p3.keyboard.press('Escape'))
    await p3.waitForTimeout(500)
  }
  await p3.locator('#row-notifications').click()
  check(await seen(p3.getByText('Money planted')), 'teen Notifications lists the teen kinds')
  await shot(p3, 'notifications-teen')
  await c3.close()

  const c4 = await signedIn(browser, teenSession, phone)
  const p4 = await c4.newPage()
  let held = 0
  await p4.route('**/rest/v1/**', async (r) => {
    if (r.request().url().includes('log_slow_open')) return r.continue()
    held++
    await new Promise((res) => setTimeout(res, 12_000))
    await r.continue().catch(() => {})
  })
  // Wait for the server's answer (not just the request), so the log really reaches app_errors.
  const logged = p4.waitForResponse((r) => r.url().includes('/rpc/log_slow_open'), { timeout: 40_000 })
    .then((r) => ({ ...r.request().postDataJSON(), status: r.status() }), () => null)
  await p4.goto(`${APP}/teen`)
  check(await seen(p4.getByText('Taking longer than usual…'), 11_000), 'a slow garden start says "Taking longer than usual…" (after 8 s)')
  check(await seen(p4.locator('#slow-retry'), 1000), 'with a Retry button')
  await shot(p4, 'slow-start')
  const body = await logged
  check(!!body && body.p_ms >= 10_000 && Array.isArray(body.p_timeline) && body.p_timeline.length > 0, 'an open over 10 s is logged with its request timeline', JSON.stringify(body)?.slice(0, 200))
  check(!!body && !JSON.stringify(body.p_timeline).match(/[0-9a-f]{8}-[0-9a-f]{4}-/), 'the timeline has no ids in it')
  check(!!body && body.status < 300, 'the server stored the slow-open log', String(body?.status))
  check(!!body && body.p_timeline.some((x) => /^GET |^POST |garden loading/.test(x.e)), 'the timeline names the steps (request, status)', JSON.stringify(body?.p_timeline?.slice(0, 4)))
  console.log(`NOTE | requests held back: ${held}`)
  await c4.close()

  // Still loading after 15 s (a person may give up and close the app): logged right then.
  const c5 = await signedIn(browser, teenSession, phone)
  const p5 = await c5.newPage()
  await p5.route('**/rest/v1/**', async (r) => {
    if (r.request().url().includes('log_slow_open')) return r.continue()
    await new Promise((res) => setTimeout(res, 30_000))
    await r.continue().catch(() => {})
  })
  const left = p5.waitForResponse((r) => r.url().includes('/rpc/log_slow_open'), { timeout: 25_000 })
    .then((r) => ({ ...r.request().postDataJSON(), status: r.status() }), () => null)
  await p5.goto(`${APP}/teen`)
  const lb = await left
  check(!!lb && lb.status < 300 && lb.p_ms >= 14_000 && lb.p_timeline.some((x) => x.e.includes('still loading')), 'a garden start still loading after 15 s is logged then (time + timeline), even if the teen gives up', JSON.stringify(lb)?.slice(0, 200))
  await c5.close()
}

await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
