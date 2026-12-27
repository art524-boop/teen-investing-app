// Stage 15d, in the browser on the local copy: credits per lesson, the garden sign, the plainer home at
// 16, tasks to pick from (the lessons themselves are in stage16-learn),
// what happens offline, the owner's fund details, and an automatic accessibility check of every main
// screen. Local copy only.   E2E_OWNER = a fresh owner login; the runner makes one.
import './lib/guard.mjs'
import fs from 'node:fs'
import { chromium } from 'playwright'
import { moneyFamily, sql, totp } from './lib/family.mjs'
import { signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4190'
let bad = 0
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${what}${ok || !more ? '' : `  -> ${String(more).slice(0, 700)}`}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' }
const errs = []
const open = async (session, opts = phone) => {
  const p = await (session ? await signedIn(b, session, opts) : await b.newContext(opts)).newPage()
  p.setDefaultTimeout(12000)
  p.on('console', (m) => { if (m.type() === 'error' && !/status of (400|401|403|422|429)|ERR_INTERNET_DISCONNECTED|WebSocket/.test(m.text())) errs.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 160)}`) })
  p.on('pageerror', (e) => errs.push(`${p.url()}: ${String(e).slice(0, 160)}`))
  return p
}
const go = async (p, path) => {
  await p.goto(APP + path)
  await p.waitForFunction(() => document.querySelector('h1, .gl-stage') && !document.querySelector('.skel, [aria-busy=true], .loading'), null, { timeout: 15000 }).catch(() => errs.push(`${path}: still loading`))
  if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) errs.push(`${path}: scrolls sideways`)
}
const seen = (l, t = 12000) => l.first().waitFor({ state: 'visible', timeout: t }).then(() => true, () => false)
const btn = (p, name) => p.getByRole('button', { name })

const F = await moneyFamily()
const kid = F.teens[0]
sql(`update public.teens set age_band = 16, unlocked_level = 6 where id = '${kid.id}'`)
const t = await open(await F.teenSession()), par = await open(await F.parentSession())

/* ------------------------------------------------------------------ the quiz */
await go(par, '/parent/family')
await par.locator('#lesson-credits').getByRole('button', { name: '5', exact: true }).click()
check(await seen(par.getByText('Lessons now give 5 credits')), 'the parent chooses 5 credits a lesson')
await go(t, '/teen/learn')
check(await seen(t.locator('.nextcard', { hasText: '5 credits when you pass' })), 'the teen sees the same number')
await go(par, '/parent/learn')
check(await seen(par.locator('#dinner')), 'the parent gets something to ask at dinner')

/* ------------------------------------------------------------------ the sign, the garden, the plainer home */
await go(t, '/teen/me/garden-name')
await t.locator('#ggoal').fill('Save $900 for a car'); await btn(t, 'Save').click()
check(await seen(t.getByText('Leave out amounts of money')), 'a sign with an amount is refused, kindly')
await t.locator('#ggoal').fill('My first car'); await btn(t, 'Save').click()
await t.waitForURL('**/teen/me')
await go(t, '/teen')
check(await t.locator('.gl-lbl.gate[aria-label*="Growing towards: My first car"]').first().waitFor({ state: 'attached' }).then(() => true, () => false), 'the sign stands in the garden')
check(await t.locator('.gl-lbl.lock').count() <= 1, 'only the next bed has a sign')
await go(par, `/parent/teen-view/${kid.id}`)
await btn(par, 'Garden notes').click()
check(await seen(par.locator('#teen-goal')), 'the parent sees the sign')
await par.getByRole('button', { name: /Take down/ }).click()
await par.locator('#teen-goal').waitFor({ state: 'detached' }).catch(() => {})
check(sql(`select goal is null from public.teens where id = '${kid.id}'`) === 't', 'and can take it down')
await go(t, '/teen/me')
await t.locator('#simple-sw').check()
await seen(t.getByText('Money first').first())
await t.waitForTimeout(600)
await go(t, '/teen')
check(await seen(t.locator('#simple-total')) && await t.locator('.rd-tabs a').first().innerText().then((x) => /Home/.test(x)), 'at 16 the home can be Money first')
await t.locator('#simple-garden').click()
check(await seen(t.locator('.gl-stage, .gl')), 'with the garden one tap away')

/* ------------------------------------------------------------------ earning ideas, offline, keyboard */
await go(par, '/parent/tasks/new'); await par.getByRole('tab', { name: 'Earning' }).click()
check(await seen(btn(par, /Write a one-page résumé/)), 'earning ideas are there to pick')
await par.keyboard.press('ArrowLeft')
check(await par.getByRole('tab', { name: 'Ask family' }).getAttribute('aria-selected') === 'true' && await par.locator('[data-tour="templates"] button').count() >= 10, 'arrow keys move between the packs, to ten "Ask your family" tasks')
await go(par, '/parent/invest')
await par.locator('.rd-tabs a', { hasText: 'Tasks' }).click()
check(await par.waitForFunction(() => document.activeElement?.tagName === 'H1', null, { timeout: 5000 }).then(() => true, () => false), 'a new tab moves the focus to its title')
await go(par, '/parent/invest?add=1')
await par.locator('#addmoney-go').waitFor()
// The connection drops while a refresh is on its way: the refresh fails, and the open sheet stays.
let asked, drop
const started = new Promise((r) => { asked = r }), dropped = new Promise((r) => { drop = r })
await par.route(/\/rpc\/family_investments$/, async (r) => { asked(true); await dropped; await r.abort('internetdisconnected') })
await par.waitForTimeout(1500) // the live connection is listening
sql(`update public.plans set amount = amount where family_id = '${F.id}'`)
check(await Promise.race([started, new Promise((r) => setTimeout(() => r(false), 10000))]), 'a change on the server starts a refresh')
await par.context().setOffline(true)
await par.evaluate(() => window.dispatchEvent(new Event('offline')))
drop(); await par.waitForTimeout(500)
check(await par.locator('#addmoney-go').isVisible() && !(await par.locator('#load-problem').count()), 'the connection drops during it: the Add money sheet stays open')
await par.unroute(/\/rpc\/family_investments$/)
check(await seen(par.locator('.rd-offline', { hasText: "You're offline. What you see is from" })), 'offline, the app says how old the numbers are')
const before = sql(`select count(*) from public.deposits where family_id = '${F.id}'`)
await par.evaluate(() => { const x = document.querySelector('#addmoney-go'); x.disabled = false; x.click() })
check(await seen(par.getByText("nothing was sent")), 'a money button says nothing was sent')
await par.context().setOffline(false)
await par.evaluate(() => window.dispatchEvent(new Event('online')))
await par.waitForTimeout(800)
check(sql(`select count(*) from public.deposits where family_id = '${F.id}'`) === before, 'and nothing goes later by itself')

/* ------------------------------------------------------------------ charts as a table, the statement */
await go(t, '/teen/money')
await t.locator('.chart-table summary').first().click()
check(await seen(t.locator('.chart-table td').first()), 'a chart opens as a table')

/* ------------------------------------------------------------------ automatic accessibility check */
const axe = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
const scan = async (p, path) => {
  await go(p, path)
  await p.waitForTimeout(250)
  await p.evaluate(axe)
  const r = await p.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] }))
  // A button bar that stays at the bottom covers whatever has not been scrolled up yet: not a small target.
  return r.violations.map((v) => ({ ...v, nodes: v.nodes.filter((n) => !/partially obscured/.test(n.any[0]?.message ?? '')) })).flatMap((v) => v.nodes.slice(0, 4).map((n) => `${path} ${v.id} ${n.target.join(' ')} ${(n.any[0]?.message ?? '').slice(0, 140)}`))
}
const pub = await open(null)
const LIST = [
  [pub, ['/', '/parent/login', '/parent/signup', '/teen/login', '/teen/join', '/help', '/help/ask', '/legal', '/accessibility']],
  [par, ['/parent', '/parent/tasks', '/parent/tasks/new', '/parent/invest', '/parent/invest/funds', '/parent/invest/holdings', '/parent/invest/etf/EX07', '/parent/invest/order', '/parent/invest/sell/EX07', '/parent/invest/orders', '/parent/invest/steady', '/parent/invest/milestones', '/parent/invest/money', '/parent/statements', '/parent/activity', '/parent/family', '/parent/account', '/parent/account/security', '/parent/account/details', '/parent/account/close', '/parent/alerts', '/parent/learn', '/parent/learn/course/2', '/parent/learn/ask', '/parent/learn/guide/when-it-falls', '/parent/invest/ways']],
  [t, ['/teen', '/teen/garden', '/teen/tasks', '/teen/learn', '/teen/learn/course/1', '/teen/learn/l/c1-curve', '/teen/learn/ask', '/teen/learn/ask/sell-after-fall', '/teen/money', '/teen/money/activity', '/teen/me', '/teen/me/levels', '/teen/me/badges', '/teen/me/credits', '/teen/me/privacy', '/teen/me/garden-name', '/teen/alerts']],
]
const found = (await Promise.all(LIST.map(async ([p, l]) => { const out = []; for (const x of l) out.push(...await scan(p, x)); return out }))).flat()
found.forEach((f) => console.log(`  ${f}`))
check(!found.length, `no accessibility faults on ${LIST.flatMap((x) => x[1]).length} screens`, `${found.length} found`)

/* ------------------------------------------------------------------ the owner's fund details */
const own = await open(null, { ...phone, viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false })
await own.goto(`${APP}/parent/login`); await own.getByLabel('Email').fill(process.env.E2E_OWNER); await own.getByLabel('Password').fill(process.env.E2E_PASSWORD); await btn(own, 'Log in').click()
await own.locator('.secret').first().waitFor()
await own.getByLabel(/6-digit code/).fill(totp((await own.locator('.secret').first().textContent()).trim())); await btn(own, 'Continue').click()
await own.waitForURL('**/owner**').catch(() => {})
await btn(own, /^Money/).first().click().catch(() => {})
await own.getByRole('tab', { name: /^Money/ }).click({ timeout: 2000 }).catch(() => {})
await own.locator('#fund-pick').selectOption('EX31')
const fee = await own.locator('#fund-fee').inputValue()
await own.locator('#fund-fee').fill('0.36'); await own.locator('#fund-save').click()
check(await seen(own.locator('#fund-look', { hasText: '0.36' })) && Number(sql("select fee from public.etfs where code = 'EX31'")) === Number(fee), 'the owner sees a change before it is saved')
await own.locator('#fund-save').click()
check(await seen(own.getByText('Write why, for the history.')), 'and has to say why')
await own.locator('#fund-note').fill('New fee from the issuer'); await own.locator('#fund-save').click()
check(await seen(own.getByText('History (')) && Number(sql("select fee from public.etfs where code = 'EX31'")) === 0.36, 'then it is saved with its history')
sql(`update public.etfs set fee = ${Number(fee)} where code = 'EX31'`)

check(!errs.length, 'no console errors, stuck screens or sideways scroll', errs.join(' | '))
await b.close()
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
process.exit(bad ? 1 : 0)
