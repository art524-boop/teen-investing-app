// Stage 7 browser test: teens see their investments. Two phones — five teen tabs, empty
// "My investments", a milestone approved while the market is closed shows a waiting card with a
// live countdown on the teen phone, the fill appears live, the headline matches the parent's Home
// to the cent, the chart has Since you started / 1 month / 6 months / 1 year / All (no 1-day view, no ticking),
// calm wording for a falling year, mix, fund cards and detail (fee and risk words, orders,
// "Learn more" → the right module), wallet and steady plan, "How you got here", money-only activity,
// dollars on Garden and Journey, the garden button, the parent's "What Mia sees" preview,
// the "Show real values" switch gone, axe checks.
//
// The milestone order is filled from the database mid-test (the test prints READY_FOR_FILL and
// waits). Backdate the fill to 16 Jun 2025 so EX02 has fallen over the past year (test clock):
//   select set_config('app.now','2025-06-16 11:00+10',true), private.fill_order(o.id)
//   from public.orders o join public.teens t on t.id=o.teen_id
//   where t.username='<printed username>' and o.status='waiting';
//
// Needs a confirmed parent with no authenticator yet (see README.md):
//   APP_URL (default http://localhost:4173), E2E_PASSWORD, E2E_PARENT_C, PW_CHROMIUM (optional), SHOTS (optional)
import { chromium, devices } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { createHmac } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:4173'
const PW = process.env.E2E_PASSWORD
const EMAIL = process.env.E2E_PARENT_C
const SHOTS = process.env.SHOTS
const SYNC_MS = 5000
if (!PW || !EMAIL) throw new Error('Set E2E_PASSWORD and E2E_PARENT_C')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

const html = readFileSync(new URL('../../reference/prototype-v6.html', import.meta.url), 'utf8')
const block = html.slice(html.indexOf('const LC=['), html.indexOf('Object.values(MODS).forEach(m=>{m.v=3'))
const { MODS } = new Function(`${block}; return { LC, MODS }`)()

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
const check = (ok, name, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${info}` : ''}`) }
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 10000, fullPage: true }).catch(() => {}) }
const seen = (locator, timeout = 10000) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
async function synced(locator, name, ms = SYNC_MS) {
  const t0 = Date.now()
  const ok = await seen(locator, ms)
  timings.push(Date.now() - t0)
  check(ok, `${name} — live in ${ok ? ((Date.now() - t0) / 1000).toFixed(1) + ' s' : `over ${ms / 1000} s`}`)
}
async function axe(page, name) {
  await page.waitForTimeout(600)
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  check(bad.length === 0, `axe: ${name}`, bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).slice(0, 3).join(' | ')}`).join(' ; '))
}
const cents = (s) => Math.round(Number(String(s).replace(/[^0-9.]/g, '')) * 100)

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const p = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage()
const t = await (await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' })).newPage()
const stamp = Date.now().toString(36).slice(-4)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
t.on('pageerror', (e) => errors.push(e.message))
const goTab = async (name) => { await t.getByRole('navigation').getByRole('link', { name: new RegExp(`^${name}`) }).click() }

try {
  // ---------------- set up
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

  // ---------------- five tabs, empty My investments
  const tabNames = (await t.getByRole('navigation').getByRole('link').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim())
  check(tabNames.length === 5 && ['Garden', 'Money', 'Tasks', 'Learn', 'Journey'].every((n, i) => tabNames[i]?.startsWith(n)), `teen tabs: ${tabNames.join(' | ')}`)
  check(await seen(t.locator('#garden-value')), 'garden: value card shown without any switch')
  await t.getByRole('link', { name: "See what's in your garden" }).click()
  await t.getByRole('heading', { name: 'My investments' }).waitFor()
  check(new URL(t.url()).pathname === '/teen/investments', 'garden button "See what\'s in your garden" opens My investments')
  check(await seen(t.locator('#headline').getByText('$0.00').first()) && await seen(t.getByText(/Nothing invested yet/)), 'empty state: $0.00 and "Nothing invested yet"')
  check(await seen(t.locator('#headline .chip.prac', { hasText: 'Practice money' })), 'My investments says "Practice money"')
  check(await seen(t.locator('#wallet').getByText('No steady plan yet')), 'wallet: "No steady plan yet"')
  await axe(t, 'My investments (empty)')
  await shot(t, 's7-teen-01-empty')

  // ---------------- 100 credits, $500, milestone plan EX02, steady plan
  await p.goto(`${APP}/parent/family`)
  check(!(await p.getByLabel(/real dollar values/).count()) && !(await p.getByText(/Show real values/i).count()), 'Family settings: "Show real values" switch is gone')
  check(await seen(p.getByRole('link', { name: 'See what Mia sees' })), 'Family settings: "See what Mia sees" link')
  await p.getByRole('button', { name: 'Add a task' }).click()
  await p.getByLabel('Task', { exact: true }).fill(`Big project ${stamp}`)
  await p.getByLabel('Credits', { exact: true }).fill('100')
  await p.getByRole('button', { name: 'Add task' }).click()
  await goTab('Tasks')
  const card = t.locator('.card', { hasText: `Big project ${stamp}` })
  await card.getByRole('button', { name: 'Mark as done' }).click()
  if (await seen(card.getByRole('button', { name: /^Send/ }), 1500)) await card.getByRole('button', { name: /^Send/ }).click()
  await p.getByRole('link', { name: /Approvals/ }).click()
  await p.locator('.card', { hasText: `Big project ${stamp}` }).getByRole('button', { name: 'Approve' }).click()
  await p.getByRole('link', { name: /^Invest/ }).first().click()
  await p.getByRole('heading', { name: 'Invest', exact: true }).waitFor()
  await p.getByRole('button', { name: 'Add practice money' }).click()
  await p.getByLabel('Amount to add ($)').fill('500')
  await p.getByRole('button', { name: 'Add $500.00' }).click()
  await p.getByText(/Added \$500\.00/).waitFor()
  await p.getByRole('group', { name: 'Invest sections' }).getByRole('button', { name: /^Plans/ }).click()
  const ways = p.getByRole('group', { name: 'Plans' })
  // Stage 8: the general-information tick is asked once per account, then shown as a dated line.
  const tick = async (scope) => { const c = scope.getByLabel('I understand this is general information, not advice.'); if (await c.count()) await c.first().check() }
  await ways.getByRole('button', { name: /^Milestones/ }).click()
  await p.getByRole('button', { name: 'Set up milestone plan' }).click()
  await p.getByLabel('ETF to add').selectOption('EX02')
  await p.getByRole('button', { name: 'Add ETF' }).click()
  await p.getByLabel('I understand this is general information, not advice.').first().check()
  await p.getByRole('button', { name: 'Save milestone plan' }).click()
  await p.getByText('Milestone plan saved.').waitFor()
  await ways.getByRole('button', { name: /^Steady plan/ }).click()
  await p.getByLabel('Add each time ($)').fill('50')
  await p.getByLabel('How often').selectOption('weekly')
  await p.getByLabel(/Auto-invest when it reaches/).fill('100')
  await p.getByRole('button', { name: 'Change steady plan ETFs' }).click()
  await p.locator('#pc-EX07').fill('50')
  await p.locator('#pc-EX21').fill('50')
  await tick(p)
  await p.getByRole('button', { name: 'Turn on steady plan' }).click()
  await p.getByText('Steady plan saved.').waitFor()

  await goTab('Money')
  await synced(t.locator('#wallet').getByText(/\$50\.00 weekly · next deposit .* at 9 am/), 'teen wallet: steady plan "$50.00 weekly · next deposit … at 9 am"')
  check(await seen(t.locator('#wallet').getByText('$500.00')), 'teen wallet: free cash $500.00')
  check(await seen(t.locator('#wallet').getByText(/\$0\.00 of \$100\.00/)), 'teen wallet: progress to the auto-invest amount')

  // ---------------- approve while the market is closed → waiting card with live countdown
  await ways.getByRole('button', { name: /^Milestones/ }).click()
  await tick(p.locator('#approve-card'))
  await p.getByRole('button', { name: 'Approve $100' }).click()
  await p.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click()
  await p.getByText('Level 1 approved.').waitFor()
  await synced(t.locator('#waiting', { hasText: 'On its way into your garden' }), 'teen: waiting card "On its way into your garden"')
  check(await seen(t.locator('#waiting').getByText(/Milestone · Level 1 · EX02/)) && await seen(t.locator('#waiting').getByText('$100.00')), 'waiting card: Milestone · Level 1 · EX02 · $100.00')
  const cd1 = await t.locator('#waiting').innerText()
  await t.waitForTimeout(2200)
  const cd2 = await t.locator('#waiting').innerText()
  check(/in \d/.test(cd1) && cd1 !== cd2, 'waiting card: countdown ticks live')
  check(!(await t.locator('#waiting').getByRole('button', { name: /Cancel/ }).count()), 'teen cannot cancel (read-only)')
  check(await seen(t.locator('#how').getByText(/\+\$100\.00 waiting/)), 'How you got here: "+$100.00 waiting"')
  await axe(t, 'My investments (waiting)')
  await shot(t, 's7-teen-02-waiting')

  // ---------------- the order fills (backdated to 16 Jun 2025) → appears live
  console.log(`READY_FOR_FILL mia_${stamp}`)
  const t0 = Date.now()
  const filled = await seen(t.locator('#funds .fund', { hasText: 'EX02' }), Number(process.env.FILL_WAIT_MS ?? 240000))
  console.log(`FILL_SEEN_AT ${new Date().toISOString()}`)
  check(filled, `after the fill, the EX02 fund card appears on the teen phone (${((Date.now() - t0) / 1000).toFixed(1)} s after the prompt)`)
  check(await t.locator('#waiting').waitFor({ state: 'hidden', timeout: SYNC_MS }).then(() => true, () => false), 'waiting card is gone after the fill')
  const fund = t.locator('#funds .fund', { hasText: 'EX02' })
  check(await seen(fund.getByText('Added at your Level 1 milestone')), 'fund card: "Added at your Level 1 milestone"')
  check(await seen(fund.getByText(/Wattle · /)) && await seen(fund.locator('.plant-ic')), 'fund card: plant icon and "Wattle · what it is"')
  check(await seen(fund.getByText('100% of yours')), 'fund card: share 100%')

  const teenTotal = cents(await t.locator('#headline .big').textContent())
  check(await seen(t.locator('#headline').getByText('$100.00')), 'headline: money put in $100.00')
  check(teenTotal > 0 && teenTotal < 10000, `headline: total value $${(teenTotal / 100).toFixed(2)} (EX02 has fallen since Jun 2025)`)
  check(await seen(t.locator('#headline .calmline', { hasText: /^Down \$[\d.,]+ \([\d.]+%\) since you started — markets move around; you've held for 1\d months\.$/ })), `headline calm line: "${(await t.locator('#headline .calmline').textContent())}"`)

  // chart
  const ranges = (await t.getByRole('group', { name: 'Chart range' }).getByRole('button').allInnerTexts()).map((s) => s.trim())
  check(JSON.stringify(ranges) === JSON.stringify(['Since you started', '1 month', '6 months', '1 year', 'All']), `chart ranges: ${ranges.join(' / ')} (no 1-day view)`)
  check(!(await t.getByRole('button', { name: /^(1D|1d|Today|Live)$/ }).count()), 'no 1-day or live button')
  await t.getByRole('group', { name: 'Chart range' }).getByRole('button', { name: '1 year', exact: true }).click()
  const line = t.locator('#range-change')
  await line.filter({ hasText: 'this year' }).waitFor({ timeout: 10000 }).catch(() => {})
  const lineText = (await line.textContent()) ?? ''
  check(/^Down \$[\d.,]+ \([\d.]+%\) over 1 year — markets move around; you've held for 1\d months\.$/.test(lineText), `1Y calm wording: "${lineText}"`)
  const colour = await line.evaluate((e) => getComputedStyle(e).color)
  const [r, g, b] = colour.match(/\d+/g).map(Number)
  check(!(r > 150 && g < 100 && b < 100), `falling year shown in a neutral colour (${colour})`)
  check(!/crash|loss|plunge|lost/i.test(await t.locator('main').innerText()), 'no alarming words')
  const chartCard = t.locator('.card', { hasText: 'Your value over time' })
  const svgBefore = await chartCard.locator('svg[role=img]').getAttribute('aria-label')
  const lineBefore = await line.textContent()
  await t.waitForTimeout(3000)
  const svgAfter = await chartCard.locator('svg[role=img]').getAttribute('aria-label')
  check(svgBefore === svgAfter && lineBefore === await line.textContent(), 'chart does not tick live', `${svgBefore} => ${svgAfter}`)
  check(/from \w+, \d+ Dec/.test(svgAfter ?? '') , `1Y chart starts a year ago (${svgAfter})`)
  for (const rg of ['Since you started', '1 month', '6 months', 'All']) {
    await t.getByRole('group', { name: 'Chart range' }).getByRole('button', { name: rg, exact: true }).click()
    await t.waitForTimeout(300)
  }
  check(/since you joined/.test(await line.textContent()), `All range: "${await line.textContent()}"`)

  // mix
  check(await seen(t.locator('#mix').getByText('Wattle · EX02 100%')), 'mix legend: "Wattle · EX02 100%"')
  check(await seen(t.locator('#funds').getByText('General information only, not advice.')), 'fund list: general-information note')
  check(await seen(t.locator('#how').getByText(/You earned/)) && /You earned 100 credits\s*→?\s*1 milestone\s*→?\s*\$100\.00 invested/.test((await t.locator('#how .flow').innerText()).replace(/\s+/g, ' ')), `How you got here: "${(await t.locator('#how .flow').innerText()).replace(/\s+/g, ' ')}"`)
  check(await seen(t.locator('#activity').getByText(/Milestone, Level 1/)), 'teen activity: the milestone purchase')
  check(!/Task approved|Module passed|Shout-out/.test(await t.locator('#activity').innerText()), 'teen activity is money only')
  await axe(t, 'My investments (filled)')
  await shot(t, 's7-teen-03-filled')

  // ---------------- parent Home matches exactly
  await p.goto(`${APP}/parent`)
  await p.getByRole('heading', { name: "Mia's portfolio" }).waitFor()
  await p.locator('#value .big', { hasText: '$' }).waitFor()
  const homeTotal = cents(await p.locator('#value .big').textContent())
  check(homeTotal === teenTotal, `teen headline = parent Home value to the cent ($${(teenTotal / 100).toFixed(2)} vs $${(homeTotal / 100).toFixed(2)})`)
  const homeRow = cents(await p.locator('section .etfrow').first().locator('.px').evaluate((e) => e.firstChild.textContent))
  const fundVal = cents(await fund.locator('.fund-num b').textContent())
  check(homeRow === fundVal, `EX02 holding matches ($${(fundVal / 100).toFixed(2)})`)

  // ---------------- fund detail
  await fund.click()
  await t.getByRole('heading', { name: /./, level: 1 }).waitFor()
  check(new URL(t.url()).pathname === '/teen/investments/EX02', 'fund card opens the fund page')
  check(await seen(t.getByText(/EX02 · .* · your wattle/)), 'fund page: code, name, your plant')
  check(await seen(t.getByText('Fee and risk, in plain words')) && await seen(t.getByText(/a year/)), 'fund page: fee and risk in plain words')
  check(await seen(t.locator('.calmline', { hasText: /since you first bought it on 16 June? 2025/ })), `fund page: since you bought (${await t.locator('.calmline').first().textContent()})`)
  check(await seen(t.getByText('Your orders in this fund')) && /Approved[\s\S]*Bought[\s\S]*EX02: [\d.]+ units at \$/.test(await t.locator('.card', { hasText: 'Your orders in this fund' }).innerText()), 'fund page: orders in this fund (Approved → Bought, units and price)')
  check(await seen(t.getByText('General information only, not advice.')) && await seen(t.locator('.chip.prac', { hasText: 'Practice money' })), 'fund page: general-information note and Practice money')
  await axe(t, 'Fund page')
  await shot(t, 's7-teen-04-fund')
  const learn = t.getByRole('link', { name: /^Learn more:/ })
  check((await learn.textContent()).includes(MODS.m6.t), `"Learn more" names the matching module (${await learn.textContent()})`)
  await learn.click()
  check(new URL(t.url()).pathname === '/teen/learn/m6', '"Learn more" opens /teen/learn/m6')
  // Stage 8: Investing basics (m5, m6) is now the second topic, open from Level 1.
  check(await seen(t.getByRole('heading', { name: MODS.m6.t })) && await seen(t.getByRole('button', { name: 'Start quiz' })), 'Investing basics is open after Level 1: the module page offers the quiz')
  await shot(t, 's7-teen-05-learn-peek')

  // ---------------- garden and journey show dollars
  await goTab('Garden')
  check(await seen(t.locator('#garden-value').getByText(`$${(teenTotal / 100).toFixed(2)}`)), 'Garden: value in dollars matches')
  await goTab('Journey')
  check(await seen(t.getByText(/Level 1 — \$100\.00 invested/)), 'Journey: "Level 1 — $100.00 invested"')
  await shot(t, 's7-teen-06-journey')

  // ---------------- parent preview "What Mia sees"
  await p.getByRole('link', { name: 'What Mia sees' }).click()
  await p.getByRole('heading', { name: 'What Mia sees' }).waitFor()
  check(await seen(p.locator('#funds .fund', { hasText: 'EX02' })) && cents(await p.locator('#headline .big').textContent()) === teenTotal, 'parent preview "What Mia sees" shows the same total and fund')
  await p.locator('#funds .fund', { hasText: 'EX02' }).click()
  check(await seen(p.getByText(/opens this module on Mia's phone/)), 'parent preview fund page (no Learn link)')
  await axe(p, 'What Mia sees')
  await shot(p, 's7-parent-01-preview')

  check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '))
} catch (e) {
  check(false, 'test run', e.message.split('\n')[0])
  await shot(p, 's7-fail-parent')
  await shot(t, 's7-fail-teen')
} finally {
  await browser.close()
  const pass = results.filter(Boolean).length
  console.log(`\n${pass} passed, ${results.length - pass} failed. Sync times: ${timings.map((x) => (x / 1000).toFixed(1)).join(', ')} s`)
  process.exitCode = results.every(Boolean) ? 0 : 1
}
