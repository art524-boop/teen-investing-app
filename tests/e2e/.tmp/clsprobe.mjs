import { chromium } from 'playwright'
import { demoCopy, signedIn } from '../lib/session.mjs'
const APP = process.env.APP
const { session: teen } = await demoCopy('teen', { visit: process.env.VISIT })
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM })
for (let i = 0; i < 6; i++) {
  const ctx = await signedIn(b, teen, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true })
  await ctx.addInitScript(() => { try { for (const k of Object.keys(localStorage)) if (k.endsWith(':money')) localStorage.removeItem(k) } catch {} })
  await ctx.addInitScript(() => { window.__s = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__s.push({ v: +e.value.toFixed(3), t: Math.round(e.startTime), src: (e.sources || []).map((s) => { const n = s.node; const d = n && n.nodeType === 1 ? n : n?.parentElement; return `${d?.tagName}.${(d?.className?.baseVal ?? d?.className ?? '').toString().slice(0, 40)}#${d?.id ?? ''} ${Math.round(s.previousRect.y)}→${Math.round(s.currentRect.y)} h${Math.round(s.previousRect.height)}→${Math.round(s.currentRect.height)}` }) }) }).observe({ type: 'layout-shift', buffered: true }) })
  const page = await ctx.newPage()
  await page.goto(`${APP}/teen/money`)
  if (!(await page.locator('#money-sources').waitFor({ timeout: 30000 }).then(() => true, () => false))) { console.log('run', i, 'did not load'); await ctx.close(); continue }
  await page.locator('.plantcards .plantcard:not(.skel-card), .empty').first().waitFor({ timeout: 30000 })
  await page.waitForTimeout(2500)
  const s = await page.evaluate(() => window.__s)
  console.log(`run ${i}: total ${s.reduce((a, e) => a + e.v, 0).toFixed(3)}`)
  for (const e of s) if (e.v > 0.003) console.log('  ', e.v, '@', e.t, e.src.join(' | '))
  await ctx.close()
}
await b.close()
