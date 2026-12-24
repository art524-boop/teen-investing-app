// Stage 12: the fund a parent picks survives a slow family load, a reload and a live refresh.
//   DEMO_CODE=<the demo code> [APP=http://localhost:4173] node tests/e2e/stage12-buy-wait.mjs
// The family load (family_snapshot: who the teens are) is held back on purpose while the parent is on
// the fund page and the buy screen. Before the fix, a fund chosen before the teen was known was
// dropped ("Choose a fund first"). Private demo copy only (never the shared demo family or a real one).
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { demoCopy, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
let fails = 0
const check = (ok, name, info = '') => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${info && !ok ? `\n       ${info}` : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const b = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
try {
  const { session } = await demoCopy('parent')
  const ctx = await signedIn(b, session, { viewport: { width: 390, height: 844 } })
  // Every screen title the page shows, so a title that flashes up and goes is caught too.
  await ctx.addInitScript(() => {
    window.__titles = []
    new MutationObserver(() => {
      for (const h of document.querySelectorAll('h1, .empty h2, .empty b')) {
        const t = (h.textContent ?? '').trim()
        if (t && window.__titles[window.__titles.length - 1] !== t) window.__titles.push(t)
      }
    }).observe(document, { subtree: true, childList: true, characterData: true })
  })
  let hold = 0
  let held = 0 // family loads held back so far
  let waiting = false // one is being held right now
  await ctx.route('**/rest/v1/rpc/family_snapshot', async (route) => {
    if (!hold) return route.continue()
    held++; waiting = true
    // The page can close while a load is held back (end of a run): that's not a failure.
    try {
      const res = await route.fetch()
      await sleep(hold)
      await route.fulfill({ response: res })
    } catch (e) { if (!/disposed|closed|Target page/i.test(String(e))) throw e } finally { waiting = false }
  })
  const p = await ctx.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  const titles = () => p.evaluate(() => window.__titles.slice())
  const clearTitles = () => p.evaluate(() => { window.__titles = [] })
  const bad = (list) => list.filter((t) => /Choose a fund first|Add your teen first/.test(t))
  const fundOnScreen = (name) => p.locator('.amtcard', { hasText: name }).first().waitFor({ timeout: 15000 }).then(() => true, () => false)

  // A. The fund is picked and Buy is tapped before the family (the teen) has loaded.
  hold = 6000
  await p.goto(`${APP}/parent/invest/funds`)
  await p.locator('ul.rows .row-link').first().click({ timeout: 20000 })
  const fund = (await p.locator('h1.flowh').innerText({ timeout: 15000 })).trim()
  check(waiting, 'A: the family load is still held back when the fund page opens', `held ${held}`)
  await p.getByRole('button', { name: 'Buy' }).click()
  check(new URL(p.url()).pathname === '/parent/invest/order', 'A: Buy opens the buy screen', p.url())
  check(waiting, 'A: Buy was tapped while the teen was not known yet')
  await p.locator('.amtcard').first().waitFor({ timeout: 20000 }).catch(() => {})
  check(!waiting, 'A: the family load has now answered')
  check(await fundOnScreen(fund), `A: the buy screen keeps the chosen fund (${fund})`, (await titles()).join(' → '))
  check(bad(await titles()).length === 0, 'A: never shows "Choose a fund first" or "Add your teen first" while waiting', (await titles()).join(' → '))

  // B. A reload on the buy screen, with the family load slow again. The amount typed is kept too.
  hold = 0
  await p.locator('.amtcard input').first().fill('120')
  await sleep(300)
  hold = 6000
  await p.reload()
  await clearTitles()
  await sleep(1000)
  check(waiting, 'B: after the reload the family load is held back')
  check(new URL(p.url()).pathname === '/parent/invest/order', 'B: still on the buy screen while waiting', p.url())
  await p.locator('.amtcard').first().waitFor({ timeout: 20000 }).catch(() => {})
  check(await fundOnScreen(fund), 'B: the chosen fund survives the reload', (await titles()).join(' → '))
  check((await p.locator('.amtcard input').first().inputValue().catch(() => '')) === '120', 'B: the amount typed survives the reload')
  check(bad(await titles()).length === 0, 'B: never shows "Choose a fund first" or "Add your teen first" while waiting', (await titles()).join(' → '))

  // C. A live refresh (the app comes back online) while the parent is on the buy screen.
  hold = 4000
  const before = held
  await clearTitles()
  await p.evaluate(() => window.dispatchEvent(new Event('online')))
  await sleep(1000)
  check(held > before, 'C: the live refresh fetches the family again (held back)')
  await sleep(4500)
  check(await fundOnScreen(fund), 'C: the chosen fund survives a live refresh')
  check(bad(await titles()).length === 0, 'C: the buy screen never empties during the refresh', (await titles()).join(' → '))

  // D. Done: the order can still be reviewed (nothing is placed).
  hold = 0
  await p.getByRole('button', { name: 'Review' }).click()
  check(await p.getByRole('button', { name: /Confirm \$120\.00/ }).waitFor({ timeout: 10000 }).then(() => true, () => false), 'D: Review shows "Confirm $120.00" for the kept fund')
  check(errors.length === 0, 'no page errors', errors.join(' | '))
  await ctx.close()
} catch (e) {
  check(false, 'browser flow crashed', String(e?.message ?? e).split('\n')[0])
} finally {
  await b.close()
}
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(fails ? 1 : 0)
