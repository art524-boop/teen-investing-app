// Stage 10 browser test: the redesigned app on two phones. The teen phone uses reduced motion.
//
// Covers: the parent set-up checklist, pausing the first-run tour (Stage 12), four teen tabs plus Me, the full-screen
// "Add task" flow with due-date quick picks (teen sees it live), Mark done → Approve badge →
// "Not yet" with a reason (live on the teen phone) → try again → approve with a toast, the teen
// reward overlay announced to screen readers and faded (not moved) under reduced motion, a task
// idea and a shout-out, a quiz passed with v6 answers (+3 credits, ring, confetti behind the
// words), add money and two orders (ack tick once, no back arrow on success, "2 orders on
// their way" on the teen garden), a milestone approved end to end, Activity (20 rows, no account
// rows under All), "This week" = "Your week", one level line, start_quiz never sends answers,
// and axe checks on the main screens.
//
// Needs a confirmed parent with no authenticator yet (see README.md):
//   APP_URL (default http://localhost:4173), E2E_PASSWORD, E2E_PARENT_C, PW_CHROMIUM (optional), SHOTS (optional)
import './lib/guard.mjs'
import { chromium, devices } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { createHmac } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { pauseTour } from './lib/tour.mjs'
import { openAccount } from './lib/account.mjs'

const APP = process.env.APP_URL ?? 'http://localhost:4173'
const PW = process.env.E2E_PASSWORD
const EMAIL = process.env.E2E_PARENT_C
const SHOTS = process.env.SHOTS
const SYNC_MS = 6000
if (!PW || !EMAIL) throw new Error('Set E2E_PASSWORD and E2E_PARENT_C')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

// v6 content: each question is [prompt, correct, wrong, wrong]
const html = readFileSync(new URL('../../reference/prototype-v6.html', import.meta.url), 'utf8')
const block = html.slice(html.indexOf('const LC=['), html.indexOf('Object.values(MODS).forEach(m=>{m.v=3'))
const { MODS } = new Function(`${block}; return { LC, MODS }`)()
const answerKey = (mod) => new Map(MODS[mod].qs.map(([q, right, wrong]) => [q, { right, wrong }]))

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
const timings = []
const check = (ok, name, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${info}` : ''}`) }
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 10000 }).catch(() => {}) }
const seen = (locator, timeout = 10000) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
async function synced(locator, name, ms = SYNC_MS) {
  const t0 = Date.now()
  const ok = await seen(locator, ms)
  timings.push(Date.now() - t0)
  check(ok, `${name} — live in ${ok ? ((Date.now() - t0) / 1000).toFixed(1) + ' s' : `over ${ms / 1000} s`}`)
}
async function axe(page, name) {
  await page.waitForTimeout(600)
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  check(bad.length === 0, `axe: ${name}`, bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).slice(0, 3).join(' | ')}`).join(' ; '))
}
const text = async (loc) => (await loc.first().innerText({ timeout: 10000 }).catch(() => '')).replace(/\s+/g, ' ').trim()

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const pCtx = await browser.newContext({ ...devices['iPhone 13'] })
await pCtx.addInitScript(() => { try { localStorage.setItem('intro-seen:parent', '1') } catch { /* private mode */ } })
const tCtx = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' })
const p = await pCtx.newPage()
const t = await tCtx.newPage()
const stamp = Date.now().toString(36).slice(-4)
const errors = []
// Every start_quiz response the teen phone receives, to prove no answers are sent.
const startBodies = []
t.on('response', async (r) => { if (r.url().includes('/rpc/start_quiz')) startBodies.push(await r.text().catch(() => '')) })
p.on('pageerror', (e) => errors.push(`parent: ${e.message}`))
t.on('pageerror', (e) => errors.push(`teen: ${e.message}`))
// Rewards can pop up on the teen phone at any time (badges, orders): close them before tapping a tab.
const tTab = async (name) => { await closeRewards(); await t.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: new RegExp(`^${name}`) }).click() }
const pTab = (name) => p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: new RegExp(`^${name}`) }).click()
/** Waits for a reward on the teen phone, stepping past others queued ahead of it. */
async function rewardShown(sel, name, ms = SYNC_MS) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (await t.locator(sel).isVisible().catch(() => false)) { timings.push(Date.now() - t0); check(true, `${name} — live in ${((Date.now() - t0) / 1000).toFixed(1)} s`); return }
    if (await t.locator('.reward').isVisible().catch(() => false)) await t.locator('.reward').getByRole('button').click().catch(() => {})
    await t.waitForTimeout(250)
  }
  check(false, `${name} — not shown within ${ms / 1000} s`)
}
/** Closes any reward overlay on the teen phone (several can queue). */
async function closeRewards() {
  for (let i = 0; i < 6; i++) {
    if (!(await t.locator('.reward').isVisible().catch(() => false))) { await t.waitForTimeout(400); if (!(await t.locator('.reward').isVisible().catch(() => false))) return }
    await t.locator('.reward').getByRole('button').click().catch(() => {})
    await t.waitForTimeout(300)
  }
}
async function toast(page, re) { return seen(page.locator('.rd-toast', { hasText: re }), 8000) }

/** Adds a task through the full-screen flow. */
async function addTask(title, credits, { proof = 'No proof', due = null, other = false } = {}) {
  await p.goto(`${APP}/parent/tasks/new`)
  await p.getByLabel('Task name').fill(title)
  await p.getByRole('button', { name: 'Next' }).click()
  if (other) await p.getByLabel('Other amount').fill(String(credits))
  else await p.getByRole('group', { name: 'Credits' }).getByRole('button', { name: String(credits), exact: true }).click()
  await p.getByRole('tab', { name: 'One-off' }).click()
  await p.getByRole('button', { name: 'Next' }).click()
  await p.getByRole('radio', { name: new RegExp(proof) }).check()
  if (due) await p.getByRole('group', { name: /Due date/ }).getByRole('button', { name: due }).click()
  await p.getByRole('button', { name: 'Add task' }).click()
  return toast(p, /Task added/)
}

try {
  // ---------------- set up: parent, checklist, add Mia
  await p.goto(`${APP}/parent/login`)
  await p.getByLabel('Email').fill(EMAIL)
  await p.getByLabel('Password').fill(PW)
  await p.getByRole('button', { name: 'Log in' }).click()
  await p.getByRole('heading', { name: 'Set up two-step verification' }).waitFor()
  const secret = (await p.locator('.secret').textContent()).trim()
  await p.getByLabel(/6-digit code/).fill(totp(secret))
  await p.getByRole('button', { name: 'Continue' }).click()
  // Stage 12: a family with no teens gets the guided tour; pause it (resume it from Help).
  await pauseTour(p, 'parent', check)
  if (new URL(p.url()).pathname !== '/parent') await p.goto(`${APP}/parent`)
  await p.getByRole('heading', { name: /^Welcome, Sam/ }).waitFor()
  check(await seen(p.locator('#setup-h', { hasText: '0 of 6 done' })) && (await p.locator('.checklist li').count()) === 6, 'checklist: six steps, "0 of 6 done" for a new family (Stage 12)')
  await shot(p, 'p01-checklist')
  await axe(p, 'parent checklist')
  check(await seen(p.getByRole('button', { name: 'Show me: Add your teen' })), 'checklist: each step has "Show me"')
  await p.goto(`${APP}/parent/add-teen`) // "Show me" would restart the tour; this test adds the teen by hand
  await p.getByLabel('Nickname').fill('Mia')
  await p.getByRole('button', { name: '14' }).click()
  await p.getByRole('button', { name: 'Koala' }).click()
  await p.getByLabel(/parent or guardian/).check()
  await p.getByRole('button', { name: /Add teen and get invite code/ }).click()
  const code = (await p.locator('.code').textContent()).trim()
  await p.getByRole('link', { name: 'Done' }).click()
  check(await seen(p.locator('#setup-h', { hasText: '1 of 6 done' })) && await seen(p.locator('.checklist li.next', { hasText: 'Add a first task' })), 'checklist: teen ticked, "Add a first task" is next')

  // ---------------- teen joins; Stage 12: the guided tour starts on the garden (no intro cards)
  await t.goto(APP)
  await t.getByRole('link', { name: /I'm a teen/ }).click()
  await t.getByRole('textbox', { name: 'Invite code' }).fill(code)
  await t.getByRole('button', { name: 'Next' }).click()
  await t.getByRole('textbox', { name: 'Username' }).fill(`mia_${stamp}`)
  await t.getByRole('button', { name: 'Next' }).click()
  await t.getByLabel('PIN', { exact: true }).fill('580274')
  await t.getByLabel('Enter your PIN again').fill('580274')
  await t.getByRole('button', { name: 'Join' }).click()
  await pauseTour(t, 'teen', check)
  check(new URL(t.url()).pathname !== '/teen/intro', 'teen: first visit goes to the tour, not the old intro cards', t.url())
  await shot(t, 't01-tour-paused')
  await t.getByRole('heading', { name: "Mia's garden" }).waitFor() // Stage 11: the garden is the full-screen home
  check(await t.evaluate(() => document.documentElement.classList.contains('rm')), 'reduced motion: the app marks <html> with .rm')

  const tabs = (await t.getByRole('navigation', { name: 'Main' }).getByRole('link').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim())
  check(tabs.length === 4 && ['Garden', 'Tasks', 'Learn', 'Money'].every((n, i) => tabs[i]?.replace(/^\d+\s*/, '').startsWith(n)), `teen tabs: ${tabs.join(' | ')}`)
  check(await seen(t.locator('.gl-jar', { hasText: /0 of 100\s*to Level 1/ })) && await seen(t.locator('#chip-tasks', { hasText: /tasks? ready/ })), 'garden home: seed jar "0 of 100 to Level 1", tasks-ready chip')
  await t.locator('#sheet-toggle').click()
  check(await seen(t.locator('#money-tip')) && await seen(t.locator('#your-week', { hasText: 'A quiet week so far' })), 'garden sheet: money tip and an empty "Your week"')
  await t.keyboard.press('Escape')
  await shot(t, 't02-garden')
  await axe(t, 'teen Garden')
  await t.getByRole('link', { name: /^Me:/ }).click()
  await t.locator('#me-logout').waitFor()
  check(/0 of 100 to Level 1/.test(await text(t.locator('.me-head'))) && /Starting out/.test(await text(t.locator('#tile-level'))), 'Me: one level line ("0 of 100 to Level 1") and the Level tile ("Starting out")')
  await axe(t, 'teen Me')
  await t.locator('#row-levels').click()
  await t.locator('#levels').waitFor()
  await axe(t, 'teen Me → Levels and perks')
  await t.goBack(); await t.goBack()
  await tTab('Tasks')
  await t.getByRole('tab', { name: /To do/ }).waitFor()
  const segs = (await t.getByRole('tab').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim())
  check(segs[0].startsWith('To do') && segs[1].startsWith('Waiting') && segs[2] === 'Done', `teen Tasks segments: ${segs.join(' | ')}`)

  // ---------------- add a task (full-screen flow, due-date quick pick), teen sees it live
  const T1 = `E2E Tidy the desk ${stamp}`
  check(await addTask(T1, 10, { proof: 'A short note', due: 'This weekend' }), 'Add task flow: 3 steps, "This weekend" quick pick, toast "Task added"')
  await synced(t.locator('#todo-list .tcard', { hasText: T1 }), 'teen sees the new task')
  check(/One-off · by \w{3} \d{1,2} \w{3}|One-off · by (today|tomorrow|Sunday|Saturday)/i.test(await text(t.locator('#todo-list .tcard', { hasText: T1 }))), 'due date in Australian words', await text(t.locator('#todo-list .tcard', { hasText: T1 })))

  // ---------------- Mark done → Approve badge → Not yet (live) → try again → approve
  await t.locator('#todo-list .tcard', { hasText: T1 }).click()
  await t.getByRole('button', { name: 'Send to Sam' }).click()
  check(await seen(t.getByRole('alert').filter({ hasText: 'Add a short note' })), 'Mark done: note required for "A short note" proof')
  await t.getByLabel('A short note for Sam').fill('Desk cleared and drawers sorted')
  await t.getByRole('button', { name: 'Send to Sam' }).click()
  check(await toast(t, /Sent to Sam\. It's in Waiting\./), 'teen toast: "Sent to Sam. It\'s in Waiting."')
  await p.goto(`${APP}/parent`)
  await synced(p.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Tasks.*1 to approve/ }), 'parent Tasks tab shows 1 to approve')
  await pTab('Tasks')
  check(await seen(p.getByRole('tab', { name: /^Approve.*1 waiting/ })), 'parent segment "Approve" with an inline badge')
  const card = p.locator('.task-card', { hasText: T1 })
  check(await seen(card.getByText('Desk cleared and drawers sorted')), 'approve card shows the teen note')
  await shot(p, 'p02-approve')
  await axe(p, 'parent Tasks → Approve')
  await card.getByRole('button', { name: 'Not yet' }).click()
  await card.getByRole('button', { name: 'Nearly there, finish it off' }).click()
  check(await toast(p, /Sent back kindly/), 'parent: "Not yet" sent with a kind reason')
  await synced(t.locator('#todo-list .tcard', { hasText: T1 }).locator('.notyet', { hasText: 'Nearly there, finish it off' }), 'teen sees "Not yet" and the reason')
  await t.locator('#todo-list .tcard', { hasText: T1 }).click()
  await t.getByLabel('A short note for Sam').fill('Also dusted the shelf')
  await t.getByRole('button', { name: 'Send to Sam' }).click()
  await synced(p.locator('.task-card', { hasText: T1 }).getByRole('button', { name: 'Approve +10' }), 'retry shows up for the parent')
  await p.locator('.task-card', { hasText: T1 }).getByRole('button', { name: 'Approve +10' }).click()
  check(await toast(p, '+10 credits sent to Mia'), 'parent toast: "+10 credits sent to Mia"')

  // teen reward: overlay, screen-reader announcement, fade under reduced motion
  await synced(t.locator('.reward.k-credits'), 'teen reward overlay for the approval')
  const rw = await text(t.locator('.reward'))
  check(/\+?10/.test(rw) && rw.includes(T1), 'reward names the real task and credits', rw)
  const said = await t.locator('#rd-announce').innerText().catch(() => '')
  check(said.includes('10') && /credit/i.test(said), 'screen readers hear the reward (#rd-announce)', said)
  const anim = await t.evaluate(() => [...document.querySelectorAll('.reward, .reward-card')].map((e) => getComputedStyle(e).animationName))
  check(anim.length === 2 && anim.every((a) => a === 'fade'), `reduced motion: reward animates as a fade (${anim.join(', ')})`)
  check(await t.evaluate(() => [...document.querySelectorAll('.reward .confetti')].every((e) => getComputedStyle(e).display === 'none')), 'reduced motion: no confetti')
  await shot(t, 't03-reward')
  await axe(t, 'teen reward overlay')
  await closeRewards()
  await t.getByRole('tab', { name: 'Done' }).click()
  check(await seen(t.locator('#done-list', { hasText: T1 })), 'teen Done list shows the approved task')

  // ---------------- idea and shout-out
  await t.getByRole('button', { name: 'Suggest a task' }).click()
  const IDEA = `E2E Wash the car ${stamp}`
  await t.getByLabel('What could you do?').fill(IDEA)
  await t.getByRole('group', { name: 'Credits to ask for' }).getByRole('button', { name: '10' }).click()
  await t.getByRole('button', { name: 'Send idea' }).click()
  check(await toast(t, 'Idea sent to Sam.'), 'teen sends a task idea')
  await t.getByRole('button', { name: 'Shout-out' }).click()
  await t.getByLabel(/Did something good/).fill(`E2E helped Grandma with groceries ${stamp}`)
  await t.getByRole('button', { name: 'Send shout-out' }).click()
  check(await toast(t, 'Shout-out sent to Sam.'), 'teen sends a shout-out')
  await t.getByRole('tab', { name: /Waiting/ }).click()
  check(await seen(t.locator('#wait-list', { hasText: IDEA })) && await seen(t.locator('#wait-list', { hasText: 'helped Grandma' })), 'Waiting lists the idea and the shout-out')
  await synced(p.getByRole('tab', { name: /^Ideas.*2 waiting/ }), 'parent "Ideas" badge shows 2')
  await p.getByRole('tab', { name: /Ideas/ }).click()
  await p.locator('article', { hasText: 'helped Grandma' }).getByRole('button', { name: '+5' }).click()
  check(await toast(p, '+5 credits sent to Mia'), 'shout-out: +5 credits')
  await p.locator('article', { hasText: IDEA }).getByRole('button', { name: 'Add as a task' }).click()
  check(await toast(p, "Added to Mia's tasks"), 'idea added as a task')
  await synced(t.locator('.reward.k-credits', { hasText: '+5 credits' }), 'teen reward for the shout-out')
  check(await seen(t.locator('.reward .ringnum', { hasText: /^15$/ }), 3000), 'reward ring ends on the live balance (15 of 100)', await text(t.locator('.reward .ringnum')))
  await closeRewards()
  await t.getByRole('tab', { name: /To do/ }).click()
  await synced(t.locator('#todo-list', { hasText: IDEA }), 'the accepted idea is on the teen To do list')
  await closeRewards()

  // ---------------- quiz with v6 answers
  await tTab('Learn')
  await t.locator('.rd-main').waitFor()
  await shot(t, 't04-learn')
  await axe(t, 'teen Learn')
  await t.goto(`${APP}/teen/learn/m/m1`)
  // The "First task" badge comes from the approval earlier; it can take a few seconds. If it hasn't
  // shown by the quiz, it waits for the quiz to end (it must never cover a question).
  let badgeSeen = false
  if (await t.locator('.reward.k-badge').first().waitFor({ timeout: 8000 }).then(() => true, () => false)) {
    badgeSeen = true
    check(/Badge: First task/.test(await text(t.locator('.reward'))), 'badge reward: "First task"')
  }
  await closeRewards()
  let coveredMidQuiz = 0
  await t.getByRole('button', { name: 'Skip to the quiz' }).click()
  const key = answerKey('m1')
  for (let k = 0; k < 10; k++) {
    const h = t.locator('h1.flowh')
    await t.locator('.qopt').first().waitFor()
    const prompt = (await h.innerText()).trim()
    const right = key.get(prompt)?.right
    if (!right) throw new Error(`Unknown question: ${prompt}`)
    await t.locator('.qopt').filter({ has: t.locator('.grow', { hasText: new RegExp(`^${right.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) }).click()
    await t.locator('#quiz-feedback').waitFor()
    if (k === 0) check((await t.locator('#quiz-feedback').innerText()).startsWith('Right!'), 'quiz: instant "Right!" feedback')
    if (await t.locator('.reward[role=dialog]').isVisible().catch(() => false)) coveredMidQuiz++
    if (k < 9) { await t.getByRole('button', { name: 'Next question' }).click(); await t.locator('h1.flowh', { hasNotText: prompt }).waitFor() }
  }
  await t.locator('#see-result').click()
  await t.locator('#quiz-result').waitFor()
  const qr = await text(t.locator('#quiz-result'))
  check(qr.startsWith('10 / 10') || /10\s*\/\s*10/.test(qr), 'quiz: 10 / 10', qr)
  check(qr.includes('+3 credits') && await seen(t.locator('#quiz-result .ring')), 'quiz result: "+3 credits" and the moving ring')
  const z = await t.evaluate(() => {
    const c = document.querySelector('#quiz-result .confetti')
    const s = document.querySelector('#quiz-result .score')
    return c && s ? [Number(getComputedStyle(c).zIndex), Number(getComputedStyle(s).zIndex)] : null
  })
  check(!!z && z[0] < z[1], `confetti sits behind the score (z ${z?.join(' < ')})`)
  check(await t.locator('#rd-announce').innerText().then((s) => /passed with 10 out of 10/.test(s), () => false), 'screen readers hear the quiz result')
  const plain = startBodies.length > 0 && startBodies.every((b) => { try { const j = JSON.parse(b); return !/correct/i.test(b) && j.questions.length === 10 && j.questions.every((q) => q.options.every((o) => Object.keys(o).join() === 'i,text')) } catch { return false } })
  check(plain, `start_quiz sent questions and options only — no answers (${startBodies.length} response)`)
  await shot(t, 't05-quiz-result')
  check(coveredMidQuiz === 0 && !(await t.locator('.reward[role=dialog]').isVisible().catch(() => false)), 'no reward pop-up covers the quiz or its result', `${coveredMidQuiz} questions covered`)
  await t.getByRole('button', { name: 'Back to Learn' }).click()
  if (!badgeSeen) {
    const late = await t.locator('.reward.k-badge').first().waitFor({ timeout: 8000 }).then(() => true, () => false)
    check(late && /Badge: First task/.test(await text(t.locator('.reward'))), 'badge reward: "First task" (held until the quiz ended)')
  }
  await closeRewards()

  // ---------------- add money, two orders (ack once, no back arrow on success)
  // Stage 14: money clears once the investment account is open (verified straight away for made-up families).
  const opened = await openAccount({ email: EMAIL, password: PW, secret, totp })
  check(opened.complete === true && opened.identity === 'verified', 'investment account opened for the made-up family (Stage 14)')
  await p.goto(`${APP}/parent/invest?add=1`)
  const pad = p.getByRole('group', { name: 'Keypad' })
  for (const k of ['5', '0', '0']) await pad.getByRole('button', { name: k, exact: true }).click()
  check(await seen(p.getByText(/Cash account now \$/)), 'Add money: live "Cash account now"')
  // Stage 14: PayTo needs the parent's bank account once (account name, BSB, last 3 digits kept).
  const needBank = p.getByRole('button', { name: 'Add your bank account' })
  if (await needBank.isVisible().catch(() => false)) {
    await needBank.click()
    const bank = p.getByRole('dialog', { name: 'Add your bank account' })
    await bank.getByLabel('Account name').fill('Sam Tester')
    await bank.getByLabel('BSB').fill('062000')
    await bank.getByLabel('Account number').fill('12345678')
    await bank.locator('#bank-save').click()
    await bank.waitFor({ state: 'hidden', timeout: 15000 })
  }
  await p.getByRole('button', { name: 'Add $500.00' }).click()
  check(await toast(p, '$500.00 added'), 'money added ($500)')
  check(await seen(p.getByRole('button', { name: 'Invest it now' })), 'Add money: coin-drop confirmation offers "Invest it now"')
  await p.getByRole('button', { name: 'Done' }).click()
  check(await p.getByText(/practice money/i).count() === 0, 'Invest: no "practice money" wording')
  await shot(p, 'p03-invest')
  await axe(p, 'parent Invest')
  const placeOrder = async (amount, first) => {
    await p.goto(`${APP}/parent/invest/funds`)
    await p.locator('ul.rows .row-link').first().click()
    const fund = (await p.locator('h1.flowh').innerText()).trim()
    await p.getByRole('button', { name: 'Buy' }).click()
    await p.locator('.amtcard input').fill(String(amount))
    await p.getByRole('button', { name: 'Review' }).click()
    const confirm = p.getByRole('button', { name: `Confirm $${amount}.00` })
    if (first) {
      check(await confirm.isDisabled(), 'first order: Confirm waits for the general-information tick')
      await p.getByLabel(/general information, not advice/).check()
    } else check(!(await p.getByLabel(/general information, not advice/).isVisible().catch(() => false)), 'second order: the tick is asked only once')
    await confirm.click()
    await p.locator('.done-hero').waitFor()
    return fund
  }
  const fund1 = await placeOrder(50, true)
  check((await p.getByRole('button', { name: 'Back' }).count()) === 0, 'order success screen has no back arrow')
  const doneText = await text(p.locator('.done-hero'))
  check(doneText.includes('$50.00') && doneText.includes(fund1), 'success screen: amount and fund', doneText)
  await shot(p, 'p04-order-done')
  await p.getByRole('button', { name: 'Done' }).click()
  await placeOrder(100, false)
  const twoBanner = t.locator('#waiting-banner')
  await tTab('Garden')
  await t.locator('#sheet-toggle').click() // Stage 11: Your week is in the swipe-up sheet
  const filledNow = (await text(p.locator('h1.flowh'))) === 'Bought!'
  if (filledNow) check(true, 'market open: orders filled straight away (waiting banner not expected)')
  else {
    await synced(twoBanner.filter({ hasText: '2 orders on their way · $150.00' }), 'teen garden: "2 orders on their way · $150.00"')
    check(/(Arrives|market opens) \w{3}( \d{1,2} \w{3})? 10:00\s?am · in /i.test(await text(twoBanner)), 'waiting banner: arrival day and countdown', await text(twoBanner))
  }
  await closeRewards()
  await shot(t, 't06-garden-waiting')

  // ---------------- This week (parent) = Your week (teen)
  await p.goto(`${APP}/parent`)
  await p.locator('#this-week, #setup-checklist').first().waitFor()
  if (await p.locator('#setup-checklist').isVisible()) {
    const ticked = await p.locator('.checklist li.done b').allInnerTexts()
    check(['Add your teen', 'Add a first task', 'Add money', 'Try an investment'].every((x) => ticked.includes(x)), 'checklist: teen, first task, money and first investment ticked', ticked.join(' | '))
    await p.getByRole('button', { name: 'Skip the list and show Home' }).click()
  }
  await p.locator('#this-week').waitFor()
  const pw = await text(p.locator('#this-week'))
  if ((await t.locator('#sheet-toggle').getAttribute('aria-expanded')) !== 'true') await t.locator('#sheet-toggle').click()
  await t.waitForTimeout(400)
  const tw = await text(t.locator('#your-week'))
  const pCred = Number(/\+(\d+) credits earned/.exec(pw)?.[1])
  const tCred = Number(/(\d+) credits earned/.exec(tw)?.[1])
  check(pCred === 18 && tCred === 18, `credits this week match: parent ${pCred}, teen ${tCred} (10 + 3 + 5)`)
  check(/1 task approved/.test(pw) && /1 task approved/.test(tw), 'tasks approved this week match (1)')
  const pWait = /Plus (\$[\d.,]+) waiting for the market \((\d+ orders?)\)/.exec(pw)
  const tWait = /(\$[\d.,]+) waiting for the market \((\d+ orders?)\)/.exec(tw)
  check(filledNow || (pWait?.[1] === tWait?.[1] && pWait?.[2] === tWait?.[2] && pWait?.[1] === '$150.00'), `waiting shown separately and equal: parent ${pWait?.[0]}, teen ${tWait?.[0]}`)
  check(filledNow || /\$0\.00 invested/.test(pw), '"invested" counts filled orders only ($0.00 while waiting)')
  await shot(p, 'p05-home')
  await axe(p, 'parent Home')

  // ---------------- milestone: settings, reach 100 credits, approve
  await p.goto(`${APP}/parent/invest/milestones`)
  await p.getByRole('button', { name: /Set up the milestone plan|Milestone settings/ }).click()
  await p.getByLabel(/Amount per level/).fill('100')
  await p.getByLabel('Family perk for the next level').fill('Movie night')
  await p.locator('#split-add').click()
  await p.getByRole('dialog', { name: 'Add a fund' }).locator('.rows .row-link').first().click()
  const docs = p.locator('.ackbox input')
  if (await docs.count()) await docs.check() // this fund's documents, the first time only
  await p.getByRole('button', { name: 'Save' }).click()
  check(await toast(p, 'Milestone plan saved'), 'milestone plan saved ($100, Movie night)')
  check(/Starting out · 18 of 100 to Level 1/.test(await text(p.locator('.ms-now'))), 'milestone screen: one level line', await text(p.locator('.ms-now')))
  const T2 = `E2E Big garden clean-up ${stamp}`
  check(await addTask(T2, 82, { other: true }), 'task with "Other amount" (82 credits)')
  await t.keyboard.press('Escape')
  await synced(t.locator('#chip-tasks', { hasText: /\d tasks? ready/ }), 'teen "tasks ready" chip updates')
  await tTab('Tasks')
  await t.locator('#todo-list .tcard', { hasText: T2 }).click()
  await t.getByRole('button', { name: 'Send to Sam' }).click()
  await p.goto(`${APP}/parent/tasks?s=approve`)
  await p.locator('.task-card', { hasText: T2 }).getByRole('button', { name: 'Approve +82' }).click()
  check(await toast(p, '+82 credits sent to Mia'), 'approve +82')
  await synced(t.locator('.reward.k-credits', { hasText: '+82 credits' }), 'teen reward: +82 credits')
  await t.locator('.reward').getByRole('button', { name: 'Nice!' }).click()
  check(await seen(t.locator('.reward.k-milestone', { hasText: 'Level 1 reached!' }), 4000), 'then, on its own: "Level 1 reached!"')
  await closeRewards()
  await p.goto(`${APP}/parent`)
  await synced(p.getByRole('link', { name: /Mia reached Level 1/ }), 'parent Home: "Mia reached Level 1" under Needs you')
  await p.getByRole('link', { name: /Mia reached Level 1/ }).click()
  await p.getByRole('heading', { name: 'Mia reached Level 1' }).waitFor()
  check(await seen(p.locator('.facts', { hasText: 'Movie night' })), 'milestone review: perk shown')
  await p.getByRole('button', { name: 'Next' }).click()
  await p.getByRole('button', { name: 'Approve and invest $100.00' }).click()
  await p.getByRole('heading', { name: 'Level 1 reached!' }).waitFor()
  check((await p.getByRole('button', { name: 'Back' }).count()) === 0, 'milestone celebration: no back arrow')
  const pz = await p.evaluate(() => {
    const c = document.querySelector('.done-hero .confetti')
    const l = document.querySelector('.done-hero .lead-big')
    return c && l ? [getComputedStyle(c).display, Number(getComputedStyle(c).zIndex), Number(getComputedStyle(l).zIndex)] : null
  })
  check(!!pz && pz[0] !== 'none' && pz[1] < pz[2], `parent (full motion): confetti shows, behind the words (${pz?.join(' / ')})`)
  await shot(p, 'p06-milestone')
  await rewardShown('.reward.k-milestone:has-text("Level 1 approved!")', 'teen phone celebrates the approved milestone', 10000)
  const mr = await text(t.locator('.reward.k-milestone'))
  check(/Level 1/.test(mr) && /Movie night/.test(mr), 'milestone reward uses real data (level, perk)', mr)
  check(/Level 1/.test(await t.locator('#rd-announce').innerText().catch(() => '')), 'screen readers hear the milestone')
  await shot(t, 't07-milestone')
  await closeRewards()
  await t.getByRole('link', { name: /^Me:/ }).click()
  await t.locator('#tile-level').waitFor()
  check(/\d+ of 100 to Level 2/.test(await text(t.locator('.me-head'))) && /Level 1/.test(await text(t.locator('#tile-level'))), 'Me after the milestone: "N of 100 to Level 2", Level tile "Level 1"', await text(t.locator('.me-head')))
  await t.locator('.rd-flowtop').getByRole('button', { name: 'Back' }).click()
  await tTab('Garden')
  check(await seen(t.locator('.gl-jar', { hasText: 'to Level 2' })), 'garden seed jar after Level 1: "… to Level 2"')

  // ---------------- teen Money
  await tTab('Money')
  await t.locator('#money-total').waitFor()
  check(await t.getByText(/practice money/i).count() === 0, 'teen Money: no "practice money" wording')
  check(await seen(t.getByText('Growth since start')), 'teen Money: "Growth since start"')
  const chips = (await t.getByRole('group', { name: /range/i }).getByRole('button').allInnerTexts().catch(() => [])).map((s) => s.trim())
  // Only ranges with data behind them: none before the first order, never 1D or 5Y without the prices.
  check(chips.length === 0 || (chips[0] === '5D' && chips.at(-1) === 'All' && !chips.includes('1D') && !chips.includes('5Y')), `chart ranges: ${chips.join(' · ') || 'none yet'}`)
  await shot(t, 't08-money')
  await axe(t, 'teen Money')
  await tTab('Tasks')
  await axe(t, 'teen Tasks')

  // ---------------- Activity: 20 rows, account rows only under Account
  await p.goto(`${APP}/parent/activity`)
  await p.locator('#activity-list li').first().waitFor()
  const nAll = await p.locator('#activity-list li').count()
  check(nAll > 0 && nAll <= 20, `Activity shows at most 20 rows (${nAll})`)
  await p.getByRole('button', { name: 'Account', exact: true }).click()
  await p.waitForTimeout(1500)
  const acct = (await p.locator('#activity-list li .clamp2:first-child').allInnerTexts()).map((s) => s.trim())
  await p.getByRole('button', { name: 'All', exact: true }).click()
  await p.waitForTimeout(1500)
  const allNames = (await p.locator('#activity-list li .clamp2:first-child').allInnerTexts()).map((s) => s.trim())
  const allTypes = (await p.locator('#activity-list li .muted.clamp2').allInnerTexts()).map((s) => s.trim())
  check(acct.length > 0 && !allTypes.some((s) => s.startsWith('Account')), `account housekeeping only under Account (${acct.length} there, none under All)`)
  check(allNames.some((s) => s.includes('Big garden clean-up')), 'Activity lists the approval')
  await shot(p, 'p07-activity')
  await axe(p, 'parent Activity')

  check(errors.length === 0, 'no page errors on either phone', errors.slice(0, 3).join(' ; '))
} catch (e) {
  check(false, 'browser flow crashed', e.message.split('\n')[0])
  await shot(p, 'zz-parent-error')
  await shot(t, 'zz-teen-error')
} finally {
  await browser.close()
}

const failed = results.filter((ok) => !ok).length
if (timings.length) console.log(`live sync: max ${(Math.max(...timings) / 1000).toFixed(1)} s over ${timings.length} checks`)
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
