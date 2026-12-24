// Counts Supabase calls in a fixed demo session (parent and teen, ~2.5 minutes each, 7 screens,
// 20 s on each) and the JS downloaded for the first screen. Used for Stage 8's before/after numbers.
// Run: npm run build && npm run preview, then DEMO_CODE=<the demo code> node tests/e2e/calls-per-session.mjs
import './lib/guard.mjs'
import { demoCopy } from './lib/session.mjs'
import { chromium, devices } from '@playwright/test'
import { readFileSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const APP = process.env.APP_URL ?? 'http://localhost:4173'
const CODE = process.env.DEMO_CODE
const STAY = Number(process.env.STAY_MS ?? 20000)
const DIST = process.env.DIST ?? new URL('../../dist', import.meta.url).pathname
if (!CODE) throw new Error('Set DEMO_CODE')
// Stage 11: a private copy (never the shared demo family).
const { visit: VISIT } = await demoCopy('parent', { code: CODE, visit: process.env.VISIT })
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const b = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })

async function session(as, device, screens) {
  const ctx = await b.newContext({ ...devices[device] })
  await ctx.addInitScript(() => { try { localStorage.setItem('intro-seen:parent', '1'); localStorage.setItem('intro-seen:teen', '1') } catch { /* private mode */ } })
  const page = await ctx.newPage()
  const calls = []
  const firstJs = new Set()
  let counting = true
  let jsDone = false
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (counting && u.hostname.endsWith('supabase.co') && /^\/(rest|functions)\//.test(u.pathname)) calls.push(`${r.method()} ${u.pathname.replace('/rest/v1/', '')}`)
  })

  await page.goto(`${APP}/demo?code=${CODE}&visit=${VISIT}&as=${as}`)
  await page.getByRole('heading', { name: as === 'parent' ? /^Hi Alex/ : "Jamie's garden" }).waitFor({ timeout: 30000 })
  // calls are counted from the first page load on
  const t0 = Date.now()
  for (const path of screens) {
    // in-app navigation, like tapping a tab (no page reload)
    await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')) }, path)
    await page.waitForTimeout(STAY)
  }
  // First screen, signed in: a fresh tab opening the app (no service-worker cache: a new context
  // with the same saved sign-in), counting every script fetched until the heading shows.
  const state = await ctx.storageState()
  await ctx.close()
  const cold = await b.newContext({ ...devices[device], storageState: state, serviceWorkers: 'block' })
  const cp = await cold.newPage()
  cp.on('response', (r) => {
    if (!jsDone && r.url().startsWith(APP) && r.url().endsWith('.js')) firstJs.add(new URL(r.url()).pathname)
  })
  jsDone = false
  await cp.goto(`${APP}/${as}`)
  await cp.getByRole('heading', { name: as === 'parent' ? /^Hi Alex/ : "Jamie's garden" }).waitFor({ timeout: 30000 })
  jsDone = true
  await cold.close()
  const by = {}
  for (const c of calls) by[c] = (by[c] ?? 0) + 1
  // First-screen JS: every script fetched before the first screen's heading showed, gzipped (from DIST).
  let raw = 0, gz = 0
  for (const p of firstJs) {
    const f = `${DIST}${p}`
    if (!existsSync(f)) continue
    const b = readFileSync(f)
    raw += b.length; gz += gzipSync(b, { level: 9 }).length
  }
  return { as, calls: calls.length, minutes: ((Date.now() - t0) / 60000).toFixed(1), firstJs: `${firstJs.size} files, ${(raw / 1024).toFixed(1)} KB raw, ${(gz / 1024).toFixed(1)} KB gzip`, top: Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 12) }
}

const parent = await session('parent', 'iPhone 13', ['/parent', '/parent/invest', '/parent/invest/etf/EX07', '/parent/activity', '/parent/tasks?s=approve', '/parent/family', '/parent'])
const teen = await session('teen', 'Pixel 7', ['/teen', '/teen/money', '/teen/tasks', '/teen/learn', '/teen/me', '/teen/money/fund/EX07', '/teen'])
for (const r of [parent, teen]) {
  console.log(`${r.as}: ${r.calls} Supabase calls in ${r.minutes} min (7 screens, in-app navigation); first-screen JS: ${r.firstJs}`)
  for (const [k, n] of r.top) console.log(`   ${n} × ${k}`)
}
console.log(`TOTAL ${parent.calls + teen.calls}`)
await b.close()
