// Start screen (Stage 12 Part A, rebuilt in Stage 13 Part D): a "For parents" / "For teens" switch,
// four interactive cards for each side, and the sticky parent / teen / demo buttons. Signed out.
// Every interaction, swipe, keyboard, screen reader announcements, funnel counts, axe, reduced
// motion, the remembered switch, lazy decks, and no sideways scrolling from 320×568 to 1280×800.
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
const AXE = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']
const GENERAL_INFO = 'General information, not advice. Prices are made up for practice.'

/** A signed-out phone. Funnel calls are caught here and listed in `events`. */
async function open(w, h, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 900, isMobile: w < 900, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  const events = []
  // Test browsers don't count in the funnel; this test turns counting on to check the calls (answered here).
  await ctx.addInitScript(() => { try { localStorage.setItem('track-in-tests', '1') } catch { /* */ } })
  if (opts.init) await ctx.addInitScript(opts.init)
  await page.route('**/rest/v1/rpc/track_onboarding', async (r) => { try { events.push(r.request().postDataJSON()) } catch { /* */ } await r.fulfill({ status: 204, body: '' }) })
  page.on('pageerror', (e) => errors.push(`${w}×${h}: ${e.message}`))
  await page.goto(`${APP}/`)
  await page.locator('[data-card="how"], [data-card="earn"]').first().waitFor({ timeout: 20000 })
  return { ctx, page, events }
}
const panel = (page, side) => page.locator(`#st-panel-${side}`)
const card = (page, n, name) => page.getByRole('group', { name: `Card ${n} of 4: ${name}` })
/** Wait until card `key` is the one in view (the others are inert). */
const current = (page, key, timeout = 4000) => page.waitForFunction((k) => {
  const el = document.querySelector(`[data-card="${k}"]`)
  const t = el?.closest('.st-track')
  if (!el || !t || el.inert || !t.clientWidth) return false
  const r = el.getBoundingClientRect(), tr = t.getBoundingClientRect()
  return Math.abs(r.x - tr.x) < 2
}, key, { timeout }).then(() => true, () => false)
const live = (page) => page.locator('.st-say[aria-live="polite"]').textContent().then((t) => (t ?? '').trim())
const waitText = (loc, timeout = 3000) => loc.waitFor({ timeout }).then(() => true, () => false)
const next = (page) => page.locator('.st-panel:not([hidden]) .st-next').click()
const tab = (page, name) => page.getByRole('tab', { name })
const anims = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => { const c = getComputedStyle(e); return c.animationName !== 'none' && parseFloat(c.animationDuration) > 0 && c.animationIterationCount === 'infinite' && c.animationPlayState !== 'paused' }).length, sel)
const smallTargets = (page) => page.evaluate(() => [...document.querySelectorAll('main button, main a:not(.st-links a), main input')]
  .filter((e) => !e.closest('[inert]') && !e.closest('[hidden]')).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 24), h: r.height, w: r.width } })
  .filter((r) => r.w > 0 && (r.h < 44 || r.w < 44)).map((r) => `${r.t} ${Math.round(r.w)}×${Math.round(r.h)}`))
const axe = async (page, what) => {
  const ax = await new AxeBuilder({ page }).withTags(AXE).analyze()
  check(ax.violations.length === 0, `axe: no violations (${what})`, ax.violations.map((v) => `${v.id}: ${v.nodes.length} ${v.nodes[0]?.target}`).join(', '))
}

// ------------------------------------------------------------------ 1. parents' cards, then teens' cards, at 390×844
{
  const t0 = Date.now()
  const { ctx, page, events } = await open(390, 844)
  check(new URL(page.url()).pathname === '/', 'signed out: the start screen stays on /')
  check(await page.getByRole('heading', { level: 1 }).isVisible(), `one h1: "${(await page.getByRole('heading', { level: 1 }).textContent())?.trim()}"`)
  check(await page.getByText('Practice money', { exact: false }).first().isVisible(), 'says "Practice money"')

  // The switch: two tabs, "For parents" first and selected.
  const tl = page.getByRole('tablist', { name: 'Show the cards' })
  check(await tl.count() === 1 && await tl.getByRole('tab').count() === 2, 'a tablist "Show the cards" with two tabs')
  check(await tab(page, 'For parents').getAttribute('aria-selected') === 'true' && await tab(page, 'For teens').getAttribute('aria-selected') === 'false', '"For parents" is selected by default')
  check(await tab(page, 'For parents').getAttribute('tabindex') === '0' && await tab(page, 'For teens').getAttribute('tabindex') === '-1', 'roving tabindex: only the selected tab is in the Tab order')
  const pp = page.getByRole('tabpanel', { name: 'For parents' })
  check(await pp.count() === 1 && await pp.getAttribute('id') === await tab(page, 'For parents').getAttribute('aria-controls'), 'the parents tabpanel is labelled by its tab and controlled by it')
  check(await page.locator('[data-side="teens"]').count() === 0, 'lazy: the teen cards are not built until "For teens" is chosen')
  const deck = panel(page, 'parents').locator('section.st-deck')
  check(await deck.getAttribute('aria-roledescription') === 'carousel' && /for parents/.test(await deck.getAttribute('aria-label') ?? ''), 'the parent cards are a labelled carousel')
  for (const [n, name] of [[1, 'How it works'], [2, 'Three ways to invest'], [3, 'You stay in control'], [4, 'Watch it grow']]) {
    const g = card(page, n, name)
    check(await g.count() === 1 && await g.getAttribute('aria-roledescription') === 'card', `parents card ${n}: "Card ${n} of 4: ${name}"`)
  }
  check(await current(page, 'how'), 'card 1 (How it works) is in view first; the others are inert')
  await page.waitForTimeout(1200)
  check(await page.locator('[data-card="ways"] .st-scene-w').getAttribute('data-beat') === '0', 'lazy: the Three ways picture waits (beat 0) while its card is off screen')

  // How it works: approve the task (one tap) → credits fly → jar full; approve the milestone → planted.
  const H = card(page, 1, 'How it works')
  check(/Alex ticked off “Mow the lawn”/.test(await H.locator('.st-note').textContent() ?? ''), 'How: the note says the teen ticked off "Mow the lawn"')
  check(await H.locator('.st-steps li').count() === 4, 'How: four steps')
  check(/approve it with one tap/.test(await H.locator('.st-steps li[aria-current="step"]').textContent() ?? ''), 'How: step 2 (you approve) is the current step')
  check(await H.locator('.st-count').textContent() === '90 credits', 'How: the jar starts at 90 credits')
  const act = H.locator('.st-act')
  check((await act.textContent())?.trim() === 'Approve “Mow the lawn”', 'How: one button, "Approve “Mow the lawn”"')
  await act.click()
  check(await page.locator('[data-card="how"] .st-fly').count() >= 3, 'How: credits fly to the jar')
  check(await act.getAttribute('aria-disabled') === 'true', 'How: the button waits while the credits fly (no double tap)')
  check(await waitText(H.locator('.st-pop').filter({ hasText: '+10' })), 'How: "+10" pops on the jar')
  check(await H.locator('.st-count').textContent() === '100 credits' && await H.locator('.st-jar-how.full').count() === 1, 'How: the jar is full, 100 credits')
  check(/plus 10 credits/i.test(await live(page)), `How: announced "${await live(page)}"`)
  check((await act.textContent())?.trim() === 'Approve the $100 milestone' && await act.evaluate((e) => e === document.activeElement), 'How: the same button now says "Approve the $100 milestone" and keeps focus')
  check(await H.locator('.st-steps li.ok').count() === 3, 'How: steps 1–3 ticked')
  await act.click()
  check(await page.locator('[data-card="how"] .st-fly-seed').count() === 1, 'How: a seed flies to the bed')
  check(await waitText(H.getByText('Done: $100 of practice money is invested')), 'How: "Done: $100 of practice money is invested"')
  check(await H.locator('.st-seedling').count() === 1 && await H.locator('.st-tag').textContent() === '$100 · practice', 'How: a seedling is planted, tagged "$100 · practice"')
  check(await H.locator('.st-steps li.ok').count() === 4, 'How: all four steps ticked')
  check(await H.locator('.st-count').textContent() === '0 credits' && await H.locator('.st-jar-how').evaluate((j) => { const r = j.querySelector('.st-count').getBoundingClientRect(), c = j.closest('.st-scene').getBoundingClientRect(); return r.left >= c.left && r.right <= c.right }), 'How: the jar starts again for the next level (0 credits, label inside the picture)')
  check(/\$100 of practice money is invested/.test(await live(page)), 'How: announced')
  check(await panel(page, 'parents').locator('.st-next.go').count() === 1, 'Next is emphasised once the card is done')
  await act.click()
  check(await H.locator('.st-count').textContent() === '90 credits' && (await act.textContent())?.trim() === 'Approve “Mow the lawn”', 'How: "See it again" starts from the beginning')

  // Three ways to invest: the steady plan plays on its own; tap Milestones and Invest now.
  await next(page)
  check(await current(page, 'ways'), 'Next → card 2 (Three ways to invest) in view')
  const W = card(page, 2, 'Three ways to invest')
  const beat = () => W.locator('.st-beat').textContent()
  check(await W.getByRole('button', { name: 'Steady plan' }).getAttribute('aria-pressed') === 'true', 'Ways: Steady plan is shown first')
  check(await waitText(W.locator('.st-beat').filter({ hasText: 'Week 2: $50 of $100' }), 4000), 'Ways: steady plan builds up week by week ("Week 2: $50 of $100")')
  check(await waitText(W.locator('.st-beat').filter({ hasText: '$100 invested automatically' }), 6000), 'Ways: at $100 it is "invested automatically"')
  check(await W.locator('.st-w-grow').count() === 1, 'Ways: a plant grows in the bed')
  check(await W.getByText('Adds the same amount on a schedule').isVisible(), 'Ways: one plain sentence for the steady plan')
  check(/Try it: tap Milestones and Invest now/.test(await W.locator('.st-do').textContent() ?? ''), 'Ways: "Try it: tap Milestones and Invest now."')
  await W.getByRole('button', { name: 'Milestones' }).click()
  check(await W.getByRole('button', { name: 'Milestones' }).getAttribute('aria-pressed') === 'true' && /0 of 100 credits/.test(await beat() ?? ''), 'Ways: Milestones starts at "0 of 100 credits"')
  check(await waitText(W.locator('.st-beat').filter({ hasText: 'You approve: $100 invested' }), 6000), 'Ways: milestone → "You approve: $100 invested"')
  check(await W.getByText('When your teen earns that many credits').isVisible(), 'Ways: one plain sentence for milestones')
  await W.getByRole('button', { name: 'Invest now' }).click()
  check(await waitText(W.locator('.st-beat').filter({ hasText: '$50 invested, once' }), 5000), 'Ways: Invest now → "$50 invested, once"')
  check(await W.getByText('Outside market hours it waits for the next open').isVisible(), 'Ways: Invest now explains market hours')
  check(await waitText(W.getByText('Use one, two or all three')), 'Ways: done after all three')
  check(/all three ways/.test(await live(page)), `Ways: announced "${await live(page)}"`)
  await W.getByRole('button', { name: 'Invest now' }).click()
  check(/You choose a fund and amount/.test(await beat() ?? ''), 'Ways: tapping the shown way again plays it again')

  // You stay in control: plain facts, what we collect and never collect.
  await next(page)
  check(await current(page, 'control'), 'Next → card 3 (You stay in control) in view')
  const C = card(page, 3, 'You stay in control')
  for (const f of ['You approve every task and every dollar.', 'A PIN locks the parent side on your phone.', 'Practice money only: no bank details, no real trades.']) check(await C.getByText(f).isVisible(), `Control: "${f}"`)
  const collect = (await C.getByRole('list', { name: 'What we collect about your teen' }).locator('li').allTextContents()).map((t) => t.trim())
  check(collect.join() === 'Nickname,Age band,Avatar,Username', `Control: what we collect: ${collect.join(', ')}`)
  const never = (await C.getByRole('list', { name: 'What we never collect' }).locator('li').allTextContents()).map((t) => t.replace('✕', '').trim())
  check(never.join() === 'Teen email,Phone,Birth date,Photos,Location', `Control: what we never collect: ${never.join(', ')}`)

  // Watch it grow: the month slider, labelled as an example, with the general-information note.
  await next(page)
  check(await current(page, 'watch'), 'Next → card 4 (Watch it grow) in view')
  const P = card(page, 4, 'Watch it grow')
  check(await P.getByText('An example, not a promise.').isVisible() && await P.locator('.st-eg-tag').textContent() === 'Example', 'Watch: "An example, not a promise." and an "Example" tag on the picture')
  check(await P.getByText('Dollar values can go down as well as up.').isVisible(), 'Watch: says dollar values can go down as well as up')
  check(await P.getByText(GENERAL_INFO).isVisible(), 'Watch: the general-information note')
  const ps = P.getByRole('slider', { name: /Months: 0–24/ })
  await ps.fill('24')
  check((await P.locator('.st-legend li span').allTextContents()).every((v) => v === 'Mature') && await P.locator('.st-pl').count() === 3, 'Watch: month 24 shows three mature plants')
  check(/in this example/.test(await live(page)), 'Watch: done is announced (as an example)')
  check((await panel(page, 'parents').locator('.st-next').textContent())?.trim() === 'Done', 'last card: Next becomes "Done"')
  const words = (await page.locator('main').textContent()) ?? ''
  check(!/buy more|invest more|birthday|streak|leaderboard|No ads|data stays in Australia/i.test(words) && await page.locator('.st-trust').count() === 0, 'no buy-more nudges, streaks or trust slogans')
  await axe(page, 'parents, all four cards played')
  const small1 = await smallTargets(page)
  check(small1.length === 0, '44 px tap targets (parents)', small1.join('; '))

  // Funnel counts so far: start_viewed once, each parent card once, start_cards_done once. No ids.
  await page.waitForTimeout(200)
  let names = events.map((e) => e.p_event + (e.p_step ? `:${e.p_step}` : ''))
  check(names.filter((n) => n === 'start_viewed').length === 1, 'track: start_viewed once')
  check(['how', 'ways', 'control', 'watch'].every((k) => names.filter((n) => n === `start_card:${k}`).length === 1), 'track: start_card once for each parent card')
  check(names.filter((n) => n === 'start_cards_done').length === 1, 'track: start_cards_done once (after Watch it grow)')
  check(!names.some((n) => /start_card:(earn|learn|garden|grow)/.test(n)), 'track: no teen cards counted before they are shown')

  // Switch to the teens' cards.
  await tab(page, 'For teens').click()
  check(await tab(page, 'For teens').getAttribute('aria-selected') === 'true' && await panel(page, 'parents').isHidden() && await panel(page, 'teens').isVisible(), '"For teens": its panel shows, the parents\' panel hides')
  check(/Showing the cards for teens/.test(await live(page)), `the switch is announced: "${await live(page)}"`)
  check(await page.evaluate(() => sessionStorage.getItem('start-side')) === 'teens', 'the choice is remembered for this visit (sessionStorage)')
  for (const [n, name] of [[1, 'Earn'], [2, 'Learn'], [3, 'Your garden'], [4, 'Grow']]) check(await card(page, n, name).count() === 1, `teens card ${n}: "Card ${n} of 4: ${name}"`)
  check(await current(page, 'earn'), 'teens card 1 (Earn) is in view first')

  // Earn: tap the tick → coins fly → jar shows 10 seeds and a "+10" pop.
  const tick = page.getByRole('button', { name: /Mow the lawn/ })
  check(await tick.isVisible() && await tick.getAttribute('aria-pressed') === 'false', 'Earn: "Mow the lawn +10" task with a tick button')
  await tick.click()
  check(await page.locator('[data-card="earn"] .st-fly').count() >= 3, 'Earn: coins fly to the jar')
  check(await waitText(page.locator('[data-card="earn"] .st-pop').filter({ hasText: '+10' })), 'Earn: "+10" pops on the jar')
  check(await page.locator('[data-card="earn"] .st-count').textContent() === '10 seeds' && await tick.getAttribute('aria-pressed') === 'true', 'Earn: jar fills: "10 seeds"; tick pressed')
  check(/plus 10 credits/i.test(await live(page)), `Earn: announced "${await live(page)}"`)

  // Learn: wrong answer → gentle "Not quite"; right answer → "+3 seeds".
  await next(page)
  check(await current(page, 'learn'), 'Next → card 2 (Learn)')
  const L = card(page, 2, 'Learn')
  check(await L.getByText('What is an ETF?').isVisible() && await L.locator('.st-opt').count() === 3, 'Learn: one question, 3 answers')
  await L.getByRole('button', { name: /savings account/ }).click()
  check(await L.getByText(/Not quite —/).isVisible() && await L.getByText(/never costs anything/).isVisible(), 'Learn: wrong answer → "Not quite — …", "Not yet" never costs anything')
  check(await L.locator('.st-count').textContent() === '10 seeds' && /Not quite/.test(await live(page)), 'Learn: a wrong answer costs nothing; the explanation is announced')
  await L.getByRole('button', { name: /basket of many companies/ }).click()
  check(await L.getByText('+3 seeds').isVisible() && await L.locator('.st-count').textContent() === '13 seeds', 'Learn: right answer: "+3 seeds", jar 13 seeds')

  // Your garden: tap a plant to see what kind of fund it stands for.
  await next(page)
  check(await current(page, 'garden'), 'Next → card 3 (Your garden)')
  const G = card(page, 3, 'Your garden')
  const plants = G.getByRole('group', { name: /Plants/ }).getByRole('button')
  check(await plants.count() === 4, `Garden: four plants to tap (${(await plants.allTextContents()).join(', ')})`)
  check(await G.getByText('Your parent chooses the funds.', { exact: false }).isVisible(), 'Garden: "Your parent chooses the funds."')
  check(await G.getByText('Try it: tap a plant.').isVisible(), 'Garden: "Try it: tap a plant."')
  await G.getByRole('button', { name: 'Wattle' }).click()
  check(await G.getByRole('button', { name: 'Wattle' }).getAttribute('aria-pressed') === 'true' && await G.getByText('Wattle: Australian shares.', { exact: true }).isVisible(), 'Garden: Wattle → "Australian shares"')
  check(/Wattle: Australian shares/.test(await live(page)), 'Garden: announced')
  check(await G.locator('.st-plant-tag').textContent() === 'Wattle · Australian shares', 'Garden: the picture names the plant too ("Wattle · Australian shares")')
  await G.getByRole('button', { name: 'Saltbush' }).click()
  check(await G.getByText('Saltbush: Bonds.', { exact: true }).isVisible() && await G.getByRole('button', { name: 'Wattle' }).getAttribute('aria-pressed') === 'false', 'Garden: Saltbush → "Bonds" (one shown at a time)')
  check(await G.getByText(GENERAL_INFO).isVisible(), 'Garden: the general-information note')
  const pb = await G.getByRole('button', { name: 'Saltbush' }).boundingBox()
  check(pb && pb.width >= 44 && pb.height >= 44, `Garden: plants are 44 px tap targets (${pb && Math.round(pb.width)}×${pb && Math.round(pb.height)})`)

  // Grow: the month slider grows the plants in steps; they never shrink going forward.
  await next(page)
  check(await current(page, 'grow'), 'Next → card 4 (Grow)')
  const R = card(page, 4, 'Grow')
  const slider = R.getByRole('slider', { name: /Months: 0–24/ })
  check(await slider.count() === 1 && await slider.getAttribute('min') === '0' && await slider.getAttribute('max') === '24', 'Grow: labelled slider "Months: 0–24"')
  check(await R.getByText('Plants grow with deposits and time — never shrink.').isVisible(), 'Grow: "Plants grow with deposits and time — never shrink."')
  const stages = () => R.locator('.st-legend li span').allTextContents()
  const html = () => R.locator('.st-scene-g svg.st-art').innerHTML()
  const s0 = await stages(), p0 = await R.locator('.st-pl').count(), h0 = await html()
  const order = ['Seedling', 'Sprout', 'Young', 'Mature']
  let never_ = true, prev = s0
  for (const m of [3, 6, 9, 12, 18, 24]) {
    await slider.fill(String(m))
    const s = await stages()
    s.forEach((v, i) => { const a = order.indexOf(prev[i]), c = order.indexOf(v); if (a >= 0 && c < a) never_ = false })
    prev = s
  }
  check(s0[0] === 'Seedling' && p0 === 1, `Grow: month 0: one seedling (${s0.join(', ')})`)
  check((await stages()).every((v) => v === 'Mature') && await R.locator('.st-pl').count() === 3 && h0 !== await html(), 'Grow: month 24: three mature plants; the picture changed')
  check(never_, 'Grow: plants never shrink while sliding forward')
  check(/Month 24/.test(await slider.getAttribute('aria-valuetext') ?? ''), `Grow: slider value text: "${await slider.getAttribute('aria-valuetext')}"`)
  await slider.fill('6')
  check((await stages())[0] === 'Sprout', 'Grow: sliding back shows the earlier month')
  const seconds = (Date.now() - t0) / 1000
  check(seconds < 45, `all eight cards played in ${seconds.toFixed(1)} s (under 45 s)`)

  await page.waitForTimeout(200)
  names = events.map((e) => e.p_event + (e.p_step ? `:${e.p_step}` : ''))
  check(['earn', 'learn', 'garden', 'grow'].every((k) => names.filter((n) => n === `start_card:${k}`).length === 1), 'track: start_card once for each teen card')
  check(names.filter((n) => n === 'start_cards_done').length === 1, 'track: start_cards_done still once for the visit')
  check(events.every((e) => e.p_role === 'visitor' && Object.keys(e).sort().join() === 'p_event,p_role,p_step' && (!e.p_step || /^[a-z_-]{0,24}$/.test(e.p_step))), 'track: counts only (event, role, step), steps the server accepts', JSON.stringify(events))

  // The three buttons and the small links.
  const parent = page.getByRole('link', { name: "I'm a parent" })
  const teen = page.getByRole('link', { name: "I'm a teen" })
  const demo = page.getByRole('link', { name: /Try the demo/ })
  check(await parent.getAttribute('href') === '/parent/login', '"I\'m a parent" → /parent/login')
  check(await teen.getAttribute('href') === '/teen/join', '"I\'m a teen" → /teen/join on a new phone')
  check(await demo.getAttribute('href') === '/demo' && /private copy/i.test(await demo.textContent() ?? ''), '"Try the demo family" → /demo, "your own private copy"')
  check(await page.locator('.st-links a[href="/privacy"]').count() === 1 && await page.locator('a[href="/privacy/teen"]').count() === 1 && await page.locator('a[href="/notice"]').count() === 1, 'small links: Privacy policy, Teen privacy guide, Practice money notice')
  const small2 = await smallTargets(page)
  check(small2.length === 0, '44 px tap targets (teens)', small2.join('; '))
  await axe(page, 'teens, all four cards played')

  // Back to the parents: their deck kept its place and progress.
  await tab(page, 'For parents').click()
  check(await current(page, 'watch') && await panel(page, 'parents').locator('.st-dot.ok').count() === 4, 'back to "For parents": the same card, progress kept')

  // Back, dots, and swipes (teens' deck).
  await tab(page, 'For teens').click()
  await page.getByRole('button', { name: 'Back to the previous card' }).click()
  check(await current(page, 'garden'), 'Back → card 3')
  await page.getByRole('button', { name: 'Card 1: Earn' }).click()
  check(await current(page, 'earn') && await page.getByRole('button', { name: 'Card 1: Earn' }).getAttribute('aria-current') === 'true', 'dot 1 → card 1, marked current')
  await panel(page, 'teens').locator('.st-track').evaluate((t) => t.scrollTo({ left: t.clientWidth, behavior: 'smooth' }))
  check(await current(page, 'learn'), 'swiping the track moves to the next card')
  const cdp = await ctx.newCDPSession(page)
  const tb = await panel(page, 'teens').locator('.st-track').boundingBox()
  const y = Math.round(tb.y + 60), x0 = Math.round(tb.x + tb.width * 0.8)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] })
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - i * 25, y }] }); await page.waitForTimeout(16) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  check(await current(page, 'garden', 5000), 'a finger swipe moves to card 3')
  await ctx.close()
}

// ------------------------------------------------------------------ 2. keyboard + axe before playing
{
  const { ctx, page } = await open(390, 844)
  await axe(page, 'fresh start screen')
  let reached = false
  for (let i = 0; i < 12 && !reached; i++) {
    await page.keyboard.press('Tab')
    reached = await page.evaluate(() => document.activeElement?.getAttribute('role') === 'tab')
  }
  check(reached && await page.evaluate(() => document.activeElement?.textContent) === 'For parents', 'Tab reaches the selected tab, "For parents"')
  check(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle) !== 'none', 'the tab shows a visible focus ring')
  await page.keyboard.press('ArrowRight')
  check(await page.evaluate(() => document.activeElement?.textContent) === 'For teens' && await tab(page, 'For teens').getAttribute('aria-selected') === 'true' && await current(page, 'earn'), 'ArrowRight → "For teens" focused, selected and shown')
  await page.keyboard.press('ArrowLeft')
  check(await page.evaluate(() => document.activeElement?.textContent) === 'For parents' && await current(page, 'how'), 'ArrowLeft → back to "For parents"')
  await page.keyboard.press('End')
  check(await tab(page, 'For teens').getAttribute('aria-selected') === 'true', 'End → "For teens"')
  await page.keyboard.press('Home')
  check(await tab(page, 'For parents').getAttribute('aria-selected') === 'true', 'Home → "For parents"')
  // Tab from the switch into the card: the How button comes first.
  await page.keyboard.press('Tab')
  check(await page.evaluate(() => document.activeElement?.classList.contains('st-act')), 'Tab from the switch → the card\'s "Approve" button')
  await page.keyboard.press('Enter')
  check(await waitText(card(page, 1, 'How it works').locator('.st-act').filter({ hasText: 'Approve the $100 milestone' })), 'Enter approves the task')
  check(await page.evaluate(() => document.activeElement?.classList.contains('st-act')), 'focus stays on the button')
  await page.keyboard.press('Enter')
  check(await waitText(card(page, 1, 'How it works').getByText('Done: $100 of practice money is invested')), 'Enter approves the milestone')
  reached = false
  for (let i = 0; i < 12 && !reached; i++) {
    await page.keyboard.press('Tab')
    reached = await page.evaluate(() => document.activeElement?.classList.contains('st-next') ?? false)
  }
  check(reached, 'Tab reaches Next')
  check(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle) !== 'none', 'Next shows a visible focus ring')
  await page.keyboard.press('Enter')
  check(await current(page, 'ways'), 'Enter on Next → card 2')
  await page.keyboard.press('Enter')
  check(await current(page, 'control'), 'Enter again → card 3')
  check(/Card 3 of 4: You stay in control/.test(await live(page)), `card change announced: "${await live(page)}"`)
  await page.keyboard.press('Enter')
  check(await current(page, 'watch'), 'Enter → card 4')
  await page.locator('#st-months-p').focus(); await page.keyboard.press('End')
  check(await page.locator('#st-months-p').inputValue() === '24' && /Two years/.test(await live(page)), 'End on the slider → month 24, done')
  await page.locator('#st-panel-parents .st-next').focus(); await page.keyboard.press('Enter')
  check(await page.evaluate(() => document.activeElement?.textContent?.trim()) === "I'm a parent", 'Done moves focus to the first start button')
  // The ways buttons and the plants work from the keyboard too.
  await page.getByRole('button', { name: 'Card 2: Three ways to invest' }).click(); await current(page, 'ways')
  await page.getByRole('button', { name: 'Milestones' }).focus(); await page.keyboard.press('Enter')
  check(await page.getByRole('button', { name: 'Milestones' }).getAttribute('aria-pressed') === 'true', 'Enter on "Milestones" shows it')
  await tab(page, 'For teens').click()
  await page.getByRole('button', { name: 'Card 3: Your garden' }).click(); await current(page, 'garden')
  await page.getByRole('button', { name: 'Gum tree' }).focus(); await page.keyboard.press('Space')
  check(await page.getByText('Gum tree: Global shares.', { exact: true }).isVisible(), 'Space on a plant shows what it is')
  await ctx.close()
}

// ------------------------------------------------------------------ 3. reduced motion: still pictures, just state changes
{
  const { ctx, page } = await open(390, 844, { reduced: true })
  const H = card(page, 1, 'How it works')
  await H.locator('.st-act').click()
  check(await page.locator('.st-fly').count() === 0 && await H.locator('.st-count').textContent() === '100 credits', 'reduced motion: no flying credits; the jar shows 100 straight away')
  await H.locator('.st-act').click()
  check(await page.locator('.st-fly-seed').count() === 0 && await H.locator('.st-seedling').count() === 1, 'reduced motion: the milestone is planted with no flight')
  await next(page); await current(page, 'ways')
  check(/\$100 invested automatically/.test(await card(page, 2, 'Three ways to invest').locator('.st-beat').textContent() ?? ''), 'reduced motion: Three ways shows the finished picture straight away')
  await page.getByRole('button', { name: 'Milestones' }).click()
  check(/You approve: \$100 invested/.test(await card(page, 2, 'Three ways to invest').locator('.st-beat').textContent() ?? ''), 'reduced motion: Milestones, finished picture')
  const a1 = await anims(page, '.st-panel *')
  check(a1 === 0, `reduced motion: nothing loops (parents) (${a1})`)
  await tab(page, 'For teens').click()
  await page.getByRole('button', { name: /Mow the lawn/ }).click()
  check(await page.locator('.st-fly').count() === 0 && await page.locator('[data-card="earn"] .st-count').textContent() === '10 seeds', 'reduced motion: no flying coins; 10 seeds straight away')
  await next(page); await current(page, 'learn')
  await page.getByRole('button', { name: /basket of many companies/ }).click()
  check(await page.getByText('+3 seeds').isVisible(), 'reduced motion: "+3 seeds"')
  await next(page); await current(page, 'garden')
  check(await anims(page, '.st-panel *') === 0, 'reduced motion: the garden plants keep still')
  await page.getByRole('button', { name: 'Bottlebrush' }).click()
  check(await page.getByText('Bottlebrush: Property.', { exact: true }).isVisible(), 'reduced motion: tapping a plant still works')
  await next(page); await current(page, 'grow')
  await page.locator('#st-months').fill('24')
  check(await page.locator('[data-card="grow"] .st-pl').count() === 3, 'reduced motion: slider grows the garden')
  await axe(page, 'reduced motion')
  await ctx.close()
}

// ------------------------------------------------------------------ 4. sizes: no sideways scrolling; the buttons stay on screen
for (const [w, h] of [[320, 568], [390, 844], [430, 932], [844, 390], [568, 320], [768, 1024], [1024, 1366], [1280, 800]]) {
  const { ctx, page } = await open(w, h)
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  check(over <= 0, `${w}×${h}: no horizontal page scroll (${over} px over)`)
  const sticky = (w < 700 && h > w) || (w > h && h <= 520) // phones: the buttons are a bar along the bottom
  const inView = async () => {
    const out = []
    for (const name of ["I'm a parent", "I'm a teen", /Try the demo/]) {
      const l = page.getByRole('link', { name })
      if (!sticky) await l.scrollIntoViewIfNeeded()
      const r = await l.boundingBox()
      out.push(!!r && r.x >= 0 && r.x + r.width <= w + 0.5 && r.y >= 0 && r.y + r.height <= h + 0.5 && r.height >= 44 && await l.isVisible())
    }
    return out
  }
  if (sticky && h >= 380) {
    // The first card's main button is on screen at the start, above the button bar.
    const a = await page.locator('[data-card="how"] .st-act').boundingBox()
    const bar = await page.locator('#st-start').boundingBox()
    check(a && bar && a.y >= 0 && a.y + a.height <= bar.y + 0.5, `${w}×${h}: "Approve “Mow the lawn”" is on screen without scrolling`, JSON.stringify({ a, bar }))
  }
  let vis = await inView()
  check(vis.every(Boolean), `${w}×${h}: all 3 buttons fully on screen${sticky ? ' without scrolling' : ' after scrolling'}, 44 px tall`, vis.join())
  await page.evaluate(() => scrollTo(0, 0))
  const tabsOn = await page.getByRole('tab', { name: 'For teens' }).boundingBox()
  check(tabsOn && tabsOn.y >= 0 && tabsOn.y + tabsOn.height <= h, `${w}×${h}: the switch is on screen at the start`)
  if (sticky) {
    // Scrolled to the middle and to the end, the bar is still whole.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2))
    vis = await inView()
    check(vis.every(Boolean), `${w}×${h}: the buttons stay on screen while scrolling`, vis.join())
    // Nothing in the card in view hides for good under the bar: the page scrolls far enough to show its last line.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    const hidden = await page.evaluate(() => {
      const bar = document.querySelector('#st-start').getBoundingClientRect()
      const c = document.querySelector('.st-panel:not([hidden]) .st-slide.cur .st-card').getBoundingClientRect()
      return c.bottom > bar.top + 1
    })
    check(!hidden, `${w}×${h}: scrolled down, the whole card clears the button bar`)
    await page.evaluate(() => scrollTo(0, 0))
  }
  const cardW = await page.locator('[data-card="how"] .st-card').evaluate((e) => e.getBoundingClientRect().width)
  const centred = await page.locator('[data-card="how"] .st-card').evaluate((e) => { const r = e.getBoundingClientRect(); return Math.abs(r.x + r.width / 2 - innerWidth / 2) < 2 })
  if (w >= 700 && h >= 700) check(cardW <= 540 && centred, `${w}×${h}: cards centred, ${Math.round(cardW)} px wide (≤ 540)`)
  if (w > h && h <= 520) {
    const row = await page.locator('[data-card="how"] .st-card').evaluate((e) => getComputedStyle(e).flexDirection)
    check(row === 'row', `${w}×${h}: landscape cards put the picture beside the words`)
  }
  // Every card's words stay inside the card (both sides), and the How note fits its picture.
  for (const side of ['parents', 'teens']) {
    if (side === 'teens') await tab(page, 'For teens').click()
    const clip = await page.evaluate((s) => [...document.querySelectorAll(`#st-panel-${s} .st-card`)].flatMap((c) => {
      const cr = c.getBoundingClientRect()
      return [...c.querySelectorAll('.st-body *, .st-note, .st-count, .st-profile, .st-month')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > cr.right + 1 || r.left < cr.left - 1) }).map((e) => `${c.closest('[data-card]').dataset.card}: ${e.className || e.tagName}`)
    }), side)
    check(clip.length === 0, `${w}×${h}: ${side}' card words stay inside their cards`, clip.slice(0, 5).join('; '))
  }
  await tab(page, 'For parents').click()
  await card(page, 1, 'How it works').locator('.st-act').click()
  check(await waitText(card(page, 1, 'How it works').locator('.st-count').filter({ hasText: '100 credits' })), `${w}×${h}: How it works plays`)
  await tab(page, 'For teens').click()
  await page.getByRole('button', { name: /Mow the lawn/ }).click()
  check(await waitText(page.locator('[data-card="earn"] .st-count').filter({ hasText: '10 seeds' })), `${w}×${h}: Earn works`)
  // Your garden: each plant's name tag stays inside the picture and, on phones, on screen above the buttons.
  if (h >= 380) {
    await page.getByRole('button', { name: 'Card 3: Your garden' }).click(); await current(page, 'garden')
    await page.evaluate(() => scrollTo(0, 0))
    const tagBad = []
    for (const name of ['Gum tree', 'Wattle', 'Bottlebrush', 'Saltbush']) {
      await page.getByRole('button', { name, exact: true }).click()
      const r = await page.evaluate(() => {
        const t = document.querySelector('[data-card="garden"] .st-plant-tag').getBoundingClientRect(), s = document.querySelector('[data-card="garden"] .st-scene').getBoundingClientRect(), bar = document.querySelector('#st-start').getBoundingClientRect()
        return { inScene: t.left >= s.left - 1 && t.right <= s.right + 1 && t.top >= s.top - 1, onScreen: t.top >= 0 && t.bottom <= bar.top + 1 }
      })
      if (!r.inScene || (sticky && !r.onScreen)) tagBad.push(`${name} ${JSON.stringify(r)}`)
    }
    check(tagBad.length === 0, `${w}×${h}: Your garden: every plant's name tag fits the picture${sticky ? ' and shows without scrolling' : ''}`, tagBad.join('; '))
  }
  const small = await smallTargets(page)
  check(small.length === 0, `${w}×${h}: 44 px tap targets`, small.join('; '))
  await ctx.close()
}

// ------------------------------------------------------------------ 5. works offline (no sign-in; only the switch is kept, for the visit)
{
  const { ctx, page } = await open(390, 844)
  await ctx.setOffline(true)
  await card(page, 1, 'How it works').locator('.st-act').click()
  await tab(page, 'For teens').click()
  await page.getByRole('button', { name: /Mow the lawn/ }).click()
  await next(page); await current(page, 'learn')
  await page.getByRole('button', { name: /basket of many companies/ }).click()
  check(await page.getByText('+3 seeds').isVisible(), 'offline: the cards still work')
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => /start|card|seed|onboard|side/i.test(k)))
  check(stored.length === 0, 'nothing about the cards is saved on the phone (localStorage)', stored.join())
  const session = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => /start|card|seed|side/i.test(k)))
  check(session.join() === 'start-side', `for this visit only, the switch (sessionStorage: ${session.join()})`)
  await ctx.close()
}

// ------------------------------------------------------------------ 6. the switch is remembered for the visit, and storage can fail
{
  const { ctx, page } = await open(390, 844)
  await tab(page, 'For teens').click()
  await page.reload()
  await page.locator('[data-card="earn"]').waitFor({ timeout: 10000 })
  check(await tab(page, 'For teens').getAttribute('aria-selected') === 'true' && await current(page, 'earn') && await page.locator('[data-side="parents"]').count() === 0, 'reload: "For teens" is still chosen (and only the teen cards are built)')
  const p2 = await ctx.newPage() // a new tab is a new visit
  await p2.goto(`${APP}/`)
  await p2.locator('[data-card="how"]').waitFor({ timeout: 10000 })
  check(await tab(p2, 'For parents').getAttribute('aria-selected') === 'true', 'a new tab starts on "For parents"')
  await ctx.close()
  const blocked = await open(390, 844, { init: () => { const no = () => { throw new Error('blocked') }; Storage.prototype.getItem = no; Storage.prototype.setItem = no } })
  check(await tab(blocked.page, 'For parents').getAttribute('aria-selected') === 'true', 'storage blocked: starts on "For parents"')
  await tab(blocked.page, 'For teens').click()
  check(await current(blocked.page, 'earn'), 'storage blocked: the switch still works')
  await blocked.ctx.close()
}

// ------------------------------------------------------------------ 7. slow network: the start screen needs nothing from the server
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  await page.route('**/rest/v1/**', async (r) => { await new Promise((res) => setTimeout(res, 3000)); await r.fulfill({ status: 204, body: '' }).catch(() => {}) })
  await page.route('**/auth/v1/**', async (r) => { await new Promise((res) => setTimeout(res, 3000)); await r.continue().catch(() => {}) })
  page.on('pageerror', (e) => errors.push(`slow: ${e.message}`))
  const t = Date.now()
  await page.goto(`${APP}/`)
  await page.locator('[data-card="how"]').waitFor({ timeout: 15000 })
  const ms = Date.now() - t
  check(ms < 2500, `slow server: the cards show in ${ms} ms (they don't wait for the server)`)
  await card(page, 1, 'How it works').locator('.st-act').click()
  check(await waitText(card(page, 1, 'How it works').locator('.st-count').filter({ hasText: '100 credits' })), 'slow server: the cards play')
  await ctx.close()
}

check(errors.length === 0, 'no page errors', errors.join('\n       '))
await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
