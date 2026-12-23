// Fix 2026-12-24: a monthly statement's value equals the total of the investments it lists (they
// could differ by a cent). On a private demo copy (never the shared demo family or a real one).
// Reads only. Needs supabase/pending/061_statement_value_matches_holdings.sql to be applied: before
// that, it fails for any month where the two roundings differ.
//
// Run: npm run build && npx vite preview --port 4183, then
//   DEMO_CODE=<code> [VISIT=<private copy>] APP=http://localhost:4183 node tests/e2e/fix-statement-total.mjs
import { chromium } from 'playwright'
import { demoCopy, rpcAs, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
let fails = 0, n = 0
const check = (ok, name, info = '') => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${ok ? '' : `\n       ${info}`}`) }
const cents = (x) => Math.round(Number(x) * 100)
const money = (x) => `$${Number(x).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const { session: parent } = await demoCopy('parent', { visit: process.env.VISIT })
const T = (await rpcAs(parent, 'family_snapshot')).teens[0]
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date())
const months = [0, 1, 2, 3, 4, 5].map((k) => new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - k, 1)).toISOString().slice(0, 7))

const answers = []
for (const ym of months) answers.push(await rpcAs(parent, 'monthly_statement', { p_teen: T.id, p_month: `${ym}-01` }))
months.forEach((ym, i) => {
  const s = answers[i]
  const total = s.holdings.reduce((a, h) => a + cents(h.value), 0)
  check(cents(s.closing_value) === total, `${ym}: the value equals the investments listed`, `value ${s.closing_value}, listed ${total / 100}`)
  if (i > 0) check(cents(s.closing_value) === cents(answers[i - 1].opening_value), `${ym}: closes at what the next month opens with`, `${s.closing_value} / ${answers[i - 1].opening_value}`)
})

const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
try {
  for (const i of [0, 1]) {
    const ctx = await signedIn(b, parent, { viewport: { width: 390, height: 844 } })
    const page = await ctx.newPage()
    await page.goto(`${APP}/parent/statements/month/${T.id}/${months[i]}`)
    const t = (await page.locator('#statement').innerText({ timeout: 20000 })).replace(/\s+/g, ' ')
    const value = t.match(/Value (?:on [^$]*|at the end of the month )(\$[\d,.]+)/)?.[1]
    const total = t.match(/Total (\$[\d,.]+)/)?.[1] ?? money(0)
    check(!!value && value === total, `${months[i]} on screen: value and Total are the same`, `value ${value}, Total ${total}`)
    await ctx.close()
  }
} finally {
  await b.close()
}
console.log(`\n${n - fails}/${n} passed`)
process.exit(fails ? 1 : 0)
