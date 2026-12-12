// Stage 4 browser test: two emulated phones — practice wallet, ETF list and details, Invest now
// (basket, confirm sheet, double tap), "Filled at" or the waiting countdown + Cancel, steady plan,
// milestones at $100 and $2,500 (reached live on both phones, approval unlocks the next topic),
// holdings adding up, and the teen seeing their investments in dollars (Stage 7).
//
// The real market clock decides which path runs: during ASX hours (Mon–Fri 10–4 Sydney) orders
// fill straight away; outside them they wait with a live countdown and can be cancelled. Run it
// once in each to cover both (the SQL tests cover both with a moved clock).
//
// Needs a confirmed parent with no authenticator yet (see README.md):
//   APP_URL (default http://localhost:4173), E2E_PASSWORD, E2E_PARENT_C, PW_CHROMIUM (optional), SHOTS (optional)
import { chromium, devices } from '@playwright/test'
import { createHmac } from 'node:crypto'
import { mkdirSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:4173'
const PW = process.env.E2E_PASSWORD
const EMAIL = process.env.E2E_PARENT_C
const SHOTS = process.env.SHOTS
const SYNC_MS = 5000
if (!PW || !EMAIL) throw new Error('Set E2E_PASSWORD and E2E_PARENT_C')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

function base32(s) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += abc.indexOf(c).toString(2).padStart(5, '0')
  const out = []
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
function totp(secret) {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const h = createHmac('sha1', base32(secret)).update(buf).digest()
  const o = h[h.length - 1] & 15
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0')
}

const results = []
const timings = []
const check = (ok, name, info = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${info}` : ''}`)
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 10000, fullPage: true }).catch(() => {}) }
const seen = (locator, timeout = 10000) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
async function synced(locator, name) {
  const t0 = Date.now()
  const ok = await seen(locator, SYNC_MS)
  const ms = Date.now() - t0
  timings.push(ms)
  check(ok, `${name} — live in ${ok ? (ms / 1000).toFixed(1) + ' s' : 'over 5 s'}`)
}
const dollars = (s) => Number(String(s).replace(/[^0-9.\-−]/g, '').replace('−', '-'))

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const p = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage()
const t = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage()
const stamp = Date.now().toString(36).slice(-4)

// Count invest_now calls and distinct orders, to prove a double tap makes one order.
const investCalls = []
p.on('response', async (r) => { if (r.url().includes('/rpc/invest_now')) investCalls.push(await r.json().catch(() => ({}))) })

// Stage 8: Invest has Funds / Plans / Orders; Plans holds Steady plan and Milestones.
const goInvest = async (way) => {
  await p.getByRole('link', { name: /^Invest/ }).first().click()
  await p.getByRole('heading', { name: 'Invest', exact: true }).waitFor()
  const section = (name) => p.getByRole('group', { name: 'Invest sections' }).getByRole('button', { name: new RegExp(`^${name}`) }).click()
  if (way === 'Milestones' || way === 'Steady plan') {
    await section('Plans')
    await p.getByRole('group', { name: 'Plans' }).getByRole('button', { name: new RegExp(`^${way}`) }).click()
  } else if (way) await section(way)
}
// The general-information tick is asked once per account; later it's a dated reminder line.
const tick = async (scope) => {
  const c = scope.getByLabel('I understand this is general information, not advice.')
  if (await c.count()) await c.first().check()
}
const review = () => p.locator('.orderbar').getByRole('button', { name: 'Review' }).click()
// The wallet card lives on the Funds section (Stage 8).
const freeCash = async () => {
  if (!(await p.locator('#wallet').count())) await goInvest('Funds')
  return dollars(await p.locator('#wallet .kv div', { hasText: 'Free to invest' }).locator('b').textContent())
}

try {
  // ---------------- set up: parent + authenticator, Mia joins
  await p.goto(`${APP}/parent/login`)
  await p.getByLabel('Email').fill(EMAIL)
  await p.getByLabel('Password').fill(PW)
  await p.getByRole('button', { name: 'Log in' }).click()
  await p.getByRole('heading', { name: 'Set up two-step verification' }).waitFor()
  await p.getByLabel(/6-digit code/).fill(totp((await p.locator('.secret').textContent()).trim()))
  await p.getByRole('button', { name: 'Continue' }).click()
  await p.getByRole('heading', { name: /^Hi Sam/ }).waitFor()
  await p.getByRole('link', { name: 'Add a teen' }).click()
  await p.getByLabel('Nickname').fill('Mia')
  await p.getByRole('button', { name: '14' }).click()
  await p.getByRole('button', { name: 'Koala' }).click()
  await p.getByLabel(/parent or guardian/).check()
  await p.getByRole('button', { name: /Add teen and get invite code/ }).click()
  const code = (await p.locator('.code').textContent()).trim()
  await p.getByRole('link', { name: 'Done' }).click()
  await t.goto(APP)
  await t.getByRole('link', { name: /I'm a teen/ }).click()
  await t.getByLabel('Invite code').fill(code)
  await t.getByRole('button', { name: 'Next' }).click()
  await t.getByLabel('Username').fill(`mia_${stamp}`)
  await t.getByRole('button', { name: 'Next' }).click()
  await t.getByLabel('PIN', { exact: true }).fill('580274')
  await t.getByLabel('Enter your PIN again').fill('580274')
  await t.getByRole('button', { name: 'Join' }).click()
  await t.getByRole('heading', { name: 'Hi Mia' }).waitFor()
  check(true, 'set-up: parent with authenticator, Mia joined')
  await p.goto(`${APP}/parent`)
  check(await seen(p.locator('#setup-checklist').getByText('1 of 5 done')), 'new-family checklist on Home: "1 of 5 done" once a teen is added (Stage 8)')

  // ---------------- teen: progress in credits, no dollars
  check(await seen(t.getByText('0 of 100 credits to Level 1')), 'teen Garden: "0 of 100 credits to Level 1"')
  check(await seen(t.getByText(/unlocks a new learning topic: Investing basics/)), 'teen sees which topic the next milestone unlocks')
  const teenText = async () => (await t.locator('main').innerText())
  check(await seen(t.locator('#garden-value').getByText('$0.00')), 'teen Garden shows the practice value in dollars (Stage 7)')
  await shot(t, 's4-teen-01-progress')

  // ---------------- parent: Invest tab, market, wallet
  await goInvest()
  const mktOpen = await seen(p.getByText('ASX market is open'), 3000)
  check(mktOpen || await seen(p.getByText('ASX market is closed'), 1000), `market card shows the real Sydney market (${mktOpen ? 'open' : 'closed'})`)
  check(await seen(p.locator('.chip.prac', { hasText: 'Practice money' })), 'Invest screen says "Practice money"')
  check(await freeCash() === 0, 'new practice wallet: $0.00 free')
  await p.getByRole('button', { name: 'Add practice money' }).click()
  await p.getByLabel('Amount to add ($)').fill('6000')
  check(await seen(p.getByText(/can hold up to \$5,000/)), 'more than $5,000 is refused before sending')
  await p.getByLabel('Amount to add ($)').fill('1000')
  await p.getByRole('button', { name: 'Add $1,000.00' }).dblclick()
  await p.getByText(/Added \$1,000\.00/).waitFor()
  await p.waitForTimeout(800)
  check(await freeCash() === 1000, 'Add practice money (double tap): $1,000.00 free, added once')
  await shot(p, 's4-parent-01-wallet')

  // ---------------- ETF list
  check(await seen(p.getByText('31 of 31 example ETFs')), 'ETF list: all 31 made-up ETFs')
  await p.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'Bonds', exact: true }).click()
  check(await seen(p.getByText('4 of 31 example ETFs')), 'category "Bonds": 4 ETFs')
  await p.getByRole('group', { name: 'Category' }).getByRole('button', { name: 'All', exact: true }).click()
  await p.getByLabel('Search by code, name or what it holds').fill('healthcare')
  check(await seen(p.getByText('1 of 31 example ETFs')) && await seen(p.getByRole('link', { name: /EX16/ })), 'search "healthcare" finds EX16')
  await p.getByLabel('Search by code, name or what it holds').fill('')
  check(await seen(p.locator('.card', { hasText: 'example ETFs' }).getByText('General information only, not advice.')), 'ETF list has the general-information note')

  // ---------------- ETF details + basket
  await p.getByRole('link', { name: /^EX07 / }).click()
  await p.getByRole('heading', { name: 'Example World Shares Fund' }).waitFor()
  check(await seen(p.getByRole('img', { name: /Unit price of EX07/ })), 'EX07 details: price chart')
  check(await seen(p.getByText('Fee:')) && await seen(p.getByText(/Risk: Higher/)) && await seen(p.getByText(/What it holds:/)), 'details: description, fee and risk')
  check(await seen(p.getByText('General information only, not advice.')), 'details: general-information note')
  const dots = await p.locator('.fig path').count()
  await p.getByRole('button', { name: '3 years' }).click()
  check(dots >= 2, '1 year / 3 years chart ranges')
  await shot(p, 's4-parent-02-etf')
  await p.getByLabel('Amount ($)').fill('49')
  check(await seen(p.getByText('The minimum per ETF is $50.')) && await p.getByRole('button', { name: /Add to order/ }).isDisabled(), 'under $50 per ETF: refused with a clear message')
  await p.getByLabel('Amount ($)').fill('60')
  await p.getByRole('button', { name: /Add to order/ }).click()
  await p.getByRole('link', { name: /Review order/ }).waitFor()
  await p.goto(`${APP}/parent/invest/etf/EX21`)
  await p.getByLabel('Amount ($)').fill('75.50')
  await p.getByRole('button', { name: /Add to order/ }).click()
  await p.getByRole('link', { name: /Review order \(2 ETFs\)/ }).click()
  await p.locator('#order').waitFor()
  check(await seen(p.locator('#order').getByText('$135.50')), 'order basket: two ETFs, $135.50')

  // too much first
  check(await seen(p.locator('.orderbar').getByText('Order: 2 ETFs · $135.50')), 'sticky order bar: "Order: 2 ETFs · $135.50" with Review')
  await p.getByLabel('Amount for EX21 ($)').fill('2000')
  await review()
  check(await seen(p.getByText('The wallet has $1,000.00 free. Add $1,060.00 to the wallet first.')), 'more than free cash: "The wallet has $1,000.00 free. Add … first."')
  check(await p.getByRole('dialog').getByRole('button', { name: /^Buy / }).isDisabled(), 'confirm is blocked when it is more than free cash')
  await p.getByRole('dialog').getByRole('button', { name: 'Edit order' }).click()
  await p.getByLabel('Amount for EX21 ($)').fill('75.50')

  // confirm, double tap
  await review()
  check(await seen(p.getByRole('dialog').getByRole('heading', { name: mktOpen ? 'Buy $135.50 now?' : 'Buy $135.50 when the market opens?' })),
    `confirm sheet title: "${mktOpen ? 'Buy $135.50 now?' : 'Buy $135.50 when the market opens?'}"`,
    JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('dialog')].map((d) => [d.open, d.querySelector('h2')?.textContent]))))
  check(await seen(p.getByRole('dialog').getByText('General information only, not advice.')), 'confirm sheet lists the ETFs with the general-information note')
  await p.getByLabel('I understand this is general information, not advice.').check()
  await shot(p, 's4-parent-03-confirm')
  const buy = p.getByRole('dialog').getByRole('button', { name: mktOpen ? 'Buy now $135.50' : 'Buy at market open $135.50' })
  await buy.dblclick({ force: true }).catch(() => {})
  if (mktOpen) {
    await p.getByRole('heading', { name: 'Order filled' }).waitFor()
    check(await seen(p.getByText(/EX07: filled at \$[\d,.]+ · [\d.]+ units for \$60\.00/)), 'market open: "filled at $x" straight away')
  } else {
    await p.getByRole('heading', { name: 'Waiting for the market' }).waitFor()
    const c1 = await p.locator('dialog .cd').textContent()
    await p.waitForTimeout(2100)
    const c2 = await p.locator('dialog .cd').textContent()
    check(/^(\d+d )?(\d+h )?\d+m \d\ds$/.test(c1) && c1 !== c2, `market closed: "Waiting for the market — opens in ${c1}" counting down`)
  }
  await shot(p, 's4-parent-04-result')
  await p.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  const ids = new Set(investCalls.map((r) => r.order_id).filter(Boolean))
  check(ids.size === 1, `double tap on Buy: one order (${investCalls.length} call(s), ${ids.size} order)`)
  await p.waitForTimeout(800)
  check(await freeCash() === 864.5, 'free cash down to $864.50')

  if (!mktOpen) {
    await goInvest('Orders')
    const w = p.locator('.card.calm', { hasText: 'Waiting for the market to open' })
    check(await seen(w.getByText(/Invest now · EX07, EX21/)), 'waiting orders list the order')
    await w.getByRole('button', { name: 'Cancel order' }).click()
    await p.getByText(/Order cancelled\. Money back in the wallet/).waitFor()
    await p.waitForTimeout(800)
    check(await seen(p.locator('.card', { hasText: 'Invest now · EX07, EX21' }).getByText('Cancelled', { exact: true })), 'cancelled order in history')
    await goInvest('Funds')
    check(await freeCash() === 1000, 'Cancel: money back ($1,000.00 free)')
  } else {
    // ---------------- holdings add up (Home)
    await p.getByRole('link', { name: /^Home/ }).click()
    const port = p.locator('section', { hasText: "Mia's portfolio" })
    await port.getByText('Holdings').waitFor()
    const rows = port.locator('.etfrow')
    check(await rows.count() === 2, 'Home: holdings by ETF (EX07, EX21)')
    let sum = 0
    for (let i = 0; i < await rows.count(); i++) sum += dollars(await rows.nth(i).locator('.px').evaluate((e) => e.firstChild.textContent))
    const total = dollars(await port.locator('.big').first().textContent())
    check(Math.abs(sum - total) < 0.005, `Home: practice value = sum of holdings ($${total.toFixed(2)})`)
    check(await seen(port.getByText(/on \$135\.50 put in/)), 'Home: change shown against $135.50 put in')
    check(await seen(port.getByText(/units/)), 'Home: units per ETF')
    await p.getByRole('link', { name: 'See all activity' }).click()
    check(await seen(p.getByRole('button', { name: /Buy · Invest now/ }).first()), 'Activity: the Invest now order')
    await p.getByRole('link', { name: /^Home/ }).click()
    await shot(p, 's4-parent-05-home')
  }

  // ---------------- teen earns 100 credits -> milestone reached on both phones
  await p.goto(`${APP}/parent/family`)
  await p.getByRole('button', { name: 'Add a task' }).click()
  await p.getByLabel('Task', { exact: true }).fill(`Big project ${stamp}`)
  await p.getByLabel('Credits', { exact: true }).fill('100')
  await p.getByRole('button', { name: 'Add task' }).click()
  await t.getByRole('link', { name: /^Tasks/ }).click()
  const card = t.locator('.card', { hasText: `Big project ${stamp}` })
  await card.getByRole('button', { name: 'Mark as done' }).click()
  // a task with no proof is sent straight away; otherwise there's a Send step
  if (await seen(card.getByRole('button', { name: /^Send/ }), 1500)) await card.getByRole('button', { name: /^Send/ }).click()
  await p.getByRole('link', { name: /Approvals/ }).click()
  await t.getByRole('link', { name: /^Garden/ }).click()
  await t.getByText('0 of 100 credits').first().waitFor()
  await p.locator('.card', { hasText: `Big project ${stamp}` }).getByRole('button', { name: 'Approve' }).click()
  check(await seen(t.locator('#celebration', { hasText: 'Task approved' }), 15000), 'teen phone: a calm celebration when the task is approved (Stage 8)')
  await synced(t.getByText(/Milestone reached — waiting for Sam/), 'teen phone: "Milestone reached — waiting for your parent"')
  await synced(p.locator('.tabs a', { hasText: 'Invest' }).locator('.dot'), 'parent phone: Invest tab shows the milestone badge')
  await shot(t, 's4-teen-02-reached')

  // ---------------- milestone plan + approve with the wallet short
  await goInvest('Milestones')
  check(await seen(p.getByText('Level 1 reached: invest $100')), 'parent: "Level 1 reached: invest $100" card')
  check(await seen(p.getByText('Set up the milestone plan first.')), 'without a plan: "Set up the milestone plan first."')
  await p.getByRole('button', { name: 'Set up milestone plan' }).click()
  await p.getByLabel('ETF to add').selectOption('EX07')
  await p.getByRole('button', { name: 'Add ETF' }).click()
  await p.getByLabel('Family perk for the Level 1 milestone (lives outside the app)').fill('Pizza night')
  check(await seen(p.locator('.ack-note').first()) && !(await p.getByLabel('I understand this is general information, not advice.').count()),
    'general-information tick asked once per account: later forms show the dated reminder instead')
  await tick(p)
  await p.getByRole('button', { name: 'Save milestone plan' }).click()
  await p.getByText('Milestone plan saved.').waitFor()
  // drain the wallet so it's short: invest $800 more
  const before = await freeCash()
  await p.goto(`${APP}/parent/invest/etf/EX01`)
  await p.getByLabel('Amount ($)').fill(String(before - 50))
  await p.getByRole('button', { name: /Add to order/ }).click()
  await p.getByRole('link', { name: /Review order/ }).click()
  await review()
  await tick(p.getByRole('dialog'))
  await p.getByRole('dialog').getByRole('button', { name: /^Buy / }).click()
  await p.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await goInvest('Milestones')
  check(await seen(p.getByText('The wallet has $50.00 free. Add $50.00 to the wallet first.')), 'short wallet: "The wallet has $50.00 free. Add $50.00 to the wallet first."')
  await p.locator('#approve-card').getByRole('button', { name: 'Add practice money' }).click()
  await p.getByLabel('Amount to add ($)').fill('100')
  await p.getByRole('button', { name: 'Add $100.00' }).click()
  await p.getByText(/Added \$100\.00/).waitFor()
  check(await seen(p.locator('#approve-card')), 'adding money from the milestone card keeps the parent on the milestone (wallet opens in a sheet)')
  await p.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await tick(p.locator('#approve-card'))
  await p.getByRole('button', { name: 'Approve $100' }).click()
  check(await seen(p.getByRole('dialog').getByText(/World Shares \(EX07\): \$100\.00 \(100%\)/)), 'approve sheet shows the split')
  await shot(p, 's4-parent-06-approve')
  await t.getByRole('link', { name: /^Learn/ }).click()
  await t.getByRole('heading', { name: 'My learning' }).waitFor()
  await p.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click()
  await p.getByText('Level 1 approved.').waitFor()
  check(await seen(p.getByText(mktOpen ? /EX07: filled at \$/ : /Waiting for the market — opens in/)), `milestone order ${mktOpen ? 'filled' : 'waiting for the open'}`)
  await synced(t.locator('.card', { hasText: 'Investing basics' }).getByText('Open', { exact: true }), 'teen phone: approval unlocks topic 2 (Investing basics)')
  if (!mktOpen) {
    await goInvest('Orders')
    const w = p.locator('.card.calm', { hasText: 'Waiting for the market to open' })
    check(await seen(w.getByText(/Milestone · Level 1/)) && await seen(w.getByText("Milestone orders can't be cancelled.")), 'waiting milestone order has no Cancel button')
  }
  await t.goto(`${APP}/teen/credits`)
  check(await seen(t.getByText('Level 1 milestone invested')) && await seen(t.locator('.big', { hasText: /^0$/ })), 'teen credits: 100 taken for Level 1 (v6), balance 0')
  check(await seen(t.getByText('0 of 100 credits to Level 2')), 'teen: "0 of 100 credits to Level 2" after Level 1')

  // ---------------- $2,500 milestone
  await goInvest('Milestones')
  await p.getByLabel(/Milestone amount for each level/).fill('2500')
  await tick(p)
  await p.getByRole('button', { name: 'Save milestone plan' }).click()
  await p.getByText('Milestone plan saved.').waitFor()
  await synced(t.getByText('0 of 2500 credits to Level 2'), 'milestone set to $2,500 (no upper limit): teen sees "0 of 2500 credits to Level 2"')
  check(await seen(t.getByText(/invest \$2,500 of practice money for you/)), 'teen Credits shows the milestone amount in dollars (Stage 7)')

  // ---------------- teens always see their investments (Stage 7; the switch is gone)
  await p.goto(`${APP}/parent/family`)
  check(!(await p.getByLabel(/real dollar values/).count()), 'no "show real values" switch in Family settings')
  await t.getByRole('link', { name: 'See my investments' }).click()
  await t.getByRole('heading', { name: 'My investments' }).waitFor()
  check(await seen(t.locator('#headline .big', { hasText: /^\$\d/ })) && await seen(t.locator('#wallet')), 'teen sees the practice value and wallet in dollars')
  await t.goto(`${APP}/teen/credits`)
  await shot(t, 's4-teen-03-credits')

  // ---------------- steady plan
  await goInvest('Steady plan')
  await p.getByLabel('Add each time ($)').fill('50')
  await p.getByLabel('How often').selectOption('weekly')
  await p.getByLabel(/Auto-invest when it reaches/).fill('100')
  await p.getByRole('button', { name: 'Change steady plan ETFs' }).click()
  await p.getByLabel('ETF to add').selectOption('EX25')
  await p.getByRole('button', { name: 'Add ETF' }).click()
  await p.locator('#pc-EX07').fill('34')
  await p.locator('#pc-EX21').fill('33')
  await p.locator('#pc-EX25').fill('33')
  check(await seen(p.getByText(/would be under the \$50 minimum per ETF/)), 'steady plan: v6 warning when an ETF\'s share is under $50')
  await p.getByRole('button', { name: 'Remove EX25' }).click()
  await p.locator('#pc-EX07').fill('50')
  await p.locator('#pc-EX21').fill('50')
  await tick(p)
  await p.getByRole('button', { name: 'Turn on steady plan' }).click()
  await p.getByText('Steady plan saved.').waitFor()
  check(await seen(p.locator('.kv div', { hasText: 'Next deposit' }).getByText(/^\w{3} \d{1,2} \w{3}$/)), 'steady plan on: next deposit date shown')
  check(await seen(p.getByText(/\$100\.00 more until it auto-invests \$100/)), 'steady plan: progress to the auto-invest amount')
  check(await seen(p.locator('.kv div', { hasText: 'Per month' }).getByText('$200')), 'weekly $50 = $200 a month')
  await shot(p, 's4-parent-07-steady')

  // ---------------- accessibility spot checks
  const small = await p.evaluate(() => [...document.querySelectorAll('main button, main a.btn, .tabs a')]
    .filter((e) => e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().height < 44).map((e) => e.textContent?.trim()).slice(0, 5))
  check(small.length === 0, `tap targets are at least 44px (${small.join(', ') || 'all ok'})`)
  const unlabeled = await p.evaluate(() => [...document.querySelectorAll('main input, main select')]
    .filter((e) => !(e.labels?.length) && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')).map((e) => e.id || e.outerHTML.slice(0, 40)))
  check(unlabeled.length === 0, `every input has a label (${unlabeled.join(', ') || 'all ok'})`)
  await p.goto(`${APP}/parent`)
  await p.getByRole('heading', { name: /^Hi Sam/ }).waitFor()
  await p.waitForTimeout(1500)
  check(!(await p.locator('#setup-checklist').count()), 'new-family checklist goes away once all five steps are done (Stage 8)')
} catch (e) {
  check(false, 'test run', e.message.split('\n')[0])
  await shot(p, 's4-fail-parent')
  await shot(t, 's4-fail-teen')
} finally {
  await browser.close()
  const pass = results.filter(Boolean).length
  console.log(`\n${pass} passed, ${results.length - pass} failed. Sync times: ${timings.map((x) => (x / 1000).toFixed(1)).join(', ')} s`)
  process.exitCode = results.every(Boolean) ? 0 : 1
}
