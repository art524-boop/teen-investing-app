// Fix 2026-12-24: the parent's Milestones list dates an approval by the Sydney day, not the UTC day
// (an approval before about 11 am in Sydney showed the day before). On a private demo copy (never
// the shared demo family or a real one). Reads only; the approval time is set in the answer the app reads.
//
// Run: npm run build && npx vite preview --port 4183, then
//   DEMO_CODE=<code> [VISIT=<private copy>] APP=http://localhost:4183 node tests/e2e/fix-milestone-date.mjs
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { demoCopy, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
let fails = 0, n = 0
const check = (ok, name, info = '') => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${ok ? '' : `\n       ${info}`}`) }

const { session: parent } = await demoCopy('parent', { visit: process.env.VISIT })
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })

const cases = [
  // [what, approved_at as the server stores it, the day it was in Sydney]
  ['5:26 am, daylight saving', '2026-12-22T18:26:00+00:00', 'Wed 23 Dec'],
  ['10:59 am, daylight saving', '2026-12-22T23:59:00+00:00', 'Wed 23 Dec'],
  ['11:01 am, daylight saving', '2026-12-23T00:01:00+00:00', 'Wed 23 Dec'],
  ['11:59 pm, daylight saving', '2026-12-23T12:59:00+00:00', 'Wed 23 Dec'],
  ['12:01 am, daylight saving', '2026-12-23T13:01:00+00:00', 'Thu 24 Dec'],
  ['9:30 am, standard time', '2026-06-09T23:30:00+00:00', 'Wed 10 June'],
  ['12:05 am on 1 July (a new financial year)', '2026-06-30T14:05:00+00:00', 'Wed 1 July'],
]
try {
  // A phone in Sydney, and one in Perth: the app always shows Sydney dates.
  for (const timezoneId of ['Australia/Sydney', 'Australia/Perth']) {
    for (const [what, at, want] of cases) {
      const ctx = await signedIn(b, parent, { viewport: { width: 390, height: 844 }, timezoneId })
      await ctx.route(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/, async (route) => {
        try {
          const r = await route.fetch()
          const j = await r.json()
          // For every teen, so it doesn't matter which one the screen opens on.
          j.milestones = j.wallets.map((w, i) => ({
            id: `00000000-0000-4000-8000-00000000001${i}`, teen_id: w.teen_id, level: 1, amount: 100, credits_total: 100,
            perk: null, reached_at: at, approved_at: at, order_id: null,
          }))
          await route.fulfill({ response: r, json: j })
        } catch { await route.continue().catch(() => {}) }
      })
      const page = await ctx.newPage()
      await page.goto(`${APP}/parent/invest/milestones`)
      const t = (await page.locator('.timeline li').first().innerText({ timeout: 20000 }).catch((e) => e.message)).replace(/\s+/g, ' ')
      // From half a year on, a date in another year says which: "Wed 10 June 2026".
      check(t.replace(/ 2026$/, '').endsWith(`· ${want}`), `approved ${what}, phone in ${timezoneId.split('/')[1]}: "${want}"`, t)
      await ctx.close()
    }
  }
} finally {
  await b.close()
}
console.log(`\n${n - fails}/${n} passed`)
process.exit(fails ? 1 : 0)
