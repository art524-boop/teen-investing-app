// Start screen, "For teens" (Stage 13b): the one-minute "build your garden" game. Signed out.
// Tap-only play-through, drag and swipe, keyboard, Back and Skip on every step, progress dots,
// screen-reader names and announcements, the first name staying on the phone (never in a request),
// sound only after a tap, vibration, reduced motion (still pictures), the share sheet link, the
// invite-code button, and every size from 320×568 to tablets in both orientations.
// Saves the 390×844 screenshots of each step to $SHOTS (default: tests/e2e/.tmp/game-shots).
//
// Run: npm run build && npm run preview, then
//   APP=http://localhost:4173 node tests/e2e/stage13b-game.mjs
// Needs no account and writes nothing: funnel calls are answered by the test, not the database.
import './lib/guard.mjs'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const APP = process.env.APP ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS ?? 'tests/e2e/.tmp/game-shots'
mkdirSync(SHOTS, { recursive: true })
let fails = 0
const check = (c, m, extra = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} | ${m}${extra && !c ? `\n       ${extra}` : ''}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const errors = []
const AXE = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']
const NAME = 'Zelda'
const STEPS = ['yours', 'earn', 'learn', 'plant', 'grow', 'finish']

/** Records sound, vibration and share calls in window.__rec (set up before the page's own code runs). */
function recorders() {
  window.__rec = { audio: 0, vibrate: 0, share: [] }
  const A = window.AudioContext
  if (A) window.AudioContext = class extends A { constructor(...a) { super(...a); window.__rec.audio++ } }
  navigator.vibrate = () => { window.__rec.vibrate++; return true }
  navigator.share = async (d) => { window.__rec.share.push(d) }
  try { localStorage.setItem('track-in-tests', '1') } catch { /* */ }
}

/** A signed-out phone on the start screen. Every request is listed (to check the name never leaves). */
async function open(w, h, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: opts.dsf ?? 1, hasTouch: w < 900, isMobile: w < 900, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' })
  await ctx.addInitScript(recorders)
  if (opts.init) await ctx.addInitScript(opts.init)
  const page = await ctx.newPage()
  const events = [], requests = []
  page.on('request', (r) => requests.push({ url: r.url(), body: r.postData() ?? '' }))
  await page.route('**/rest/v1/rpc/track_onboarding', async (r) => { try { events.push(r.request().postDataJSON()) } catch { /* */ } await r.fulfill({ status: 204, body: '' }) })
  page.on('pageerror', (e) => errors.push(`${w}×${h}: ${e.message}`))
  await page.goto(`${APP}/${opts.query ?? ''}`)
  await page.locator('[data-card="how"], .gm').first().waitFor({ timeout: 20000 })
  return { ctx, page, events, requests }
}
const teens = async (page) => { await page.getByRole('tab', { name: 'For teens' }).click(); await page.locator('.gm').waitFor({ timeout: 10000 }) }
const onStep = (page, key, timeout = 3000) => page.waitForFunction((k) => document.querySelector('.gm')?.getAttribute('data-step') === k, key, { timeout }).then(() => true, () => false)
const btn = (page, name) => page.locator('.gm').getByRole('button', { name, exact: true })
const next = (page) => btn(page, 'Next').click()
const live = (page) => page.locator('.gm > [aria-live="polite"]').textContent().then((t) => (t ?? '').trim())
const progress = (page) => page.getByRole('progressbar', { name: 'Game progress' })
/** Our own words on the screen (the spec's chore names and finish buttons are not counted). */
const words = (page) => page.evaluate(() => [...document.querySelectorAll('.gm-body h2, .gm-words, .gm-name > span, .gm-tf button, .gm-years-l, .gm-said, #gm-q, .gm-eg')]
  .filter((e) => e.getBoundingClientRect().width > 0 && !(e.tagName === 'H2' && document.querySelector('.gm')?.dataset.step === 'finish'))
  .map((e) => e.textContent).join(' ').replace(/[←→]/g, ' ').split(/\s+/).filter(Boolean).length)
const anims = (page) => page.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.gm') && a.playState === 'running').length)
const axe = async (page, what) => {
  const ax = await new AxeBuilder({ page }).include('.gm').withTags(AXE).analyze()
  check(ax.violations.length === 0, `axe: no violations (${what})`, ax.violations.map((v) => `${v.id}: ${v.nodes.length} ${v.nodes[0]?.target}`).join(', '))
}
const unnamed = (page) => page.evaluate(() => [...document.querySelectorAll('.gm button, .gm a, .gm input, .gm [role=slider], .gm [tabindex="0"]')]
  .filter((e) => { const n = (e.getAttribute('aria-label') ?? '') || (e.getAttribute('aria-labelledby') ? 'x' : '') || (e.closest('label')?.textContent ?? '') || e.textContent; return !n.trim() })
  .map((e) => e.outerHTML.slice(0, 60)))
const small = (page) => page.evaluate(() => [...document.querySelectorAll('.gm button, .gm a, .gm input, .gm [role=slider]')]
  .map((e) => { const r = e.getBoundingClientRect(); return { t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 24), w: r.width, h: r.height } })
  .filter((r) => r.w > 0 && (r.w < 44 || r.h < 44)).map((r) => `${r.t} ${Math.round(r.w)}×${Math.round(r.h)}`))
const settle = (page, ms = 1300) => page.waitForTimeout(ms)
const shot = async (page, name) => { await settle(page); await page.screenshot({ path: `${SHOTS}/${name}.png` }) }

// Each step's own checks, shared by the play-throughs: Back and Skip there, dots, our words under 10.
async function common(page, i, what) {
  const k = STEPS[i]
  check(await progress(page).getAttribute('aria-valuenow') === String(i + 1) && await page.locator('.gm-dots i').count() === 6 && await page.locator('.gm-dots i.on').count() === 1
    && await page.locator('.gm-dots i.ok').count() === i, `${what}: step ${i + 1} (${k}): progress ${i + 1} of 6, dot ${i + 1} on, ${i} done`)
  const back = page.locator('.gm-back'), skip = page.locator('.gm-skip')
  check(await back.isVisible() && await back.isEnabled() && await skip.isVisible() && await skip.isEnabled(), `${what}: step ${i + 1}: Back and Skip are there`)
  const n = await words(page)
  check(n < 10, `${what}: step ${i + 1}: ${n} words of our own text (under 10)`)
}

// ------------------------------------------------------------------ 1. taps only, 390×844 (and the screenshots)
{
  const t0 = Date.now()
  const { ctx, page, events, requests } = await open(390, 844, { dsf: 2 })
  check(await page.locator('.gm').count() === 0 && !requests.some((r) => /\/Game-[\w-]+\.js/.test(r.url)), 'lazy: the game is not loaded until "For teens" is chosen')
  await teens(page)
  check(requests.some((r) => /\/Game-[\w-]+\.js/.test(r.url)), 'the game loads when "For teens" is chosen')
  check(await page.locator('#st-panel-teens .st-deck, #st-panel-teens [data-card]').count() === 0, 'the old "For teens" cards are gone')
  check(/Showing the garden game for teens/.test(await page.locator('.st-say').textContent() ?? ''), 'the switch is announced')
  check((await page.locator('.gm').getAttribute('aria-label'))?.includes('game'), 'the game is a labelled region')
  check(await page.evaluate(() => window.__rec.audio) === 0, 'no sound before a tap (no audio made yet)')

  // 1. Make it yours: an animal bounces in; the sign shows the name.
  await common(page, 0, 'taps')
  check(await page.getByRole('heading', { name: 'Make it yours' }).isVisible(), '1: "Make it yours"')
  const animals = page.getByRole('radiogroup', { name: 'Pick an animal' }).getByRole('radio')
  check(await animals.count() === 6, `1: six garden animals to pick (${(await animals.evaluateAll((a) => a.map((e) => e.getAttribute('aria-label')))).join(', ')})`)
  check(await btn(page, 'Next').isEnabled(), '1: Next works without a name (the name is optional)')
  await page.getByRole('radio', { name: 'Koala' }).click()
  check(await page.getByRole('radio', { name: 'Koala' }).getAttribute('aria-checked') === 'true' && await page.locator('.gm-av').locator('svg').count() === 1, '1: Koala picked: it shows in the garden')
  check(await page.locator('.gm-av').evaluate((e) => getComputedStyle(e).animationName) === 'gm-bounce', '1: the animal bounces in')
  check(await page.evaluate(() => window.__rec.audio) === 1, '1: sound starts only after the first tap')
  await page.getByLabel('First name').fill(`${NAME}9!`)
  check(await page.getByLabel('First name').inputValue() === NAME, '1: the name keeps letters only')
  check((await page.locator('.gm-sign svg').innerHTML()).includes(`${NAME}'s garden`), `1: the garden sign shows "${NAME}'s garden"`)
  check(await page.evaluate(() => localStorage.getItem('my-garden-name')) === NAME && await page.evaluate(() => localStorage.getItem('my-garden-animal')) === 'koala', '1: name and animal kept on this phone (localStorage)')
  await axe(page, 'step 1')
  await shot(page, '1-yours')
  await next(page)

  // 2. Earn: three chore bubbles; each tap sends seeds to the jar and buzzes.
  check(await onStep(page, 'earn'), '2: Next → Earn')
  check(await page.waitForFunction(() => document.activeElement?.tagName === 'H2', null, { timeout: 2000 }).then(() => true, () => false) && /Step 2 of 6: Earn/.test(await live(page)), `2: focus moves to the heading; announced "${await live(page)}"`)
  await common(page, 1, 'taps')
  check(await btn(page, 'Next').isDisabled(), '2: Next waits until the chores are done')
  const bubbles = page.getByRole('group', { name: 'Chores: tap each one' }).getByRole('button')
  check((await bubbles.allTextContents()).join('|') === 'Mow the lawn|Walk the dog|Help with dinner', '2: three bubbles: Mow the lawn, Walk the dog, Help with dinner')
  await settle(page, 1000)
  await bubbles.nth(0).click()
  check(await page.locator('.gm-fly').count() >= 3, '2: seeds fly into the jar')
  for (const k of [1, 2]) { await bubbles.nth(k).click(); await page.waitForTimeout(100) }
  check((await bubbles.evaluateAll((e) => e.map((x) => x.getAttribute('aria-pressed')))).join() === 'true,true,true', '2: each chore marked done')
  check(await page.locator('.gm-count').filter({ hasText: '30 seeds' }).waitFor({ timeout: 3000 }).then(() => true, () => false), '2: the jar fills: 30 seeds')
  check(await page.evaluate(() => window.__rec.vibrate) === 3, '2: a buzz for each chore (where supported)')
  check(/Your jar is full/.test(await live(page)), '2: "Your jar is full!" announced')
  await axe(page, 'step 2')
  await shot(page, '2-earn')
  await next(page)

  // 3. Learn: one card, true or false (buttons here); right → an owl brings bonus seeds.
  check(await onStep(page, 'learn'), '3: Next → Learn')
  await common(page, 2, 'taps')
  check(await page.locator('#gm-q').textContent() === 'An ETF holds lots of companies', '3: the card says "An ETF holds lots of companies"')
  check(await page.getByRole('group', { name: 'An ETF holds lots of companies' }).getAttribute('aria-roledescription') === 'swipe card', '3: a labelled swipe card')
  await btn(page, 'True →').click()
  check(await page.getByText('Right! Bonus seeds.').isVisible() && await page.locator('.gm-owl').isVisible(), '3: right: "Right! Bonus seeds." and an owl drops in')
  check(await page.locator('.gm-count').filter({ hasText: '35 seeds' }).waitFor({ timeout: 3000 }).then(() => true, () => false), '3: the owl\'s bonus: 35 seeds')
  await axe(page, 'step 3')
  await shot(page, '3-learn')
  await next(page)

  // 4. Plant: tap the seed (the tap way); it sprouts and a kookaburra laughs.
  check(await onStep(page, 'plant'), '4: Next → Plant')
  await common(page, 3, 'taps')
  check(await page.locator('.gm-jar.full').count() === 1 && await page.getByText('Drag or tap the seed').isVisible(), '4: the jar is full; "Drag or tap the seed"')
  await page.getByRole('button', { name: /Seed: tap to plant/ }).click()
  check(await page.locator('.gm-plant').count() === 1 && await page.locator('.gm-kooka').isVisible() && await page.getByText('It sprouted!').isVisible(), '4: planted: it sprouts, the kookaburra arrives')
  check(await page.locator('.gm-kooka .head').evaluate((e) => getComputedStyle(e).animationName) === 'gm-laugh', '4: the kookaburra laughs')
  await axe(page, 'step 4')
  await shot(page, '4-plant')
  await next(page)

  // 5. Grow: 1, 3, 5 years (buttons here); the plant becomes a tree; animals arrive.
  check(await onStep(page, 'grow'), '5: Next → Grow')
  await common(page, 4, 'taps')
  check(await page.locator('.gm-eg').filter({ hasText: 'Example, not a promise.' }).isVisible(), '5: labelled "Example, not a promise."')
  const tree = () => page.locator('.gm-plant svg').innerHTML()
  const t0h = await tree()
  await btn(page, '1 year').click()
  const t1 = await tree()
  await btn(page, '3 years').click()
  check(await page.locator('.gm-vis').count() === 2, '5: at 3 years, a fairy-wren and a butterfly arrive')
  await btn(page, '5 years').click()
  const t5 = await tree()
  check(t0h !== t1 && t1 !== t5, '5: the plant grows at each step')
  check(await page.locator('.gm-vis').count() === 4 && await page.getByRole('slider', { name: /Sun/ }).getAttribute('aria-valuenow') === '5', '5: at 5 years a tree, 4 animals; the sun moved across the sky')
  check(/5 years/.test(await live(page)) && /not a promise/.test(await live(page)), '5: announced, as an example')
  await axe(page, 'step 5')
  await shot(page, '5-grow')
  await next(page)

  // 6. Finish.
  check(await onStep(page, 'finish'), '6: Next → finish')
  await common(page, 5, 'taps')
  check(await page.getByRole('heading', { name: `${NAME}'s garden is ready` }).isVisible(), `6: "${NAME}'s garden is ready"`)
  const share = btn(page, 'Ask my parent to set it up'), code = page.locator('.gm').getByRole('link', { name: 'I have an invite code' })
  check(await share.isVisible() && await code.isVisible(), '6: "Ask my parent to set it up" and "I have an invite code"')
  check(await code.getAttribute('href') === '/teen/join', '6: "I have an invite code" → the teen join page')
  await axe(page, 'step 6')
  await shot(page, '6-finish')
  await share.click()
  const shared = await page.evaluate(() => window.__rec.share)
  check(shared.length === 1 && shared[0].url === `${new URL(APP).origin}/?for=parents`, `6: the share sheet opens with the start page, parent view (${shared[0]?.url})`)
  check(!JSON.stringify(shared).includes(NAME), '6: the shared message has no name in it')
  check(await page.getByRole('status').filter({ hasText: 'Sent.' }).isVisible(), '6: "Sent" shown, with what happens next')
  const seconds = (Date.now() - t0) / 1000
  check(seconds < 60, `played with taps only in ${seconds.toFixed(1)} s, screenshots included (under 60 s)`)
  check(await unnamed(page).then((u) => u.length === 0), 'every control has a name')
  const sm = await small(page)
  check(sm.length === 0, '44 px tap targets', sm.join('; '))

  // Funnel: one count per step, then "cards done"; counts only, never the name.
  await page.waitForTimeout(300)
  const names = events.map((e) => e.p_event + (e.p_step ? `:${e.p_step}` : ''))
  check(STEPS.every((k) => names.filter((n) => n === `start_card:game-${k}`).length === 1), 'track: start_card once per game step')
  check(names.filter((n) => n === 'start_cards_done').length === 1, 'track: start_cards_done once (finish shown)')
  const leaks = requests.filter((r) => r.url.includes(NAME) || r.body.includes(NAME))
  check(leaks.length === 0, `the name is in none of the ${requests.length} requests (URLs or bodies)`, leaks.map((r) => r.url).join(', '))

  // The invite-code button goes to the join page.
  await code.click()
  check(await page.waitForURL('**/teen/join', { timeout: 8000 }).then(() => true, () => false), '6: "I have an invite code" opens the join page')
  await ctx.close()
}

// ------------------------------------------------------------------ 2. drag, swipe and keyboard; the wrong answer
{
  const { ctx, page } = await open(390, 844, { dsf: 2, query: '?for=teens' })
  check(await page.getByRole('tab', { name: 'For teens' }).getAttribute('aria-selected') === 'true', 'a "?for=teens" link opens the teen side')
  check(await page.getByLabel('First name').inputValue() === '', 'a new phone starts with no name')
  await page.getByRole('radio', { name: 'Owl' }).click()
  await page.getByLabel('First name').fill('Mia')
  await page.getByLabel('First name').press('Enter')
  check(await onStep(page, 'earn'), 'Enter in the name box → next step')
  for (const b_ of await page.getByRole('group', { name: 'Chores: tap each one' }).getByRole('button').all()) await b_.click()
  await next(page)
  // Swipe left = false: the wrong answer, a friendly reason, then carry on.
  const card = page.locator('.gm-swipe')
  const r = await card.boundingBox()
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down()
  for (let i = 1; i <= 8; i++) { await page.mouse.move(r.x + r.width / 2 - i * 15, r.y + r.height / 2); await page.waitForTimeout(16) }
  await page.mouse.up()
  check(await page.getByText('Not quite: one ETF holds many companies.').isVisible(), 'swipe left: "Not quite: one ETF holds many companies."')
  await page.waitForTimeout(1300)
  check(await page.locator('.gm-owl').count() === 0 && await page.locator('.gm-count').textContent() === '30 seeds', `wrong: no bonus, nothing lost (${await page.locator('.gm-count').textContent()})`)
  check(await btn(page, 'Next').isEnabled() && /Tap Next to keep going/.test(await live(page)), 'wrong: Next to carry on; the reason is announced')
  check(await words(page) < 10, 'wrong: under 10 words')
  await shot(page, '3b-wrong')
  // Back and forth keeps what was done.
  await page.locator('.gm-back').click()
  check(await onStep(page, 'earn') && await page.locator('.gm-count').textContent() === '30 seeds', 'Back → Earn, chores still done')
  await next(page); await next(page)
  // Drag the seed into the bed.
  check(await onStep(page, 'plant'), 'on to Plant')
  const s = await page.locator('.gm-seed').boundingBox(), bd = await page.locator('.gm-bed').boundingBox()
  await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2); await page.mouse.down()
  for (let i = 1; i <= 10; i++) { await page.mouse.move(s.x + s.width / 2 + (bd.x + bd.width / 2 - s.x - s.width / 2) * i / 10, s.y + s.height / 2 + (bd.y + bd.height / 2 - s.y - s.height / 2) * i / 10); await page.waitForTimeout(16) }
  await page.mouse.up()
  check(await page.locator('.gm-plant').count() === 1 && await page.locator('.gm-kooka').count() === 1, 'drag the seed into the bed: planted')
  await next(page)
  // Drag the sun across the sky.
  const sun = page.getByRole('slider', { name: /Sun/ })
  const sb = await sun.boundingBox(), sky = await page.locator('.gm-sky').boundingBox()
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2); await page.mouse.down()
  for (let i = 1; i <= 12; i++) { await page.mouse.move(sb.x + (sky.x + sky.width * 0.9 - sb.x) * i / 12, sb.y + sb.height / 2); await page.waitForTimeout(16) }
  await page.mouse.up()
  check(await sun.getAttribute('aria-valuenow') === '5' && await page.locator('.gm-vis').count() === 4, 'drag the sun across the sky: 5 years')
  await sun.focus(); await page.keyboard.press('Home')
  check(await sun.getAttribute('aria-valuenow') === '0' && await sun.getAttribute('aria-valuetext') === 'Now', 'keyboard: Home on the sun → now')
  await page.keyboard.press('ArrowRight')
  check(await sun.getAttribute('aria-valuetext') === '1 year', 'keyboard: → on the sun → 1 year')
  await page.keyboard.press('End')
  check(await btn(page, 'Next').isEnabled(), 'keyboard: End → 5 years, Next ready')
  await next(page)
  check(await page.getByRole('heading', { name: "Mia's garden is ready" }).isVisible(), "finish: \"Mia's garden is ready\"")
  await ctx.close()
}

// ------------------------------------------------------------------ 3. keyboard: the swipe card, Back to parents, Skip all the way
{
  const { ctx, page } = await open(390, 844, { query: '?for=teens' })
  await page.locator('.gm-back').click()
  check(await page.getByRole('tab', { name: 'For parents' }).getAttribute('aria-selected') === 'true' && await page.locator('.gm-back').isHidden(), 'step 1: Back → "For parents"')
  await teens(page)
  await page.locator('.gm-skip').click()
  check(await onStep(page, 'earn'), 'Skip on step 1 → Earn')
  await page.locator('.gm-skip').click()
  check(await onStep(page, 'learn') && await page.locator('.gm-count').textContent() === '30 seeds', 'Skip on Earn → Learn, the jar filled for you')
  await page.locator('.gm-swipe').focus()
  await page.keyboard.press('ArrowRight')
  check(await page.getByText('Right! Bonus seeds.').isVisible(), 'keyboard: → on the swipe card answers "true"')
  await page.locator('.gm-back').click(); await next(page)
  check(await page.getByText('Right! Bonus seeds.').isVisible(), 'the answer stays when you come back')
  await page.locator('.gm-skip').click()
  check(await onStep(page, 'plant'), 'Skip on Learn → Plant')
  await page.locator('.gm-skip').click()
  check(await onStep(page, 'grow') && await page.locator('.gm-plant').count() === 1, 'Skip on Plant → Grow, planted for you')
  await page.locator('.gm-skip').click()
  check(await onStep(page, 'finish') && await page.locator('.gm-vis').count() === 4 && await page.getByRole('heading', { name: 'Your garden is ready' }).isVisible(), 'Skip on Grow → finish: the full garden; no name → "Your garden is ready"')
  await page.locator('.gm-skip').click()
  check(await page.evaluate(() => document.activeElement?.textContent?.trim()) === "I'm a parent", 'Skip on the finish → the start buttons')
  for (const k of ['grow', 'plant', 'learn', 'earn', 'yours']) { await page.locator('.gm-back').click(); check(await onStep(page, k), `Back → ${k}`) }
  // Tab order reaches every control; focus is visible.
  await page.locator('.gm-skip').click(); await page.locator('.gm-back').click() // to Earn and back
  await page.getByRole('radio', { name: 'Owl' }).focus(); await page.keyboard.press('Enter')
  check(await page.getByRole('radio', { name: 'Owl', checked: true }).waitFor({ timeout: 3000 }).then(() => true, () => false), 'keyboard: Enter picks an animal')
  check(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle) !== 'none', 'focus is visible')
  // No share sheet: the link is copied instead.
  await ctx.close()
  const nos = await open(390, 844, { query: '?for=teens', init: () => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); navigator.clipboard.writeText = async (t) => { window.__copied = t } } })
  for (let i = 0; i < 5; i++) await nos.page.locator('.gm-skip').click()
  await btn(nos.page, 'Ask my parent to set it up').click()
  const copied = await nos.page.evaluate(() => window.__copied)
  check(copied === `${new URL(APP).origin}/?for=parents` && await nos.page.getByText('Link copied. Send it to your parent.').isVisible(), `no share sheet: the link is copied, "Link copied." (${copied})`)
  await nos.ctx.close()
  // The shared link opens the parents' side.
  const par = await open(390, 844, { query: '?for=parents' })
  check(await par.page.getByRole('tab', { name: 'For parents' }).getAttribute('aria-selected') === 'true' && await par.page.locator('[data-card="how"]').count() === 1, 'the shared link ("?for=parents") opens the parent view')
  await par.ctx.close()
}

// ------------------------------------------------------------------ 4. reduced motion: still pictures, nothing flies
{
  const { ctx, page } = await open(390, 844, { reduced: true, query: '?for=teens' })
  await page.getByRole('radio', { name: 'Frog' }).click()
  check(await anims(page) === 0 && await page.locator('.gm-av').evaluate((e) => getComputedStyle(e).animationName) === 'none', 'reduced motion: the animal appears without bouncing')
  await next(page)
  for (const b_ of await page.getByRole('group', { name: 'Chores: tap each one' }).getByRole('button').all()) await b_.click()
  check(await page.locator('.gm-fly').count() === 0 && await page.locator('.gm-count').textContent() === '30 seeds', 'reduced motion: no flying seeds; 30 seeds straight away')
  check(await page.evaluate(() => window.__rec.vibrate) === 0, 'reduced motion: no buzzing')
  check(await anims(page) === 0, 'reduced motion: the bubbles keep still')
  await next(page)
  await btn(page, 'True →').click()
  check(await page.locator('.gm-owl').isVisible() && await page.locator('.gm-count').textContent() === '35 seeds' && await anims(page) === 0, 'reduced motion: the owl is a still picture; 35 seeds')
  await next(page)
  await page.getByRole('button', { name: /Seed/ }).click()
  check(await page.locator('.gm-kooka').isVisible() && await anims(page) === 0, 'reduced motion: the kookaburra is still')
  await next(page)
  await btn(page, '5 years').click()
  check(await page.locator('.gm-vis').count() === 4 && await anims(page) === 0, 'reduced motion: the tree and animals appear, nothing moves')
  const t = await page.evaluate(() => [...document.querySelectorAll('.gm *')].filter((e) => { const c = getComputedStyle(e); return c.animationName !== 'none' || (c.transitionDuration !== '0s' && c.transitionProperty !== 'none' && c.transitionDuration.split(',').some((d) => parseFloat(d) > 0)) }).length)
  check(t === 0, `reduced motion: no element has an animation or transition (${t})`)
  await next(page)
  await axe(page, 'reduced motion, finish')
  await ctx.close()
}

// ------------------------------------------------------------------ 5. sizes: no sideways scroll; dots, Back, Next and Skip on screen at every step
for (const [w, h] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1024, 768], [568, 320]]) {
  const { ctx, page } = await open(w, h, { query: '?for=teens' })
  const sticky = (w < 700 && h > w) || (w > h && h <= 520)
  // Very short screens (568×320) scroll: the game's buttons and dots each come into view above the start buttons.
  const tiny = h < 380
  const bad = []
  const measure = () => page.evaluate(() => {
    const bar = document.querySelector('#st-start').getBoundingClientRect(), barTop = getComputedStyle(document.querySelector('#st-start')).position === 'sticky' ? bar.top : innerHeight
    const inside = (e) => { const x = e.getBoundingClientRect(); return x.width > 0 && x.left >= -0.5 && x.right <= innerWidth + 0.5 && x.top >= -0.5 && x.bottom <= barTop + 0.5 }
    return {
      over: document.documentElement.scrollWidth - innerWidth,
      foot: [...document.querySelectorAll('.gm-foot button')].every(inside), dots: inside(document.querySelector('.gm-dots')),
      clip: [...document.querySelectorAll('.gm-body *, .gm-foot *')].filter((e) => { const x = e.getBoundingClientRect(), c = document.querySelector('.gm-card').getBoundingClientRect(); return x.width > 0 && (x.right > c.right + 1 || x.left < c.left - 1) }).length,
    }
  })
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(150)
    let r
    if (tiny) {
      await page.evaluate(() => document.querySelector('.gm-foot').scrollIntoView({ block: 'end' }))
      const f = await measure()
      await page.evaluate(() => document.querySelector('.gm').scrollIntoView({ block: 'start' }))
      r = { ...f, dots: (await measure()).dots }
    } else {
      if (!sticky) await page.locator('.gm-foot').scrollIntoViewIfNeeded()
      else await page.evaluate(() => scrollTo(0, 0))
      r = await measure()
    }
    if (r.over > 0 || !r.foot || !r.dots || r.clip) bad.push(`step ${i + 1}: ${JSON.stringify(r)}`)
    if (i < 5) await page.locator('.gm-skip').click()
  }
  check(bad.length === 0, `${w}×${h}: every step fits: no sideways scroll, dots and Back/Next/Skip on screen${tiny ? ' above the start buttons (scrolling)' : sticky ? ' above the start buttons without scrolling' : ''}`, bad.join('; '))
  const vis = []
  for (const name of ["I'm a parent", "I'm a teen", /I have a demo code/]) {
    const l = page.getByRole('link', { name })
    if (!sticky) await l.scrollIntoViewIfNeeded()
    const x = await l.boundingBox()
    vis.push(!!x && x.y >= 0 && x.y + x.height <= h + 0.5)
  }
  check(vis.every(Boolean), `${w}×${h}: the start buttons stay on screen`, vis.join())
  const sm = await small(page)
  check(sm.length === 0, `${w}×${h}: 44 px tap targets`, sm.join('; '))
  await ctx.close()
}

// ------------------------------------------------------------------ 6. storage blocked: the game still works (the name just isn't kept)
{
  const { ctx, page } = await open(390, 844, { query: '?for=teens', init: () => { const no = () => { throw new Error('blocked') }; Storage.prototype.getItem = no; Storage.prototype.setItem = no; Storage.prototype.removeItem = no } })
  await page.getByLabel('First name').fill('Ana')
  check((await page.locator('.gm-sign svg').innerHTML()).includes("Ana's garden"), 'storage blocked: the sign still shows the name')
  for (let i = 0; i < 5; i++) await page.locator('.gm-skip').click()
  check(await page.getByRole('heading', { name: "Ana's garden is ready" }).isVisible(), 'storage blocked: the game plays to the end')
  await ctx.close()
}

check(errors.length === 0, 'no page errors', errors.join('\n       '))
await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
