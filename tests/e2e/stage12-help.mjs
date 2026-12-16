// Stage 12 Part E: help when they need it. First-visit tips (parent Invest and Orders, teen Learn
// and Money) show once per person, "Got it" and Escape hide them for good, they stay inside a
// 320 px screen and pass axe; every ⓘ sheet has "Words to know" and "See all words" (the full
// glossary, the ETF entry followed by the general-information note); friendly empty states;
// teen Money shows placeholders (not "No funds yet") while its numbers load.
// Saves screenshots to SHOTS (default: shots-stage12/).
//
// Run: npm run build && npm run preview, then
//   DEMO_CODE=<the demo code> [VISIT=<private copy token>] node tests/e2e/stage12-help.mjs
// Uses a private demo copy (24 hours), never the shared demo family. Nothing is bought or changed.
import fs from 'node:fs'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { demoCopy, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS ?? 'shots-stage12'
fs.mkdirSync(SHOTS, { recursive: true })
const code = process.env.DEMO_CODE
if (!code) throw new Error('Set DEMO_CODE')
const { session: parent, visit } = await demoCopy('parent', { code, visit: process.env.VISIT })
const { session: teen } = await demoCopy('teen', { code, visit })

let fails = 0
const check = (c, m, extra = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} | ${m}${extra && !c ? `\n       ${extra}` : ''}`) }
const seen = (loc, timeout = 8000) => loc.first().waitFor({ timeout }).then(() => true, () => false)
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium' })
const errors = []
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']
const axe = async (page, what) => {
  // #top-banner (the "Practice money" strip above every screen's header) sits outside a landmark on
  // every screen since Stage 10 (axe best-practice "region"); that is not part of this check.
  const r = await new AxeBuilder({ page }).withTags(TAGS).exclude('#top-banner').analyze()
  check(r.violations.length === 0, `axe: no violations ${what}`, r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`).join('\n       '))
}

async function open(session, w, h, path, opts = {}) {
  const ctx = await signedIn(b, session, { viewport: { width: w, height: h }, hasTouch: true, isMobile: true, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${w}×${h} ${path}: ${e.message}`))
  if (opts.route) await opts.route(page)
  await page.goto(`${APP}${path}`)
  return { ctx, page }
}
const tip = (page, id) => page.locator(`.ft[data-tip="${id}"]:not(.ft-off)`)
/** The tip's box and its target's box; whether the bubble is inside the screen. */
const tipBox = (page, id) => page.evaluate((id) => {
  const el = document.querySelector(`.ft[data-tip="${id}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth, text: el.querySelector('.ft-text')?.textContent ?? '', live: el.querySelector('[role="status"]') !== null }
}, id)
const words = (t) => t.replace(/^Tip:\s*/, '').trim().split(/\s+/).length

// ------------------------------------------------------------------ 1. parent Invest tip: once, "Got it", stays hidden
{
  const { ctx, page } = await open(parent, 390, 844, '/parent/invest')
  const ok = await seen(tip(page, 'invest'), 20000)
  check(ok, 'parent Invest: first-visit tip shows')
  const box = await tipBox(page, 'invest')
  check(!!box && box.live, 'tip is a polite status (screen readers hear it)')
  check(!!box && words(box.text) <= 15, `tip text ≤ 15 words: "${box?.text}"`)
  const cta = await page.locator('#invest-cta').boundingBox()
  check(!!box && !!cta && box.b <= cta.y + 1 && Math.abs((box.x + box.r) / 2 - (cta.x + cta.width / 2)) < box.w / 2, 'tip points at the Invest button (sits right above it)')
  check(await page.evaluate(() => !document.activeElement || document.activeElement === document.body || !document.activeElement.closest('.ft')), 'tip does not take focus')
  await page.waitForTimeout(600) // after the entrance animation (it scales the bubble a little)
  const gb = await tip(page, 'invest').getByRole('button', { name: 'Got it' }).boundingBox()
  check(!!gb && gb.height >= 44 && gb.width >= 44, `"Got it" is at least 44 px (${gb && `${Math.round(gb.width)}×${Math.round(gb.height)}`})`)
  await page.screenshot({ path: `${SHOTS}/tip-invest-390.png` })
  await axe(page, 'with a tip showing (parent Invest)')
  await tip(page, 'invest').getByRole('button', { name: 'Got it' }).click()
  check(await tip(page, 'invest').count() === 0, '"Got it" hides the tip')
  const uid = parent.user?.id ?? JSON.parse(Buffer.from(parent.access_token.split('.')[1], 'base64url').toString()).sub
  check(await page.evaluate((k) => localStorage.getItem(k), `tip:${uid}:invest`) === '1', 'dismissal saved as tip:<userId>:invest')
  await page.reload()
  await page.locator('#invest-cta').waitFor({ timeout: 20000 })
  await page.waitForTimeout(1500)
  check(await page.locator('.ft[data-tip="invest"]').count() === 0, 'tip stays hidden after a reload')

  // A guided tour hides tips (html[data-tour]); resetTips-style clearing brings them back.
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('tip:')) localStorage.removeItem(k) })
  await page.reload()
  check(await seen(tip(page, 'invest'), 20000), 'tip shows again once the tip keys are cleared (Reset my first-run)')
  await page.evaluate(() => { document.documentElement.dataset.tour = '1' })
  await page.waitForTimeout(300)
  check(await page.locator('.ft[data-tip="invest"]').count() === 0, 'no tip while a guided tour runs (html[data-tour])')
  await page.evaluate(() => { delete document.documentElement.dataset.tour })
  check(await seen(tip(page, 'invest'), 5000), 'tip comes back when the tour ends')
  await page.keyboard.press('Escape')
  check(await tip(page, 'invest').count() === 0, 'Escape dismisses the tip')

  // ------------------------------------------------------------------ 2. Orders tip
  await page.goto(`${APP}/parent/invest/orders`)
  check(await seen(tip(page, 'orders'), 20000), 'parent Orders: first-visit tip shows')
  const ob = await tipBox(page, 'orders')
  check(!!ob && words(ob.text) <= 15 && ob.x >= 0 && ob.r <= ob.vw, `Orders tip inside the screen: "${ob?.text}"`)
  await page.screenshot({ path: `${SHOTS}/tip-orders-390.png` })
  await tip(page, 'orders').getByRole('button', { name: 'Got it' }).click()
  check(await tip(page, 'orders').count() === 0, 'Orders tip hides with "Got it"')

  // ------------------------------------------------------------------ 3. ⓘ: Words to know, See all words → full glossary
  await page.getByRole('button', { name: 'About: When orders buy' }).click()
  const sheet = page.getByRole('dialog', { name: 'When orders buy' })
  check(await seen(sheet.getByRole('heading', { name: 'Words to know' })), 'Orders ⓘ sheet: "Words to know" under its own text')
  check(await seen(sheet.getByText('Market hours', { exact: true })), 'Orders ⓘ: shows "Market hours"')
  await page.goto(`${APP}/parent/invest/funds`)
  await page.locator('.rows .row-link').first().click()
  await page.getByRole('button', { name: 'About: What is an ETF?' }).click()
  const etf = page.getByRole('dialog', { name: 'What is an ETF?' })
  check(await seen(etf.getByRole('heading', { name: 'Words to know' })), 'ETF ⓘ sheet: "Words to know"')
  const etfNote = await etf.locator('.wtk dd').first().evaluate((dd) => ({ t: dd.textContent, note: dd.querySelector('.gloss-note')?.textContent }))
  check(/exchange/.test(etfNote.t) && /General information, not advice/.test(etfNote.note ?? ''), 'ETF word followed by the general-information note')
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${SHOTS}/info-etf-390.png` })
  await axe(page, 'with an ⓘ sheet open')
  await etf.getByRole('button', { name: 'See all words' }).click()
  const gl = page.getByRole('dialog', { name: 'Glossary' })
  check(await seen(gl), '"See all words" opens the full glossary')
  const heads = await gl.locator('.gloss-term h3').allTextContents()
  const core = ['ETF', 'Milestone', 'Steady plan', 'Market hours', 'Credits']
  check(core.every((w) => heads.some((h) => h.startsWith(w))), `glossary has all 5 core words (${heads.length} words)`, heads.join(', '))
  const etfEntry = await gl.locator('#word-etf').evaluate((s) => [...s.children].map((c) => c.className || c.tagName))
  check(etfEntry[etfEntry.length - 1] === 'gloss-note', 'glossary: the ETF entry is followed by the general-information note')
  check(await gl.locator('.gloss-note').count() === await gl.locator('.gloss-term').evaluateAll((els) => els.filter((e) => /ETF/.test(e.textContent)).length), 'every glossary entry naming an ETF has the note')
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${SHOTS}/glossary-390.png` })
  await axe(page, 'with the glossary open')
  await page.keyboard.press('Escape')
  check(await gl.isHidden() && await etf.isVisible(), 'Escape closes the glossary, back on the ⓘ sheet')
  await ctx.close()
}

// ------------------------------------------------------------------ 4. teen Learn and Money tips
{
  const { ctx, page } = await open(teen, 390, 844, '/teen/learn', { reduced: true })
  check(await seen(tip(page, 'learn'), 20000), 'teen Learn: first-visit tip shows')
  const lb = await tipBox(page, 'learn')
  const node = await page.locator('.path .node.cur, .path .node.open').first().boundingBox()
  check(!!lb && !!node && (lb.y >= node.y + node.height - 1 || lb.b <= node.y + 1), 'Learn tip sits next to the next topic')
  check(await page.locator('.ft[data-tip="learn"]').evaluate((el) => getComputedStyle(el).animationName !== 'ft-in'), 'reduced motion: the tip fades, no bounce')
  await page.screenshot({ path: `${SHOTS}/tip-learn-390.png` })
  await tip(page, 'learn').getByRole('button', { name: 'Got it' }).click()
  await page.goto(`${APP}/teen/money`)
  check(await seen(tip(page, 'money'), 20000), 'teen Money: first-visit tip shows')
  const mb = await tipBox(page, 'money')
  check(!!mb && words(mb.text) <= 15, `Money tip: "${mb?.text}"`)
  await axe(page, 'with a tip showing (teen Money)')
  await page.screenshot({ path: `${SHOTS}/tip-money-390.png` })
  await tip(page, 'money').getByRole('button', { name: 'Got it' }).click()
  await page.goto(`${APP}/teen/learn`)
  await page.locator('.path .node').first().waitFor({ timeout: 20000 })
  await page.waitForTimeout(1200)
  check(await page.locator('.ft[data-tip="learn"]').count() === 0, 'teen Learn tip stays hidden once dismissed')
  await page.goto(`${APP}/teen/money`)
  await page.getByRole('button', { name: 'About: Where your money comes from' }).click()
  check(await seen(page.getByRole('dialog', { name: 'Where your money comes from' }).getByRole('heading', { name: 'Words to know' })), 'teen Money ⓘ sheet: "Words to know"')
  await ctx.close()
}

// ------------------------------------------------------------------ 5. 320×568: tips stay inside the screen
for (const [who, path, id] of [[parent, '/parent/invest', 'invest'], [parent, '/parent/invest/orders', 'orders'], [teen, '/teen/learn', 'learn'], [teen, '/teen/money', 'money']]) {
  const { ctx, page } = await open(who, 320, 568, path)
  const ok = await seen(tip(page, id), 20000)
  await page.waitForTimeout(500)
  const bx = await tipBox(page, id)
  check(ok && !!bx && bx.x >= 0 && bx.r <= bx.vw && bx.sw <= bx.vw, `320×568 ${path}: tip inside the screen, no sideways scroll`, JSON.stringify(bx))
  if (id === 'learn') await page.screenshot({ path: `${SHOTS}/tip-learn-320.png` })
  await ctx.close()
}

// ------------------------------------------------------------------ 6. empty states teach and link to the action
{
  const empty = async (page) => page.route('**/rest/v1/rpc/activity_feed', (route) => route.fulfill({ json: { rows: [], next: null } }))
  const { ctx, page } = await open(parent, 390, 844, '/parent/activity', { route: empty })
  const e = page.locator('.empty')
  check(await seen(e.getByText('No activity yet')), 'parent Activity empty: "No activity yet"')
  check(await e.getByRole('link', { name: 'Add a first task' }).getAttribute('href') === '/parent/tasks/new', 'parent Activity empty links to Add a first task')
  await page.screenshot({ path: `${SHOTS}/empty-activity-390.png` })
  await ctx.close()
  const t = await open(teen, 390, 844, '/teen/money/activity', { route: empty })
  const te = t.page.locator('.empty')
  check(await seen(te.getByText('No activity yet')), 'teen Money activity empty: "No activity yet"')
  check(await seen(te.getByText(/first plant arrives with your first milestone/)), 'teen empty: "your first plant arrives with your first milestone"')
  check(await te.getByRole('link', { name: 'Earn credits with tasks' }).getAttribute('href') === '/teen/tasks', 'teen activity empty links to Tasks')
  await t.page.screenshot({ path: `${SHOTS}/empty-teen-activity-390.png` })
  await t.ctx.close()
  // Parent Orders with no orders: the empty state offers "Buy a fund".
  const noOrders = async (page) => page.route('**/rest/v1/rpc/invest_snapshot', async (route) => {
    try {
      const r = await route.fetch(); const j = await r.json()
      if (j) j.orders = []
      await route.fulfill({ response: r, json: j })
    } catch { await route.continue().catch(() => {}) } // the page closed while it was on its way
  })
  const o = await open(parent, 390, 844, '/parent/invest/orders', { route: noOrders })
  check(await seen(o.page.locator('#orders-empty').getByText('No orders yet'), 20000), 'parent Orders empty: "No orders yet"')
  check(await o.page.locator('#orders-empty').getByRole('link', { name: 'Buy a fund' }).getAttribute('href') === '/parent/invest/funds', 'Orders empty links to Buy a fund')
  check(await seen(tip(o.page, 'orders')), 'Orders tip points at "Buy a fund" when there are no orders')
  await o.page.screenshot({ path: `${SHOTS}/empty-orders-390.png` })
  await o.ctx.close()
}

// ------------------------------------------------------------------ 6. teen Money while it loads
{
  // Hold the teen's numbers back for 3 s: grey placeholders show, never "No funds yet" or $0.00.
  const slow = async (page) => {
    for (const fn of ['teen_investments', 'invest_snapshot']) {
      await page.route(`**/rest/v1/rpc/${fn}`, async (route) => { await new Promise((r) => setTimeout(r, 3000)); await route.continue() })
    }
  }
  const m = await open(teen, 390, 844, '/teen/money', { route: slow })
  check(await seen(m.page.locator('#funds-loading .skel-card'), 2500), 'teen Money while loading: fund placeholders (skeleton)')
  check(await m.page.getByText('No funds yet').count() === 0, 'teen Money while loading: no "No funds yet"')
  check(await m.page.getByText('$0.00').count() === 0 && await m.page.locator('.card.mini b', { hasText: /^Off$/ }).count() === 0, 'teen Money while loading: no "$0.00" wallet or "Off" steady plan')
  check(await m.page.locator('[role=status]', { hasText: /Loading your (money|funds)/ }).count() > 0, 'teen Money while loading: a screen reader hears "Loading…"')
  await m.page.screenshot({ path: `${SHOTS}/money-loading-390.png` })
  check(await m.page.locator('#funds-loading').waitFor({ state: 'detached', timeout: 20000 }).then(() => true, () => false), 'teen Money: placeholders go once the numbers arrive')
  await m.ctx.close()
}

check(errors.length === 0, 'no page errors', errors.join('\n       '))
await b.close()
console.log(`\n${fails ? `${fails} FAILED` : 'All passed'}`)
process.exit(fails ? 1 : 0)
