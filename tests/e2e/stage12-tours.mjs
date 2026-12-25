// Stage 12: both guided tours end to end, on a private demo copy (never the shared demo family).
//   DEMO_CODE=<the demo code> [APP=http://localhost:4173] [VIDEO=<folder>] [W=390 H=844] node tests/e2e/stage12-tours.mjs
// Parent: Help → "Take the tour again" → add a teen → invite code → first task → milestone →
// add money → an investment → the steady plan → the teen's garden → "You're set up".
// Stage 13: "Show me" beats on Milestones and the steady plan (nothing saved), the order amount beat.
// Teen: name the garden → seed jar → a plant → rosella → how your money gets invested → first task sent →
// first lesson → finish.
// Also: skip a step, pause with Escape and resume from Help, focus and screen-reader text,
// no credits given by the tour, 320×568 and landscape, axe on a spotlight.
import './lib/guard.mjs'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { demoCopy, signedIn, rpcAs } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
const VIDEO = process.env.VIDEO
const SHOTS = process.env.SHOTS // optional: pictures of the Stage 13 tour steps
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png` }) } }
const W = Number(process.env.W ?? 390), H = Number(process.env.H ?? 844)
let fails = 0
const check = (ok, name, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${info && !ok ? `\n       ${info}` : ''}`) }
const seen = (loc, timeout = 8000) => loc.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
const pause = (page, ms) => page.waitForTimeout(VIDEO ? ms * 3 : ms)

const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const { session: parent, visit } = await demoCopy('parent')
const { session: teen } = await demoCopy('teen', { visit })
const errors = []
const failed = []

async function open(session, label, opts = {}) {
  const ctx = await signedIn(b, session, { viewport: { width: opts.w ?? W, height: opts.h ?? H }, ...(SHOTS ? { deviceScaleFactor: 2 } : {}), hasTouch: true, isMobile: (opts.w ?? W) < 900, reducedMotion: opts.reduced ? 'reduce' : 'no-preference', ...(VIDEO && !opts.noVideo ? { recordVideo: { dir: VIDEO, size: { width: opts.w ?? W, height: opts.h ?? H } } } : {}) })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${label}: ${e.message}`))
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${label}: ${r.status()} ${r.request().method()} ${r.url().replace(/[?#].*$/, '')}`) })
  return { ctx, page }
}
const bubble = (page) => page.locator('.tour-bubble')
const text = async (page) => ((await bubble(page).locator('.tour-text').textContent().catch(() => '')) ?? '').trim()
async function waitText(page, re, timeout = 15000) {
  const end = Date.now() + timeout
  while (Date.now() < end) { const t = await text(page); if (re.test(t)) return t; await page.waitForTimeout(200) }
  return await text(page)
}
const words = (t) => t.replace(/[—–-]/g, ' ').split(/\s+/).filter(Boolean).length
const next = (page) => bubble(page).getByRole('button', { name: /^(Next|Done|Later)$/ }).click()
const closeRewards = async (page) => { for (let i = 0; i < 3; i++) { const r = page.locator('.reward[role=dialog] button'); if (await r.count()) { await r.first().click().catch(() => {}); await page.waitForTimeout(300) } else break } }
const allTexts = []

// ------------------------------------------------------------------ parent tour
{
  const { ctx, page } = await open(parent, 'parent')
  await page.goto(`${APP}/help`)
  await page.locator('#tour-again').click()
  // 1. Add your teen
  let t = await waitText(page, /nickname/)
  allTexts.push(t)
  check(/nickname/.test(t) && /add-teen/.test(page.url()), `step 1 opens Add a teen with a spotlight: "${t}"`)
  check(await seen(page.locator('.tour-hole')) && await page.locator('.tour-hole').count() === 1, 'the rest of the screen is dimmed around the spotlight')
  check(/Step 1 of 7/.test((await bubble(page).locator('.tour-count').textContent()) ?? ''), 'bubble shows "Step 1 of 7"')
  check(/Tour\. Step 1 of 7/.test((await page.locator('.tour [role=status]').textContent()) ?? ''), 'screen readers hear the step')
  const ax = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('#top-banner').analyze()
  check(ax.violations.length === 0, 'axe: no problems with a spotlight showing', ax.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 2).join(', ')}`).join(' | '))
  // The tip points at Nickname and leaves the page title and back link clear.
  const clear = await page.evaluate(() => {
    const b = document.querySelector('.tour-bubble')?.getBoundingClientRect()
    const hit = (el) => { const r = el?.getBoundingClientRect(); return !!r && !!b && r.width > 0 && !(r.right <= b.left || r.left >= b.right || r.bottom <= b.top || r.top >= b.bottom) }
    return { title: hit(document.querySelector('main h1')), back: hit(document.querySelector('main p > a[href="/parent"]')), focus: document.activeElement?.getAttribute('data-tour') }
  })
  check(!clear.title && !clear.back, 'step 1: the tip leaves the page title and back link clear', JSON.stringify(clear))
  check(clear.focus === 'nickname', 'step 1: the spotlight and focus are on Nickname')
  await pause(page, 600)
  await page.getByRole('textbox', { name: 'Nickname' }).fill('E2E Sam')
  await page.getByRole('button', { name: '15', exact: true }).click()
  check(await seen(page.locator('.tour-pill', { hasText: 'Step 1 of 7 · Show tip' }), 3000) && await page.locator('.tour-bubble').count() === 0, 'once the parent starts, the tip shrinks to a small "Show tip" pill')
  // The pill takes taps itself (not the page under it) and stays on one line.
  const pill = await page.evaluate(() => {
    const p = document.querySelector('.tour-pill'), show = p?.querySelector('.b'), x = p?.querySelector('.tour-x')
    const top = (el) => { const r = el.getBoundingClientRect(); return !!el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) }
    const lh = show ? parseFloat(getComputedStyle(show).lineHeight) || 20 : 0
    return { show: !!show && top(show), x: !!x && top(x), oneLine: !!show && show.getBoundingClientRect().height < lh * 1.9 + 16 }
  })
  check(pill.show && pill.x && pill.oneLine, 'the pill\'s "Show tip" and × are on top and tappable; one line', JSON.stringify(pill))
  await page.locator('.tour-pill .b').click()
  check(await seen(page.locator('.tour-bubble'), 3000), '"Show tip" brings the tip back')
  await page.locator('[aria-labelledby="avatar-label"] button').first().click()
  await page.locator('form[data-tour="teen-form"] input[type=checkbox]').check()
  await pause(page, 400)
  await page.getByRole('button', { name: /Add teen and get invite code/ }).click()
  t = await waitText(page, /Send this code/)
  allTexts.push(t)
  check(/Send this code/.test(t) && await seen(page.locator('[data-tour="invite"]')), `after adding: the invite code with "Send this to your teen": "${t}"`)
  check(await page.locator('[data-tour="invite"]').getByRole('button', { name: /Copy code/ }).count() === 1, 'invite card: Copy code (and Share where the phone has it)')
  await pause(page, 900)
  await next(page)
  // 2. First task
  t = await waitText(page, /template/)
  allTexts.push(t)
  check(/tasks\/new/.test(page.url()) && /template/.test(t), `step 2 spotlights the task templates: "${t}"`)
  await pause(page, 600)
  await page.locator('[data-tour="templates"] button').first().click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Add task', exact: true }).click()
  t = await waitText(page, /instantly/)
  allTexts.push(t)
  check(/will see this instantly/.test(t), `after saving: "${t}"`)
  await pause(page, 800)
  await next(page)
  // 3. Milestone: "Show me" first (nothing saved), then the setting.
  t = await waitText(page, /Show me/)
  allTexts.push(t)
  check(/milestones/.test(page.url()) && await seen(page.locator('[data-tour="milestone-show"]')), `step 3 starts with Show me on Milestones: "${t}"`)
  await shot(page, 'tour-milestone-showme')
  await pause(page, 600)
  await page.locator('[data-tour="milestone-show"]').click()
  t = await waitText(page, /credits, you invest/)
  allTexts.push(t)
  check(/milestones/.test(page.url()) && /^Every \d+ credits, you invest \$\d+\.$/.test(t), `step 3 on Milestones: "${t}"`)
  await pause(page, 800)
  await next(page)
  // 4. Add money
  t = await waitText(page, /amount/)
  allTexts.push(t)
  check(await seen(page.locator('dialog[open] [data-tour="keypad"]')) && await seen(page.locator('dialog[open] .tour-ring')), `step 4 opens the keypad with the spotlight inside the sheet: "${t}"`)
  for (const k of ['2', '5', '0']) { await page.locator('[data-tour="keypad"] button', { hasText: new RegExp(`^${k}$`) }).first().click(); await pause(page, 150) }
  await page.locator('dialog[open]').getByRole('button', { name: /^Add \$250/ }).click()
  t = await waitText(page, /Money on its way to the cash account/)
  allTexts.push(t)
  check(/Money on its way to the cash account/.test(t) && await seen(page.locator('.tour-reward.coin')), `after adding: coin into the cash account: "${t}"`)
  await pause(page, 900)
  await next(page)
  // 5. An investment
  t = await waitText(page, /fund/)
  allTexts.push(t)
  check(/invest\/funds/.test(page.url()), `step 5 opens the fund list: "${t}"`)
  await pause(page, 600)
  await page.locator('[data-tour="fund"]').first().click()
  t = await waitText(page, /Tap Buy/)
  allTexts.push(t)
  check(/Tap Buy/.test(t), `fund page: "${t}"`)
  await pause(page, 600)
  await page.locator('[data-tour="buy"]').click()
  t = await waitText(page, /Type an amount/)
  allTexts.push(t)
  check(/order/.test(page.url()) && await seen(page.locator('[data-tour="order-amount"] .seedprev')), `order amount with the seed preview: "${t}"`)
  await shot(page, 'tour-order-amount')
  await pause(page, 600)
  await next(page)
  t = await waitText(page, /confirm/)
  allTexts.push(t)
  check(/Nothing is bought until you confirm/.test(t), `order: "${t}"`)
  await page.locator('[data-tour="order-next"]').click()
  const ack = page.locator('label.ack input[type=checkbox]')
  if (await ack.count()) await ack.check()
  await pause(page, 500)
  await page.locator('[data-tour="order-next"]').click()
  t = await waitText(page, /seedling|Bought/, 20000)
  allTexts.push(t)
  check(/(It buys .+ — .+ sees a seedling now\.|Bought! .+ garden has a new plant\.)/.test(t) && await seen(page.locator('.tour-reward.seed')), `after the order: "${t}"`)
  await closeRewards(page)
  await pause(page, 900)
  await next(page)
  // 6. The steady plan: "Show me" (nothing saved), then where to turn it on.
  const plan0 = JSON.stringify((await rpcAs(parent, 'invest_snapshot')).plans ?? [])
  t = await waitText(page, /steady plan build up/)
  allTexts.push(t)
  check(/invest\/steady/.test(page.url()), `step 6 on the steady plan: "${t}"`)
  await shot(page, 'tour-steady-showme')
  await pause(page, 600)
  await page.locator('[data-tour="steady-show"]').click()
  t = await waitText(page, /Turn it on/, 20000)
  allTexts.push(t)
  check(/Nothing changes until you save/.test(t) && await seen(page.locator('[data-tour="steady-on"]')), `then: "${t}"`)
  check(JSON.stringify((await rpcAs(parent, 'invest_snapshot')).plans ?? []) === plan0, 'Show me saved nothing (plans unchanged)')
  await pause(page, 900)
  await next(page)
  // 7. The teen's garden
  t = await waitText(page, /seed jar/)
  allTexts.push(t)
  check(/teen-view/.test(page.url()) && /seed jar/.test(t), `step 7 opens the teen's garden at the jar: "${t}"`)
  await pause(page, 900)
  await next(page)
  t = await waitText(page, /plant/)
  allTexts.push(t)
  check(/never shrinks/.test(t), `then the plants: "${t}"`)
  await pause(page, 900)
  await next(page)
  const done = page.getByRole('dialog', { name: "You're set up" })
  check(await seen(done), 'finish: "You\'re set up" celebration')
  await pause(page, 1500)
  await done.getByRole('button', { name: 'Go to Home' }).click()
  await page.waitForTimeout(800)
  check(await page.locator('#setup-checklist').count() === 0, 'after the tour the checklist is gone')
  check(await page.locator('.tour-bubble').count() === 0, 'no bubble after the tour')
  // Skip and pause/resume (tour again, quickly)
  await page.goto(`${APP}/help`)
  await page.locator('#tour-again').click()
  await waitText(page, /nickname/)
  await bubble(page).getByRole('button', { name: 'Skip step' }).click()
  t = await waitText(page, /template/)
  check(/template/.test(t), 'Skip step moves on to the next step')
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {})
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  check(await page.locator('.tour-bubble').count() === 0, 'Escape pauses the tour')
  await page.goto(`${APP}/help`)
  check(await seen(page.locator('#resume-tour')), 'Help offers "Resume tour"')
  await page.locator('#resume-tour').click()
  t = await waitText(page, /template/)
  check(/template/.test(t), `Resume picks up where it paused: "${t}"`)
  await bubble(page).getByRole('button', { name: /Pause the tour/ }).click()
  await page.waitForTimeout(400)
  check(await page.locator('.tour-bubble').count() === 0, 'the × pauses the tour too')
  await ctx.close()
}

// ------------------------------------------------------------------ teen tour
{
  const credits0 = await rpcAs(teen, 'garden_state', { p_teen: null, p_at: null }).then((g) => g?.state?.credits ?? g?.credits ?? null).catch(() => null)
  const { ctx, page } = await open(teen, 'teen')
  await page.goto(`${APP}/help`)
  // The garden is held back 4 s on purpose: the tip must wait for the sign, not point at nothing.
  let slowGarden = true, gardenAnsweredAt = 0
  await page.route('**/rest/v1/rpc/garden_home', async (route) => {
    if (!slowGarden) return route.continue()
    const res = await route.fetch()
    await page.waitForTimeout(4000)
    gardenAnsweredAt = Date.now() // before fulfilling: the app can draw the tip before fulfill() resolves here
    await route.fulfill({ response: res }).catch(() => {})
  })
  const tapped = Date.now()
  await page.locator('#tour-again').click()
  // 1. Name the garden
  let t = await waitText(page, /sign/)
  slowGarden = false
  check(gardenAnsweredAt > 0 && Date.now() - tapped >= 4000, 'with the garden held back 4 s, the first tip waits for it', `tip after ${Date.now() - tapped} ms`)
  allTexts.push(t)
  check(/name/.test(t), `teen step 1 spotlights the sign: "${t}"`)
  check(await page.locator('.gate').first().waitFor({ state: 'attached', timeout: 3000 }).then(() => true, () => false), 'the tip shows once the sign is on screen (it never points at nothing)')
  const focused = await page.waitForFunction(() => document.activeElement?.classList.contains('gate'), null, { timeout: 4000 }).then(() => true, () => false)
  check(focused, 'focus moves to the sign (the control the tour waits for)')
  await pause(page, 700)
  await page.locator('.gl-lbl.gate').click()
  const name = page.locator('dialog[open] input').first()
  await name.fill('E2E Tour Garden')
  await pause(page, 400)
  await page.locator('dialog[open]').getByRole('button', { name: /Save/ }).click()
  // 2. Seed jar
  t = await waitText(page, /Every credit is a seed/)
  allTexts.push(t)
  check(/^Every credit is a seed\. Fill the jar to reach Level \d+\.$/.test(t), `teen step 2 (seed jar): "${t}"`)
  check(await seen(page.locator('.gl-lbl.gate', { hasText: 'E2E Tour Garden' })), 'the gate shows the new name')
  await pause(page, 900)
  await next(page)
  // 3. A plant (or the empty bed)
  t = await waitText(page, /plant/)
  allTexts.push(t)
  check(/plant/.test(t), `teen step 3: "${t}"`)
  await pause(page, 600)
  if (/Tap a plant/.test(t)) {
    await page.locator('button.gi[data-k^="pl-"]').first().click()
    await page.waitForTimeout(900)
    await pause(page, 600)
    await page.keyboard.press('Escape')
  } else await next(page)
  // 4. Rosella (if it's there)
  t = await waitText(page, /rosella|Your money is invested/)
  allTexts.push(t)
  if (/rosella/.test(t)) {
    check(true, `teen step 4: "${t}"`)
    await pause(page, 600)
    await page.locator('button.gi[data-k="cr-rosella"]').click()
    await page.waitForTimeout(900)
    await pause(page, 600)
    await page.keyboard.press('Escape')
  } else check(true, 'teen step 4: no rosella in this garden, so the step is left out')
  // 5. How your money gets invested
  t = await waitText(page, /Your money is invested/)
  allTexts.push(t)
  check(page.url().endsWith('/teen/money') && /^Your money is invested at milestones, by the steady plan, and whenever \S+ chooses\.$/.test(t) && await seen(page.locator('[data-tour="money-sources"]')), `teen step 5 shows the money split by source: "${t}"`)
  await shot(page, 'tour-teen-money')
  await pause(page, 900)
  await next(page)
  t = await waitText(page, /Open Tasks/)
  // 6. First task
  allTexts.push(t)
  check(/Open Tasks/.test(t), `teen step 6 points at the Tasks tab: "${t}"`)
  await pause(page, 600)
  await page.locator('nav a[href="/teen/tasks"]').first().click()
  t = await waitText(page, /Mark done|No tasks yet/)
  allTexts.push(t)
  if (/Mark done/.test(t)) {
    await pause(page, 600)
    await page.locator('[data-tour="todo"]').click()
    const d = page.locator('dialog[open]')
    const note = d.locator('textarea')
    if (await note.count()) await note.fill('Done in the tour test')
    await d.getByRole('button', { name: /^Send to/ }).click()
    t = await waitText(page, /Sent!/)
    allTexts.push(t)
    check(/^Sent! .+ will check it — you'll see the seeds land\.$/.test(t), `after Mark done: "${t}"`)
    await pause(page, 900)
    await next(page)
  } else { check(true, `no tasks to do: "${t}"`); await next(page) }
  // 7. First lesson
  t = await waitText(page, /key point/)
  allTexts.push(t)
  check(/learn/.test(page.url()) && await seen(page.locator('[data-tour="lesson-card"]')), `teen step 7 opens the first lesson's key points: "${t}"`)
  await pause(page, 900)
  await next(page)
  t = await waitText(page, /more seeds/)
  allTexts.push(t)
  check(/^Pass this lesson's quiz to earn more seeds\.$/.test(t) && await seen(bubble(page).getByRole('button', { name: 'Start' })), `then: "${t}" with Start`)
  await pause(page, 900)
  await bubble(page).getByRole('button', { name: 'Later' }).click()
  // 8. Finish
  t = await waitText(page, /garden is ready/)
  allTexts.push(t)
  check(/^Your garden is ready\. Come back when .+ approves your task\.$/.test(t) && /\/teen$/.test(page.url()), `finish in the garden: "${t}"`)
  check(await page.locator('.tour .confetti').count() === 1, 'gentle confetti at the end')
  await pause(page, 1500)
  await next(page)
  await page.waitForTimeout(500)
  check(await page.locator('.tour-bubble').count() === 0, 'tour finished')
  const credits1 = await rpcAs(teen, 'garden_state', { p_teen: null, p_at: null }).then((g) => g?.state?.credits ?? g?.credits ?? null).catch(() => null)
  check(credits0 === credits1, `the tour gave no credits (${credits0} → ${credits1})`)
  await ctx.close()
}

// ------------------------------------------------------------------ every sentence is short
check(allTexts.every((t) => words(t) <= 15), `every tour sentence is 15 words or fewer (${allTexts.length} checked)`, allTexts.filter((t) => words(t) > 15).join(' | '))

// ------------------------------------------------------------------ small phone, landscape, reduced motion
for (const [w, h, reduced] of [[320, 568, false], [844, 390, false], [390, 844, true]]) {
  const { ctx, page } = await open(teen, `teen ${w}×${h}`, { w, h, reduced, noVideo: true })
  await page.goto(`${APP}/help`)
  await page.locator('#tour-again').click()
  await waitText(page, /sign/)
  const r = await page.evaluate(() => { const b = document.querySelector('.tour-bubble')?.getBoundingClientRect(); return b ? { l: b.left, r: b.right, t: b.top, bt: b.bottom } : null })
  check(!!r && r.l >= 0 && r.r <= w && r.t >= 0 && r.bt <= h, `${w}×${h}${reduced ? ' reduced motion' : ''}: the bubble fits on screen`)
  if (reduced) check(await page.locator('.tour-hole').evaluate((el) => getComputedStyle(el).animationName === 'none'), 'reduced motion: the spotlight does not pulse')
  await bubble(page).getByRole('button', { name: /Pause the tour/ }).click()
  await ctx.close()
}

check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '))
check(failed.length === 0, 'no failed server requests (no 404s in the console)', [...new Set(failed)].slice(0, 5).join(' | '))
await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
