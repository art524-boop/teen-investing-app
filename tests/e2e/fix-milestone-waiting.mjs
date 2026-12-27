// Fix 2026-12-23: an approved milestone isn't called "invested" while its order waits for the market.
// On a private demo copy (never the shared demo family or a real one). The order's status is set in
// the answers the app reads, so both cases are checked whether the market is open or closed, and the
// approval itself is answered by the test: nothing is approved or bought.
//
// Run: npm run build && npx vite preview --port 4183, then
//   DEMO_CODE=<code> [VISIT=<private copy>] APP=http://localhost:4183 node tests/e2e/fix-milestone-waiting.mjs
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { demoCopy, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
let fails = 0, n = 0
const check = (ok, name, info = '') => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${ok ? '' : `\n       ${info}`}`) }
const flat = (s) => String(s).replace(/\s+/g, ' ')

const { session: parent, visit } = await demoCopy('parent', { visit: process.env.VISIT })
const { session: teen } = await demoCopy('teen', { visit })
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })

const ORDER = '00000000-0000-4000-8000-000000000001'

/** One approved level (and, with `pending`, a second one ready to approve) whose order has `status`. */
async function answers(ctx, status, pending) {
  await ctx.route(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/, async (route) => {
    try {
      const r = await route.fetch()
      const j = await r.json()
      const teenId = j.wallets[0].teen_id
      const at = new Date(Date.now() - 60_000).toISOString()
      const order = {
        id: ORDER, teen_id: teenId, kind: 'milestone', amount: 100, status, placed_at: at,
        filled_at: status === 'filled' ? at : null, cancelled_at: null, milestone_level: 1,
        lines: [{ order_id: ORDER, etf_code: 'EX07', amount: 100, units: null, price: null }],
      }
      const level = (l, approved) => ({
        id: `00000000-0000-4000-8000-00000000001${l}`, teen_id: teenId, level: l, amount: 100, credits_total: 100,
        perk: null, reached_at: at, approved_at: approved ? at : null, order_id: approved ? ORDER : null,
      })
      j.orders = [order, ...j.orders.filter((o) => o.kind !== 'milestone')]
      j.milestones = pending ? [level(1, true), level(2, false)] : [level(1, true)]
      j.wallets[0].free_cash = 500
      for (const p of j.plans) if (p.kind === 'milestone') Object.assign(p, { amount: 100, etf_split: { EX07: 100 } })
      await route.fulfill({ response: r, json: j })
    } catch { await route.continue().catch(() => {}) }
  })
  await ctx.route('**/rest/v1/rpc/approve_milestone', (route) => route.fulfill({ json: { level: 2, unlocked_level: 1, order: { status, amount: 100 } } }))
}

async function open(session, path, status, { pending = false, before } = {}) {
  const ctx = await signedIn(b, session, { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  await answers(ctx, status, pending)
  const uid = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64url').toString()).sub
  if (before) await ctx.addInitScript(before, uid)
  const page = await ctx.newPage()
  await page.goto(`${APP}${path}`)
  return { ctx, page }
}

try {
  for (const status of ['waiting', 'filled']) {
    const waiting = status === 'waiting'
    const want = waiting ? '$100.00 approved, waiting to buy' : '$100.00 invested'
    const wrong = waiting ? '$100.00 invested' : 'waiting to buy'

    const lists = [
      ['parent Milestones', parent, '/parent/invest/milestones', '.timeline li'],
      ['teen Levels', teen, '/teen/me/levels', '.timeline li.done'],
    ]
    for (const [who, session, path, sel] of lists) {
      const { ctx, page } = await open(session, path, status)
      const t = flat(await page.locator(sel).first().innerText({ timeout: 20000 }).catch((e) => e.message))
      check(t.includes(want) && !t.includes(wrong), `${who}, order ${status}: "${want}"`, t)
      await ctx.close()
    }

    { // The approval's last screen, and what a screen reader hears.
      const { ctx, page } = await open(parent, '/parent/invest/milestone', status, { pending: true })
      await page.getByRole('button', { name: 'Next' }).click({ timeout: 20000 })
      const tick = page.locator('input[type="checkbox"]')
      if (await tick.count()) await tick.first().check()
      await page.getByRole('button', { name: /Approve and invest/ }).click()
      const t = flat(await page.locator('.done-hero').innerText({ timeout: 20000 }).catch((e) => e.message))
      const said = waiting ? '$100.00 will be invested for' : '$100.00 invested for'
      check(t.includes(said), `approval done, order ${status}: "${said} …"`, t)
      const heard = await page.waitForFunction((s) => [...document.querySelectorAll('[aria-live], [role="status"]')].some((e) => e.textContent.includes(s)), said, { timeout: 5000 }).then(() => true, () => false)
      check(heard, `approval done, order ${status}: read out the same way`)
      await ctx.close()
    }

    { // The teen's celebration (on a phone used before, so the approval is new to it).
      const { ctx, page } = await open(teen, '/teen', status, { before: (id) => localStorage.setItem(`celebrated:${id}`, JSON.stringify(['seen-before'])) })
      const seen = await page.waitForFunction(() => {
        const t = document.body.innerText.replace(/\s+/g, ' ')
        const i = t.indexOf('Milestone 1 approved!')
        if (i >= 0) return t.slice(i, i + 200)
        const buttons = document.querySelectorAll('[role="dialog"] button')
        if (buttons.length) buttons[buttons.length - 1].click()
        return null
      }, null, { timeout: 30000, polling: 700 }).then((h) => h.jsonValue(), (e) => e.message)
      check(seen.includes(want) && !seen.includes(wrong), `teen celebration, order ${status}: "${want}"`, seen)
      await ctx.close()
    }
  }
} finally {
  await b.close()
}
console.log(`\n${n - fails}/${n} passed`)
process.exit(fails ? 1 : 0)
