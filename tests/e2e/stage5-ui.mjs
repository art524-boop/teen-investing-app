// Stage 5 browser test: two phones — empty garden, first milestone → the right plant appears live,
// time slider, weather card, topic feature (bird bath) after passing a topic, Journey (credits,
// milestone timeline, topics, badges), parent Home (value chart 1M/6M/1Y/All, holdings, snapshot
// with garden, activity), teen dollars (Stage 7), screen-reader text, reduced motion, load times.
//
// The milestone order is filled from the database mid-test (the test prints READY_FOR_FILL and
// waits): outside market hours that's the only way to fill it, and backdating the fill to
// 15 Sep 2026 gives the time slider past months to show. Run the SQL it prints.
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
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 10000, fullPage: true }).catch(() => {}) }
const seen = (locator, timeout = 10000) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
async function synced(locator, name, ms = SYNC_MS) {
  const t0 = Date.now()
  const ok = await seen(locator, ms)
  timings.push(Date.now() - t0)
  check(ok, `${name} — live in ${ok ? ((Date.now() - t0) / 1000).toFixed(1) + ' s' : `over ${ms / 1000} s`}`)
}

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const p = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage()
const t = await (await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' })).newPage()
const stamp = Date.now().toString(36).slice(-4)
const gardenLabel = () => t.locator('.garden svg[role=img]').first().getAttribute('aria-label')
const teenMain = () => t.locator('main').innerText()

async function takeQuiz(mod) {
  const key = answerKey(mod)
  for (let k = 0; k < 10; k++) {
    const prompt = (await t.locator('#qh').textContent()).trim()
    await t.getByRole('button', { name: key.get(prompt).right, exact: true }).click()
    await t.getByRole('button', { name: k === 9 ? 'See my score' : 'Next' }).click()
    if (k < 9) await t.locator('#qh', { hasNotText: prompt }).waitFor()
  }
  await t.getByText('10 / 10').waitFor()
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

  // ---------------- empty garden
  check(await seen(t.getByText('Your first plant arrives with your first milestone')), 'empty garden: "Your first plant arrives with your first milestone"')
  check(/nothing planted yet/.test(await gardenLabel()), `screen-reader text for the empty garden ("${await gardenLabel()}")`)
  check(await seen(t.locator('#garden-value').getByText('$0.00')), 'teen garden shows the value in dollars ($0.00 so far)')
  const anim = await t.evaluate(() => { const g = document.createElement('div'); g.className = 'grew'; document.body.appendChild(g); const a = getComputedStyle(g).animationName; g.remove(); return a })
  check(anim === 'none', `reduced motion: the "grew" animation is off (${anim})`)
  await shot(t, 's5-teen-01-empty')

  // ---------------- 100 credits → milestone → approve (market closed: it waits)
  await p.goto(`${APP}/parent/family`)
  await p.getByRole('button', { name: 'Add a task' }).click()
  await p.getByLabel('Task', { exact: true }).fill(`Big project ${stamp}`)
  await p.getByLabel('Credits', { exact: true }).fill('100')
  await p.getByRole('button', { name: 'Add task' }).click()
  await t.getByRole('link', { name: /^Tasks/ }).click()
  const card = t.locator('.card', { hasText: `Big project ${stamp}` })
  await card.getByRole('button', { name: 'Mark as done' }).click()
  if (await seen(card.getByRole('button', { name: /^Send/ }), 1500)) await card.getByRole('button', { name: /^Send/ }).click()
  await p.getByRole('link', { name: /Approvals/ }).click()
  await p.locator('.card', { hasText: `Big project ${stamp}` }).getByRole('button', { name: 'Approve' }).click()
  await p.getByRole('link', { name: /^Invest/ }).first().click()
  await p.getByRole('heading', { name: 'Invest', exact: true }).waitFor()
  await p.getByRole('button', { name: 'Add practice money' }).click()
  await p.getByLabel('Amount to add ($)').fill('500')
  await p.getByRole('button', { name: 'Add $500.00' }).click()
  await p.getByText(/Added \$500\.00/).waitFor()
  await p.getByRole('group', { name: 'Invest sections' }).getByRole('button', { name: /^Plans/ }).click()
  await p.getByRole('group', { name: 'Plans' }).getByRole('button', { name: /^Milestones/ }).click()
  const tick = async (scope) => { const c = scope.getByLabel('I understand this is general information, not advice.'); if (await c.count()) await c.first().check() }
  await p.getByRole('button', { name: 'Set up milestone plan' }).click()
  await p.getByLabel('ETF to add').selectOption('EX07')
  await p.getByRole('button', { name: 'Add ETF' }).click()
  await p.getByLabel('I understand this is general information, not advice.').first().check()
  await p.getByRole('button', { name: 'Save milestone plan' }).click()
  await p.getByText('Milestone plan saved.').waitFor()
  await t.getByRole('link', { name: /^Journey/ }).click()
  await t.getByRole('heading', { name: 'My journey' }).waitFor()
  await tick(p.locator('#approve-card'))
  await p.getByRole('button', { name: 'Approve $100' }).click()
  await p.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click()
  await p.getByText('Level 1 approved.').waitFor()
  await synced(t.getByText('Invested when the market opens'), 'teen Journey: Level 1 reached → approved → "Invested when the market opens"')
  check(await seen(t.locator('.bdg:not(.off)', { hasText: 'First task' })) && await seen(t.locator('.bdg:not(.off)', { hasText: 'First milestone' })), 'Journey badges: First task, First milestone')
  check(await seen(t.getByText('100 credits', { exact: true })), 'Journey: 100 credits added over time')
  check(await seen(t.getByText(/Level 1 — \$100\.00 to invest/)), 'teen Journey shows the milestone amount in dollars')
  await shot(t, 's5-teen-02-journey')

  // ---------------- the order fills (backdated to 15 Sep 2026) → the gum tree appears live
  await t.getByRole('link', { name: /^Garden/ }).click()
  await t.getByText('Your first plant arrives with your first milestone').waitFor()
  await p.getByRole('link', { name: /^Home/ }).click()
  console.log(`READY_FOR_FILL mia_${stamp}`)
  const t0 = Date.now()
  const grew = await seen(t.locator('.garden svg[aria-label*="gum tree"]'), Number(process.env.FILL_WAIT_MS ?? 240000))
  console.log(`FILL_SEEN_AT ${new Date().toISOString()}`)
  check(grew, `after the first milestone fills, a gum tree (global shares) appears on the teen phone (${((Date.now() - t0) / 1000).toFixed(1)} s after the prompt)`)
  check(await seen(t.getByText('Gum tree, growth step', { exact: false })), '"What\'s growing" lists the gum tree')
  const lbl = await gardenLabel()
  check(/1 gum tree \(global shares\), (just planted|young)/.test(lbl), `screen-reader description: "${lbl}"`)
  check(!(await t.getByText('Your first plant arrives').count()), 'empty-garden message is gone')
  check(await seen(t.getByText("This month's garden weather")) && await seen(t.locator('.wx', { hasText: 'Global shares:' })), 'weather card with a calm note for global shares')
  check(!/crash|loss|plunge/i.test(await teenMain()), 'no alarming words on the garden')
  check(await seen(t.locator('#garden-value .chip.prac', { hasText: 'Practice money' })), 'garden value says "Practice money"')
  await shot(t, 's5-teen-03-garden')

  // ---------------- time slider
  const slider = t.getByLabel(/Garden over time/)
  check(await seen(slider), 'time slider shown (Sep → now)')
  await slider.fill('0')
  check(await seen(t.getByText(/Looking back: Sep 2026/)), 'slider back to Sep 2026: "Looking back"')
  check(await seen(t.getByText(/Sep 2026 → now: 0 more deposits, \d+ more growth step/)), 'then-vs-now comparison text (v6)')
  check(/in Sep 2026: 1 gum tree/.test(await gardenLabel()), 'September garden still has the gum tree (it was planted on 15 Sep)')
  await shot(t, 's5-teen-04-slider')
  await t.getByRole('button', { name: 'Back to now' }).click()

  // ---------------- parent Home
  await p.reload()
  await p.getByRole('heading', { name: "Mia's portfolio" }).waitFor()
  const homeT0 = Date.now()
  await p.locator('#value svg[role=img]').waitFor({ timeout: 10000 })
  const homeMs = Date.now() - homeT0
  check(await seen(p.locator('#value .chip.prac', { hasText: 'Practice money' })), 'Home value card says "Practice money"')
  await p.locator('section .etfrow').first().waitFor({ timeout: 10000 }).catch(() => {})
  await p.locator('#value .big', { hasText: '$' }).waitFor()
  const total = Number((await p.locator('#value .big').textContent()).replace(/[^0-9.]/g, ''))
  const rows = p.locator('section .etfrow')
  check(await rows.count() === 1 && await seen(rows.first().getByText(/EX07/)), 'Home holdings: EX07')
  const rowVal = Number((await rows.first().locator('.px').evaluate((e) => e.firstChild.textContent)).replace(/[^0-9.]/g, ''))
  check(Math.abs(rowVal - total) < 0.005, `Home: total value = holdings ($${total.toFixed(2)})`)
  check(await seen(p.getByText(/on \$100\.00 put in/)), 'Home: change on $100.00 put in')
  for (const r of ['1 month', '6 months', '1 year', 'All']) await p.getByRole('group', { name: 'Chart range' }).getByRole('button', { name: r, exact: true }).click()
  check(await seen(p.locator('#value svg[role=img][aria-label*="Practice value from"]')), 'value chart with 1 month / 6 months / 1 year / All')
  check(await seen(p.getByRole('link', { name: 'See all activity' })), 'Home: "See all activity"')
  check(await seen(p.locator('section .garden.small svg[aria-label*="gum tree"]')), 'Home snapshot: small garden preview with the gum tree')
  check(await seen(p.getByText('General information only, not advice.')), 'Home holdings: general-information note')
  await shot(p, 's5-parent-01-home')

  // ---------------- pass topic 1 → bird bath appears (garden, journey, parent Home) live
  await p.getByRole('link', { name: 'See all activity' }).click()
  check(await seen(p.getByRole('button', { name: /Buy · Milestone, Level 1/ })), 'Activity: the milestone purchase (Filled)')
  await t.getByRole('link', { name: /^Learn/ }).click()
  for (const [mod, title] of [['m1', 'Needs, wants and budgets'], ['m2', MODS.m2.t]]) {
    await t.locator('.mod', { hasText: title }).getByRole('link', { name: /Start|Retake/ }).click()
    await t.getByRole('button', { name: 'Start quiz' }).click()
    await t.locator('#qh').waitFor()
    await takeQuiz(mod)
    if (mod === 'm1') await synced(p.getByRole('button', { name: /Module passed · Needs, wants and budgets/ }), 'parent Activity: module pass appears live')
    await t.getByRole('link', { name: /^Learn/ }).click()
  }
  await t.getByRole('link', { name: /^Garden/ }).click()
  await synced(t.locator('.garden svg[aria-label*="a bird bath"]'), 'topic 1 finished: bird bath in the garden')
  await t.getByRole('link', { name: /^Journey/ }).click()
  check(await seen(t.locator('.act', { hasText: 'Money basics' }).getByText(/✓ Done/)), 'Journey: topic "Money basics" done')
  check(await seen(t.locator('.bdg:not(.off)', { hasText: 'First module passed' })) && await seen(t.locator('.bdg:not(.off)', { hasText: 'First topic certificate' })), 'Journey badges: first module, first topic certificate')
  check(await seen(t.getByText(/\+3/)), 'Journey recent changes include the module credits')

  // ---------------- load time (data for the garden after switching tabs)
  const g0 = Date.now()
  await t.getByRole('link', { name: /^Garden/ }).click()
  await t.locator('.garden svg[role=img]').waitFor()
  const gardenMs = Date.now() - g0
  check(gardenMs < 1000, `Garden shows in ${gardenMs} ms (under 1 s)`)
  check(homeMs < 1000, `Home value chart shows in ${homeMs} ms after the page (under 1 s)`)

  // ---------------- teens always see dollars (Stage 7): garden value = parent Home
  await t.getByRole('link', { name: /^Garden/ }).click()
  check(await seen(t.locator('#garden-value').getByText(`$${total.toFixed(2)}`)), `teen garden value = parent Home ($${total.toFixed(2)})`)
  await shot(t, 's5-teen-05-final')
} catch (e) {
  check(false, 'test run', e.message.split('\n')[0])
  await shot(p, 's5-fail-parent')
  await shot(t, 's5-fail-teen')
} finally {
  await browser.close()
  const pass = results.filter(Boolean).length
  console.log(`\n${pass} passed, ${results.length - pass} failed. Sync times: ${timings.map((x) => (x / 1000).toFixed(1)).join(', ')} s`)
  process.exitCode = results.every(Boolean) ? 0 : 1
}
