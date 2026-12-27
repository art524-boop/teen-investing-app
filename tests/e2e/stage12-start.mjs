// Start screen: first "I'm a parent" / "I'm a teen" (or a demo code); choosing opens the parent tour (four
// cards, the three ways to invest first) or the teens' garden game (played in full by stage13b-game.mjs) straight away, with
// the ways to join or log in along the bottom. Signed out.
// Every interaction, swipe, keyboard, screen reader announcements, funnel counts, axe, reduced
// motion, the phone's Back button, the lazy game, and no sideways scrolling from 320×568 to 1280×800.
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
  await page.locator('.st-choose').waitFor({ timeout: 20000 })
  if (opts.side !== null) await choose(page, opts.side ?? 'parent')
  return { ctx, page, events }
}
const panel = (page, side) => page.locator(`#st-panel-${side}`)
const card = (page, n, name) => page.getByRole('group', { name: `Card ${n} of 4: ${name}` })
const NAMES = ['Three ways to invest', 'Your teen learns how it works', 'Tasks and lessons earn credits', 'You stay in control']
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
const next = (page) => page.locator('.st-panel .st-slide.cur .st-next').click()
/** Choose "I'm a parent" or "I'm a teen" on the first screen and wait for what it opens. */
const choose = async (page, who) => {
  await page.getByRole('link', { name: `I'm a ${who}` }).click()
  await page.locator(who === 'parent' ? '[data-card="ways"]' : '#st-panel-teens').waitFor({ timeout: 10000 })
}
/** Back to the first screen: the Back arrow steps through the parent cards first. */
const leave = async (page) => {
  for (let i = 0; i < 5 && !await page.locator('.st-choose').isVisible(); i++) { await page.getByRole('link', { name: 'Back', exact: true }).click(); await page.waitForTimeout(400) }
  await page.locator('.st-choose').waitFor({ timeout: 5000 })
}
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
  const { ctx, page, events } = await open(390, 844, { side: null })
  check(new URL(page.url()).pathname === '/', 'signed out: the start screen stays on /')
  check(await page.getByRole('heading', { level: 1 }).isVisible(), `one h1: "${(await page.getByRole('heading', { level: 1 }).textContent())?.trim()}"`)
  check(await page.getByText(/practice money|made-up/i).count() === 0, 'no "practice money" or "made-up" wording')

  // The first screen only asks who is here: no tour and no game until a choice is made.
  check(await page.locator('[data-card], .gm').count() === 0, 'nothing opens before the choice')
  const demo = page.getByRole('link', { name: /I have a demo code/ })
  check(await demo.getAttribute('href') === '/demo', '"I have a demo code" → /demo')
  check(/^Parents invest\. Teens learn how it works\.$/.test((await page.getByRole('heading', { level: 1 }).textContent() ?? '').trim()), 'the first line says what the app is')
  check(await page.locator('.st-links a[href="/legal/privacy"]').count() === 1 && await page.locator('a[href="/legal/teen_guide"]').count() === 1 && await page.locator('a[href="/legal"]').count() === 1, 'small links: Privacy policy, Teen guide, Legal documents')
  const small0 = await smallTargets(page)
  check(small0.length === 0, '44 px tap targets (first screen)', small0.join('; '))

  // "I'm a parent" opens the parent tour straight away.
  await choose(page, 'parent')
  check(await page.getByRole('heading', { level: 1, name: 'Parent tour' }).isVisible() && await page.locator('.st-choose').count() === 0, '"I\'m a parent" opens the parent tour straight away')
  check(await page.evaluate(() => document.activeElement?.textContent) === 'Parent tour', 'the new heading takes focus, so a screen reader starts there')
  check(await page.locator('.gm').count() === 0, 'lazy: the teens\' game is not built (or loaded) for a parent')
  const joinP = page.locator('#st-start a')
  check((await joinP.evaluateAll((l) => l.map((x) => `${x.textContent} ${x.getAttribute('href')}`))).join() === 'Create account /parent/signup,Log in /parent/login', 'parent tour: "Create account" and "Log in" are there from the start')
  const deck = panel(page, 'parents').locator('section.st-deck')
  check(await deck.getAttribute('aria-roledescription') === 'carousel' && /for parents/.test(await deck.getAttribute('aria-label') ?? ''), 'the parent cards are a labelled carousel')
  for (const [n, name] of NAMES.map((x, i) => [i + 1, x])) {
    const g = card(page, n, name)
    check(await g.count() === 1 && await g.getAttribute('aria-roledescription') === 'card', `parents card ${n}: "Card ${n} of 4: ${name}"`)
  }
  check(await current(page, 'ways'), 'card 1 (Three ways to invest) is in view first; the others are inert')

  // Three ways to invest: all three on one page, each with an example, and nothing to tap to find them.
  const W = card(page, 1, NAMES[0])
  check((await W.locator('.st-ways b').allTextContents()).join() === 'Steady plan,Milestones,Invest now', 'Ways: all three show at once')
  check((await W.locator('.st-ways small').allTextContents()).every((x) => /^Example: \$\d/.test(x)) && await W.locator('.st-ways small').count() === 3, 'Ways: each has an example in dollars')
  check(/Use one, two or all three\. You choose the funds.*Values can fall\./.test(await W.textContent() ?? '') && await W.getByText(GENERAL_INFO).isVisible(), 'Ways: use any of them, values can fall, the general-information note')
  const bar = () => page.locator('#st-start a').first().evaluate((e) => e.classList.contains('pri'))
  check(!await bar() && await page.locator('.st-slide.cur .b.pri').count() === 1, 'one filled button: "Next: what your teen learns"')

  // Your teen learns: one question from the first lesson.
  await next(page)
  check(await current(page, 'learn'), 'Next → card 2 (Your teen learns) in view')
  check(await waitText(page.locator('[data-card="learn"] h2:focus')), 'Next: the new card\'s title takes focus')
  const L = card(page, 2, NAMES[1])
  check(!/It’s \$1,170/.test(await L.textContent() ?? ''), 'Learn: the answer is not given away')
  await L.getByRole('button', { name: '$390' }).click()
  check(await L.getByText('It’s $1,170.').isVisible() && await L.locator('.st-guess .right').textContent() === '$1,170 is right' && await L.locator('.st-guess .miss').textContent() === '$390', 'Learn: a wrong guess shows the right answer and why')
  check(/Not quite\. It’s \$1,170 a year/.test(await live(page)), `Learn: announced "${await live(page)}"`)
  check(/nothing for you to study/.test(await L.textContent() ?? '') && !/\bcourses?\b|\d+ lessons/i.test(await L.textContent() ?? ''), 'Learn: nothing for a parent to study, and no number of courses or lessons')

  // Tasks and lessons earn credits: approve the task (one tap) → credits fly → jar full; approve the milestone → planted.
  await next(page)
  check(await current(page, 'how'), 'Next → card 3 (Tasks and lessons earn credits) in view')
  const H = card(page, 3, NAMES[2])
  check(/Jamie ticked off “Mow the lawn”/.test(await H.locator('.st-note').textContent() ?? ''), 'How: the note says the teen, Jamie, ticked off "Mow the lawn"')
  check(!/Alex/.test(await panel(page, 'parents').textContent() ?? '') && /Jamie/.test(await page.locator('[data-card="control"] .st-prof-t').textContent() ?? ''), 'parent cards: the teen is "Jamie" (no "Alex", the parent\'s name in the demo), and the Control profile reads "Jamie"')
  check(!/unlock|level/i.test(await H.textContent() ?? ''), 'How: a milestone doesn\'t "unlock" lessons')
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
  await act.click()
  check(await page.locator('[data-card="how"] .st-fly-seed').count() === 1, 'How: a seed flies to the bed')
  check(await waitText(H.getByText('That’s one milestone.')), 'How: "That’s one milestone. Values can fall as well as rise."')
  check(await H.locator('.st-seedling').count() === 1 && await H.locator('.st-tag').textContent() === '$100 invested', 'How: a seedling is planted, tagged "$100 invested"')
  check(await H.locator('.st-count').textContent() === '0 credits' && await H.locator('.st-jar-how').evaluate((j) => { const r = j.querySelector('.st-count').getBoundingClientRect(), c = j.closest('.st-scene').getBoundingClientRect(); return r.left >= c.left && r.right <= c.right }), 'How: the jar starts again for the next level (0 credits, label inside the picture)')
  check(/\$100 is invested/.test(await live(page)), 'How: announced')
  await act.click()
  check(await H.locator('.st-count').textContent() === '90 credits' && (await act.textContent())?.trim() === 'Approve “Mow the lawn”', 'How: "See it again" starts from the beginning')

  // You stay in control: plain facts, and what the app asks for about a teen.
  await next(page)
  check(await current(page, 'control'), 'Next → card 4 (You stay in control) in view')
  const C = card(page, 4, NAMES[3])
  for (const f of ['Nothing is invested unless you set it up or approve it.', 'Your teen sees every dollar and can’t move any of it.', 'You can lock the parent side with a PIN.', 'No email, phone number, photos or location.']) check(await C.getByText(f).isVisible(), `Control: "${f}"`)
  const collect = (await C.getByRole('list', { name: 'What we ask for about your teen' }).locator('li').allTextContents()).map((t) => t.trim())
  check(collect.join() === 'Nickname,Age band,Avatar,Username', `Control: what we ask for: ${collect.join(', ')}`)
  check(!/tax file number|date of birth|legal name|identity/i.test(await C.textContent() ?? ''), 'Control: no identity details are mentioned')
  check(await C.locator('.st-next').count() === 0 && await bar(), 'last card: "Create account" is the filled button')
  const words = (await page.locator('main').textContent()) ?? ''
  check(!/buy more|invest more|birthday|streak|leaderboard|No ads|data stays in Australia/i.test(words) && await page.locator('.st-trust').count() === 0, 'no buy-more nudges, streaks or trust slogans')
  await axe(page, 'parents, all four cards played')
  const small1 = await smallTargets(page)
  check(small1.length === 0, '44 px tap targets (parents)', small1.join('; '))

  // Funnel counts so far: start_viewed once, each parent card once, start_cards_done once. No ids.
  await page.waitForTimeout(200)
  let names = events.map((e) => e.p_event + (e.p_step ? `:${e.p_step}` : ''))
  check(names.filter((n) => n === 'start_viewed').length === 1, 'track: start_viewed once')
  check(['ways', 'learn', 'how', 'control'].every((k) => names.filter((n) => n === `start_card:${k}`).length === 1), 'track: start_card once for each parent card')
  check(names.filter((n) => n === 'start_cards_done').length === 1, 'track: start_cards_done once (after the last card)')
  check(!names.some((n) => /start_card:game-/.test(n)), 'track: no game steps counted before the game is shown')
  const seconds = (Date.now() - t0) / 1000
  check(seconds < 40, `all four parent cards played in ${seconds.toFixed(1)} s (under 40 s)`)

  // The phone's Back button returns to the choice; "I'm a teen" opens the garden game (played step by step in stage13b-game.mjs).
  await page.goBack()
  check(await waitText(page.locator('.st-choose')) && await page.locator('[data-card]').count() === 0, 'the phone\'s Back button returns to the choice')
  await choose(page, 'teen')
  check(await page.getByRole('heading', { level: 1, name: 'Teen game' }).isVisible() && await panel(page, 'parents').count() === 0, '"I\'m a teen" opens the teen game straight away')
  check(await gameShown(page), 'Teen game: the garden game loads (lazily) and shows')
  check(await panel(page, 'teens').locator('[data-card], .st-deck').count() === 0, 'Teen game: the old teen cards are gone')
  check(/Make it yours/.test(await game(page).getByRole('heading', { level: 2 }).textContent() ?? '') && await game(page).getAttribute('data-step') === 'yours', 'game step 1: "Make it yours"')
  check(/Step 1 of 6/.test(await game(page).getByRole('progressbar', { name: 'Game progress' }).getAttribute('aria-valuetext') ?? ''), 'game: progress "Step 1 of 6"')
  check(await game(page).getByRole('radiogroup', { name: 'Pick an animal' }).getByRole('radio').count() >= 4 && await game(page).getByLabel('First name').isVisible(), 'game step 1: pick an animal, type a first name')
  check(await game(page).getByRole('button', { name: 'Back to the start' }).isVisible() && await game(page).getByRole('button', { name: 'Skip this step' }).isVisible(), 'game: Back and Skip are there')

  await page.waitForTimeout(200)
  names = events.map((e) => e.p_event + (e.p_step ? `:${e.p_step}` : ''))
  check(names.filter((n) => n === 'start_card:game-yours').length === 1, 'track: start_card "game-yours" once when the game shows')
  check(names.filter((n) => n === 'start_cards_done').length === 1, 'track: start_cards_done still once for the visit')
  check(events.every((e) => e.p_role === 'visitor' && Object.keys(e).sort().join() === 'p_event,p_role,p_step' && (!e.p_step || /^[a-z_-]{0,24}$/.test(e.p_step))), 'track: counts only (event, role, step), steps the server accepts', JSON.stringify(events))

  check((await page.locator('#st-start a').evaluateAll((l) => l.map((x) => `${x.textContent} ${x.getAttribute('href')}`))).join() === 'Join with a code /teen/join,Log in /teen/login', 'teen game: "Join with a code" and "Log in" are there from the start')
  const small2 = await smallTargets(page)
  check(small2.length === 0, '44 px tap targets (teens)', small2.join('; '))
  await axe(page, 'teens, the game\'s first step')

  // The game's own Back on step 1 returns to the choice; then the parent tour again.
  await game(page).getByRole('button', { name: 'Back to the start' }).click()
  check(await waitText(page.locator('.st-choose')), 'game step 1: Back returns to the choice')
  await choose(page, 'parent')
  await page.getByRole('button', { name: `Card 4: ${NAMES[3]}` }).click()
  await current(page, 'control')

  // Back, dots, and swipes (parents' deck).
  await page.getByRole('link', { name: 'Back', exact: true }).click()
  check(await current(page, 'how') && await page.locator('.st-choose').count() === 0, 'Back → card 3, not out of the tour')
  await page.getByRole('button', { name: `Card 1: ${NAMES[0]}` }).click()
  check(await current(page, 'ways') && await page.getByRole('button', { name: `Card 1: ${NAMES[0]}` }).getAttribute('aria-current') === 'true', 'dot 1 → card 1, marked current')
  await panel(page, 'parents').locator('.st-track').evaluate((t) => t.scrollTo({ left: t.clientWidth, behavior: 'smooth' }))
  check(await current(page, 'learn'), 'swiping the track moves to the next card')
  const cdp = await ctx.newCDPSession(page)
  const tb = await panel(page, 'parents').locator('.st-track').boundingBox()
  const y = Math.round(tb.y + 60), x0 = Math.round(tb.x + tb.width * 0.8)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] })
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - i * 25, y }] }); await page.waitForTimeout(16) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  check(await current(page, 'how', 5000), 'a finger swipe moves to card 3')
  await ctx.close()
}

// ------------------------------------------------------------------ 2. keyboard + axe before playing
{
  const { ctx, page } = await open(390, 844, { side: null })
  await axe(page, 'first screen')
  const tabTo = async (test, arg) => { for (let i = 0; i < 14; i++) { await page.keyboard.press('Tab'); if (await page.evaluate(test, arg)) return true } return false }
  let reached = await tabTo((t) => document.activeElement?.textContent?.startsWith(t), "I'm a parent")
  check(reached && await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle) !== 'none', 'Tab reaches "I\'m a parent", with a visible focus ring')
  await page.keyboard.press('Enter')
  check(await current(page, 'ways'), 'Enter opens the parent tour')
  await axe(page, 'fresh parent tour')
  const onNext = () => tabTo(() => document.activeElement?.classList.contains('st-next') ?? false)
  check(await onNext(), 'Tab from the heading reaches Next')
  check(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle) !== 'none', 'Next shows a visible focus ring')
  await page.keyboard.press('Enter')
  check(await current(page, 'learn') && await waitText(page.locator('[data-card="learn"] h2:focus')), 'Enter on Next → card 2, focus on its title')
  check(await tabTo(() => document.activeElement?.closest('.st-guess')), 'Tab → the first guess')
  await page.keyboard.press('Enter')
  check(await waitText(card(page, 2, NAMES[1]).getByText('It’s $1,170.')), 'Enter picks a guess')
  await onNext(); await page.keyboard.press('Enter')
  check(await current(page, 'how') && await waitText(page.locator('[data-card="how"] h2:focus')), 'Enter → card 3')
  check(/Card 3 of 4: Tasks and lessons earn credits/.test(await live(page)), `card change announced: "${await live(page)}"`)
  check(await tabTo(() => document.activeElement?.classList.contains('st-act')), 'Tab → the card\'s "Approve" button')
  await page.keyboard.press('Enter')
  check(await waitText(card(page, 3, NAMES[2]).locator('.st-act').filter({ hasText: 'Approve the $100 milestone' })), 'Enter approves the task')
  check(await page.evaluate(() => document.activeElement?.classList.contains('st-act')), 'focus stays on the button')
  await page.keyboard.press('Enter')
  check(await waitText(card(page, 3, NAMES[2]).getByText('That’s one milestone.')), 'Enter approves the milestone')
  await onNext(); await page.keyboard.press('Enter')
  check(await current(page, 'control'), 'Enter → card 4')
  check(await tabTo((t) => document.activeElement?.textContent === t, 'Create account'), 'Tab → "Create account"')
  // The game's animals work from the keyboard too.
  await leave(page); await choose(page, 'teen'); await gameShown(page)
  await game(page).getByRole('radio', { name: 'Owl' }).focus(); await page.keyboard.press('Space')
  check(await game(page).getByRole('radio', { name: 'Owl' }).getAttribute('aria-checked') === 'true', 'Space on an animal in the game picks it')
  await ctx.close()
}

// ------------------------------------------------------------------ 3. reduced motion: still pictures, just state changes
{
  const { ctx, page } = await open(390, 844, { reduced: true })
  await next(page); await next(page); await current(page, 'how')
  const H = card(page, 3, NAMES[2])
  await H.locator('.st-act').click()
  check(await page.locator('.st-fly').count() === 0 && await H.locator('.st-count').textContent() === '100 credits', 'reduced motion: no flying credits; the jar shows 100 straight away')
  await H.locator('.st-act').click()
  check(await page.locator('.st-fly-seed').count() === 0 && await H.locator('.st-seedling').count() === 1, 'reduced motion: the milestone is planted with no flight')
  const a1 = await anims(page, '.st-panel *')
  check(a1 === 0, `reduced motion: nothing loops (parents) (${a1})`)
  await leave(page); await choose(page, 'teen'); await gameShown(page)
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
  const { ctx, page } = await open(w, h, { side: null })
  // The first screen: both choices on screen without scrolling.
  const first = []
  for (const name of ["I'm a parent", "I'm a teen"]) { const x = await page.getByRole('link', { name }).boundingBox(); first.push(!!x && x.x >= 0 && x.x + x.width <= w + 0.5 && x.y >= 0 && x.y + x.height <= h + 0.5 && x.height >= 44) }
  check(first.every(Boolean) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w}×${h}: both choices on screen without scrolling, no sideways scroll`, first.join())
  await choose(page, 'parent')
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  check(over <= 0, `${w}×${h}: no horizontal page scroll (${over} px over)`)
  const sticky = (w < 700 && h > w) || (w > h && h <= 520) // phones: the buttons are a bar along the bottom
  const inView = async () => {
    const out = []
    for (const name of ['Create account', 'Log in']) {
      const l = page.getByRole('link', { name })
      if (!sticky) await l.scrollIntoViewIfNeeded()
      const r = await l.boundingBox()
      out.push(!!r && r.x >= 0 && r.x + r.width <= w + 0.5 && r.y >= 0 && r.y + r.height <= h + 0.5 && r.height >= 44 && await l.isVisible())
    }
    return out
  }
  let vis = await inView()
  check(vis.every(Boolean), `${w}×${h}: both buttons fully on screen${sticky ? ' without scrolling' : ' after scrolling'}, 44 px tall`, vis.join())
  await page.evaluate(() => scrollTo(0, 0))
  if (sticky) {
    // Scrolled to the middle and to the end, the bar is still whole.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2))
    vis = await inView()
    check(vis.every(Boolean), `${w}×${h}: the buttons stay on screen while scrolling`, vis.join())
    // Nothing in the card in view hides for good under the bar: the page scrolls far enough to show its last line.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    const hidden = await page.evaluate(() => {
      const bar = document.querySelector('#st-start').getBoundingClientRect()
      const c = document.querySelector('.st-panel .st-slide.cur .st-card').getBoundingClientRect()
      return c.bottom > bar.top + 1
    })
    check(!hidden, `${w}×${h}: scrolled down, the whole card clears the button bar`)
    await page.evaluate(() => scrollTo(0, 0))
  }
  const cardW = await page.locator('[data-card="ways"] .st-card').evaluate((e) => e.getBoundingClientRect().width)
  const centred = await page.locator('[data-card="ways"] .st-card').evaluate((e) => { const r = e.getBoundingClientRect(); return Math.abs(r.x + r.width / 2 - innerWidth / 2) < 2 })
  // From 1000 px wide the cards sit beside the welcome picture instead of in the middle.
  if (w >= 700 && h >= 700) check(cardW <= 540 && (centred || w >= 1000), `${w}×${h}: cards ${w >= 1000 ? 'beside the picture' : 'centred'}, ${Math.round(cardW)} px wide (≤ 540)`)
  if (w > h && h <= 520) {
    const beside = await page.locator('[data-card="how"] .st-card').evaluate((e) => e.querySelector('.st-scene').getBoundingClientRect().right <= e.querySelector('.st-body').getBoundingClientRect().left + 1)
    check(beside, `${w}×${h}: landscape cards put the picture beside the words`)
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
  await page.getByRole('button', { name: `Card 3: ${NAMES[2]}` }).click(); await current(page, 'how')
  await card(page, 3, NAMES[2]).locator('.st-act').click()
  check(await waitText(card(page, 3, NAMES[2]).locator('.st-count').filter({ hasText: '100 credits' })), `${w}×${h}: the credits card plays`)
  // The teens' game fits too (its own sizes test is in stage13b-game.mjs).
  await leave(page); await choose(page, 'teen')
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

// ------------------------------------------------------------------ 5. works offline (no sign-in, nothing saved)
{
  const { ctx, page } = await open(390, 844)
  // On a phone the service worker has already saved the game; here it is loaded once while online.
  await leave(page); await choose(page, 'teen'); await gameShown(page)
  await leave(page); await choose(page, 'parent')
  await ctx.setOffline(true)
  await next(page); await next(page); await current(page, 'how')
  await card(page, 3, NAMES[2]).locator('.st-act').click()
  check(await waitText(card(page, 3, NAMES[2]).locator('.st-count').filter({ hasText: '100 credits' })), 'offline: the parent cards still work')
  await leave(page); await choose(page, 'teen')
  await game(page).getByRole('radio', { name: 'Koala' }).click()
  await game(page).getByRole('button', { name: 'Next' }).click()
  await game(page).getByRole('button', { name: /Mow the lawn/ }).click()
  check(await waitText(game(page).locator('.gm-count').filter({ hasText: '10 seeds' })), 'offline: the game still works')
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => /start|card|seed|onboard|side/i.test(k)))
  check(stored.length === 0, 'nothing about the cards is saved on the phone (localStorage)', stored.join())
  const kept = await page.evaluate(() => Object.keys(localStorage).filter((k) => /garden/i.test(k)))
  check(kept.every((k) => k === 'my-garden-name' || k === 'my-garden-animal'), `the game keeps only the teen's animal (and first name) on the phone: ${kept.join()}`)
  const session = await page.evaluate(() => Object.keys(sessionStorage).filter((k) => /start|card|seed|side/i.test(k)))
  check(session.length === 0, 'nothing is saved for the visit either (sessionStorage)', session.join())
  await ctx.close()
}

// The game was never loaded and the phone is offline: a short note and "Try again", which works once online.
{
  const { ctx, page } = await open(390, 844)
  await ctx.setOffline(true)
  await leave(page); await choose(page, 'teen')
  const again = panel(page, 'teens').getByRole('button', { name: 'Try again' })
  check(await waitText(again, 8000) && /needs the internet/.test(await panel(page, 'teens').textContent() ?? ''), 'offline, game not saved yet: "The game needs the internet the first time." and "Try again"')
  await ctx.setOffline(false)
  await again.click()
  check(await gameShown(page), 'back online: "Try again" loads the game')
  await ctx.close()
}

// ------------------------------------------------------------------ 6. the choice is in the address; a phone that has logged in before; storage can fail
{
  const { ctx, page } = await open(390, 844, { side: 'teen' })
  await gameShown(page)
  await page.reload()
  check(await gameShown(page) && await page.locator('[data-side="parents"]').count() === 0, 'reload: the teen game is still open')
  const p2 = await ctx.newPage()
  await p2.goto(`${APP}/`)
  check(await waitText(p2.locator('.st-choose'), 10000), 'opening the app again asks "parent or teen" again')
  await ctx.close()
  const known = await open(390, 844, { side: 'teen', init: () => localStorage.setItem('lastSide', 'teen') })
  check(await known.page.locator('#st-start a').first().textContent() === 'Log in', 'a teen who has logged in on this phone before: "Log in" comes first')
  await known.ctx.close()
  const blocked = await open(390, 844, { side: 'teen', init: () => { const no = () => { throw new Error('blocked') }; Storage.prototype.getItem = no; Storage.prototype.setItem = no } })
  check(await gameShown(blocked.page), 'storage blocked: choosing still works (the game shows)')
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
  await page.locator('.st-choose').waitFor({ timeout: 15000 })
  const ms = Date.now() - t
  check(ms < 2500, `slow server: the choice shows in ${ms} ms (it doesn't wait for the server)`)
  await choose(page, 'parent')
  await page.getByRole('button', { name: `Card 3: ${NAMES[2]}` }).click(); await current(page, 'how')
  await card(page, 3, NAMES[2]).locator('.st-act').click()
  check(await waitText(card(page, 3, NAMES[2]).locator('.st-count').filter({ hasText: '100 credits' })), 'slow server: the cards play')
  await ctx.close()
}

check(errors.length === 0, 'no page errors', errors.join('\n       '))
await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
