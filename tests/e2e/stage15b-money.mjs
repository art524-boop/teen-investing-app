// Stage 15b: one made-up family with four months of history (tests/e2e/lib/family.mjs). Every screen
// that shows money must show the same numbers, on phone and desktop; then selling, alerts, the
// download, closing, and what a teen may and may not see. Local copy only.
import './lib/guard.mjs'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { moneyFamily, sql } from './lib/family.mjs'
import { signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4190'
let bad = 0
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${what}${ok || !more ? '' : `  -> ${more}`}`) }
const usd = (n) => `$${Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const f = await moneyFamily()
const [mia, leo] = f.teens
const parent = await f.parentSession(), teen = await f.teenSession()
const db = (q) => sql(q.replaceAll('$T', `'${mia.id}'`).replaceAll('$F', `'${f.id}'`))
check(db('select count(*) from private.reconcile_teen($T)') === '0' && sql(`select count(*) from private.reconcile_teen('${leo.id}')`) === '0', 'the records agree to the cent', db('select string_agg(kind || detail::text, \';\') from private.reconcile_teen($T)'))
const value = usd(db('select sum(value) from public.holdings where teen_id = $T')), cash = usd(db('select free_cash from public.wallets where teen_id = $T'))

const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const errs = []
const open = async (session, opts) => {
  const c = await signedIn(b, session, { reducedMotion: 'reduce', serviceWorkers: 'block', acceptDownloads: true, ...opts })
  const p = await c.newPage()
  p.on('console', (m) => { if (m.type() === 'error') errs.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 160)}`) })
  p.on('pageerror', (e) => errs.push(`${p.url()}: ${String(e).slice(0, 160)}`))
  return p
}
const go = async (p, path) => {
  await p.goto(APP + path)
  await p.waitForFunction(() => document.querySelector('h1, .gl-stage') && !document.querySelector('.skel, [aria-busy=true], .loading'), null, { timeout: 15000 }).catch(() => errs.push(`${path}: still loading`))
  const side = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  if (side > 0) errs.push(`${path}: scrolls sideways by ${side}px`)
  return (await p.locator('main').innerText()).replace(/\s+/g, ' ')
}
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, wide = { viewport: { width: 1280, height: 800 } }

/* ---------------------------------------------------------------- every screen agrees, both sizes */
const pages = { phone: await open(parent, phone), wide: await open(parent, wide) }
for (const [size, p] of Object.entries(pages)) {
  const got = {}
  for (const [k, path] of [['Home', '/parent'], ['Invest', '/parent/invest'], ['Holdings', '/parent/invest/holdings'], ['Money in and out', '/parent/invest/money'], ['this month’s statement', `/parent/statements/month/${mia.id}/${sql("select to_char(private.syd_today(), 'YYYY-MM')")}`]]) got[k] = await go(p, path)
  const missing = ['Home', 'Invest', 'Holdings', 'this month’s statement'].filter((k) => !got[k].includes(value))
  check(!missing.length, `${size}: Home, Invest, Holdings and the statement all show ${value}`, missing.join(', '))
  const noCash = ['Home', 'Invest', 'Money in and out', 'this month’s statement'].filter((k) => !got[k].includes(cash))
  check(!noCash.length, `${size}: the same cash (${cash}) on Home, Invest, Money and the statement`, noCash.join(', '))
}
const tp = await open(teen, phone)
const tm = await go(tp, '/teen/money')
check(tm.includes(value) && tm.includes(cash), 'the teen’s Money shows the same value and cash')
check(/Australian 200 sold/.test(tm) && /For your school camp/.test(tm), 'the teen sees the sale and the parent’s note', tm.slice(-400))
check(/Your funds have paid \$/.test(tm), 'the teen sees what the funds paid')
check(!/PayTo|062|Withdraw|declined|Sell\b/i.test(tm), 'no bank details and no selling on the teen’s Money')
for (const path of ['/parent/invest/sell/EX07', '/parent/account/close', '/parent/statements/download']) {
  await tp.goto(APP + path); await tp.waitForTimeout(400)
  check(new URL(tp.url()).pathname === '/parent/login', `a teen opening ${path} only gets the parent log-in`, tp.url())
}
const ta = await go(tp, '/teen/alerts')
check(!/PayTo|bank|withdraw/i.test(ta), 'the teen’s alerts say nothing about the bank')

/* ---------------------------------------------------------------- orders: every state in plain words */
const p = pages.phone
let t = await go(p, '/parent/invest/orders')
check(/Not accepted/.test(t) && /is back in the cash account/.test(t) && /Try this order again/.test(t), 'a rejected order: the reason, where the money is, and Try again', t.slice(0, 300))
await p.getByRole('button', { name: 'Didn’t go through' }).click(); await p.waitForTimeout(500)
check(await p.locator('article.order').count() === 1, 'the filter shows only the one that didn’t go through')

/* ---------------------------------------------------------------- selling (the market is closed or open) */
await go(p, '/parent/invest/sell/EX15')
await p.fill('#sell-amount', '99999')
check(await p.locator('#sell-next').isDisabled() && /You can sell up to/.test(await p.locator('#sell-hint').innerText()), 'more than is held can’t be sold')
await p.fill('#sell-amount', '60'); await p.click('#sell-next'); await p.waitForSelector('#sell-review')
t = (await p.locator('#sell-review').innerText()).replace(/\s+/g, ' ')
check(/Fee \$0\.00/.test(t) && /You get \$/.test(t) && /Money arrives/.test(t) && /Sales take 2 business days/.test(t), 'the review shows fee, proceeds and the day the money arrives', t)
await p.dblclick('#sell-confirm'); await p.waitForSelector('#sale-done')
const st = await p.locator('#sale-done').getAttribute('data-status')
check(db("select count(*) from public.orders where teen_id = $T and kind = 'sell' and etf_code_of(id) = 'EX15'".replace("etf_code_of(id) = 'EX15'", "exists (select 1 from public.order_lines l where l.order_id = orders.id and l.etf_code = 'EX15')")) === '1', 'a double tap places one sale')
await p.getByRole('link', { name: 'View order' }).click(); await p.waitForSelector('article.order[data-kind=sell]')
if (st === 'waiting') {
  await p.locator('article.order[data-status=waiting] button', { hasText: 'Cancel' }).click()
  await p.click('#confirm-cancel')
  await p.waitForFunction(() => !document.querySelector('article.order[data-status=waiting]'), null, { timeout: 8000 }).catch(() => {})
  check(db("select status from public.orders where teen_id = $T and kind = 'sell' order by placed_at desc limit 1") === 'cancelled', 'a waiting sale can be cancelled')
}

/* ---------------------------------------------------------------- alerts */
// The first count is refused on purpose: the bell must ask again by itself.
let refused = 0
await p.route(/rest\/v1\/notifications\?/, (r) => r.request().method() === 'HEAD' && !refused++ ? r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }) : r.continue())
await go(p, '/parent')
await p.waitForSelector('#alerts-open .dot', { timeout: 15000 }).catch(() => {})
await p.unroute(/rest\/v1\/notifications\?/)
const logged = errs.findIndex((e) => /\b503\b/.test(e)); if (logged >= 0) errs.splice(logged, 1) // the browser logs the refusal
check(await p.locator('#alerts-open .dot').count() === 1, 'the bell shows there are new alerts, after a first count that failed', `refused ${refused}`)
await p.click('#alerts-open'); await p.waitForSelector('#alerts')
check((await p.locator('#alerts').innerText()).includes('$60.17') || (await p.locator('#alerts').innerText()).includes('go through'), 'the order that didn’t go through is in the alerts')
await p.getByRole('button', { name: 'Security' }).click(); await p.waitForTimeout(400)
await p.click('#alerts-read').catch(() => {}); await p.waitForTimeout(500)
check(db(`select count(*) from public.notifications where user_id = '${f.parentId}' and read_at is null`) === '0', 'Mark all as read marks them all')
await go(p, '/parent/account/notifications')
await p.getByRole('switch', { name: /No pushes at night/ }).click(); await p.waitForTimeout(500)
check(db(`select quiet_from || '-' || quiet_to from public.notification_prefs where user_id = '${f.parentId}'`) === '21-7', 'quiet hours are saved')
check(/Always on/.test(await p.locator('#push-always').innerText()), 'money and security alerts can’t be switched off')

/* ---------------------------------------------------------------- the download */
await go(p, '/parent/statements/download')
const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('#records-go')])
const dir = fs.mkdtempSync('/tmp/records-'), zip = `${dir}/r.zip`
await dl.saveAs(zip)
execFileSync('python3', ['-I', '-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])', zip, dir])
const csv = (n) => fs.readFileSync(`${dir}/spreadsheets/${n}.csv`, 'utf8').trim().split('\r\n')
const pdfs = fs.readdirSync(`${dir}/pdfs`, { recursive: true }).filter((x) => String(x).endsWith('.pdf'))
check(csv('money-in').length - 1 === Number(db('select count(*) from public.deposits where family_id = $F')), 'the download has every deposit')
const sum = csv('cash-account').slice(1).filter((l) => l.startsWith('Mia,')).reduce((a, l) => a + Number(l.split(',').pop()), 0)
check(Math.abs(sum - Number(db('select free_cash + steady_cash from public.wallets where teen_id = $T'))) < 0.005, 'the cash lines add up to the cash account', sum.toFixed(2))
check(pdfs.length >= 10 && pdfs.every((x) => fs.readFileSync(`${dir}/pdfs/${x}`).subarray(0, 5).toString() === '%PDF-'), `and ${pdfs.length} statements and tax summaries as PDFs`)

/* ---------------------------------------------------------------- closing */
await go(p, `/parent/account/close?teen=${leo.id}`)
await p.click('#close-start'); await p.waitForSelector('#close-confirm')
check(await p.locator('#close-confirm').isDisabled() && /still held/.test(await p.locator('#close-step-1').innerText()), 'closing: it can’t finish while funds are held, and says which step is next')
await p.click('#close-stop'); await p.waitForSelector('#close-start')
check(sql(`select status from public.closures where teen_id = '${leo.id}' order by started_at desc limit 1`) === 'stopped', 'and it can be stopped')
await go(p, '/parent/account/delete')
check(/about someone’s safety, we keep it/.test(await p.locator('main').innerText()), 'deleting: it says what is kept, safety messages too')
await b.close()
check(!errs.length, 'no console errors and nothing wider than the screen', errs.slice(0, 8).join(' | '))
console.log(bad ? `${bad} FAILED` : 'ALL PASSED')
process.exit(bad ? 1 : 0)
