// Stage 13 Parts A and C (parent ordering feels like planting; the three ways explained in place;
// the teen's money split by source) and Part G1 on the Invest and Money screens (placeholders, no
// jumps). On a private demo copy (never the shared demo family or a real one): it places and cancels
// one small Invest-now order. A "bought straight away" answer is played by the
// test when the market is closed (nothing is bought for it).
//
// Run: npm run build && npx vite preview --port 4183, then
//   DEMO_CODE=<code> [VISIT=<private copy>] APP=http://localhost:4183 [SHOTS=<folder>] node tests/e2e/stage13-order.mjs
import './lib/guard.mjs'
import fs from 'node:fs'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { demoCopy, rpcAs, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS ?? 'shots-stage13'
fs.mkdirSync(SHOTS, { recursive: true })
let fails = 0, n = 0
const check = (ok, name, info = '') => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${info && !ok ? `\n       ${info}` : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const seen = (loc, timeout = 15000) => loc.first().waitFor({ timeout }).then(() => true, () => false)
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const axe = async (page, what) => {
  const r = await new AxeBuilder({ page }).withTags(TAGS).exclude('#top-banner').analyze()
  check(r.violations.length === 0, `axe: no violations on ${what}`, r.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.target.join(' ')).slice(0, 3).join(', ')}`).join('\n       '))
}

const { session: parent, visit } = await demoCopy('parent', { visit: process.env.VISIT })
const { session: teen } = await demoCopy('teen', { visit })
const T = (await rpcAs(parent, 'family_snapshot')).teens[0]
const snap = () => rpcAs(parent, 'invest_snapshot')
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const errors = []
async function open(session, path, opts = {}) {
  const ctx = await signedIn(b, session, { viewport: { width: opts.w ?? 390, height: opts.h ?? 844 }, deviceScaleFactor: opts.dpr ?? 2, reducedMotion: opts.reduced ? 'reduce' : 'no-preference', hasTouch: true, isMobile: (opts.w ?? 390) < 700 })
  // First-run tips stay out of these pictures (stage12-help covers them).
  await ctx.addInitScript((uid) => { try { for (const id of ['invest', 'orders', 'money', 'learn']) localStorage.setItem(`tip:${uid}:${id}`, '1') } catch { /* private mode */ } }, session.user?.id ?? JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url').toString()).sub)
  if (opts.route) await opts.route(ctx)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${path}: ${e.message}`))
  if (path) await page.goto(`${APP}${path}`)
  return { ctx, page }
}
/** Move the market's clock in the app (the market answer), as sceneTime does. */
const marketRoute = (m) => async (ctx) => ctx.route(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/, async (route) => {
  try { const r = await route.fetch(); const j = await r.json(); if (j?.market) Object.assign(j.market, m); await route.fulfill({ response: r, json: j }) } catch { await route.continue().catch(() => {}) }
})

try {
  // ------------------------------------------------------------------ A1: choosing a fund
  {
    const { ctx, page } = await open(parent, '/parent/invest/funds')
    await page.locator('ul.rows .row-link').first().waitFor({ timeout: 20000 })
    const rows = await page.locator('ul.rows .row-link').count()
    const plants = await page.locator('ul.rows .row-link svg.fplant').count()
    check(rows >= 6 && plants === rows, `fund list: every fund shows its plant (${plants}/${rows})`)
    const exp = page.locator('#how-now')
    check(/One amount, whenever you decide\./.test(await exp.innerText()), 'Invest now: one plain sentence at the top')
    await page.screenshot({ path: `${SHOTS}/a1-fund-picker.png` })
    await exp.getByRole('button', { name: 'How this works' }).click()
    const sh = page.getByRole('dialog', { name: 'How Invest now works' })
    check(await seen(sh) && (await sh.locator('.steps3 li').count()) === 3, '"How this works" (Invest now) opens 3 short steps')
    await sleep(400)
    await page.screenshot({ path: `${SHOTS}/c2-how-invest-now.png` })
    await axe(page, 'the "How this works" sheet')
    await page.keyboard.press('Escape')

    await page.goto(`${APP}/parent/invest/etf/EX07`)
    await page.locator('.inside').waitFor({ timeout: 20000 })
    const inside = await page.locator('.inside').innerText()
    check(/What's inside/.test(inside) && /About 1,500 companies/.test(inside), 'fund page: "What\'s inside" with how many companies')
    check(await page.locator('.inside .waffle > i').count() === 50 && await page.locator('.inside .kindkey li').count() >= 3, 'fund page: what kind, as 50 squares (2% each) with a key')
    check(await page.locator('.inside .toplist li').count() === 3, 'fund page: the three biggest parts (described, not named)')
    check(/general example/i.test(inside) && /General information, not advice/.test(inside), 'fund page: "What\'s inside" says it is a general example, general information only')
    check(await page.locator('.fundtop svg.fplant').count() === 1 && /Grows as a gum tree/.test(await page.locator('.fundtop').innerText()), 'fund page: the fund\'s plant (gum tree) beside the price')
    await page.waitForTimeout(800)
    await page.screenshot({ path: `${SHOTS}/a1-fund-whats-inside.png`, fullPage: true })
    await axe(page, 'the fund page with "What\'s inside"')
    await ctx.close()
  }

  // ------------------------------------------------------------------ A2–A4: amount, review, placed (real order, market as it is)
  let placedId = null
  {
    const { ctx, page } = await open(parent, '/parent/invest/etf/EX15')
    await page.getByRole('button', { name: 'Buy' }).click({ timeout: 20000 })
    const input = page.locator('.amtcard input').first()
    const stage = async () => Number(await page.locator('.seedprev').first().getAttribute('data-stage'))
    const words = async () => (await page.locator('.seedprev .sp-words').first().innerText()).trim()
    const seq = []
    for (const v of ['30', '60', '250', '900', '90000']) { await input.fill(v); await sleep(120); seq.push(`${v}:${await stage()}:${await words()}`) }
    check(seq.join('|') === '30:-1:Needs at least $50|60:0:A small seed|250:1:A seedling|900:2:A sprout|90000:2:A sprout', 'seed preview grows by fixed thresholds and stops at a sprout', seq.join(' | '))
    await input.fill('30')
    check(await page.getByText('At least $50 per fund.').isVisible() && await page.getByRole('button', { name: 'Review' }).isDisabled(), 'the $50 minimum still holds')
    await input.fill('250')
    await sleep(600)
    await page.screenshot({ path: `${SHOTS}/a2-amount-seed-preview.png` })
    await input.fill('60')
    await page.getByRole('button', { name: 'Review' }).click()
    const rev = page.locator('#order-review')
    await rev.waitFor()
    const t = await rev.innerText()
    const m = (await snap()).market
    check(/Global Technology/.test(t) && /\$60\.00/.test(t), 'review: the fund and the amount')
    check(/about [\d.,]+ units at \$[\d.,]+ each/.test(t), 'review: about how many units')
    check(new RegExp(`${T.nickname}'s cash account`).test(t) && /free now · \$[\d,.]+ after/.test(t), 'review: which wallet it comes from, before and after')
    const when = (await page.locator('#order-when').innerText()).split('\n')[0]
    check(m.open ? when === 'Buys now' : /^Buys when the market opens (today|tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday) 10am$/.test(when), `review: when it buys, in plain words ("${when}")`)
    await page.screenshot({ path: `${SHOTS}/a3-review.png` })
    await axe(page, 'the review')

    // Confirm with a double tap: one order.
    const before = (await snap()).orders.length
    if (await page.locator('.ack input').count()) await page.locator('.ack input').check()
    const btn = page.getByRole('button', { name: /Confirm \$60\.00/ })
    await btn.dblclick()
    await page.locator('#order-placed').waitFor({ timeout: 20000 })
    await sleep(150)
    const skip = page.getByRole('button', { name: 'Skip the planting animation' })
    const moving = await skip.count()
    await page.screenshot({ path: `${SHOTS}/a4-planting-animation.png` })
    const status = await page.locator('#order-placed').getAttribute('data-status')
    check(moving === 1, 'placed: a short planting animation runs (and can be skipped)')
    if (moving) { await skip.click(); check(await page.locator('.plantscene[data-still]').count() === 1, 'placed: a tap skips to the end') }
    await sleep(1500)
    check(await page.locator('.plantscene[data-still]').count() === 1, 'placed: the animation ends by itself (about 1.4 s)')
    const after = await snap()
    check(after.orders.length === before + 1, `a double tap on Confirm places one order (${before} → ${after.orders.length})`)
    placedId = after.orders.sort((x, y) => y.placed_at.localeCompare(x.placed_at))[0]?.id
    const h1 = (await page.locator('h1').innerText()).trim()
    const body = await page.locator('#order-placed').innerText()
    if (status === 'waiting') {
      check(h1 === 'Ready to plant' && /It'll be planted when the market opens (today|tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday) 10am\./.test(body), `market closed: "Ready to plant. It'll be planted when the market opens …" (${body.split('\n')[0]})`)
      check(await page.locator('.plantscene .ps-clock').count() === 1 && await page.locator('.plantscene .ps-plant').count() === 0, 'market closed: the seed rests in the soil with a small clock (no plant yet)')
      await page.screenshot({ path: `${SHOTS}/a4-ready-to-plant.png` })
    } else {
      check(h1 === 'Planted' && /planted in Global Technology/.test(body), 'market open: "Planted"')
    }
    check(await page.locator('.confetti').count() === 0, 'placed: calm, no confetti')
    await axe(page, 'the placed screen')
    await ctx.close()
  }

  // "Bought straight away": played by the test when the market is closed (nothing is bought).
  {
    const m = (await snap()).market
    const fake = m.open ? null : async (ctx) => {
      await marketRoute({ open: true, closes_at: new Date(Date.now() + 3600e3).toISOString() })(ctx)
      await ctx.route('**/rest/v1/rpc/invest_now', (route) => route.fulfill({ json: { order_id: '00000000-0000-4000-8000-000000000001', status: 'filled', amount: 100, placed_at: new Date().toISOString(), filled_at: new Date().toISOString(), lines: [{ etf_code: 'EX07', amount: 100, units: 1.2039, price: 83.06 }] } }))
    }
    const { ctx, page } = await open(parent, '/parent/invest/etf/EX07', { route: fake })
    if (!m.open) {
      await page.getByRole('button', { name: 'Buy' }).click({ timeout: 20000 })
      await page.locator('.amtcard input').first().fill('100')
      await page.getByRole('button', { name: 'Review' }).click()
      check((await page.locator('#order-when').innerText()).startsWith('Buys now'), 'market open: review says "Buys now"')
      await page.getByRole('button', { name: /Confirm/ }).click()
      await page.locator('#order-placed').waitFor({ timeout: 15000 })
      await sleep(700)
      await page.screenshot({ path: `${SHOTS}/a4-planting-mid.png` })
      await sleep(1000)
      const body = await page.locator('#order-placed').innerText()
      check((await page.locator('h1').innerText()).trim() === 'Planted' && /\$100\.00 planted in World Shares/.test(body) && /Bought at \$83\.06 a unit/.test(body), `market open: "Planted" with the price (${body.split('\n')[0]})`)
      check(await page.locator('.plantscene .ps-plant').count() === 1, 'market open: the fund\'s plant comes up')
      await page.screenshot({ path: `${SHOTS}/a4-planted.png` })
    }
    await ctx.close()
  }

  // Reduced motion: a still picture, no skip button; the seed preview doesn't bounce.
  {
    const fake = async (ctx) => ctx.route('**/rest/v1/rpc/invest_now', (route) => route.fulfill({ json: { order_id: '00000000-0000-4000-8000-000000000002', status: 'waiting', amount: 80, placed_at: new Date().toISOString(), filled_at: null, lines: [{ etf_code: 'EX21', amount: 80, units: null, price: null }] } }))
    const { ctx, page } = await open(parent, '/parent/invest/etf/EX21', { reduced: true, route: fake })
    await page.getByRole('button', { name: 'Buy' }).click({ timeout: 20000 })
    await page.locator('.amtcard input').first().fill('80')
    const anim = await page.locator('.seedprev .sp-art').first().evaluate((el) => { const s = getComputedStyle(el); return `${s.animationName}/${s.animationDuration}` })
    check(/^none|0\.00001s|1e-05s/.test(anim) || anim.endsWith('/0s'), `reduced motion: the seed preview doesn't animate (${anim})`)
    await page.getByRole('button', { name: 'Review' }).click()
    await page.getByRole('button', { name: /Confirm/ }).click()
    await page.locator('#order-placed').waitFor({ timeout: 15000 })
    check(await page.locator('.plantscene[data-still]').count() === 1 && await page.getByRole('button', { name: 'Skip the planting animation' }).count() === 0, 'reduced motion: the planting picture is still (no animation to skip)')
    await ctx.close()
  }

  // ------------------------------------------------------------------ A6: cancel, and failed orders — calm
  if (placedId && (await snap()).orders.find((o) => o.id === placedId)?.status === 'waiting') {
    const { ctx, page } = await open(parent, '/parent/invest/orders')
    const card = page.locator('.card.order', { hasText: '$60.00' }).filter({ hasText: 'Waiting' }).first()
    check(/Buys (today|tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday) 10am · in /.test(await card.innerText({ timeout: 20000 })), 'Orders: a waiting order says when it buys in plain words')
    await card.getByRole('button', { name: 'Cancel' }).click()
    await page.locator('#confirm-cancel').click()
    const toast = await page.locator('.rd-toast').innerText({ timeout: 10000 }).catch(() => '')
    check(/^Order cancelled\. \$60\.00 is back in the cash account\.$/.test(toast.trim()), `cancel: calm words ("${toast.trim()}")`)
    check(await page.locator('.confetti').count() === 0, 'cancel: no celebration')
    await ctx.close()
  }
  for (const [what, route, re] of [
    ['wallet too short', (r) => r.fulfill({ status: 400, json: { code: 'P0001', message: 'The wallet has $10.00 free. Add $50.00 to the wallet first.', hint: 'add_money', details: null } }), /^Nothing was bought\. The cash account has \$10\.00 free\. Add \$50\.00 to the cash account first/],
    ['no connection', (r) => r.abort('internetdisconnected'), /^Nothing was bought: the app couldn't reach the server/],
    ['another problem', (r) => r.fulfill({ status: 400, json: { code: 'P0001', message: 'Unknown ETF in the order.', hint: null, details: null } }), /^Nothing was bought and no money moved\./],
  ]) {
    const { ctx, page } = await open(parent, '/parent/invest/etf/EX07', { route: (c) => c.route('**/rest/v1/rpc/invest_now', route) })
    await page.getByRole('button', { name: 'Buy' }).click({ timeout: 20000 })
    await page.locator('.amtcard input').first().fill('55')
    await page.getByRole('button', { name: 'Review' }).click()
    await page.getByRole('button', { name: /Confirm/ }).click()
    const msg = await page.locator('#order-problem').innerText({ timeout: 15000 }).catch(() => '')
    check(re.test(msg.trim()), `failed order (${what}): calm and says nothing was bought ("${msg.trim().split('\n')[0].slice(0, 90)}")`)
    if (what === 'wallet too short') check(await page.locator('#order-problem').getByRole('button', { name: 'Add money' }).isVisible(), 'failed order (cash too short): offers "Add money"')
    check(await page.locator('h1').innerText() === 'Check and confirm' && await page.locator('.confetti').count() === 0, `failed order (${what}): stays on the review, no celebration`)
    if (what === 'no connection') await page.screenshot({ path: `${SHOTS}/a6-failed-offline.png` })
    await ctx.close()
  }

  // ------------------------------------------------------------------ C2 + C3: steady plan and milestones explained; Show me saves nothing
  for (const [path, id, sentence, title, show] of [
    ['/parent/invest/steady', 'steady', /^The same amount, on a schedule\.$/, 'How the steady plan works', 'Show me how it builds up'],
    ['/parent/invest/milestones', 'milestones', new RegExp(`^A set amount, each time ${T.nickname} earns it\\.$`), 'How milestones work', 'See how a milestone works'],
  ]) {
    const writes = []
    const { ctx, page } = await open(parent, path, { route: (c) => c.route(/rpc\/(save_|approve_|invest_now|request_deposit|cancel_)/, (r) => { writes.push(r.request().url()); return r.continue() }) })
    const exp = page.locator(`#how-${id}`)
    await exp.waitFor({ timeout: 20000 })
    check(sentence.test((await exp.locator('p').innerText()).trim()), `${id}: one plain sentence at the top`)
    await exp.getByRole('button', { name: 'How this works' }).click()
    const sh = page.getByRole('dialog', { name: title })
    check(await seen(sh) && (await sh.locator('.steps3 li').count()) === 3, `${id}: "How this works" opens 3 short steps`)
    await sleep(400)
    await page.screenshot({ path: `${SHOTS}/c2-how-${id}.png` })
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: show }).click()
    await page.locator('.showme-panel').waitFor()
    await sleep(4200)
    const panel = await page.locator('.showme-panel').innerText()
    check(/Nothing is saved/.test(panel) && (await page.locator('.showme-panel li.on').count()) >= 3, `${id}: "Show me" plays an example and says nothing is saved`)
    check(writes.length === 0, `${id}: "Show me" sends nothing to the server`, writes.join(', '))
    await page.locator('.showme').scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${SHOTS}/c3-showme-${id}.png` })
    await axe(page, `${id} with "Show me" open`)
    await ctx.close()
  }

  // ------------------------------------------------------------------ G1: placeholders, nothing jumps
  {
    let hold = 5000
    const { ctx, page } = await open(parent, null, { route: (c) => c.route(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/, async (r) => { const res = await r.fetch().catch(() => null); await sleep(hold); if (res) await r.fulfill({ response: res }).catch(() => {}); else await r.continue().catch(() => {}) }) })
    await page.addInitScript(() => {
      window.__flash = []
      new MutationObserver(() => {
        const t = document.querySelector('main')?.innerText ?? ''
        if (/\$0\.00|^Off$|Nothing bought yet/m.test(t)) window.__flash.push(t.slice(0, 120))
      }).observe(document, { subtree: true, childList: true, characterData: true })
    })
    await page.goto(`${APP}/parent/invest`)
    check(await seen(page.locator("#invest-loading"), 8000), 'Invest: grey placeholders while it loads (no "Loading…" text)')
    await page.locator('#invest-cta').waitFor({ timeout: 20000 })
    check((await page.evaluate(() => window.__flash)).length === 0, 'Invest: never flashes "$0.00", "Off" or "Nothing bought yet" while loading', JSON.stringify(await page.evaluate(() => window.__flash)))
    // Orders, steady plan, milestones and a fund: grey cards while loading, never an empty state.
    for (const [path, ph, done, empty] of [
      ['/parent/invest/orders', '#orders-loading', '.card.order', /No orders yet/],
      ['/parent/invest/steady', '#steady-loading', '#how-steady', /No steady plan/],
      ['/parent/invest/milestones', '#milestones-loading', '#how-milestones', /No milestone plan/],
      ['/parent/invest/etf/EX07', '#fund-loading', '.inside', /Loading…/],
      ['/parent/invest/holdings', '#holdings-loading', '.rows .row-link', /\$0\.00|Nothing bought yet/],
    ]) {
      await page.goto(`${APP}${path}?r=${Math.random()}`)
      const had = await seen(page.locator(ph), 4000)
      const txt = await page.locator('main').innerText().catch(() => '')
      await page.locator(done).first().waitFor({ timeout: 20000 })
      check(had && !empty.test(txt) && !/^Loading…$/m.test(txt), `${path}: grey cards while it loads, no empty state or "Loading…" line`)
    }
    hold = 0
    // The chart's placeholder has the chart's height: the range chips don't move when it arrives.
    let delay = 2000
    await ctx.route('**/rest/v1/rpc/portfolio_history', async (r) => { await sleep(delay); await r.continue().catch(() => {}) })
    await ctx.route('**/rest/v1/prices?*', async (r) => { await sleep(delay); await r.continue().catch(() => {}) })
    for (const [path, ph] of [['/parent/invest', '#inv-chart-loading'], ['/parent/invest/etf/EX13', '#fund-chart-loading']]) {
      await page.goto(`${APP}${path}?r=${Math.random()}`)
      const had = await seen(page.locator(ph), 8000)
      const y0 = await page.locator('.rchips, [aria-label="Chart range"]').first().boundingBox().catch(() => null)
      await page.locator('.tchart').first().waitFor({ timeout: 20000 })
      await sleep(300)
      const y1 = await page.locator('.rchips, [aria-label="Chart range"]').first().boundingBox().catch(() => null)
      check(had && y0 && y1 && Math.abs(y0.y - y1.y) <= 4, `${path}: a chart-sized placeholder, then the chart; the range chips stay put (${y0 && Math.round(y0.y)} → ${y1 && Math.round(y1.y)})`)
    }
    delay = 0
    await ctx.close()
  }

  // When the investing data can't load: say so with Try again (never "Add your teen first",
  // "No steady plan" or an empty list, which would read as if something had been lost).
  {
    let fail = true
    const { ctx, page } = await open(parent, null, { route: (c) => c.route(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/, (r) => (fail ? r.fulfill({ status: 500, json: { code: '57014', message: 'canceling statement due to statement timeout' } }) : r.continue())) })
    for (const [path, wrong] of [['/parent/invest', /Add your teen first|\$0\.00/], ['/parent/invest/funds', /0 funds/], ['/parent/invest/etf/EX07', /Fund not found/], ['/parent/invest/orders', /No orders yet/], ['/parent/invest/steady', /No steady plan/], ['/parent/invest/milestones', /No milestone plan/]]) {
      await page.goto(`${APP}${path}`)
      const ok = await seen(page.locator('#load-problem'), 20000)
      const txt = await page.locator('body').innerText()
      check(ok && /Couldn't load this screen/.test(txt) && /Nothing has changed/.test(txt) && !wrong.test(txt), `${path}: a load problem says so, with Try again (no misleading empty state)`)
    }
    fail = false
    await page.locator('#load-problem').getByRole('button', { name: 'Try again' }).click()
    check(await seen(page.locator('#how-milestones'), 20000) && await page.locator('#load-problem').count() === 0, 'Try again loads the screen once the server answers')
    // A refresh that fails later, with everything already on the screen, takes nothing away: not even an open sheet.
    for (const [path, stays] of [['/parent/invest?add=1', '#addmoney-go'], ['/parent/invest/holdings', '.rd-main h1, h1'], ['/parent/invest/funds', 'h1'], ['/parent/invest/etf/EX07', 'h1']]) {
      fail = false
      await page.goto(`${APP}${path}`)
      await page.locator(stays).first().waitFor({ timeout: 20000 })
      await sleep(1200) // the refresh that follows the live connection
      fail = true
      const again = page.waitForResponse((r) => /family_investments|invest_snapshot/.test(r.url()) && r.status() === 500, { timeout: 10000 })
      await page.evaluate(() => window.dispatchEvent(new Event('online')))
      await again; await sleep(400)
      check(await page.locator('#load-problem').count() === 0 && await page.locator(stays).first().isVisible(), `${path}: a refresh that fails later leaves the screen as it was`)
    }
    await ctx.close()
  }

  // ------------------------------------------------------------------ C5: the teen's money, by source
  {
    const { ctx, page } = await open(teen, '/teen/money')
    const card = page.locator('#money-sources')
    await card.waitFor({ timeout: 20000 })
    await sleep(800)
    const labels = await card.locator('li .grow').allInnerTexts()
    check(labels.join(' · ') === 'Milestones · Steady plan · Invest now', `Money: split into the three ways (${labels.join(' · ')})`)
    const vals = await card.locator('li .num b').allInnerTexts()
    const sum = vals.reduce((a, v) => a + Number(v.replace(/[$,]/g, '')), 0)
    const total = Number((await page.locator('#money-total').innerText()).replace(/[$,]/g, ''))
    check(Math.abs(sum - total) < 0.005, `Money: the three parts add up to the total (${sum.toFixed(2)} = ${total.toFixed(2)})`)
    check((await card.locator('li .num .muted').count()) === 3, 'Money: each part also shows the money put in')
    await card.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${SHOTS}/c5-teen-money-split.png` })
    await axe(page, 'teen Money with the split')
    // A plant's "How it was fed": the same split for that plant.
    await page.goto(`${APP}/teen`)
    const plant = page.locator('button.gi[data-k^="pl-"]').first()
    await plant.waitFor({ timeout: 25000 })
    await plant.click({ force: true })
    const fed = page.locator('dialog[open] #plant-sources')
    check(await seen(fed), 'plant sheet: "How it was fed" opens with the split')
    const fl = await fed.locator('li .grow').allInnerTexts()
    check(JSON.stringify(fl) === JSON.stringify(labels), `plant sheet: the same three sources as Money (${fl.join(' · ')})`)
    const rows = await page.locator('dialog[open] .ps-fed li .grow').allInnerTexts()
    check(rows.length > 0 && rows.every((r) => /^(Milestone \d|Steady plan|Invest now)/.test(r)), `plant sheet: each deposit is labelled by source (${rows.map((r) => r.split('\n')[0]).join(', ')})`)
    await page.locator('dialog[open] h3').first().scrollIntoViewIfNeeded()
    await sleep(300)
    await page.screenshot({ path: `${SHOTS}/c5-plant-how-it-was-fed.png` })
    await ctx.close()
  }

  // Teen Money holds still while it loads (the lead measured 0.29 before): the placeholders take the
  // numbers' own places and the first-run tip is at the top from the first paint.
  for (const withTip of [true, false]) {
    const { ctx, page } = await open(teen, null, { route: async (c) => {
      if (withTip) await c.addInitScript(() => { try { for (const k of Object.keys(localStorage)) if (k.endsWith(':money')) localStorage.removeItem(k) } catch { /* private mode */ } })
      await c.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) })
    } })
    await page.goto(`${APP}/teen/money`)
    await page.locator('#money-sources').waitFor({ timeout: 30000 })
    await page.locator('.plantcards .plantcard:not(.skel-card), .empty').first().waitFor({ timeout: 30000 })
    await sleep(2500)
    const cls = await page.evaluate(() => window.__cls)
    check(cls < 0.05, `teen Money${withTip ? ' (first visit, with the tip)' : ''}: layout shift ${cls.toFixed(3)} (under 0.05)`)
    await ctx.close()
  }

  // Holdings holds still too (the lead measured 0.29 at 320×568: "$0.00" first, then the list).
  {
    const { ctx, page } = await open(parent, null, { w: 320, h: 568, dpr: 1, route: (c) => c.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) }) })
    await page.goto(`${APP}/parent/invest/holdings`)
    await page.locator('.rows .row-link').first().waitFor({ timeout: 30000 })
    await sleep(2000)
    const cls = await page.evaluate(() => window.__cls)
    check(cls < 0.05, `Holdings at 320×568: layout shift ${cls.toFixed(3)} (under 0.05)`)
    await ctx.close()
  }

  // ------------------------------------------------------------------ every screen size: no sideways scroll, 44 px controls
  const SIZES = [[320, 568], [390, 844], [430, 932], [768, 1024], [844, 390], [1280, 800]]
  for (const [w, h] of SIZES) {
    const { ctx, page } = await open(parent, '/parent/invest/funds', { w, h, dpr: 1 })
    const out = []
    for (const path of ['/parent/invest', '/parent/invest/funds', '/parent/invest/etf/EX07', '/parent/invest/steady', '/parent/invest/milestones']) {
      await page.goto(`${APP}${path}`)
      await page.locator('h1').first().waitFor({ timeout: 20000 })
      await page.locator(path === '/parent/invest' ? '#invest-cta' : path.includes('etf') ? '.inside' : path.endsWith('funds') ? 'ul.rows' : '.showme').first().waitFor({ timeout: 20000 })
      const r = await page.evaluate(() => {
        const sw = document.documentElement.scrollWidth, cw = document.documentElement.clientWidth
        const small = [...document.querySelectorAll('.linkbtn, .showme > .b, .plantscene')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.height < 44 || b.width < 44) }).map((e) => e.className)
        return { side: sw > cw + 1, small }
      })
      if (r.side || r.small.length) out.push(`${path}: ${r.side ? 'sideways scroll ' : ''}${r.small.join(',')}`)
    }
    // The order flow at this size: amount and review.
    await page.goto(`${APP}/parent/invest/etf/EX07`)
    await page.getByRole('button', { name: 'Buy' }).click({ timeout: 20000 })
    await page.locator('.amtcard input').first().fill('120')
    const amt = await page.evaluate(() => { const s = document.querySelector('.seedprev')?.getBoundingClientRect(); const i = document.querySelector('.amtcard input')?.getBoundingClientRect(); return { seed: !!s && s.right <= document.documentElement.clientWidth, input: !!i && i.width >= 80 } })
    if (!amt.seed || !amt.input) out.push(`amount: ${JSON.stringify(amt)}`)
    await page.getByRole('button', { name: 'Review' }).click()
    await page.locator('#order-review').waitFor()
    const rv = await page.evaluate(() => { const r = document.querySelector('#order-review').getBoundingClientRect(); return { side: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, fits: r.right <= document.documentElement.clientWidth } })
    if (rv.side || !rv.fits) out.push(`review: ${JSON.stringify(rv)}`)
    if (w === 320 || w === 844) await page.screenshot({ path: `${SHOTS}/size-review-${w}x${h}.png` })
    check(out.length === 0, `${w}×${h}: Invest, funds, fund, steady, milestones, amount and review fit, 44 px controls`, out.join('\n       '))
    await ctx.close()
    const t = await open(teen, '/teen/money', { w, h, dpr: 1 })
    await t.page.locator('#money-sources').waitFor({ timeout: 20000 })
    const ts = await t.page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    check(!ts, `${w}×${h}: teen Money with the split, no sideways scroll`)
    await t.ctx.close()
  }

  // ------------------------------------------------------------------ slow network and offline on the order flow
  {
    const { ctx, page } = await open(parent, null, { route: (c) => c.route(/supabase\.co/, async (r) => { await sleep(1200); await r.continue().catch(() => {}) }) })
    await page.goto(`${APP}/parent/invest/etf/EX07`)
    await page.getByRole('button', { name: 'Buy' }).click({ timeout: 30000 })
    await page.locator('.amtcard input').first().fill('70')
    await page.getByRole('button', { name: 'Review' }).click()
    check((await page.locator('#order-when').innerText({ timeout: 15000 })).startsWith('Buys '), 'slow network: the order flow still reaches a full review')
    await ctx.setOffline(true)
    await page.getByRole('button', { name: /Confirm/ }).click({ force: true })
    check(await seen(page.getByText('nothing was sent'), 15000), `offline: "You're offline, so nothing was sent."`)
    await ctx.setOffline(false)
    await ctx.close()
  }
} finally {
  await b.close()
}
check(errors.length === 0, 'no page errors', errors.slice(0, 5).join('\n       '))
console.log(`\n${n - fails}/${n} passed`)
process.exit(fails ? 1 : 0)
