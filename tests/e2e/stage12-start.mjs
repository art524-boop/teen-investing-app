// Start screen (Stage 12 Part A, rebuilt in Stage 13 Part D): a "Parent tour" / "Teen game" switch,
// four interactive cards for parents, the teens' garden game (Stage 13b; played in full by
// stage13b-game.mjs), and the sticky parent / teen / demo buttons. Signed out.
// Every interaction, swipe, keyboard, screen reader announcements, funnel counts, axe, reduced
// motion, the remembered switch, lazy decks, and no sideways scrolling from 320×568 to 1280×800.
//
// Run: npm run build && npm run preview, then
//   node tests/e2e/stage12-start.mjs            (APP=http://localhost:4180 for another port)
// Needs no account and writes nothing: funnel calls are answered by the test, not the database.
import './lib/guard.mjs'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const APP = process.env.APP ?? 'http://localhost:4173'
let fails = 0
const check = (c, m, extra = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} | ${m}${extra && !c ? `\n       ${extra}` : ''}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const errors = []
const AXE = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']
const GENERAL_INFO = 'General information, not advice. Past performance is not a reliable indicator of future performance.'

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
  await page.locator('[data-card="how"], .gm').first().waitFor({ timeout: 20000 })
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
const game = (page) => page.locator('#st-panel-teens .gm')
/** Wait for the lazy-loaded game to show. */
const gameShown = (page, timeout = 10000) => waitText(game(page), timeout)
const anims = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => { const c = getComputedStyle(e); return c.animationName !== 'none' && parseFloat(c.animationDuration) > 0 && c.animationIterationCount === 'infinite' && c.animationPlayState !== 'paused' }).length, sel)
const smallTargets = (page) => page.evaluate(() => [...document.querySelectorAll('main button, main a:not(.st-links a), main input')]
  .filter((e) => !e.closest('[inert]') && !e.closest('[hidden]')).map((e) => { const r = e.getBoundingClientRect(); return { t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 24), h: r.height, w: r.width } })
  .filter((r) => r.w > 0 && (r.h < 44 || r.w < 44)).map((r) => `${r.t} ${Math.round(r.w)}×${Math.round(r.h)}`))
const axe = async (page, what) => {
  const ax = await new AxeBuilder({ page }).withTags(AXE).analyze()
  check(ax.violations.length === 0, `axe: no violations (${what})`, ax.violations.map((v) => `${v.id}: ${v.nodes.length} ${v.nodes[0]?.target}`).join(', '))
}

// ------------------------------------------------------------------ 1. parents' cards, then the teens' game, at 390×844
{
  const t0 = Date.now()
  const { ctx, page, events } = await open(390, 844)
  check(new URL(page.url()).pathname === '/', 'signed out: the start screen stays on /')
  check(await page.getByRole('heading', { level: 1 }).isVisible(), `one h1: "${(await page.getByRole('heading', { level: 1 }).textContent())?.trim()}"`)
  check(await page.getByText(/practice money|made-up/i).count() === 0, 'no "practice money" or "made-up" wording')

  // The switch: two tabs, "Parent tour" first and selected.
  const tl = page.getByRole('tablist', { name: 'Show the cards' })
  check(await tl.count() === 1 && await tl.getByRole('tab').count() === 2, 'a tablist "Show the cards" with two tabs')
  check(await tab(page, 'Parent tour').getAttribute('aria-selected') === 'true' && await tab(page, 'Teen game').getAttribute('aria-selected') === 'false', '"Parent tour" is selected by default')
  check(await tab(page, 'Parent tour').getAttribute('tabindex') === '0' && await tab(page, 'Teen game').getAttribute('tabindex') === '-1', 'roving tabindex: only the selected tab is in the Tab order')
  const pp = page.getByRole('tabpanel', { name: 'Parent tour' })
  check(await pp.count() === 1 && await pp.getAttribute('id') === await tab(page, 'Parent tour').getAttribute('aria-controls'), 'the parents tabpanel is labelled by its tab and controlled by it')
  check(await page.locator('[data-side="teens"], .gm').count() === 0, 'lazy: the teens\' game is not built (or loaded) until "Teen game" is chosen')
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
  check(/Jamie ticked off “Mow the lawn”/.test(await H.locator('.st-note').textContent() ?? ''), 'How: the note says the teen, Jamie, ticked off "Mow the lawn"')
  check(!/Alex/.test(await panel(page, 'parents').textContent() ?? '') && /Jamie/.test(await page.locator('[data-card="control"] .st-prof-t').textContent() ?? ''), 'parent cards: the teen is "Jamie" (no "Alex", the parent\'s name in the demo), and the Control profile reads "Jamie"')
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
  check(await waitText(H.getByText(/^Done: \$100 is invested/)), 'How: "Done: $100 is invested"')
  check(await H.locator('.st-seedling').count() === 1 && await H.locator('.st-tag').textContent() === '$100 invested', 'How: a seedling is planted, tagged "$100 invested"')
  check(await H.locator('.st-steps li.ok').count() === 4, 'How: all four steps ticked')
  check(await H.locator('.st-count').textContent() === '0 credits' && await H.locator('.st-jar-how').evaluate((j) => { const r = j.querySelector('.st-count').getBoundingClientRect(), c = j.closest('.st-scene').getBoundingClientRect(); return r.left >= c.left && r.right <= c.right }), 'How: the jar starts again for the next level (0 credits, label inside the picture)')
  check(/\$100 is invested/.test(await live(page)), 'How: announced')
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

  // You stay in control: plain facts, what the app keeps and what the parent adds.
  await next(page)
  check(await current(page, 'control'), 'Next → card 3 (You stay in control) in view')
  const C = card(page, 3, 'You stay in control')
  for (const f of ['You approve every task and every dollar.', 'You can lock the parent side with a PIN.', 'Your teen sees every dollar, but never your bank, tax or legal details.']) check(await C.getByText(f).isVisible(), `Control: "${f}"`)
  const collect = (await C.getByRole('list', { name: "What your teen's app keeps" }).locator('li').allTextContents()).map((t) => t.trim())
  check(collect.join() === 'Nickname,Age band,Avatar,Username', `Control: what we collect: ${collect.join(', ')}`)
  // Stage 14: no "never collect" list; it says what the parent adds to open the account instead.
  const fromParent = (await C.getByRole('list', { name: 'What you add when you open their account' }).locator('li').allTextContents()).map((t) => t.trim())
  check(fromParent.join() === 'Legal name,Date of birth,Tax file number: plan to give one or not', `Control: what the parent adds: ${fromParent.join(', ')}`)
  check(await C.getByText(/never collect/i).count() === 0, 'Control: no "never collect" claim')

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
  check(!names.some((n) => /start_card:game-/.test(n)), 'track: no game steps counted before the game is shown')
  const seconds = (Date.now() - t0) / 1000
  check(seconds < 40, `all four parent cards played in ${seconds.toFixed(1)} s (under 40 s)`)

  // Switch to the teens: the garden game (played step by step in stage13b-game.mjs).
  await tab(page, 'Teen game').click()
  check(await tab(page, 'Teen game').getAttribute('aria-selected') === 'true' && await panel(page, 'parents').isHidden() && await panel(page, 'teens').isVisible(), '"Teen game": its panel shows, the parents\' panel hides')
  check(/Showing the garden game for teens/.test(await live(page)), `the switch is announced: "${await live(page)}"`)
  check(await page.evaluate(() => sessionStorage.getItem('start-side')) === 'teens', 'the choice is remembered for this visit (sessionStorage)')
  check(await gameShown(page), 'Teen game: the garden game loads (lazily) and shows')
  check(await panel(page, 'teens').locator('[data-card], .st-deck').count() === 0, 'Teen game: the old teen cards are gone')
  check(/Make it yours/.test(await game(page).getByRole('heading', { level: 2 }).textContent() ?? '') && await game(page).getAttribute('data-step') === 'yours', 'game step 1: "Make it yours"')
  check(/Step 1 of 6/.test(await game(page).getByRole('progressbar', { name: 'Game progress' }).getAttribute('aria-valuetext') ?? ''), 'game: progress "Step 1 of 6"')
  check(await game(page).getByRole('radiogroup', { name: 'Pick an animal' }).getByRole('radio').count() >= 4 && await game(page).getByLabel('First name').isVisible(), 'game step 1: pick an animal, type a first name')
  check(await game(page).getByRole('button', { name: 'Back to Parent tour' }).isVisible() && await game(page).getByRole('button', { name: 'Skip this step' }).isVisible(), 'game: Back and Skip are there')

  await page.waitForTimeout(200)
  names = events.map((e) => e.p_event + (e.p_step ? `:${e.p_step}` : ''))
  check(names.filter((n) => n === 'start_card:game-yours').length === 1, 'track: start_card "game-yours" once when the game shows')
  check(names.filter((n) => n === 'start_cards_done').length === 1, 'track: start_cards_done still once for the visit')
  check(events.every((e) => e.p_role === 'visitor' && Object.keys(e).sort().join() === 'p_event,p_role,p_step' && (!e.p_step || /^[a-z_-]{0,24}$/.test(e.p_step))), 'track: counts only (event, role, step), steps the server accepts', JSON.stringify(events))

  // The three buttons and the small links.
  const parent = page.getByRole('link', { name: "I'm a parent" })
  const teen = page.getByRole('link', { name: "I'm a teen" })
  const demo = page.getByRole('link', { name: /I have a demo code/ })
  check(await parent.getAttribute('href') === '/parent/login', '"I\'m a parent" → /parent/login')
  check(await teen.getAttribute('href') === '/teen/join', '"I\'m a teen" → /teen/join on a new phone')
  check(await demo.getAttribute('href') === '/demo' && /example family/i.test(await demo.textContent() ?? ''), '"I have a demo code" → /demo, "an example family"')
  check(await page.locator('.st-links a[href="/legal/privacy"]').count() === 1 && await page.locator('a[href="/legal/teen_guide"]').count() === 1 && await page.locator('a[href="/legal"]').count() === 1, 'small links: Privacy policy, Teen guide, Legal documents')
  const small2 = await smallTargets(page)
  check(small2.length === 0, '44 px tap targets (teens)', small2.join('; '))
  await axe(page, 'teens, the game\'s first step')

  // Back to the parents: their deck kept its place and progress.
  await tab(page, 'Parent tour').click()
  check(await current(page, 'watch') && await panel(page, 'parents').locator('.st-dot.ok').count() === 4, 'back to "Parent tour": the same card, progress kept')

  // Back, dots, and swipes (parents' deck).
  await page.getByRole('button', { name: 'Back to the previous card' }).click()
  check(await current(page, 'control'), 'Back → card 3')
  await page.getByRole('button', { name: 'Card 1: How it works' }).click()
  check(await current(page, 'how') && await page.getByRole('button', { name: 'Card 1: How it works' }).getAttribute('aria-current') === 'true', 'dot 1 → card 1, marked current')
  await panel(page, 'parents').locator('.st-track').evaluate((t) => t.scrollTo({ left: t.clientWidth, behavior: 'smooth' }))
  check(await current(page, 'ways'), 'swiping the track moves to the next card')
  const cdp = await ctx.newCDPSession(page)
  const tb = await panel(page, 'parents').locator('.st-track').boundingBox()
  const y = Math.round(tb.y + 60), x0 = Math.round(tb.x + tb.width * 0.8)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] })
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - i * 25, y }] }); await page.waitForTimeout(16) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  check(await current(page, 'control', 5000), 'a finger swipe moves to card 3')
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
  check(reached && await page.evaluate(() => document.activeElement?.textContent) === 'Parent tour', 'Tab reaches the selected tab, "Parent tour"')
  check(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle) !== 'none', 'the tab shows a visible focus ring')
  await page.keyboard.press('ArrowRight')
  check(await page.evaluate(() => document.activeElement?.textContent) === 'Teen game' && await tab(page, 'Teen game').getAttribute('aria-selected') === 'true' && await gameShown(page), 'ArrowRight → "Teen game" focused, selected and shown')
  await page.keyboard.press('ArrowLeft')
  check(await page.evaluate(() => document.activeElement?.textContent) === 'Parent tour' && await current(page, 'how'), 'ArrowLeft → back to "Parent tour"')
  await page.keyboard.press('End')
  check(await tab(page, 'Teen game').getAttribute('aria-selected') === 'true', 'End → "Teen game"')
  await page.keyboard.press('Home')
  check(await tab(page, 'Parent tour').getAttribute('aria-selected') === 'true', 'Home → "Parent tour"')
  // Tab from the switch into the card: the How button comes first.
  await page.keyboard.press('Tab')
  check(await page.evaluate(() => document.activeElement?.classList.contains('st-act')), 'Tab from the switch → the card\'s "Approve" button')
  await page.keyboard.press('Enter')
  check(await waitText(card(page, 1, 'How it works').locator('.st-act').filter({ hasText: 'Approve the $100 milestone' })), 'Enter approves the task')
  check(await page.evaluate(() => document.activeElement?.classList.contains('st-act')), 'focus stays on the button')
  await page.keyboard.press('Enter')
  check(await waitText(card(page, 1, 'How it works').getByText(/^Done: \$100 is invested/)), 'Enter approves the milestone')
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
  // The game's animals work from the keyboard too.
  await tab(page, 'Teen game').click(); await gameShown(page)
  await game(page).getByRole('radio', { name: 'Owl' }).focus(); await page.keyboard.press('Space')
  check(await game(page).getByRole('radio', { name: 'Owl' }).getAttribute('aria-checked') === 'true', 'Space on an animal in the game picks it')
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
  await tab(page, 'Teen game').click(); await gameShown(page)
  await game(page).getByRole('radio', { name: 'Koala' }).click()
  check(await anims(page, '.gm *') === 0, 'reduced motion: the game keeps still')
  await game(page).getByRole('button', { name: 'Next' }).click()
  await game(page).getByRole('button', { name: /Mow the lawn/ }).click()
  check(await page.locator('.gm-fly').evaluateAll((f) => f.every((e) => getComputedStyle(e).display === 'none')) && await game(page).locator('.gm-count').textContent() === '10 seeds', 'reduced motion: no flying seeds; 10 seeds straight away')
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
    for (const name of ["I'm a parent", "I'm a teen", /I have a demo code/]) {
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
  const tabsOn = await page.getByRole('tab', { name: 'Teen game' }).boundingBox()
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
  // From 1000 px wide the cards sit beside the welcome picture instead of in the middle.
  if (w >= 700 && h >= 700) check(cardW <= 540 && (centred || w >= 1000), `${w}×${h}: cards ${w >= 1000 ? 'beside the picture' : 'centred'}, ${Math.round(cardW)} px wide (≤ 540)`)
  if (w > h && h <= 520) {
    const row = await page.locator('[data-card="how"] .st-card').evaluate((e) => getComputedStyle(e).flexDirection)
    check(row === 'row', `${w}×${h}: landscape cards put the picture beside the words`)
  }
  // Every card's words stay inside the card (both sides), and the How note fits its picture.
  for (const side of ['parents']) {
    const clipped = () => page.evaluate((s) => [...document.querySelectorAll(`#st-panel-${s} .st-card`)].flatMap((c) => {
      const cr = c.getBoundingClientRect()
      return [...c.querySelectorAll('.st-body *, .st-note, .st-count, .st-profile, .st-month')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > cr.right + 1 || r.left < cr.left - 1) }).map((e) => `${c.closest('[data-card]').dataset.card}: ${e.className || e.tagName}`)
    }), side)
    // A note that is still sliding in is outside its card for a moment on a slow machine.
    let clip = await clipped()
    for (let i = 0; clip.length && i < 16; i++) { await page.waitForTimeout(250); clip = await clipped() }
    check(clip.length === 0, `${w}×${h}: ${side}' card words stay inside their cards`, clip.slice(0, 5).join('; '))
  }
  await tab(page, 'Parent tour').click()
  await card(page, 1, 'How it works').locator('.st-act').click()
  check(await waitText(card(page, 1, 'How it works').locator('.st-count').filter({ hasText: '100 credits' })), `${w}×${h}: How it works plays`)
  // The teens' game fits too (its own sizes test is in stage13b-game.mjs).
  await tab(page, 'Teen game').click()
  check(await gameShown(page), `${w}×${h}: the game shows`)
  const gOver = await page.evaluate(() => { const r = document.querySelector('#st-panel-teens .gm').getBoundingClientRect(); return { page: document.documentElement.scrollWidth - innerWidth, l: r.left, r: innerWidth - r.right } })
  check(gOver.page <= 0 && gOver.l >= -0.5 && gOver.r >= -0.5, `${w}×${h}: the game fits the width`, JSON.stringify(gOver))
  await game(page).getByRole('button', { name: 'Next' }).click()
  await game(page).getByRole('button', { name: /Mow the lawn/ }).click()
  check(await waitText(game(page).locator('.gm-count').filter({ hasText: '10 seeds' })), `${w}×${h}: the game's chores work`)
  const small = await smallTargets(page)
  check(small.length === 0, `${w}×${h}: 44 px tap targets`, small.join('; '))
  await ctx.close()
}

// ------------------------------------------------------------------ 5. works offline (no sign-in; only the switch is kept, for the visit)
{
  const { ctx, page } = await open(390, 844)
  // On a phone the service worker has already saved the game; here it is loaded once while online.
  await tab(page, 'Teen game').click(); await gameShown(page)
  await tab(page, 'Parent tour').click()
  await ctx.setOffline(true)
  await card(page, 1, 'How it works').locator('.st-act').click()
  check(await waitText(card(page, 1, 'How it works').locator('.st-count').filter({ hasText: '100 credits' })), 'offline: the parent cards still work')
  await tab(page, 'Teen game').click()
  await game(page).getByRole('radio', { name: 'Koala' }).click()
  await game(page).getByRole('button', { name: 'Next' }).click()
  await game(page).getByRole('button', { name: /Mow the lawn/ }).click()
  check(await waitText(game(page).locator('.gm-count').filter({ hasText: '10 seeds' })), 'offline: the game still works')
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => /start|card|seed|onboard|side/i.test(k)))
  check(stored.length === 0, 'nothing about the cards is saved on the phone (localStorage)', stored.join())
  const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => /garden/i.test(k)))
  check(kept.every((k) => k === 'my-garden-name' || k === 'my-garden-animal'), `the game keeps only the teen's animal (and first name) on the phone: ${kept.join()}`)
  const session = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => /start|card|seed|side/i.test(k)))
  check(session.join() === 'start-side', `for this visit only, the switch (sessionStorage: ${session.join()})`)
  await ctx.close()
}

// The game was never loaded and the phone is offline: a short note and "Try again", which works once online.
{
  const { ctx, page } = await open(390, 844)
  await ctx.setOffline(true)
  await tab(page, 'Teen game').click()
  const again = panel(page, 'teens').getByRole('button', { name: 'Try again' })
  check(await waitText(again, 8000) && /needs the internet/.test(await panel(page, 'teens').textContent() ?? ''), 'offline, game not saved yet: "The game needs the internet the first time." and "Try again"')
  await ctx.setOffline(false)
  await again.click()
  check(await gameShown(page), 'back online: "Try again" loads the game')
  await ctx.close()
}

// ------------------------------------------------------------------ 6. the switch is remembered for the visit, and storage can fail
{
  const { ctx, page } = await open(390, 844)
  await tab(page, 'Teen game').click()
  await page.reload()
  await page.locator('.gm').waitFor({ timeout: 10000 })
  check(await tab(page, 'Teen game').getAttribute('aria-selected') === 'true' && await gameShown(page) && await page.locator('[data-side="parents"]').count() === 0, 'reload: "Teen game" is still chosen (and only the game is built)')
  const p2 = await ctx.newPage() // a new tab is a new visit
  await p2.goto(`${APP}/`)
  await p2.locator('[data-card="how"]').waitFor({ timeout: 10000 })
  check(await tab(p2, 'Parent tour').getAttribute('aria-selected') === 'true', 'a new tab starts on "Parent tour"')
  await ctx.close()
  const blocked = await open(390, 844, { init: () => { const no = () => { throw new Error('blocked') }; Storage.prototype.getItem = no; Storage.prototype.setItem = no } })
  check(await tab(blocked.page, 'Parent tour').getAttribute('aria-selected') === 'true', 'storage blocked: starts on "Parent tour"')
  await tab(blocked.page, 'Teen game').click()
  check(await gameShown(blocked.page), 'storage blocked: the switch still works (the game shows)')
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
