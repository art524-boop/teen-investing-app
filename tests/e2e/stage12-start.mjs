// Stage 12 Part A: the start screen's four interactive story cards (Earn, Learn, Invest, Grow),
// signed out. Every interaction, swipe, keyboard, screen reader announcements, funnel counts,
// axe, reduced motion, and no sideways scrolling at 320×568, 844×390 and 1024×1366.
//
// Run: npm run build && npm run preview, then
//   node tests/e2e/stage12-start.mjs            (APP=http://localhost:4180 for another port)
// Needs no account and writes nothing: funnel calls are answered by the test, not the database.
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const APP = process.env.APP ?? 'http://localhost:4173'
let fails = 0
const check = (c, m, extra = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} | ${m}${extra && !c ? `\n       ${extra}` : ''}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium' })
const errors = []

/** A signed-out phone. Funnel calls are caught here and listed in `events`. */
async function open(w, h, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 900, isMobile: w < 900, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  const events = []
  // Test browsers don't count in the funnel; this test turns counting on to check the calls (answered here).
  await ctx.addInitScript(() => { try { localStorage.setItem('track-in-tests', '1') } catch { /* */ } })
  await page.route('**/rest/v1/rpc/track_onboarding', async (r) => { try { events.push(r.request().postDataJSON()) } catch { /* */ } await r.fulfill({ status: 204, body: '' }) })
  page.on('pageerror', (e) => errors.push(`${w}×${h}: ${e.message}`))
  await page.goto(`${APP}/`)
  await page.locator('[data-card="earn"]').waitFor({ timeout: 20000 })
  return { ctx, page, events }
}
const card = (page, n, name) => page.getByRole('group', { name: `Card ${n} of 4: ${name}` })
/** Wait until card n is the one in view (the others are inert). */
const current = (page, key, timeout = 4000) => page.waitForFunction((k) => {
  const el = document.querySelector(`[data-card="${k}"]`)
  const t = document.querySelector('.st-track')
  if (!el || !t || el.inert) return false
  const r = el.getBoundingClientRect(), tr = t.getBoundingClientRect()
  return Math.abs(r.x - tr.x) < 2
}, key, { timeout }).then(() => true, () => false)
const live = (page) => page.locator('.st-deck [aria-live="polite"]').textContent().then((t) => (t ?? '').trim())

// ------------------------------------------------------------------ 1. all four cards at 390×844
{
  const t0 = Date.now()
  const { ctx, page, events } = await open(390, 844)
  check(new URL(page.url()).pathname === '/', 'signed out: the start screen stays on /')
  check(await page.getByRole('heading', { level: 1 }).isVisible(), `one h1: "${(await page.getByRole('heading', { level: 1 }).textContent())?.trim()}"`)
  check(await page.getByText('Practice money', { exact: false }).first().isVisible(), 'says "Practice money"')
  const deck = page.locator('section.st-deck')
  check(await deck.getAttribute('aria-roledescription') === 'carousel', 'the cards are a labelled carousel')
  for (const [n, name] of [[1, 'Earn'], [2, 'Learn'], [3, 'Invest'], [4, 'Grow']]) {
    const g = card(page, n, name)
    check(await g.count() === 1 && await g.getAttribute('aria-roledescription') === 'card', `card ${n}: role=group, roledescription "card", label "Card ${n} of 4: ${name}"`)
  }
  check(await current(page, 'earn'), 'card 1 (Earn) is in view first; the others are inert')

  // Earn: tap the tick → coins fly → jar shows 10 seeds and a "+10" pop.
  const tick = page.getByRole('button', { name: /Mow the lawn/ })
  check(await tick.isVisible() && await tick.getAttribute('aria-pressed') === 'false', 'Earn: "Mow the lawn +10" task with a tick button')
  const box = await tick.boundingBox()
  check(box && box.width >= 44 && box.height >= 44, `tick is a 44 px tap target (${box && Math.round(box.width)}×${box && Math.round(box.height)})`)
  await tick.click()
  const flew = await page.locator('.st-fly').count()
  check(flew >= 3, `coins fly to the jar (${flew} coins in the air)`)
  check(await page.locator('[data-card="earn"] .st-pop').filter({ hasText: '+10' }).waitFor({ timeout: 3000 }).then(() => true, () => false), '"+10" pops on the jar')
  check(await page.locator('[data-card="earn"] .st-count').textContent() === '10 seeds', 'jar fills: "10 seeds"')
  check(await tick.getAttribute('aria-pressed') === 'true', 'tick is pressed')
  check(/plus 10 credits/i.test(await live(page)), `announced: "${await live(page)}"`)
  check(await page.locator('.st-next.go').count() === 1, 'Next is emphasised once the card is done')

  // Learn: wrong answer → gentle "Not quite"; right answer → "+3 seeds".
  await page.getByRole('button', { name: 'Next' }).click()
  check(await current(page, 'learn'), 'Next → card 2 (Learn) in view')
  const L = card(page, 2, 'Learn')
  check(await L.getByText('What is an ETF?').isVisible(), 'Learn: one question, "What is an ETF?"')
  check(await L.locator('.st-opt').count() === 3, '3 answers')
  await L.getByRole('button', { name: /savings account/ }).click()
  check(await L.getByText(/Not quite —/).isVisible() && await L.getByText(/never costs anything/).isVisible(), 'wrong answer: "Not quite — …" with the explanation, and "Not yet" never costs anything')
  check(await L.locator('.st-count').textContent() === '10 seeds', 'a wrong answer costs nothing (still 10 seeds)')
  check(/Not quite/.test(await live(page)), 'the explanation is announced')
  await L.getByRole('button', { name: /basket of many companies/ }).click()
  check(await L.getByText('+3 seeds').isVisible(), 'right answer: "+3 seeds"')
  check(await L.locator('.st-count').textContent() === '13 seeds', 'jar: 13 seeds')
  check(/Correct/.test(await live(page)), `announced: "${await live(page)}"`)

  // Invest: tap the full jar → "$100 practice investment" and a seed is planted.
  await page.getByRole('button', { name: 'Next' }).click()
  check(await current(page, 'invest'), 'Next → card 3 (Invest) in view')
  const I = card(page, 3, 'Invest')
  check(await I.locator('.st-count').textContent() === '100 seeds · full!', 'the jar is full: 100 seeds')
  check(await I.locator('.st-seedling').count() === 0, 'the soil bed is empty before')
  await I.getByRole('button', { name: /Full seed jar/ }).click()
  check(await I.locator('.st-fly-seed').count() === 1, 'a seed flies to the bed')
  check(await I.getByText('Your parent turns 100 credits into a $100 practice investment').waitFor({ timeout: 3000 }).then(() => true, () => false), '"Your parent turns 100 credits into a $100 practice investment"')
  check(await I.locator('.st-seedling').count() === 1, 'a seedling is planted in the soil bed')
  check(/practice investment/.test(await live(page)), 'announced')

  // Grow: the month slider grows the plants in steps; they never shrink going forward.
  await page.getByRole('button', { name: 'Next' }).click()
  check(await current(page, 'grow'), 'Next → card 4 (Grow) in view')
  const G = card(page, 4, 'Grow')
  const slider = G.getByRole('slider', { name: /Months: 0–24/ })
  check(await slider.count() === 1 && await slider.getAttribute('min') === '0' && await slider.getAttribute('max') === '24', 'labelled slider "Months: 0–24"')
  check(await G.getByText('Plants grow with deposits and time — never shrink.').isVisible(), '"Plants grow with deposits and time — never shrink."')
  const stages = () => G.locator('.st-legend li span').allTextContents()
  const plants = () => G.locator('.st-pl').count()
  const html = () => G.locator('.st-scene-g svg.st-sky').last().innerHTML()
  const s0 = await stages(), p0 = await plants(), h0 = await html()
  let order = ['Seedling', 'Sprout', 'Young', 'Mature']
  let never = true, prev = s0
  for (const m of [3, 6, 9, 12, 18, 24]) {
    await slider.fill(String(m))
    const s = await stages()
    s.forEach((v, i) => { const a = order.indexOf(prev[i]), c = order.indexOf(v); if (a >= 0 && c < a) never = false })
    prev = s
  }
  const s24 = await stages(), p24 = await plants(), h24 = await html()
  check(s0[0] === 'Seedling' && p0 === 1, `month 0: one seedling (${s0.join(', ')})`)
  check(s24.every((v) => v === 'Mature') && p24 === 3, `month 24: three mature plants (${s24.join(', ')})`)
  check(h0 !== h24, 'the garden picture changed')
  check(never, 'plants never shrink while sliding forward')
  check(/Month 24/.test(await slider.getAttribute('aria-valuetext') ?? ''), `slider value text: "${await slider.getAttribute('aria-valuetext')}"`)
  await slider.fill('6')
  check((await stages())[0] === 'Sprout', 'sliding back shows the earlier month')
  check(/Two years/.test(await live(page)), 'Grow done is announced')
  const seconds = (Date.now() - t0) / 1000
  check(seconds < 30, `all four cards played in ${seconds.toFixed(1)} s (under 30 s)`)

  // Funnel counts: start_viewed once, start_card once per card, start_cards_done once. No ids.
  await page.waitForTimeout(200)
  const names = events.map((e) => e.p_event + (e.p_step ? `:${e.p_step}` : ''))
  check(names.filter((n) => n === 'start_viewed').length === 1, 'track: start_viewed once')
  check(['earn', 'learn', 'invest', 'grow'].every((k) => names.filter((n) => n === `start_card:${k}`).length === 1), 'track: start_card once for each card')
  check(names.filter((n) => n === 'start_cards_done').length === 1, 'track: start_cards_done once (after Grow)')
  check(events.every((e) => e.p_role === 'visitor' && Object.keys(e).sort().join() === 'p_event,p_role,p_step'), 'track: counts only (event, role, step)', JSON.stringify(events))

  // The three buttons and the small links (no trust strip).
  const parent = page.getByRole('link', { name: "I'm a parent" })
  const teen = page.getByRole('link', { name: "I'm a teen" })
  const demo = page.getByRole('link', { name: /Try the demo/ })
  check(await parent.getAttribute('href') === '/parent/login', '"I\'m a parent" → /parent/login')
  check(await teen.getAttribute('href') === '/teen/join', '"I\'m a teen" → /teen/join on a new phone')
  check(await demo.getAttribute('href') === '/demo' && /private copy/i.test(await demo.textContent() ?? ''), '"Try the demo family" → /demo, "your own private copy"')
  const main = (await page.locator('main').textContent()) ?? ''
  check(!/No ads|data stays in Australia/i.test(main) && await page.locator('.st-trust').count() === 0, 'no "No ads · Your data stays in Australia" strip on the start screen')
  check(await page.locator('.st-links a[href="/privacy"]').count() === 1 && await page.locator('a[href="/privacy/teen"]').count() === 1 && await page.locator('a[href="/notice"]').count() === 1, 'small links: Privacy policy, Teen privacy guide, Practice money notice')
  const small = await page.evaluate(() => [...document.querySelectorAll('main button, main a:not(.st-links a), main input')]
    .filter((e) => !e.closest('[inert]')).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 24), h: r.height, w: r.width } })
    .filter((r) => r.w > 0 && (r.h < 44 || r.w < 44)).map((r) => `${r.t} ${Math.round(r.w)}×${Math.round(r.h)}`))
  check(small.length === 0, '44 px tap targets on every button, link and slider', small.join('; '))
  const ax = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
  check(ax.violations.length === 0, 'axe: no violations (after all four cards)', ax.violations.map((v) => `${v.id}: ${v.nodes.length}`).join(', '))

  // Back, dots, and a swipe (the track scrolls sideways under a finger).
  await page.getByRole('button', { name: 'Back to the previous card' }).click()
  check(await current(page, 'invest'), 'Back → card 3')
  await page.getByRole('button', { name: 'Card 1: Earn' }).click()
  check(await current(page, 'earn') && await page.getByRole('button', { name: 'Card 1: Earn' }).getAttribute('aria-current') === 'true', 'dot 1 → card 1, marked current')
  await page.locator('.st-track').evaluate((t) => t.scrollTo({ left: t.clientWidth, behavior: 'smooth' }))
  check(await current(page, 'learn'), 'swiping the track moves to the next card')
  // A real finger swipe (touch events) as well.
  const cdp = await ctx.newCDPSession(page)
  const tb = await page.locator('.st-track').boundingBox()
  const y = Math.round(tb.y + 120), x0 = Math.round(tb.x + tb.width * 0.8)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] })
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - i * 25, y }] }); await page.waitForTimeout(16) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  check(await current(page, 'invest', 5000), 'a finger swipe moves to card 3')
  await ctx.close()
}

// ------------------------------------------------------------------ 2. keyboard + axe before playing
{
  const { ctx, page } = await open(390, 844)
  const ax = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
  check(ax.violations.length === 0, 'axe: no violations (fresh start screen)', ax.violations.map((v) => `${v.id}: ${v.nodes.length}`).join(', '))
  let reached = false
  for (let i = 0; i < 25 && !reached; i++) {
    await page.keyboard.press('Tab')
    reached = await page.evaluate(() => document.activeElement?.classList.contains('st-next') ?? false)
  }
  check(reached, 'Tab reaches Next')
  const ring = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)
  check(ring !== 'none', `Next shows a visible focus ring (${ring})`)
  await page.keyboard.press('Enter')
  check(await current(page, 'learn'), 'Enter on Next → card 2')
  await page.keyboard.press('Enter')
  check(await current(page, 'invest'), 'Enter again → card 3')
  check(/Card 3 of 4: Invest/.test(await live(page)), `card change announced: "${await live(page)}"`)
  // Keyboard play: the jar on card 3 with Enter, the slider on card 4 with End.
  await page.locator('[data-card="invest"] .st-jar-big').focus()
  await page.keyboard.press('Enter')
  check(await card(page, 3, 'Invest').getByText('Your parent turns 100 credits into a $100 practice investment').waitFor({ timeout: 3000 }).then(() => true, () => false), 'Enter on the jar invests')
  await page.locator('.st-next').focus(); await page.keyboard.press('Enter')
  check(await current(page, 'grow'), 'Enter → card 4')
  await page.getByRole('slider').focus(); await page.keyboard.press('End')
  check(await page.getByRole('slider').inputValue() === '24' && /Two years/.test(await live(page)), 'End on the slider → month 24, done')
  check((await page.locator('.st-next').textContent())?.trim() === 'Done', 'last card: Next becomes "Done"')
  await page.locator('.st-next').focus(); await page.keyboard.press('Enter')
  check(await page.evaluate(() => document.activeElement?.textContent?.trim()) === "I'm a parent", 'Done moves focus to the first start button')
  await ctx.close()
}

// ------------------------------------------------------------------ 3. reduced motion: no flying, just state changes
{
  const { ctx, page } = await open(390, 844, { reduced: true })
  await page.getByRole('button', { name: /Mow the lawn/ }).click()
  check(await page.locator('.st-fly').count() === 0, 'reduced motion: no flying coins')
  check(await page.locator('[data-card="earn"] .st-count').textContent() === '10 seeds', 'reduced motion: the jar shows 10 seeds straight away')
  const anim = await page.evaluate(() => [...document.querySelectorAll('.st-deck *')].filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' && parseFloat(s.animationDuration) > 0 && s.animationIterationCount === 'infinite' }).length)
  check(anim === 0, `reduced motion: nothing loops (${anim})`)
  await page.getByRole('button', { name: 'Next' }).click()
  check(await current(page, 'learn'), 'reduced motion: Next jumps to card 2')
  await page.getByRole('button', { name: /basket of many companies/ }).click()
  check(await page.getByText('+3 seeds').isVisible(), 'reduced motion: "+3 seeds"')
  await page.getByRole('button', { name: 'Next' }).click(); await current(page, 'invest')
  await page.getByRole('button', { name: /Full seed jar/ }).click()
  check(await page.locator('.st-fly-seed').count() === 0 && await page.locator('.st-seedling').count() === 1, 'reduced motion: the seed is planted with no flight')
  await page.getByRole('button', { name: 'Next' }).click(); await current(page, 'grow')
  await page.getByRole('slider').fill('24')
  check(await page.locator('.st-pl').count() === 3, 'reduced motion: slider grows the garden')
  const ax = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
  check(ax.violations.length === 0, 'axe: no violations (reduced motion)', ax.violations.map((v) => `${v.id}: ${v.nodes.length}`).join(', '))
  await ctx.close()
}

// ------------------------------------------------------------------ 4. sizes: no sideways scrolling, buttons reachable
for (const [w, h] of [[320, 568], [390, 844], [430, 932], [844, 390], [768, 1024], [1024, 1366]]) {
  const { ctx, page } = await open(w, h)
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  check(over <= 0, `${w}×${h}: no horizontal page scroll (${over} px over)`)
  const vis = []
  for (const name of ["I'm a parent", "I'm a teen", /Try the demo/]) {
    const l = page.getByRole('link', { name })
    await l.scrollIntoViewIfNeeded()
    const r = await l.boundingBox()
    vis.push(!!r && r.x >= 0 && r.x + r.width <= w + 0.5 && r.y >= 0 && r.y + r.height <= h + 0.5 && r.height >= 44 && await l.isVisible())
  }
  check(vis.every(Boolean), `${w}×${h}: all 3 buttons visible after scrolling, 44 px tall`, vis.join())
  const cardW = await page.locator('[data-card="earn"] .st-card').evaluate((e) => e.getBoundingClientRect().width)
  const centred = await page.locator('[data-card="earn"] .st-card').evaluate((e) => { const r = e.getBoundingClientRect(); return Math.abs(r.x + r.width / 2 - innerWidth / 2) < 2 })
  if (w >= 700 && h >= 700) check(cardW <= 540 && centred, `${w}×${h}: cards centred, ${Math.round(cardW)} px wide (≤ 540)`)
  if (w > h) {
    const row = await page.locator('[data-card="earn"] .st-card').evaluate((e) => getComputedStyle(e).flexDirection)
    check(row === 'row', `${w}×${h}: landscape cards put the picture beside the words`)
  }
  // The scene and words of the card in view fit on screen sideways.
  const clip = await page.evaluate(() => [...document.querySelectorAll('[data-card="earn"] .st-body *')].filter((e) => { const r = e.getBoundingClientRect(); const c = e.closest('.st-card').getBoundingClientRect(); return r.width > 0 && (r.right > c.right + 1 || r.left < c.left - 1) }).length)
  check(clip === 0, `${w}×${h}: card text stays inside the card`)
  // Play the Earn card here too.
  await page.getByRole('button', { name: /Mow the lawn/ }).click()
  check(await page.locator('[data-card="earn"] .st-count').filter({ hasText: '10 seeds' }).waitFor({ timeout: 3000 }).then(() => true, () => false), `${w}×${h}: Earn works`)
  await ctx.close()
}

// ------------------------------------------------------------------ 5. works offline (no sign-in, nothing saved)
{
  const { ctx, page } = await open(390, 844)
  await ctx.setOffline(true)
  await page.getByRole('button', { name: /Mow the lawn/ }).click()
  await page.getByRole('button', { name: 'Next' }).click(); await current(page, 'learn')
  await page.getByRole('button', { name: /basket of many companies/ }).click()
  check(await page.getByText('+3 seeds').isVisible(), 'offline: the cards still work')
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => /start|card|seed|onboard/i.test(k)))
  check(stored.length === 0, 'nothing about the cards is saved on the phone', stored.join())
  await ctx.close()
}

check(errors.length === 0, 'no page errors', errors.join('\n       '))
await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
