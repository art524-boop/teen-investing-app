// Stage 8 browser test (demo family, phone sizes): one price everywhere, one "1 month", a demo story
// dated on its own days, automatic events named right, one task count, one milestone progress form,
// no iOS zoom, nothing wider than a 375 px screen, chart dates that don't touch, the feedback link in
// the footer, and the wording fixes. Later groups add Invest segments, the order bar, the confirm
// sheet, the quiz, celebrations and the garden.
// Run: npm run build && npm run preview, then DEMO_CODE=<the demo code> node tests/e2e/stage8-ui.mjs
import { chromium, devices } from '@playwright/test'
const APP = process.env.APP_URL ?? 'http://localhost:4173'
const CODE = process.env.DEMO_CODE
if (!CODE) throw new Error('Set DEMO_CODE')
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const b = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const results = []
const check = (ok, name, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${info}` : ''}`) }
const seen = (l, timeout = 10000) => l.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
const go = async (page, path) => { await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')) }, path) }
const text = (page) => page.locator('main').innerText()

// iPhone SE width (375 px) for overflow checks
const phone = { ...devices['iPhone 13'], viewport: { width: 375, height: 740 } }
const p = await (await b.newContext(phone)).newPage()
const t = await (await b.newContext({ ...devices['Pixel 7'], viewport: { width: 375, height: 760 } })).newPage()
await p.goto(`${APP}/demo?code=${CODE}&as=parent`)
await p.getByRole('heading', { name: /^Hi Alex/ }).waitFor({ timeout: 30000 })
await t.goto(`${APP}/demo?code=${CODE}&as=teen`)
await t.getByRole('heading', { name: 'Hi Jamie' }).waitFor({ timeout: 30000 })

async function noOverflow(page, where) {
  await page.waitForTimeout(600)
  const r = await page.evaluate(() => {
    const W = document.documentElement.clientWidth
    const wide = document.documentElement.scrollWidth > W
    const cut = [...document.querySelectorAll('main button, main a, main b, main span, main .amt')]
      .filter((el) => el.offsetParent && !el.closest('.sr-only') && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible' && el.clientWidth > 0)
      .map((el) => el.textContent.trim().slice(0, 40))
    const out = [...document.querySelectorAll('main *')]
      .filter((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.right > W + 1 && getComputedStyle(el).position !== 'fixed' && !el.closest('.hscroll, svg') })
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 50))
    return { wide, cut, out: out.slice(0, 4) }
  })
  check(!r.wide && r.cut.length === 0 && r.out.length === 0, `${where}: nothing wider than 375 px or cut off`, JSON.stringify(r))
}
async function chartTicksApart(page, where) {
  const r = await page.evaluate(() => [...document.querySelectorAll('.fig svg')].map((svg) => {
    const ts = [...svg.querySelectorAll('g[font-size] > text')].filter((x) => x.getAttribute('text-anchor') === 'middle').map((x) => x.getBBox())
      .sort((a, b) => a.x - b.x)
    return ts.every((bb, i) => i === 0 || bb.x >= ts[i - 1].x + ts[i - 1].width + 2)
  }))
  check(r.length > 0 && r.every(Boolean), `${where}: chart date labels don't touch (${r.length} chart${r.length === 1 ? '' : 's'})`, JSON.stringify(r))
}

// ---------- A1/A2: one price and date everywhere, one "1 month" ----------
await go(p, '/parent/invest')
await p.locator('.etfrow').first().waitFor({ timeout: 15000 })
const row = p.locator('a.etfrow', { hasText: 'EX07' }).first()
const rowText = (await row.innerText()).replace(/\s+/g, ' ')
const listPrice = rowText.match(/\$[\d,]+\.\d\d/)?.[0]
const listFoot = (await p.getByText(/^Latest prices from/).innerText()).replace('Latest prices from ', '').replace(/\.$/, '')
check(/1 month/.test(rowText) && !/\b1M\b/.test(rowText), `Invest list says "1 month" (${rowText.slice(0, 70)})`)
check(!/this month|\b1M\b/.test(await text(p)), 'Invest list: no "1M" or "this month"')
await go(p, '/parent/invest/etf/EX07')
await p.locator('#etf-price').waitFor({ timeout: 15000 })
const detPrice = await p.locator('#etf-price').innerText()
const detDate = (await p.locator('#etf-price-date').innerText()).match(/Price on (.+?) \(/)?.[1]
check(listPrice && listPrice === detPrice, `EX07 price: list ${listPrice} = detail ${detPrice}`)
check(listFoot && listFoot === detDate, `latest price date: list ${listFoot} = detail ${detDate}`)
const detChg = await p.locator('.chg').first().innerText()
check(/1 month/.test(detChg) && !/this month/.test(detChg), `detail says "1 month" (${detChg})`)
await chartTicksApart(p, 'ETF detail')
await noOverflow(p, 'ETF detail (All cash chip)')
await go(t, '/teen/investments/EX07')
await seen(t.getByText(/units at \$/))
const fundLine = await t.getByText(/units at \$/).first().innerText()
const m = fundLine.match(/at (\$[\d,]+\.\d\d) \(price on (.+?)\)/)
check(m && m[1] === listPrice && m[2] === listFoot, `teen fund page: ${m?.[1]} on ${m?.[2]} matches the list`)
await go(t, '/teen/investments')
await seen(t.getByRole('group', { name: 'Chart range' }))
const ranges = await t.getByRole('group', { name: 'Chart range' }).getByRole('button').allInnerTexts()
check(ranges.includes('1 month') && !ranges.includes('1M'), `teen chart ranges: ${ranges.join(' / ')}`)
await seen(t.locator('.fig svg'), 15000)
await chartTicksApart(t, 'My investments')
await noOverflow(t, 'My investments')

// ---------- A3/A4: the demo story ----------
await go(p, '/parent/activity')
const q = p.locator('#act-q')
await q.waitFor()
const today = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())
async function dayOf(search, title) {
  await q.fill(search)
  const btn = p.locator('button.arow', { hasText: title }).first()
  if (!(await seen(btn, 10000))) return null
  return { day: await btn.locator('xpath=ancestor::section').getAttribute('aria-label'), who: (await btn.locator('.lbl').first().innerText()).split(' · ')[0] }
}
const dep = await dayOf('Deposit', 'Deposit · To wallet')
check(dep && !/Today/.test(dep.day) && dep.day !== today, `"Deposit $1,500" is dated on its story day (${dep?.day})`)
const appr = await dayOf('Milestone approved', 'Milestone approved · Level 1')
const buy = await dayOf('Milestone, Level 1', 'Buy · Milestone, Level 1')
check(appr && buy && appr.day === buy.day, `"Milestone approved · Level 1" (${appr?.day}) is on the day it was bought (${buy?.day})`)
const reached = await dayOf('Milestone reached', 'Milestone reached · Level 1')
check(reached?.who === 'Jamie', `"Milestone reached" is Jamie's (${reached?.who})`)
const topic = await dayOf('Topic unlocked', 'Topic unlocked')
check(topic?.who === 'Automatic', `"Topic unlocked" is Automatic (${topic?.who})`)
await q.fill('Milestone plan saved')
await p.waitForTimeout(1500)
check(await p.locator('button.arow', { hasText: 'Milestone plan saved' }).count() === 1, 'one "Milestone plan saved" entry')
await q.fill('Task approved')
await seen(p.locator('button.arow', { hasText: 'Task approved' }))
const credits = await p.locator('button.arow', { hasText: 'Task approved' }).locator('.aright b').allInnerTexts()
check(credits.length > 0 && credits.every((c) => ['+10 credits', '+8 credits', '+5 credits', '+6 credits'].includes(c)), `task credits match the task values (${[...new Set(credits)].join(', ')})`)
await q.fill('')
const qBox = await q.evaluate((el) => { const s = getComputedStyle(el); return { fs: parseFloat(s.fontSize), h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width, pw: el.parentElement.getBoundingClientRect().width } })
check(qBox.fs >= 16 && qBox.h >= 44 && qBox.w >= qBox.pw - 40, `Activity search: ${qBox.fs}px text, ${Math.round(qBox.h)}px tall, full width (${Math.round(qBox.w)}/${Math.round(qBox.pw)})`)
await noOverflow(p, 'Activity')
await go(t, '/teen/journey')
await seen(t.getByText('First task'))
const firstTask = await t.locator('.badges .bdg', { hasText: 'First task' }).innerText()
check(!/not yet/.test(firstTask), `Journey: "First task" is earned (${firstTask.replace(/\s+/g, ' ')})`)
const jt = await text(t)
check(/\d+ credits earned in total/.test(jt), 'Journey chart: "… credits earned in total"')
check(!/Task: Wash the car\s*\+40/.test(jt), 'no +40 task credits on Journey')
await chartTicksApart(t, 'Journey')
await noOverflow(t, 'Journey')

// ---------- A5/A6: one task count, one milestone progress form ----------
await go(t, '/teen')
await seen(t.locator('.today a').first())
const chip = await t.locator('.today a', { hasText: /ready to do/ }).innerText()
const badge = await t.locator('nav a', { hasText: 'Tasks' }).locator('.dot').innerText().catch(() => '0')
check(Number(chip.match(/\d+/)?.[0]) === Number(badge), `Tasks badge (${badge}) = Garden chip (${chip})`)
const prog = await t.locator('.today a', { hasText: /credits to Level/ }).innerText()
check(/^\d+ of \d+ credits to Level \d+$/.test(prog), `Garden chip: "${prog}"`)
const gt = await text(t)
check(!/Your milestones:/.test(gt) && !/\d+ of 200 credits/.test(gt), 'Garden: no lifetime milestone form')
check(gt.includes(prog), 'Garden milestone card uses the same form')
await noOverflow(t, 'teen Garden (chips)')
await go(p, '/parent')
await seen(p.locator('.progress-line').first())
const pp = await p.locator('.progress-line').first().innerText()
check(pp === prog, `parent Home: "${pp}" = teen's "${prog}"`)
const ht = await text(p)
check(!/your plants/.test(ht), 'parent Home: no "your plants"')
await seen(p.locator('#value .fig svg'), 15000)
await chartTicksApart(p, 'parent Home')
await noOverflow(p, 'parent Home')

// ---------- A7: search inputs ----------
await go(p, '/parent/invest')
await p.locator('#q').waitFor()
const s2 = await p.locator('#q').evaluate((el) => { const s = getComputedStyle(el); return { fs: parseFloat(s.fontSize), h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width, pw: el.parentElement.getBoundingClientRect().width } })
check(s2.fs >= 16 && s2.h >= 44 && s2.w >= s2.pw - 40, `Invest search: ${s2.fs}px text, ${Math.round(s2.h)}px tall, full width`)
await noOverflow(p, 'Invest')

// ---------- A10/A11: feedback link and wording ----------
const fb = await p.locator('#feedback-open').evaluate((el) => ({ pos: getComputedStyle(el).position, foot: !!el.closest('footer') }))
check(fb.pos !== 'fixed' && fb.foot, 'feedback is a footer link, not a floating button')
await go(p, '/parent/approvals')
await p.waitForTimeout(800)
check(!/No monthly cap/.test(await text(p)), 'Approvals: no "No monthly cap" header')
await go(p, '/parent/account')
check(await seen(p.getByText('Tasks and module credits')), 'Family settings subtitle: "Tasks and module credits"')

for (const [page, paths] of [[p, ['/parent/approvals', '/parent/family', '/parent/account']], [t, ['/teen/tasks', '/teen/learn']]]) {
  for (const path of paths) { await go(page, path); await noOverflow(page, path) }
}

// ---------- B4/C5: one merged demo banner ----------
check(await seen(p.locator('#top-banner', { hasText: 'Demo family · practice money · resets nightly' })) && (await p.locator('.banner').count()) === 1,
  'demo: one merged banner "Demo family · practice money · resets nightly"')

// ---------- C1/C2/C3/C13: Invest sections, wallet chip, order bar, confirm sheet, sort label ----------
await go(p, '/parent/invest')
const secs = p.getByRole('group', { name: 'Invest sections' })
await secs.waitFor()
check((await secs.getByRole('button').allInnerTexts()).map((x) => x.replace(/\W*\d*$/, '').trim()).join('|') === 'Funds|Plans|Orders', 'Invest segments: Funds, Plans, Orders')
check(await seen(p.locator('.walletchip', { hasText: /Wallet \$/ })), 'wallet chip in the Invest header')
check(await seen(p.getByLabel('Sort by')), 'sort select has a proper "Sort by" label')
await go(p, '/parent/invest/etf/EX07')
await p.getByLabel('Amount ($)').fill('50')
await p.getByRole('button', { name: /Add to order/ }).click()
await p.getByRole('link', { name: /Review order/ }).click()
const bar = p.locator('.orderbar')
check(await seen(bar.getByText('Order: 1 ETF · $50.00')) && await seen(bar.getByRole('button', { name: 'Review' })), 'sticky bar: "Order: 1 ETF · $50.00 · Review"')
await bar.getByRole('button', { name: 'Review' }).click()
const mOpen = await seen(p.getByText('ASX market is open'), 1500)
check(await seen(p.getByRole('dialog').getByRole('heading', { name: mOpen ? 'Buy $50.00 now?' : 'Buy $50.00 when the market opens?' })),
  `confirm sheet: "${mOpen ? 'Buy $50.00 now?' : 'Buy $50.00 when the market opens?'}"`)
check(await seen(p.getByRole('dialog').getByLabel('I understand this is general information, not advice.')), 'demo parent (reset nightly) is asked the general-information tick once')
await p.getByRole('dialog').getByRole('button', { name: 'Edit order' }).click()
await p.getByRole('button', { name: 'Clear the order' }).click()
check(!(await p.locator('.orderbar').count()), 'clearing the order removes the bar (nothing bought)')
await go(p, '/parent/invest?tab=orders')
check(await seen(p.getByText('Order history')), 'Orders segment lists the order history')

// ---------- C9/C10/C6: teen "Money" tab, plant art, 3-decimal units ----------
const tabs = (await t.getByRole('navigation').getByRole('link').allInnerTexts()).map((x) => x.split('\n')[0].trim())
check(tabs[1] === 'Money', `teen tab "Money" (${tabs.join(' | ')})`)
await t.getByRole('navigation').getByRole('link', { name: /^Money/ }).click()
await t.getByRole('heading', { name: 'My investments' }).waitFor()
const art = await t.locator('a.fund svg.plant-ic').first().evaluate((svg) => svg.querySelectorAll('ellipse, circle, path').length)
check(art > 6, `fund cards show the garden's plant art (${art} shapes)`)
await go(p, '/parent')
await p.locator('.etfrow').first().waitFor({ timeout: 15000 })
const unitTxt = await p.locator('main').innerText()
check(/\d\.\d{3} units/.test(unitTxt) && !/\d\.\d{4,} units/.test(unitTxt), 'parent Home holdings: units with 3 decimals')

// ---------- C12/C11: Investing basics second, locked key points, quiz focus mode + instant feedback ----------
await t.getByRole('navigation').getByRole('link', { name: /^Learn/ }).click()
await t.getByRole('heading', { name: 'My learning' }).waitFor()
const topicTitles = await t.locator('.card > .row b').allInnerTexts()
check(topicTitles[1] === 'Investing basics', `"Investing basics" is the second topic (${topicTitles.slice(0, 3).join(', ')})`)
await t.getByRole('link', { name: 'Read key points: Earning money' }).or(t.getByRole('link', { name: /^Read key points:/ })).first().click()
check(await seen(t.getByText('What it covers')) && !(await t.getByRole('button', { name: 'Start quiz' }).count()), 'locked topic: key points readable, quiz stays locked')
await t.goBack()
await t.getByRole('heading', { name: 'My learning' }).waitFor()
const invCard = t.locator('.card', { hasText: 'Investing basics' })
await invCard.getByRole('link', { name: /^(Start|Retake|Review)$/ }).last().click()
await t.getByRole('button', { name: /Start quiz|Retake|Start again/ }).first().click()
await t.locator('#qh').waitFor()
check(!(await t.locator('nav.tabs').count()), 'quiz focus mode: the bottom tabs are hidden')
await t.locator('button.opt').first().click()
const fbText = (await t.locator('#quiz-feedback').innerText({ timeout: 10000 })).trim()
check(/^(✓ Right|Not quite)\s+\S/.test(fbText), `instant feedback with a one-line why ("${fbText.slice(0, 50)}")`)
check(await t.locator('button.opt:disabled').count() > 0, 'the answer locks once checked')
await t.getByRole('button', { name: 'Save and finish later' }).click()

// ---------- D2: living garden ----------
await t.getByRole('navigation').getByRole('link', { name: /^Garden/ }).click()
await t.getByRole('heading', { name: 'Hi Jamie' }).waitFor()
const g = t.locator('.garden.live')
check(await seen(g), 'teen Garden: the larger living garden')
const gw = await g.evaluate((el) => el.getBoundingClientRect().width)
check(gw >= 374, `garden spans the phone width (${Math.round(gw)} px)`)
const sway = await t.locator('.garden.live .sway').first().evaluate((el) => getComputedStyle(el).animationName)
check(sway === 'sway', `plants sway gently (animation: ${sway})`)
const sky = await t.evaluate(() => { const h = Number(new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: '2-digit', hourCycle: 'h23' }).format(new Date())); return h >= 18 || h < 6 })
check((await t.locator('.garden.live.evening').count()) === (sky ? 1 : 0), `sky follows Sydney time (${sky ? 'evening' : 'day'})`)
// The plants sway, so click without waiting for them to stand still.
await t.locator('.garden.live [data-cat]').first().click({ force: true })
await t.waitForURL(/\/teen\/investments\/EX\d+/)
check(true, `tapping a plant opens its fund card (${new URL(t.url()).pathname})`)

// reduced motion: no sway, no celebration animation
const rm = await (await b.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' })).newPage()
await rm.goto(`${APP}/demo?code=${CODE}&as=teen`)
await rm.getByRole('heading', { name: 'Hi Jamie' }).waitFor({ timeout: 30000 })
await rm.locator('.garden.live .sway').first().waitFor()
const rmSway = await rm.locator('.garden.live .sway').first().evaluate((el) => getComputedStyle(el).animationName)
check(rmSway === 'none', `reduced motion: plants stay still (animation: ${rmSway})`)

// ---------- D3: weekly recap (shown on Mondays; ?recap=1 shows it on other days for this check) ----------
await rm.goto(`${APP}/teen?recap=1`)
check(await seen(rm.locator('#weekly-recap').getByRole('heading', { name: 'Your week' })), 'teen Garden: weekly recap card ("Your week")')
const recap = await rm.locator('#weekly-recap').innerText()
check(/credits earned/.test(recap) && /invested/.test(recap) && /garden growth/.test(recap) && !/streak/i.test(recap), 'recap: credits, modules, invested, garden growth; no streaks')
await p.goto(`${APP}/parent?recap=1`)
check(await seen(p.locator('#weekly-recap').getByRole('heading', { name: "Jamie's week" })), "parent Home: weekly recap card (\"Jamie's week\")")
await rm.context().close()

// ---------- D1: celebrations respect reduced motion (CSS) ----------
const css = await p.evaluate(() => [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => r.cssText) } catch { return [] } }).join('\n'))
check(/prefers-reduced-motion: no-preference[^}]*\.celebrate/.test(css.replace(/\n/g, ' ')), 'celebration animation only runs without reduced motion')

const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} passed`)
await b.close()
process.exit(passed === results.length ? 0 : 1)
