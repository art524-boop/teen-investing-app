// Stage 13 Part C1: the three ways to invest, end to end, on a private demo copy (never the shared
// demo family or a real one). Real server calls as the copy's parent and teen (rpcAs), and the
// browser with the market's clock moved (the market answer is rewritten, as sceneTime does)
// to show market open, closed, a weekday evening and a weekend.
//
//   Invest now: market open / closed / weekend wording, wallet too short, under the minimum,
//               double tap (same key = same order), cancel a waiting order (and not a milestone one)
//   Steady plan: create, edit (same next date), change how often (new date), pause, resume,
//               bad settings refused, needs no wallet money, auto-invest amount and next date on screen
//   Milestones: amount and split, bad splits refused, the teen reaches the level, wallet too short
//               (nothing changes), approve (order, credits, next topic), double approve, a very large
//               amount ($200,000), a teen can't move money
// The server clock can't be moved from here: the 9 am deposits, deposits on weekend due dates and the
// auto-invest itself are checked with a moved clock in supabase/tests/rls_stage4.sql.
//
// Run: npm run build && npx vite preview --port 4183, then
//   DEMO_CODE=<code> [VISIT=<private copy>] APP=http://localhost:4183 node tests/e2e/stage13-three-ways.mjs
import './lib/guard.mjs'
import fs from 'node:fs'
import { chromium } from 'playwright'
import { demoCopy, rpcAs, signedIn } from './lib/session.mjs'
import { restAs } from './lib/events.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS ?? 'shots-stage13'
fs.mkdirSync(SHOTS, { recursive: true })
let fails = 0, n = 0
const check = (ok, name, info = '') => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${info && !ok ? `\n       ${info}` : ''}`) }
const refused = async (p, re) => { try { await p; return false } catch (e) { return re ? re.test(e.message) : true } }
const key = () => `e2e3w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
const c2 = (x) => Math.round(Number(x) * 100) / 100

const { session: parent, visit } = await demoCopy('parent', { visit: process.env.VISIT })
const { session: teen } = await demoCopy('teen', { visit })
// VISIT_OUT: a file to keep the copy's token in, to run again on the same copy (never printed).
if (process.env.VISIT_OUT && !process.env.VISIT) fs.writeFileSync(process.env.VISIT_OUT, visit)
const fam = await rpcAs(parent, 'family_snapshot')
const T = fam.teens[0]
const snap = () => rpcAs(parent, 'invest_snapshot')
const wallet = async () => { const w = (await snap()).wallets.find((x) => x.teen_id === T.id); return { free: c2(w.free_cash), steady: c2(w.steady_cash) } }
const add = (amount) => rpcAs(parent, 'request_deposit', { p_teen: T.id, p_amount: amount, p_method: 'payto', p_idempotency_key: key() })

// ------------------------------------------------------------------ Invest now (server)
{
  const s = await snap()
  const open = s.market.open
  const next = new Date(s.market.next_open)
  const nextSyd = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(next)
  check(/^(Mon|Tue|Wed|Thu|Fri) 10:00$/.test(nextSyd.replace(',', '')) && next.getTime() > Date.now() - 60e3, `server: next open is a weekday at 10:00 Sydney (${nextSyd})`)
  console.log(`       market is ${open ? 'OPEN' : 'closed'} right now`)

  const w0 = await wallet()
  const short = await refused(rpcAs(parent, 'invest_now', { p_teen: T.id, p_lines: [{ etf_code: 'EX07', amount: w0.free + 1000 }], p_idempotency_key: key() }), /wallet has .* free/i)
  const w1 = await wallet()
  check(short && w1.free === w0.free, `Invest now: more than the wallet is refused ("The wallet has … free" from the server), cash unchanged (${w1.free})`)
  check(await refused(rpcAs(parent, 'invest_now', { p_teen: T.id, p_lines: [{ etf_code: 'EX07', amount: 49 }], p_idempotency_key: key() }), /at least \$50/i), 'Invest now: $49 is refused (at least $50 per fund)')
  check(await refused(rpcAs(teen, 'invest_now', { p_teen: T.id, p_lines: [{ etf_code: 'EX07', amount: 50 }], p_idempotency_key: key() })), 'Invest now: a teen cannot invest')

  await add(300)
  const k = key()
  const [a, b] = await Promise.all([1, 2].map(() => rpcAs(parent, 'invest_now', { p_teen: T.id, p_lines: [{ etf_code: 'EX15', amount: 120 }], p_idempotency_key: k }).catch((e) => ({ error: e.message }))))
  const ids = [a.order_id, b.order_id].filter(Boolean)
  const w2 = await wallet()
  check(ids.length >= 1 && new Set(ids).size === 1, `Invest now: a double tap (same key, at the same time) makes one order`, JSON.stringify([a, b]).slice(0, 300))
  check(c2(w2.free) === c2(w1.free + 300 - 120), `Invest now: the wallet is charged once ($120): ${w1.free} + 300 − 120 = ${w2.free}`)
  const again = await rpcAs(parent, 'invest_now', { p_teen: T.id, p_lines: [{ etf_code: 'EX15', amount: 120 }], p_idempotency_key: k })
  check(again.repeat === true && again.order_id === ids[0], 'Invest now: a later repeat of the same key returns the same order')
  check(a.status === (open ? 'filled' : 'waiting') || b.status === (open ? 'filled' : 'waiting'), `Invest now: ${open ? 'fills straight away (market open)' : 'waits for the market (closed)'}`)

  if (!open) {
    const c = await rpcAs(parent, 'cancel_order', { p_order: ids[0] })
    const w3 = await wallet()
    check(c.status === 'cancelled' && c2(w3.free) === c2(w2.free + 120), `Cancel a waiting order: cancelled, $120 back in the wallet (${w3.free})`)
    const c2nd = await rpcAs(parent, 'cancel_order', { p_order: ids[0] })
    check(c2nd.repeat === true && c2((await wallet()).free) === c2(w3.free), 'Cancel twice: no second refund')
    check(await refused(rpcAs(teen, 'cancel_order', { p_order: ids[0] })), 'A teen cannot cancel orders')
  } else {
    check(await refused(rpcAs(parent, 'cancel_order', { p_order: ids[0] }), /already been filled/i), 'Cancel a filled order: refused ("already been filled")')
  }
}

// ------------------------------------------------------------------ Steady plan (server)
{
  const split = { EX07: 50, EX21: 50 }
  const w0 = await wallet()
  const sp = (o) => rpcAs(parent, 'save_steady_plan', { p_teen: T.id, p_amount: 25, p_frequency: 'weekly', p_split: split, p_auto_amount: 100, p_active: true, ...o })
  const p1 = await sp({})
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date())
  const hour = Number(new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
  const want = hour < 9 ? today : new Date(Date.parse(`${today}T12:00:00Z`) + 86400e3).toISOString().slice(0, 10)
  check(p1.active && p1.next_due, `Steady: create (weekly $25, auto-invest $100) → on, first deposit ${p1.next_due}`)
  const p1b = await sp({ p_amount: 40 })
  check(p1b.next_due === p1.next_due && c2(p1b.amount) === 40, `Steady: edit the amount → keeps the same next date (${p1b.next_due})`)
  const p2 = await sp({ p_amount: 40, p_frequency: 'fortnightly' })
  check(p2.next_due === want && p2.frequency === 'fortnightly', `Steady: change how often → next deposit starts again at the next 9 am (${p2.next_due}, expected ${want})`)
  const p3 = await sp({ p_amount: 40, p_frequency: 'fortnightly', p_active: false })
  check(!p3.active && p3.next_due === null, 'Steady: pause → off, no next date')
  const p4 = await sp({ p_amount: 40, p_frequency: 'fortnightly' })
  check(p4.active && p4.next_due === want, `Steady: resume → on again, next deposit ${p4.next_due}`)
  check(await refused(sp({ p_auto_amount: 99 }), /at least \$100/), 'Steady: auto-invest under $100 is refused')
  check(await refused(sp({ p_split: { EX07: 60, EX21: 30 } })), 'Steady: shares that don\'t add up to 100% are refused')
  check(await refused(sp({ p_split: { EX07: 40, EX21: 30, EX15: 30 } }), /minimum|at least|under/i), 'Steady: a fund under $50 of the auto-invest amount is refused')
  check(await refused(sp({ p_amount: 0 })), 'Steady: $0 is refused')
  check(await refused(rpcAs(teen, 'save_steady_plan', { p_teen: T.id, p_amount: 25, p_frequency: 'weekly', p_split: split, p_auto_amount: 100, p_active: true })), 'Steady: a teen cannot change the plan')
  const w1 = await wallet()
  check(w1.free === w0.free, 'Steady: saving the plan takes nothing from the wallet (each deposit is new money from the bank by PayTo, so "wallet too short" can\'t happen)')
  // Leave it as the demo had it: $50 fortnightly.
  await sp({ p_amount: 50, p_frequency: 'fortnightly' })
}

// ------------------------------------------------------------------ Milestones (server)
let level
{
  const ms = (amount, split, perk = null) => rpcAs(parent, 'save_milestone_plan', { p_teen: T.id, p_amount: amount, p_split: split, p_perk: perk })
  check(await refused(ms(99, { EX07: 100 }), /at least \$100/), 'Milestones: under $100 is refused')
  check(await refused(ms(150.5, { EX07: 100 }), /whole-dollar/), 'Milestones: cents are refused (1 credit = $1)')
  check(await refused(ms(120, { EX07: 40, EX21: 30, EX15: 30 })), 'Milestones: a fund under $50 per level is refused')
  check(await refused(rpcAs(teen, 'save_milestone_plan', { p_teen: T.id, p_amount: 150, p_split: { EX07: 100 }, p_perk: null })), 'Milestones: a teen cannot change the plan')
  const p = await ms(150, { EX07: 60, EX21: 40 }, 'Pizza night')
  check(c2(p.amount) === 150 && p.etf_split.EX07 === 60, 'Milestones: set $150 a level, 60% World Shares / 40% Australian Bond')

  // The teen reaches the level: enough credits (a shout-out the parent approves).
  const before = await snap()
  const credits = Number((await rpcAs(parent, 'family_snapshot')).balances?.[T.id] ?? 0)
  const [so] = await restAs(teen, 'POST', 'shoutouts', { text: `Helped with dinner (${key()})` })
  await rpcAs(parent, 'decide_shoutout', { p_id: so.id, p_decision: 'approve', p_credits: Math.max(1, 150 - credits) })
  const s1 = await snap()
  const pend = s1.milestones.find((m) => m.teen_id === T.id && !m.approved_at)
  level = pend?.level
  check(!!pend && c2(pend.amount) === 150, `Milestones: the teen reaches Level ${pend?.level} ($150 waiting for approval)`, JSON.stringify(before.milestones))

  // Wallet too short: empty it into a waiting order first if needed.
  const w = await wallet()
  let parked = null
  if (w.free >= 150) {
    const r = await rpcAs(parent, 'invest_now', { p_teen: T.id, p_lines: [{ etf_code: 'EX22', amount: c2(w.free - 100) }], p_idempotency_key: key() })
    parked = r.status === 'waiting' ? r.order_id : null
  }
  const wShort = await wallet()
  const fsBefore = await rpcAs(parent, 'family_snapshot')
  const shortErr = await refused(rpcAs(parent, 'approve_milestone', { p_teen: T.id, p_level: level }), /wallet has .* free/i)
  const s2 = await snap(), fsAfter = await rpcAs(parent, 'family_snapshot')
  check(shortErr && s2.milestones.some((m) => m.level === level && !m.approved_at) && (await wallet()).free === wShort.free
    && fsAfter.teens[0].unlocked_level === fsBefore.teens[0].unlocked_level, `Milestones: wallet too short ($${wShort.free}) → refused; the level still waits, nothing moved`)
  if (parked) await rpcAs(parent, 'cancel_order', { p_order: parked })
  else await add(150)

  const lvlBefore = fsAfter.teens[0].unlocked_level
  const r = await rpcAs(parent, 'approve_milestone', { p_teen: T.id, p_level: level })
  const s3 = await snap(), f3 = await rpcAs(parent, 'family_snapshot')
  const o = s3.orders.find((x) => x.id === r.order?.order_id)
  check(r.level === level && o?.kind === 'milestone' && c2(o.amount) === 150, `Milestones: approve → a $150 milestone order (${o?.status})`)
  check(o && o.lines.length === 2 && c2(o.lines.find((l) => l.etf_code === 'EX07')?.amount) === 90, 'Milestones: the order follows the split ($90 + $60)')
  // The server stops at the last topic: a copy reused for many runs can already have every topic open.
  const topMax = (await restAs(parent, 'GET', 'topics?select=unlock_level&order=unlock_level.desc&limit=1').catch(() => []))[0]?.unlock_level
  check(f3.teens[0].unlocked_level === lvlBefore + 1 || r.unlocked_level === lvlBefore + 1 || (topMax != null && lvlBefore >= topMax && f3.teens[0].unlocked_level === topMax),
    `Milestones: the next learning topic unlocks (level ${lvlBefore} → ${f3.teens[0].unlocked_level}${topMax != null && lvlBefore >= topMax ? `, already at the last topic ${topMax}` : ''})`)
  const again = await rpcAs(parent, 'approve_milestone', { p_teen: T.id, p_level: level })
  check(again.repeat === true, 'Milestones: approving the same level twice does nothing more')
  if (o?.status === 'waiting') check(await refused(rpcAs(parent, 'cancel_order', { p_order: o.id }), /can't be cancelled|can.t be cancelled/i), 'Milestones: a milestone order can\'t be cancelled')

  // A very large amount: $200,000 a level (no upper limit in the app; the server stops at $100,000,000).
  await ms(200000, { EX07: 50, EX23: 50 })
  for (let i = 0; i < 2; i++) {
    const [s] = await restAs(teen, 'POST', 'shoutouts', { text: `Big effort ${i} (${key()})` })
    await rpcAs(parent, 'decide_shoutout', { p_id: s.id, p_decision: 'approve', p_credits: 100000 })
  }
  const big = (await snap()).milestones.find((m) => m.teen_id === T.id && !m.approved_at)
  check(!!big && c2(big.amount) === 200000, `Milestones: a $200,000 level is reached after 200,000 credits`)
  await add(200000)
  const rb = await rpcAs(parent, 'approve_milestone', { p_teen: T.id, p_level: big?.level ?? null })
  check(c2(rb.order?.amount) === 200000, `Milestones: approving $200,000 invests $200,000 (${rb.order?.status})`)
  check(await refused(ms(100000001, { EX07: 100 }), /too large/), 'Milestones: over $100,000,000 is refused ("too large")')
  await ms(100, { EX07: 50, EX21: 50 }, null)
}

// ------------------------------------------------------------------ the browser: market open, closed, evening, weekend
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
try {
  // A Sydney wall-clock time → epoch ms (Sydney is UTC+11 in summer, +10 in winter).
  const sydAt = (ymd, hm) => { for (const off of [11, 10]) { const t = Date.parse(`${ymd}T${hm}:00+${off}:00`); const h = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', hourCycle: 'h23' }).format(t); if (Number(h) === Number(hm.slice(0, 2))) return t } return Date.parse(`${ymd}T${hm}:00+11:00`) }
  const cases = [
    { name: 'market open (Wed 11:30)', now: sydAt('2026-12-16', '11:30'), open: true, next: sydAt('2026-12-17', '10:00'), closes: sydAt('2026-12-16', '16:00'), when: /^Buys now$/ },
    { name: 'weekday evening (Wed 6 pm)', now: sydAt('2026-12-16', '18:00'), open: false, next: sydAt('2026-12-17', '10:00'), when: /^Buys when the market opens tomorrow 10am/ },
    { name: 'early morning (Thu 8 am)', now: sydAt('2026-12-17', '08:00'), open: false, next: sydAt('2026-12-17', '10:00'), when: /^Buys when the market opens today 10am/ },
    { name: 'Friday after close (Fri 5 pm)', now: sydAt('2026-12-18', '17:00'), open: false, next: sydAt('2026-12-21', '10:00'), when: /^Buys when the market opens Monday 10am/ },
    { name: 'weekend (Sat noon)', now: sydAt('2026-12-19', '12:00'), open: false, next: sydAt('2026-12-21', '10:00'), when: /^Buys when the market opens Monday 10am/ },
    { name: 'Sunday night', now: sydAt('2026-12-20', '21:00'), open: false, next: sydAt('2026-12-21', '10:00'), when: /^Buys when the market opens tomorrow 10am/ },
  ]
  for (const c of cases) {
    const ctx = await signedIn(b, parent, { viewport: { width: 390, height: 844 } })
    const t0 = Date.now()
    await ctx.route(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/, async (route) => {
      try {
        const r = await route.fetch(); const j = await r.json()
        if (j?.market) Object.assign(j.market, { now: new Date(c.now + Date.now() - t0).toISOString(), open: c.open, next_open: new Date(c.next).toISOString(), closes_at: c.closes ? new Date(c.closes).toISOString() : null })
        await route.fulfill({ response: r, json: j })
      } catch { await route.continue().catch(() => {}) }
    })
    const p = await ctx.newPage()
    await p.goto(`${APP}/parent/invest/etf/EX07`)
    await p.getByRole('button', { name: 'Buy' }).click({ timeout: 20000 })
    await p.locator('.amtcard input').first().fill('60')
    await p.getByRole('button', { name: 'Review' }).click()
    const when = (await p.locator('#order-when').innerText({ timeout: 10000 })).split('\n')[0].trim()
    check(c.when.test(when), `Review, ${c.name}: "${when}"`)
    if (c.name.startsWith('weekend')) await p.screenshot({ path: `${SHOTS}/review-weekend.png` })
    // The Orders list says the same for a waiting order.
    await ctx.close()
  }

  // Cash too short on the buy screen: Review is off and "Add money" is offered.
  {
    const ctx = await signedIn(b, parent, { viewport: { width: 390, height: 844 } })
    const p = await ctx.newPage()
    await p.goto(`${APP}/parent/invest/etf/EX07`)
    await p.getByRole('button', { name: 'Buy' }).click({ timeout: 20000 })
    const free = (await wallet()).free
    await p.locator('.amtcard input').first().fill(String(Math.ceil(free + 500)))
    check(await p.getByRole('button', { name: 'Review' }).isDisabled(), 'Buy screen: more than the wallet → Review is off')
    check(await p.getByRole('button', { name: 'Add money' }).isVisible(), 'Buy screen: "Add money" is offered')
    check(/less than the total/.test(await p.locator('.hint').allInnerTexts().then((x) => x.join(' '))), 'Buy screen: says the wallet is less than the total')
    await p.locator('.amtcard input').first().fill('49')
    check(await p.getByText('At least $50 per fund.').isVisible() && await p.getByRole('button', { name: 'Review' }).isDisabled(), 'Buy screen: $49 → "At least $50 per fund." and Review is off')
    await ctx.close()
  }

  // Steady plan screen after the server changes: on, the next date, the auto-invest amount.
  {
    const ctx = await signedIn(b, parent, { viewport: { width: 390, height: 844 } })
    const p = await ctx.newPage()
    await p.goto(`${APP}/parent/invest/steady`)
    await p.locator('[data-tour="steady"]').waitFor({ timeout: 20000 })
    const card = await p.locator('[data-tour="steady"]').innerText()
    check(/\$50\.00/.test(card) && /fortnightly/i.test(card) && /Next on/.test(card), `Steady screen: "$50.00 fortnightly, Next on …" (${card.replace(/\s+/g, ' ').slice(0, 60)})`)
    await p.getByRole('button', { name: 'Pause the plan' }).click()
    await p.getByRole('button', { name: 'Turn on again' }).waitFor({ timeout: 15000 })
    const paused = await p.locator('[data-tour="steady"]').innerText()
    check(/Paused/.test(paused), 'Steady screen: Pause → "Paused", with "Turn on again"', paused.replace(/\s+/g, ' ').slice(0, 80))
    check(/saved so far stays in the plan until you turn it back on/.test(paused), '13b: paused plan says the money saved so far stays in the plan until it is turned back on', paused.replace(/\s+/g, ' ').slice(0, 160))
    await p.getByRole('button', { name: 'Turn on again' }).click()
    await p.getByRole('button', { name: 'Pause the plan' }).waitFor({ timeout: 15000 })
    const plan = (await snap()).plans.find((x) => x.teen_id === T.id && x.kind === 'steady')
    check(plan.active && c2(plan.amount) === 50 && plan.frequency === 'fortnightly', 'Steady screen: "Turn on again" keeps the same settings ($50 fortnightly)')
    await ctx.close()
  }

  // Milestone approval in the browser with the wallet too short.
  {
    const [s] = await restAs(teen, 'POST', 'shoutouts', { text: `Tidy room (${key()})` })
    const credits = Number((await rpcAs(parent, 'family_snapshot')).balances?.[T.id] ?? 0)
    await rpcAs(parent, 'decide_shoutout', { p_id: s.id, p_decision: 'approve', p_credits: Math.max(1, 100 - credits) })
    const w = await wallet()
    let parked = null
    if (w.free >= 100) {
      const r = await rpcAs(parent, 'invest_now', { p_teen: T.id, p_lines: [{ etf_code: 'EX22', amount: c2(w.free - 40) }], p_idempotency_key: key() })
      parked = r.status === 'waiting' ? r.order_id : null
    }
    const ctx = await signedIn(b, parent, { viewport: { width: 390, height: 844 } })
    const p = await ctx.newPage()
    await p.goto(`${APP}/parent/invest/milestone?teen=${T.id}`)
    await p.getByRole('button', { name: 'Next' }).click({ timeout: 20000 })
    const err = await p.locator('.err[role="alert"]').first().innerText({ timeout: 10000 }).catch(() => '')
    check(/cash account has .* free\. Add .* first/i.test(err), `Milestone approval, wallet too short: "${err}"`)
    check(await p.getByRole('button', { name: /Approve and invest/ }).isDisabled() && await p.getByRole('button', { name: 'Add money' }).isVisible(), 'Milestone approval: Approve is off and "Add practice money" is offered')
    await p.screenshot({ path: `${SHOTS}/milestone-wallet-short.png` })
    await ctx.close()
    if (parked) await rpcAs(parent, 'cancel_order', { p_order: parked }).catch(() => {})
  }
} finally {
  await b.close()
}

console.log(`\n${n - fails}/${n} passed`)
process.exit(fails ? 1 : 0)
