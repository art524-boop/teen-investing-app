// Fix 2026-12-25: on trade confirmations and statements, units x the price shown gives the amount
// shown (prices have 4 decimals, but were printed rounded to the cent). On a private demo copy
// (never the shared demo family or a real one). Reads only.
//
// Run: npm run build && npx vite preview --port 4183, then
//   DEMO_CODE=<code> [VISIT=<private copy>] APP=http://localhost:4183 node tests/e2e/fix-unit-price.mjs
import { chromium } from 'playwright'
import { demoCopy, rpcAs, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
let fails = 0, n = 0
const check = (ok, name, info = '') => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${ok ? '' : `\n       ${info}`}`) }
const num = (s) => Number(s.replace(/,/g, ''))

const { session: parent } = await demoCopy('parent', { visit: process.env.VISIT })
const snap = await rpcAs(parent, 'invest_snapshot')
const T = snap.wallets[0].teen_id
const orders = snap.orders.filter((o) => o.status === 'filled')
const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date()).split('-').map(Number)
const month = (k) => new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7)
const S = '/parent/statements'
const docs = [...orders.map((o, i) => [`confirmation ${i + 1}`, `${S}/confirmation/${o.id}`]), ['this month', `${S}/month/${T}/${month(0)}`], ['last month', `${S}/month/${T}/${month(1)}`], ['tax summary', `${S}/tax/${T}/${m >= 7 ? y + 1 : y}`]]

const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
try {
  const ctx = await signedIn(b, parent, { viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  for (const [name, path] of docs) {
    await page.goto(`${APP}${path}`)
    const t = (await page.locator('#statement').innerText({ timeout: 20000 })).replace(/\s+/g, ' ')
    const lines = [...t.matchAll(/([\d,.]+) units at \$([\d,.]+) \$([\d,.]+)/g)]
    check(lines.length > 0, `${name}: lists units, a price and an amount`, t.slice(0, 200))
    for (const [, u, p, a] of lines) check(Math.abs(num(u) * num(p) - num(a)) < 0.0051, `${name}: ${u} x $${p} = $${a}`, `gives $${(num(u) * num(p)).toFixed(4)}`)
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: nothing runs off the side`)
  }
} finally {
  await b.close()
}
console.log(`\n${n - fails}/${n} passed`)
process.exit(fails ? 1 : 0)
