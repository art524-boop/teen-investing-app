// Stage 13 Part G: every main screen, parent and teen, on 8 screen sizes (portrait and landscape),
// in a private demo copy. On each: no page errors, no sideways scrolling, no layout jump after
// the first paint (cumulative layout shift under 0.1), and a heading. Optional: RM=1 (reduced
// motion), SLOW=1 (every request 600 ms late), OFFLINE=1 (each screen goes offline and back: the
// offline notice shows, then clears, with no errors), SHOTS=dir for screenshots.
// Needs APP, DEMO_CODE (never printed), PW_CHROMIUM.
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { demoCopy, signedIn } from './lib/session.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS
const results = []
const check = (ok, name, info = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${String(info).slice(0, 300)}` : ''}`)
}

const SIZES = (process.env.SIZES ?? '320x568,360x740,390x844,430x932,568x320,844x390,768x1024,1280x800')
  .split(',').map((s) => s.split('x').map(Number))
const PARENT = ['/parent', '/parent/approvals', '/parent/tasks', '/parent/progress', '/parent/invest', '/parent/invest/holdings', '/parent/invest/steady',
  '/parent/invest/milestones', '/parent/activity', '/parent/account', '/parent/account/notifications', '/parent/family']
const TEEN = ['/teen', '/teen/tasks', '/teen/learn', '/teen/money', '/teen/money/activity', '/teen/journey', '/teen/me', '/teen/me/notifications', '/teen/me/badges']

const { visit, session: parent } = await demoCopy('parent', { visit: process.env.VISIT })
const { session: teen } = await demoCopy('teen', { visit })
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })

async function sweep(side, session, paths) {
  for (const [w, h] of SIZES) {
    const ctx = await signedIn(browser, session, {
      viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < 900, isMobile: w < 900,
      reducedMotion: process.env.RM ? 'reduce' : 'no-preference',
    })
    await ctx.addInitScript(() => {
      try { localStorage.setItem('tour-paused', '1') } catch { /* */ }
      window.__cls = 0
      try {
        new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value })
          .observe({ type: 'layout-shift', buffered: true })
      } catch { /* */ }
    })
    if (process.env.SLOW) await ctx.route('**/rest/v1/**', async (r) => { await new Promise((res) => setTimeout(res, 600)); await r.continue().catch(() => {}) })
    const p = await ctx.newPage()
    const errs = []
    p.on('pageerror', (e) => errs.push(e.message))
    const bad = { overflow: [], cls: [], errors: [], heading: [], offline: [] }
    for (const path of paths) {
      errs.length = 0
      await p.goto(`${APP}${path}`)
      await p.locator('main h1, main h2, [role="dialog"] h2, h1').first().waitFor({ timeout: 20000 }).catch(() => bad.heading.push(path))
      await p.waitForTimeout(1500)
      // Close a reward pop-up or tour if one opened, like a person would.
      for (const name of ['Pause the tour (resume it from Help)', 'Nice!', 'Close']) {
        const b = p.getByRole('button', { name, exact: true }).first()
        if (await b.isVisible().catch(() => false)) await b.click().catch(() => {})
      }
      const m = await p.evaluate(() => ({
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        cls: window.__cls,
      }))
      if (m.over > 1) bad.overflow.push(`${path} +${m.over}px`)
      if (m.cls > 0.1) bad.cls.push(`${path} ${m.cls.toFixed(2)}`)
      if (errs.length) bad.errors.push(`${path}: ${errs[0]}`)
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${side}${path.replace(/\//g, '_')}-${w}x${h}.png` })
      if (process.env.OFFLINE) {
        await ctx.setOffline(true)
        const on = await p.locator('.rd-offline').first().waitFor({ timeout: 5000 }).then(() => true, () => false)
        await ctx.setOffline(false)
        const off = await p.locator('.rd-offline').first().waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false)
        if (!on || !off) bad.offline.push(`${path} ${on ? '' : 'no notice'}${off ? '' : ' notice stuck'}`)
      }
      await p.evaluate(() => { window.__cls = 0 })
    }
    const tag = `${side} ${w}×${h}${w > h ? ' landscape' : ''}`
    check(!bad.heading.length, `${tag}: every screen opens with a heading`, bad.heading.join(', '))
    check(!bad.overflow.length, `${tag}: no sideways scrolling`, bad.overflow.join(', '))
    check(!bad.cls.length, `${tag}: no layout jumps (shift under 0.1)`, bad.cls.join(', '))
    check(!bad.errors.length, `${tag}: no page errors`, bad.errors.join(' | '))
    if (process.env.OFFLINE) check(!bad.offline.length, `${tag}: offline notice shows and clears on every screen`, bad.offline.join(', '))
    await ctx.close()
  }
}

await sweep('parent', parent, PARENT)
await sweep('teen', teen, TEEN)
await browser.close()
const failed = results.filter((x) => !x).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
