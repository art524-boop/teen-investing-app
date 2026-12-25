// Fix 2026-12-23: a monthly statement opened before the month is over says so, and dates its values,
// instead of calling them the end of the month. On a private demo copy (never the shared demo family
// or a real one). Reads only; the statement's "made on" date is set in the answer to check each case.
//
// Run: npm run build && npx vite preview --port 4183, then
//   DEMO_CODE=<code> [VISIT=<private copy>] APP=http://localhost:4183 node tests/e2e/fix-month-statement.mjs
import './lib/guard.mjs'
import fs from 'node:fs'
import { chromium } from 'playwright'
import { demoCopy, rpcAs, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
let fails = 0, n = 0
const check = (ok, name, info = '') => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${ok ? '' : `\n       ${info}`}`) }

const { session: parent } = await demoCopy('parent', { visit: process.env.VISIT })
const T = (await rpcAs(parent, 'family_snapshot')).teens[0]
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date())
const ym = today.slice(0, 7)
const real = await rpcAs(parent, 'monthly_statement', { p_teen: T.id, p_month: `${ym}-01` })
const LONG = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'long', year: 'numeric' })
const long = (d) => LONG.format(new Date(`${d}T12:00:00+10:00`))
const next = new Date(`${real.to}T12:00:00Z`)
next.setUTCDate(next.getUTCDate() + 1)

const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
try {
  const cases = [
    ['on the last day', real.to, false],
    ['the day after', next.toISOString().slice(0, 10), true],
  ]
  // As the server answers today (skipped on the last day of a month: the same as the first case).
  if (real.made_on < real.to) cases.unshift(['as it is today', null, false])
  for (const [name, madeOn, over] of cases) {
    const ctx = await signedIn(b, parent, { viewport: { width: 390, height: 844 }, acceptDownloads: true })
    if (madeOn) {
      await ctx.route('**/rest/v1/rpc/monthly_statement', async (route) => {
        const r = await route.fetch()
        await route.fulfill({ response: r, json: { ...(await r.json()), made_on: madeOn } })
      })
    }
    const page = await ctx.newPage()
    await page.goto(`${APP}/parent/statements/month/${T.id}/${ym}`)
    const screen = (await page.locator('#statement').innerText({ timeout: 20000 })).replace(/\s+/g, ' ')
    const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#pdf-download').click()])
    const pdf = fs.readFileSync(await d.path(), 'latin1')
    const day = long(madeOn ?? real.made_on)
    for (const [where, s] of [['screen', screen], ['PDF', pdf]]) {
      const info = s.slice(0, 500)
      if (over) {
        check(s.includes('Value at the end of the month') && s.includes('Investments held at the end of the month') && !s.includes('over yet'), `${name}, ${where}: a finished month keeps its end-of-month wording`, info)
      } else {
        check(!s.includes('at the end of the month'), `${name}, ${where}: nothing is called the end of the month`, info)
        check(s.includes(`Value on ${day}`) && s.includes(`Investments held on ${day}`), `${name}, ${where}: values are dated ${day}`, info)
        check(/This month isn.t over yet, so these figures may change/.test(s), `${name}, ${where}: says the month isn't over`, info)
      }
    }
    const value = Number(real.closing_value).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    check(screen.includes(`$${value}`), `${name}: the value itself is unchanged ($${value})`, screen.slice(0, 500))
    await ctx.close()
  }
} finally {
  await b.close()
}
console.log(`\n${n - fails}/${n} passed`)
process.exit(fails ? 1 : 0)
