// Stage 3 browser test: two emulated phones — learning, quiz grading, credits, approvals, live sync.
// Correct answers are read from reference/prototype-v6.html (the source of the content), so the
// test can score exactly 7/10 or 10/10. It also inspects the network: no answers before submitting.
//
// Needs a confirmed parent with no authenticator yet (see README.md):
//   APP_URL (default http://localhost:4173), E2E_PASSWORD, E2E_PARENT_C, PW_CHROMIUM (optional), SHOTS (optional)
import { chromium, devices } from '@playwright/test'
import { createHmac } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:4173'
const PW = process.env.E2E_PASSWORD
const EMAIL = process.env.E2E_PARENT_C
const SHOTS = process.env.SHOTS
const SYNC_MS = 5000
if (!PW || !EMAIL) throw new Error('Set E2E_PASSWORD and E2E_PARENT_C')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

// v6 content: each question is [prompt, correct, wrong, wrong]
const html = readFileSync(new URL('../../reference/prototype-v6.html', import.meta.url), 'utf8')
const block = html.slice(html.indexOf('const LC=['), html.indexOf('Object.values(MODS).forEach(m=>{m.v=3'))
const { MODS } = new Function(`${block}; return { LC, MODS }`)()
// Per module: some prompts (e.g. "Superannuation is…") appear in two modules with different answers.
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
const check = (ok, name, info = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${info}` : ''}`)
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 10000 }).catch(() => {}) }
const seen = (locator, timeout = 10000) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
async function synced(locator, name) {
  const t0 = Date.now()
  const ok = await seen(locator, SYNC_MS)
  const ms = Date.now() - t0
  timings.push(ms)
  check(ok, `${name} — live in ${ok ? (ms / 1000).toFixed(1) + ' s' : 'over 5 s'}`)
}

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const p = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage()
const t = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage()
const stamp = Date.now().toString(36).slice(-4)

// Every response the teen phone receives from start_quiz, to prove no answers are sent.
const startBodies = []
t.on('response', async (r) => { if (r.url().includes('/rpc/start_quiz')) startBodies.push(await r.text().catch(() => '')) })

const feedbackSeen = []
/** Answers the open quiz: `right` questions correctly, the rest wrongly. Returns the prompt order. */
async function takeQuiz(mod, right) {
  const key = answerKey(mod)
  const order = []
  for (let k = 0; k < 10; k++) {
    const prompt = (await t.locator('#qh').textContent()).trim()
    order.push(prompt)
    const pick = k < right ? key.get(prompt)?.right : key.get(prompt)?.wrong
    if (!pick) throw new Error(`Unknown question: ${prompt}`)
    await t.getByRole('button', { name: pick, exact: true }).click()
    const fb = (await t.locator('#quiz-feedback').innerText({ timeout: 10000 })).trim()
    if (!feedbackSeen.length) feedbackSeen.push({ right: k < right, fb, tabs: await t.locator('nav.tabs').count() })
    await t.getByRole('button', { name: k === 9 ? 'See my score' : 'Next' }).click()
    if (k < 9) await t.locator('#qh', { hasNotText: prompt }).waitFor()
  }
  await t.getByText(/ \/ 10$/).first().waitFor()
  return order
}

try {
  // ---------------- set up
  await p.goto(`${APP}/parent/login`)
  await p.getByLabel('Email').fill(EMAIL)
  await p.getByLabel('Password').fill(PW)
  await p.getByRole('button', { name: 'Log in' }).click()
  await p.getByRole('heading', { name: 'Set up two-step verification' }).waitFor()
  await p.getByLabel(/6-digit code/).fill(totp((await p.locator('.secret').textContent()).trim()))
  await p.getByRole('button', { name: 'Continue' }).click()
  await p.getByRole('heading', { name: /^Hi Sam/ }).waitFor()
  await p.getByRole('link', { name: 'Add a teen' }).click()
  await p.getByLabel('Nickname').fill('Mia')
  await p.getByRole('button', { name: '14' }).click()
  await p.getByRole('button', { name: 'Koala' }).click()
  await p.getByLabel(/parent or guardian/).check()
  await p.getByRole('button', { name: /Add teen and get invite code/ }).click()
  const code = (await p.locator('.code').textContent()).trim()
  await p.getByRole('link', { name: 'Done' }).click()
  await t.goto(APP)
  await t.getByRole('link', { name: /I'm a teen/ }).click()
  await t.getByLabel('Invite code').fill(code)
  await t.getByRole('button', { name: 'Next' }).click()
  await t.getByLabel('Username').fill(`mia_${stamp}`)
  await t.getByRole('button', { name: 'Next' }).click()
  await t.getByLabel('PIN', { exact: true }).fill('580274')
  await t.getByLabel('Enter your PIN again').fill('580274')
  await t.getByRole('button', { name: 'Join' }).click()
  await t.getByRole('heading', { name: 'Hi Mia' }).waitFor()
  check(true, 'set-up: parent with authenticator, Mia joined')

  // ---------------- topics
  await t.getByRole('link', { name: /^Learn/ }).click()
  await t.getByRole('heading', { name: 'My learning' }).waitFor()
  check(await seen(t.locator('.card', { hasText: 'Money basics' }).getByText('Open', { exact: true })), 'topic 1 (Money basics) is open')
  let lockedOk = true
  for (const [n, title] of ['Investing basics', 'Earning and banking', 'Risk and diversification', 'Markets and behaviour', 'Costs and the long term'].entries()) {
    lockedOk &&= await seen(t.locator('.card', { hasText: title }).getByText(`Unlocks at milestone ${n + 1}`))
  }
  check(lockedOk && (await t.getByText('Locked', { exact: true }).count()) === 5, 'topics 2–6 show "Unlocks at milestone 1…5" and Locked')
  await shot(t, 'learn-01-topics')

  // ---------------- module: key points, then quiz (7/10 = Not yet)
  await t.locator('.mod', { hasText: 'Needs, wants and budgets' }).getByRole('link', { name: 'Start' }).click()
  check(await seen(t.getByText(MODS.m1.pts[0])) && await seen(t.getByText(MODS.m1.pts[3])), 'module shows v6 key points before the quiz')
  await shot(t, 'learn-02-key-points')
  await t.getByRole('button', { name: 'Start quiz' }).click()
  await t.locator('#qh').waitFor()
  check(await seen(t.getByRole('img', { name: /Question 1 of 10/ })), 'quiz shows progress dots ("Question 1 of 10")')
  const optBox = await t.locator('button.opt').first().boundingBox()
  check(optBox && optBox.height >= 44, `answer buttons are at least 44px tall (${Math.round(optBox?.height ?? 0)}px)`)
  await shot(t, 'learn-03-question')
  const order1 = await takeQuiz('m1', 7)
  {
    const f = feedbackSeen[0]
    check(f && f.right && /^✓ Right\s+\S/.test(f.fb), `instant feedback after an answer: "${f?.fb.slice(0, 60)}"`)
    check(f && f.tabs === 0, 'quiz focus mode: no bottom tabs during the quiz')
  }
  check(await seen(t.getByText('7 / 10')) && await seen(t.getByText(/Not yet — try again/)), '7/10 shows "Not yet — try again"')
  check((await t.getByText(/Correct answer:/).count()) === 0, 'a failed attempt does not reveal the correct answers')
  check((await t.locator('.rev .mark.up').count()) === 7, 'result shows which 7 answers were right')
  await shot(t, 'learn-04-not-yet')

  // ---------------- retake reshuffles, 10/10 passes, +3 credits
  await t.getByRole('button', { name: 'Retake quiz' }).click()
  await t.locator('#qh').waitFor()
  const order2 = await takeQuiz('m1', 10)
  check(order1.join('|') !== order2.join('|'), 'a retake shows the questions in a new order')
  check(await seen(t.getByText('10 / 10')) && await seen(t.getByText('✓ Passed')) && await seen(t.getByText('+3 credits added.')),
    'first pass: 10/10, Passed, +3 credits')
  check((await t.getByText(/Correct answer:|Your answer:/).count()) === 10, 'a pass lists every answer')
  await shot(t, 'learn-05-passed')
  await p.getByRole('link', { name: /^Home/ }).click().catch(() => {})
  await synced(p.getByText('1 of 12 modules'), 'parent Home shows the pass')
  check(await seen(p.getByText('Current topic: Money basics')), 'parent Home: current topic Money basics')

  // ---------------- network: no answers before submitting
  const leaked = startBodies.some((b) => /correct/i.test(b))
  const plain = startBodies.length > 0 && startBodies.every((b) => { const j = JSON.parse(b); return j.questions.length === 10 && j.questions.every((q) => q.options.every((o) => Object.keys(o).join() === 'i,text')) })
  check(startBodies.length >= 2 && !leaked && plain, `start_quiz responses (${startBodies.length}) carry questions and options only — no answers`)

  // ---------------- a later pass gives nothing
  await t.getByRole('button', { name: 'Retake for practice (no extra credits)' }).click()
  await t.locator('#qh').waitFor()
  await takeQuiz('m1', 10)
  check(await seen(t.getByText('Retakes are for practice, so no extra credits this time.')), 'second pass: no extra credits')
  await t.goto(`${APP}/teen/credits`)
  check(await seen(t.locator('.big', { hasText: /^3$/ })), 'teen balance is 3 after two passes')

  // ---------------- automatic credits off -> parent approves
  await p.goto(`${APP}/parent/family`)
  const sw = p.getByRole('checkbox', { name: 'Give module credits automatically' })
  await sw.uncheck()
  check(await seen(p.getByText('You will approve each module credit in Approvals.')), 'parent turns automatic module credits off')
  await p.getByRole('link', { name: /^Approvals/ }).click()
  await p.getByText('All caught up.').waitFor()
  await t.getByRole('link', { name: /^Learn/ }).click()
  await t.locator('.mod', { hasText: 'Saving and interest' }).getByRole('link', { name: 'Start' }).click()
  await t.getByRole('button', { name: 'Start quiz' }).click()
  await t.locator('#qh').waitFor()
  await takeQuiz('m2', 9)
  check(await seen(t.getByText('Your 3 credits are waiting for Sam to approve.')), 'with automatic credits off, the pass waits for the parent')
  await synced(p.getByText('Module: Saving and interest'), 'pending module credit appears in parent Approvals')
  await shot(p, 'learn-06-approvals')
  await t.goto(`${APP}/teen/credits`)
  await t.locator('.big', { hasText: /^3$/ }).waitFor()
  await p.locator('.card', { hasText: 'Module: Saving and interest' }).getByRole('button', { name: 'Approve' }).dblclick({ force: true }).catch(() => {})
  await synced(t.locator('.big', { hasText: /^6$/ }), 'approval adds 3 credits on the teen phone (6)')
  await t.waitForTimeout(2000)
  check((await t.locator('.big').textContent()).trim() === '6', 'double-tap on Approve paid once (still 6)')
  check(await seen(t.getByText('Module: Saving and interest')), 'credit history shows the module')
  await p.getByRole('link', { name: /^Home/ }).click()
  check(await seen(p.getByText('2 of 12 modules')), 'parent Home: 2 of 12 modules passed')
  await shot(p, 'learn-07-home')
} catch (e) {
  check(false, 'browser flow crashed', e.message.split('\n')[0])
  await shot(p, 'zz-parent-error')
  await shot(t, 'zz-teen-error')
} finally {
  await browser.close()
}

const failed = results.filter((ok) => !ok).length
if (timings.length) console.log(`\nSync times: max ${(Math.max(...timings) / 1000).toFixed(1)} s, average ${(timings.reduce((a, b) => a + b, 0) / timings.length / 1000).toFixed(1)} s`)
console.log(`${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
