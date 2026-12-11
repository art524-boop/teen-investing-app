// Counts Supabase calls in a fixed demo session (parent and teen, ~2.5 minutes each, 7 screens,
// 20 s on each) and the JS downloaded for the first screen. Used for Stage 8's before/after numbers.
// Run: npm run build && npm run preview, then DEMO_CODE=<the demo code> node tests/e2e/calls-per-session.mjs
import { chromium, devices } from '@playwright/test'
const APP = process.env.APP_URL ?? 'http://localhost:4173'
const CODE = process.env.DEMO_CODE
const STAY = Number(process.env.STAY_MS ?? 20000)
if (!CODE) throw new Error('Set DEMO_CODE')
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const b = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })

async function session(as, device, screens) {
  const ctx = await b.newContext({ ...devices[device] })
  const page = await ctx.newPage()
  const calls = []
  let firstJs = 0
  let counting = true
  let jsDone = false
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (counting && u.hostname.endsWith('supabase.co') && /^\/(rest|functions)\//.test(u.pathname)) calls.push(`${r.method()} ${u.pathname.replace('/rest/v1/', '')}`)
  })
  page.on('response', async (r) => {
    if (!jsDone && r.url().startsWith(APP) && r.url().endsWith('.js')) {
      const len = Number(r.headers()['content-length'] ?? 0) || (await r.body().catch(() => Buffer.alloc(0))).length
      firstJs += len
    }
  })
  await page.goto(`${APP}/demo?code=${CODE}&as=${as}`)
  await page.getByRole('heading', { name: as === 'parent' ? /^Hi Alex/ : 'Hi Jamie' }).waitFor({ timeout: 30000 })
  jsDone = true // JS for the first screen ends here; calls are counted from the first page load on
  const t0 = Date.now()
  for (const path of screens) {
    // in-app navigation, like tapping a tab (no page reload)
    await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')) }, path)
    await page.waitForTimeout(STAY)
  }
  await ctx.close()
  const by = {}
  for (const c of calls) by[c] = (by[c] ?? 0) + 1
  return { as, calls: calls.length, minutes: ((Date.now() - t0) / 60000).toFixed(1), firstJsKb: (firstJs / 1024).toFixed(0), top: Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 12) }
}

const parent = await session('parent', 'iPhone 13', ['/parent', '/parent/invest', '/parent/invest/etf/EX07', '/parent/activity', '/parent/approvals', '/parent/family', '/parent'])
const teen = await session('teen', 'Pixel 7', ['/teen', '/teen/investments', '/teen/tasks', '/teen/learn', '/teen/journey', '/teen/investments/EX07', '/teen'])
for (const r of [parent, teen]) {
  console.log(`${r.as}: ${r.calls} Supabase calls in ${r.minutes} min (7 screens, in-app navigation)`)
  for (const [k, n] of r.top) console.log(`   ${n} × ${k}`)
}
console.log(`TOTAL ${parent.calls + teen.calls}`)
await b.close()
