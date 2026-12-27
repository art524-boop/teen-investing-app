// Stage 16, in the browser on the local copy: the three ways to invest (Home and their own page), a
// parent's line about why they chose a fund and where the teen reads it, "Ask your family" tasks, asking
// for help when someone doesn't feel safe, and the old links that now lead home. Local copy only.
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { moneyFamily, sql } from './lib/family.mjs'
import { signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4190'
let bad = 0
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${what}${ok || !more ? '' : `  -> ${String(more).slice(0, 500)}`}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const errs = []
const open = async (session) => {
  const p = await (await signedIn(b, session, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' })).newPage()
  p.setDefaultTimeout(12000)
  p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket/.test(m.text())) errs.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 160)}`) })
  p.on('pageerror', (e) => errs.push(`${p.url()}: ${String(e).slice(0, 160)}`))
  return p
}
const seen = (l, t = 12000) => l.first().waitFor({ state: 'visible', timeout: t }).then(() => true, () => false)
const text = async (l) => (await l.first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim()

const F = await moneyFamily(), kid = F.teens[0]
const par = await open(await F.parentSession()), t = await open(await F.teenSession())

/* ------------------------------------------------------------------ the three ways */
await par.goto(`${APP}/parent`)
await par.locator('#home-ways').waitFor()
const rows = (await par.locator('#home-ways li').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim())
check(rows.length === 3 && /^Steady plan \$50\.00 each fortnight, next on /.test(rows[0]) && /^Milestones \d+ of 100 credits, then \$100 once you approve/.test(rows[1]) && /^Invest now /.test(rows[2]), 'Home: all three ways, with where each one stands', rows.join(' | '))
const order = await par.evaluate(() => ['#home-total', '#home-ways', '#home-learning', '#this-week'].map((s) => document.querySelector(s)?.getBoundingClientRect().top ?? -1))
check(order.every((y, i) => y >= 0 && (!i || y > order[i - 1])), 'Home in order: investments, the three ways, what Mia is learning, her week', order.join(', '))
await par.goto(`${APP}/parent/invest/ways`)
await par.locator('.waycard').first().waitFor()
check(await par.locator('.waycard').count() === 3 && (await text(par.locator('.waylist'))).split('Example:').length === 4 && /Values can fall/.test(await text(par.locator('main'))), 'the page of the three ways: each with an example, and values can fall')
await par.locator('#set-steady').click()
check(await par.waitForURL('**/parent/invest/steady').then(() => true, () => false), 'each way leads to its own screen')

/* ------------------------------------------------------------------ why I chose this */
await par.goto(`${APP}/parent/invest/etf/EX07`)
const card = par.locator('.whycard')
await card.waitFor()
check(/Tell Mia why you chose/.test(await text(card)), 'a fund that is held asks the parent why, in one line')
await card.locator('input').fill('It holds companies from all over the world.')
await card.getByRole('button', { name: 'Save' }).click()
check(await seen(card.locator('.whytext', { hasText: 'companies from all over the world' })) && await seen(card.getByText('What Mia reads about')), 'saved, and shown the way Mia reads it')
await t.goto(`${APP}/teen/money/fund/EX07`)
check(await seen(t.locator('.whyline', { hasText: 'Why Ann chose this' })) && /companies from all over the world/.test(await text(t.locator('.whyline'))), 'Mia reads it on the fund’s page')
await card.getByRole('button', { name: 'Change' }).click()
await card.locator('input').fill('')
await card.getByRole('button', { name: 'Remove it' }).click()
check(await seen(card.getByText('Tell Mia why you chose')), 'the parent can take it back')
check(await t.locator('.whyline').waitFor({ state: 'detached', timeout: 15000 }).then(() => true, async () => { await t.reload(); await t.locator('h1').waitFor(); return await t.locator('.whyline').count() === 0 }), 'and it is gone for Mia')
await t.goto(`${APP}/teen/money/fund/EX01`)
await t.locator('h1').waitFor()
check(await t.locator('.whyline').count() === 0, 'a fund without a note says nothing about one')

/* ------------------------------------------------------------------ ask your family */
await par.goto(`${APP}/parent/tasks/new`)
await par.getByRole('tab', { name: 'Ask family' }).click()
const n = await par.locator('[data-tour="templates"] button').count()
check(n === 10, '"Ask your family": ten tasks to pick from', String(n))
await par.locator('[data-tour="templates"] button').first().click()
check((await par.getByLabel('Task name').inputValue()).length > 5, 'picking one fills in the task')

/* ------------------------------------------------------------------ someone who doesn't feel safe */
await t.goto(`${APP}/help/ask`)
await t.locator('#help-about').getByText('I don’t feel safe').click()
check(await seen(t.locator('#urgent', { hasText: 'You’re not in trouble' })) && await seen(t.locator('.care.now', { hasText: '1800 55 1800' })), '"I don’t feel safe": the helplines come first, before anything is sent')
await t.locator('#help-form textarea').fill('E2E test message, nobody is in danger.')
await t.locator('#help-send').click()
check(await seen(t.getByText('Thank you for telling us.')) && await seen(t.locator('.care.now')), 'the answer thanks them, says who reads it, and keeps the helplines up')
const ref = await text(t.locator('#help-ref'))
check(sql(`select count(*) from private.safety_cases s join public.support_cases c on c.id = s.case_id where c.ref = '${ref}'`) === '1', 'the message is kept apart as a safety message')
await par.goto(`${APP}/parent/help/messages`)
await par.locator('h1').waitFor(); await par.waitForTimeout(800)
check(!(await text(par.locator('main'))).includes(ref), 'the parent’s messages don’t show it')
sql(`delete from private.safety_cases where case_id = (select id from public.support_cases where ref = '${ref}')`)

/* ------------------------------------------------------------------ names, and links from before */
for (const [p, from, to] of [[par, '/parent/intro', '/parent'], [t, '/teen/intro', '/teen'], [t, '/teen/learn/m/m1', '/teen/learn/l/']]) {
  await p.goto(APP + from)
  check(await p.waitForURL((u) => u.pathname === to || (to.endsWith('/') && u.pathname.startsWith(to)), { timeout: 8000 }).then(() => true, () => false), `an old link still works: ${from}`, p.url())
}
const old = []
for (const [p, paths] of [[par, ['/parent', '/parent/invest', '/parent/invest/milestones', '/parent/invest/funds', '/parent/invest/orders', '/parent/activity', '/parent/family', '/parent/learn', '/help']], [t, ['/teen', '/teen/money', '/teen/me', '/teen/me/levels', '/teen/learn', '/teen/tasks']]]) for (const x of paths) {
  await p.goto(APP + x)
  await p.waitForFunction(() => document.querySelector('h1, .gl-stage') && !document.querySelector('.skel, [aria-busy=true]'), null, { timeout: 15000 }).catch(() => {})
  const m = /\b(Level \d|Buy a fund|[Ww]allet|[Mm]odules?|[Tt]opics?|Extras from)\b/.exec(await p.locator('body').innerText())
  if (m) old.push(`${x}: "${m[0]}"`)
}
check(!old.length, 'the old names (Level, Buy a fund, wallet, module, topic, extras) appear nowhere', old.join(' | '))

/* ------------------------------------------------------------------ each way counts its own orders; nothing red before a choice */
{
  let slow = 0
  const p = await open(await F.parentSession())
  const change = async (route) => {
    const r = await route.fetch(), j = await r.json()
    const o = j.orders.find((x) => x.teen_id === kid.id && x.kind !== 'sell')
    j.orders = [{ ...o, id: '00000000-0000-4000-8000-000000000016', kind: 'milestone', status: 'waiting', amount: 100, filled_at: null }, ...j.orders.filter((x) => x.status === 'filled')]
    j.milestones = []
    for (const x of j.plans) if (x.kind === 'milestone') { x.etf_split = {}; x.amount = 100 }
    if (slow) await new Promise((done) => setTimeout(done, slow))
    await route.fulfill({ response: r, json: j }).catch(() => {})
  }
  await p.context().route(/\/rpc\/family_investments$/, change)
  await p.goto(`${APP}/parent`)
  await p.locator('#way-now').waitFor()
  const now = await text(p.locator('#way-now')), mile = await text(p.locator('#way-milestones'))
  check(!/waiting to buy/.test(now) && /\$100\.00 waiting to buy/.test(mile), 'Home: a waiting milestone shows on its own row, not under Invest now', `${now} | ${mile}`)
  await p.goto(`${APP}/parent/invest/milestones`)
  await p.getByRole('button', { name: 'Set up the milestone plan' }).click()
  await p.locator('dialog #split-add').waitFor()
  check(!(await p.locator('dialog[open] .err').count()) && await seen(p.locator('dialog[open]').getByText('Add a fund to finish the plan.')), 'milestone settings opens with the next step, not with errors')
  slow = 1500
  await p.goto(`${APP}/parent/invest/order`)
  let early = ''
  for (let i = 0; i < 12; i++) { early += await p.locator('body').innerText(); await p.waitForTimeout(100) }
  check(!/\$0\.00/.test(early), 'the order screen waits for the money before saying what is in the account')
  await p.setViewportSize({ width: 320, height: 640 })
  await p.goto(`${APP}/parent/family/file`)
  await p.locator('#family-file').waitFor()
  check(await p.evaluate(() => document.documentElement.scrollWidth <= 320 && document.querySelector('.rd-footer').getBoundingClientRect().width <= 320), 'the page to print fits a 320 px phone, button and all')
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT, fullPage: true })
}

check(!errs.length, 'no console errors', errs.join(' | '))
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
