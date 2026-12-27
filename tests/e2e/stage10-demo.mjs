// Stage 10 checks on the demo family at 375 px wide (replaces stage8-ui.mjs): every main parent
// and teen screen opens without errors or sideways scrolling, shows the general-information note on money screens, uses the one
// level line, singular words ("1 fund", never "1 funds"), the short segment labels, the same chart
// ranges and legend words, the fund page's "1 month" equals the fund list, "Show more" on long
// lists, and the old routes still land on the new screens. Nothing is bought or changed.
// Run: npm run build && npm run preview, then DEMO_CODE=<the demo code> node tests/e2e/stage10-demo.mjs
import './lib/guard.mjs'
import { demoCopy } from './lib/session.mjs'
import { chromium } from '@playwright/test'

const APP = process.env.APP_URL ?? 'http://localhost:4173'
const CODE = process.env.DEMO_CODE
if (!CODE) throw new Error('Set DEMO_CODE')
const results = []
const check = (ok, name, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${info}` : ''}`) }
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const b = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const errors = []

// Stage 11: one private copy for both phones (never the shared demo family).
const { visit: VISIT } = await demoCopy('parent', { code: CODE, visit: process.env.VISIT })
async function phone(as) {
  const ctx = await b.newContext({ viewport: { width: 375, height: 740 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
  await ctx.addInitScript(() => { try { localStorage.setItem('intro-seen:parent', '1'); localStorage.setItem('intro-seen:teen', '1') } catch { /* private mode */ } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${as}: ${e.message}`))
  await page.goto(`${APP}/demo?code=${CODE}&visit=${VISIT}&as=${as}`)
  await page.waitForURL(new RegExp(`/${as}`), { timeout: 40000 })
  await page.locator('h1').first().waitFor({ timeout: 30000 })
  return page
}
// In-app navigation, like tapping a link (no reload).
async function go(page, path) {
  await page.evaluate((p) => { window.history.pushState({ idx: (history.state?.idx ?? 0) + 1 }, '', p); window.dispatchEvent(new PopStateEvent('popstate')) }, path)
  await page.waitForTimeout(1200)
  await page.locator('h1').first().waitFor({ timeout: 15000 })
  // The heading shows before the data ("Hi there … Loading…"): read the screen once it has loaded.
  await page.waitForFunction(() => !/Loading…/.test(document.querySelector('main')?.innerText ?? ''), null, { timeout: 20000 }).catch(() => {})
}
const OLD_LEVEL = /\d+ of \d+ credits to Level \d/
const PLURAL = /(?<![\d.,])1 (funds|orders|tasks|credits|plants|lessons|badges|teens|ideas)\b/
async function screen(page, path, { money = false } = {}) {
  await go(page, path)
  const r = await page.evaluate(() => ({
    over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    text: document.body.innerText,
    h1: document.querySelector('h1')?.textContent ?? '',
    small: [...document.querySelectorAll('main button, main a, nav a')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.height < 40 && getComputedStyle(e).display !== 'inline' }).map((e) => (e.textContent ?? '').trim().slice(0, 20)),
  }))
  check(r.over <= 0, `${path}: no sideways scrolling at 375 px`, `${r.over}px wider`)
  if (money) check(!/Practice money|made-up/i.test(r.text), `${path}: no "practice money" or "made-up" wording`)
  check(!OLD_LEVEL.test(r.text), `${path}: one level line (no old "N of M credits to Level" wording)`, OLD_LEVEL.exec(r.text)?.[0])
  check(!PLURAL.test(r.text), `${path}: singular words`, PLURAL.exec(r.text)?.[0])
  check(r.small.length === 0, `${path}: tap targets at least 40 px tall`, r.small.slice(0, 4).join(' | '))
  return r
}

try {
  // ---------------- parent
  const p = await phone('parent')
  const home = await screen(p, '/parent', { money: true })
  check(/since start/.test(home.text), 'Home: "since start"')
  check(/How Jamie[’']s money is invested/.test(home.text) && ['Steady plan', 'Milestones', 'Invest now'].every((w) => home.text.includes(w)), 'Home: how the money is invested, all three ways')
  check(/How Jamie is going/.test(home.text) && /Learned last/.test(home.text), 'Home: how Jamie is going')
  const going = await screen(p, '/parent/progress')
  check(/Credits earned each week/.test(going.text) && /What Jamie has learned/.test(going.text), 'How Jamie is going: the totals, the weeks and what Jamie has learned')
  await screen(p, '/parent/tasks?s=approve')
  const segs = (await p.getByRole('tab').allInnerTexts()).map((s) => s.replace(/\(.*\)/s, '').replace(/\d+/g, '').trim())
  check(segs.join('|') === 'Approve|Tasks|Ideas', `parent segments: ${segs.join(' · ')}`)
  await screen(p, '/parent/tasks?s=tasks')
  await screen(p, '/parent/tasks?s=ideas')
  const inv = await screen(p, '/parent/invest', { money: true })
  const chips = (await p.getByRole('group', { name: 'Chart range' }).first().getByRole('button').allInnerTexts()).map((s) => s.trim())
  // Only ranges with data behind them (the demo garden is about 100 days old).
  check(chips[0] === '5D' && chips.at(-1) === 'All' && chips.includes('1M') && !chips.includes('5Y'), `Invest chart ranges: ${chips.join(' · ')}`)
  check(/Value/.test(inv.text) && /Money put in/.test(inv.text), 'Invest chart legend: "Value" and "Money put in"')
  await screen(p, '/parent/invest/funds', { money: true })
  await p.getByRole('searchbox').fill('EX07')
  await p.waitForTimeout(400)
  const listPct = /([+−-]?\d+\.\d%)/.exec(await p.locator('ul.rows li', { hasText: 'World Shares' }).first().innerText())?.[1]
  const fund = await screen(p, '/parent/invest/etf/EX07', { money: true })
  const pagePct = /([+−-]?\d+\.\d%) over 1 year/.exec(fund.text)?.[1]
  check(!!listPct && listPct === pagePct, `EX07 over a year: list ${listPct}, fund page ${pagePct}`)
  check(/General information only|not advice/i.test(fund.text), 'fund page: general-information note')
  await screen(p, '/parent/invest/holdings', { money: true })
  await screen(p, '/parent/invest/orders', { money: true })
  await screen(p, '/parent/invest/steady', { money: true })
  const ms = await screen(p, '/parent/invest/milestones', { money: true })
  check(/(Milestone \d+ reached|Starting out) · \d+ of \d+ to Milestone \d+|Milestone \d+ reached · waiting for approval/.test(ms.text), 'Milestones: "Milestone N reached · X of Y to Milestone N+1"')
  const act = await screen(p, '/parent/activity')
  await p.locator('#activity-list li').first().waitFor({ timeout: 10000 }).catch(() => {}) // rows arrive after the heading
  const rows = await p.locator('#activity-list li').count()
  check(rows > 0 && rows <= 20, `Activity: first page shows ${rows} rows (at most 20)`)
  check(await p.getByRole('button', { name: 'Show more' }).isVisible(), 'Activity: "Show more" for older rows')
  check(!/\bAccount ·/.test(await p.locator('#activity-list').innerText()), 'Activity "All": no account housekeeping rows')
  check(act.h1 === 'Activity', 'Activity heading')
  await screen(p, '/parent/family')
  await go(p, '/parent/approvals')
  check(new URL(p.url()).pathname === '/parent/tasks' && new URL(p.url()).searchParams.get('s') === 'approve', 'old /parent/approvals → Tasks → Approve')
  const tid = await p.evaluate(() => new URL(document.querySelector('a[href^="/parent/teen-view/"]')?.getAttribute('href') ?? '/', location.href).pathname)
  if (tid.startsWith('/parent/teen-view/')) {
    const view = await screen(p, tid)
    check(/garden/i.test(view.h1) || /Hi /.test(view.text), 'parent "Visit Jamie\'s garden" opens read-only')
  }

  // ---------------- teen
  const t = await phone('teen')
  // Stage 11: the teen home is the full-screen garden with floating controls (no level tiles).
  const g = await screen(t, '/teen')
  const jar = t.getByRole('button', { name: /to Milestone \d+\. Your seed jar|reached waiting for \S/ }).first()
  await jar.waitFor({ timeout: 15000 }).catch(() => {})
  check(await jar.isVisible().catch(() => false), 'Garden: seed jar shows the progress to the next milestone', (await jar.getAttribute('aria-label').catch(() => '')) ?? 'not found')
  const wx = t.getByRole('button', { name: /^Weather: / }).first()
  check(await wx.isVisible().catch(() => false), 'Garden: weather control', (await wx.getAttribute('aria-label').catch(() => '')) ?? 'not found')
  check(/Your week/.test(g.text), 'Garden: "Your week"')
  await screen(t, '/teen/tasks')
  const tsegs = (await t.getByRole('tab').allInnerTexts()).map((s) => s.replace(/\(.*\)/s, '').replace(/\d+/g, '').trim())
  check(tsegs.join('|') === 'To do|Waiting|Done', `teen segments: ${tsegs.join(' · ')}`)
  await t.getByRole('tab', { name: 'Done' }).click()
  await t.waitForTimeout(300)
  const done = await t.locator('#done-list li').count()
  check(done <= 5, `teen Done list starts with at most 5 (${done})`)
  await screen(t, '/teen/learn')
  const money = await screen(t, '/teen/money', { money: true })
  const tchips = (await t.getByRole('group', { name: 'Chart range' }).first().getByRole('button').allInnerTexts()).map((s) => s.trim())
  check(tchips[0] === '5D' && tchips.at(-1) === 'All' && tchips.includes('1M') && !tchips.includes('5Y'), `teen Money chart ranges: ${tchips.join(' · ')}`)
  check(/Value/.test(money.text) && /Money put in/.test(money.text) && /since start/.test(money.text), 'teen Money: "Value", "Money put in", "since start"')
  const tf = await screen(t, '/teen/money/fund/EX07', { money: true })
  check(/General information only|not advice/i.test(tf.text), 'teen fund page: general-information note')
  await screen(t, '/teen/money/activity', { money: true })
  const me = await screen(t, '/teen/me')
  check(/\d+ of \d+ to Milestone \d+|waiting for approval/.test(me.text), 'Me: the milestone line')
  for (const [old, now] of [['/teen/investments', '/teen/money'], ['/teen/journey', '/teen/me'], ['/teen/credits', '/teen/me'], ['/teen/investments/EX07', '/teen/money/fund/EX07']]) {
    await go(t, old)
    check(new URL(t.url()).pathname === now, `old ${old} → ${now}`)
  }
  check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' ; '))
} catch (e) {
  check(false, 'demo walk crashed', e.message.split('\n')[0])
} finally {
  await b.close()
}
const failed = results.filter((ok) => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
