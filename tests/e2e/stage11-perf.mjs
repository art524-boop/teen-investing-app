// Stage 11, section 4: smoothness and battery on the teen garden home.
// Frames per second with the CPU slowed 4× (Chrome DevTools throttling) at 390×844 for:
//   idle (day), rain, fireflies (night) and planting (a level approved: seeds fly and plant).
// Stage 13 adds the animals' reactions: a task approved (a finch brings a seed), a lesson passed
// (an owl lands), a level approved (the kookaburra laughs, every plant grows a little, the level's
// visitor flies in: measured with planting) and money planted (bees or butterflies visit the new
// plant; outside market hours the test plays the fill, as in stage13-garden.mjs).
// Also: every running animation moves only transform and opacity; the garden pauses when the
// app is hidden; reduced motion shows a still scene; the garden code stays under 60 KB gzip.
// iPhone Safari can't be driven from here; measure it on a phone with the same steps.
//
// Run: npm run build && npm run preview, then
//   DEMO_CODE=<the demo code> [VISIT=<private copy token>] node tests/e2e/stage11-perf.mjs
// Uses a private demo copy, never the shared demo family.
import './lib/guard.mjs'
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { demoCopy, signedIn, sceneTime, rpcAs } from './lib/session.mjs'
import { driver } from './lib/events.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
const SECS = Number(process.env.SECS ?? 8)
const CPU = Number(process.env.CPU ?? 4)
const code = process.env.DEMO_CODE
if (!code) throw new Error('Set DEMO_CODE')
const { session: parent, visit } = await demoCopy('parent', { code, visit: process.env.VISIT })
const { session: teen } = await demoCopy('teen', { code, visit })
const ev = driver(parent, teen)

let fails = 0
const check = (c, m, extra = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} | ${m}${extra && !c ? `\n       ${extra}` : ''}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium' })

async function phone({ mode = 'day', reduced = false } = {}) {
  const ctx = await signedIn(b, teen, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  if (mode === 'night') { await sceneTime(page, 21) }
  if (mode === 'day') { await sceneTime(page, 12) }
  if (mode === 'rain') {
    await sceneTime(page, 12)
    for (const fn of ['month_weather', 'garden_home']) {
      await page.route(`**/rest/v1/rpc/${fn}`, async (route) => {
        try {
          const r = await route.fetch(); const j = await r.json()
          if (fn === 'month_weather') { j.scene = 'rain'; j.weather = 'rain' } else j.scene = 'rain'
          await route.fulfill({ response: r, json: j })
        } catch { await route.continue().catch(() => {}) } // the page closed while it was on its way
      })
    }
  }
  await page.goto(`${APP}/teen`)
  await page.locator('section.gl').waitFor({ timeout: 30000 })
  await page.waitForTimeout(2500)
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU })
  return { page, ctx, cdp }
}

/** Money planted: invest $50 now; in market hours it fills at once. Outside them the order waits,
 *  so the app's next investing load answers with it filled (and the garden's with its plant). */
async function plant(page, k) {
  const inv = await rpcAs(parent, 'invest_snapshot')
  const etfs = (await rpcAs(teen, 'reference_data')).etfs
  const teenId = await ev.id()
  const gs = await rpcAs(teen, 'garden_state', { p_teen: teenId, p_at: null })
  const have = new Set((gs.state?.plants ?? gs.plants ?? []).map((p) => p.category))
  const pick = etfs.find((e) => !have.has(e.category)) ?? etfs[0]
  let id = ''
  if (!inv.market?.open) {
    await page.route(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/, async (route) => {
      try {
        const r = await route.fetch(); const j = await r.json()
        for (const o of j.orders ?? []) if (id && o.id === id) { o.status = 'filled'; o.filled_at = new Date().toISOString(); for (const l of o.lines ?? []) { l.price = 1; l.units = l.amount } }
        await route.fulfill({ response: r, json: j })
      } catch { await route.continue().catch(() => {}) }
    })
    await page.route('**/rest/v1/rpc/garden_state', async (route) => {
      try {
        const r = await route.fetch(); const j = await r.json()
        const list = j.plants ?? j.state?.plants
        if (id && list && !list.some((p) => p.category === pick.category)) list.push({ category: pick.category, title: pick.short_name, stage: 0, since: new Date().toISOString().slice(0, 10), deposits: 1, etfs: [pick.code] })
        await route.fulfill({ response: r, json: j })
      } catch { await route.continue().catch(() => {}) }
    })
  }
  await rpcAs(parent, 'request_deposit', { p_teen: teenId, p_amount: 50, p_method: 'payto', p_idempotency_key: k() })
  const r = await rpcAs(parent, 'invest_now', { p_teen: teenId, p_lines: [{ etf_code: pick.code, amount: 50 }], p_idempotency_key: k() })
  if (!inv.market?.open) {
    await page.waitForTimeout(2500)
    id = r?.order_id ?? ''
    await rpcAs(parent, 'request_deposit', { p_teen: teenId, p_amount: 1, p_method: 'payto', p_idempotency_key: k() })
    // The test's order never really fills: cancel it once the garden has played it.
    setTimeout(() => { void rpcAs(parent, 'cancel_order', { p_order: id }).catch(() => {}) }, 20000)
  }
  return pick.short_name
}

/** Frames per second over `secs` (requestAnimationFrame), plus the share of frames slower than 25 ms. */
async function fps(page, secs = SECS) {
  return page.evaluate((secs) => new Promise((res) => {
    const t = []
    const tick = (now) => { t.push(now); if (now - t[0] < secs * 1000) requestAnimationFrame(tick); else {
      const d = t.slice(1).map((x, i) => x - t[i])
      res({ fps: Math.round(((t.length - 1) / ((t[t.length - 1] - t[0]) / 1000)) * 10) / 10, slow: Math.round((d.filter((x) => x > 25).length / d.length) * 1000) / 10, worst: Math.round(Math.max(...d)) })
    } }
    requestAnimationFrame(tick)
  }), secs)
}

const results = []
for (const mode of ['day', 'rain', 'night']) {
  const { page, ctx } = await phone({ mode })
  const r = await fps(page)
  const what = mode === 'day' ? 'idle (day)' : mode === 'rain' ? 'rain' : 'fireflies (night)'
  results.push({ what, ...r })
  check(r.fps >= 55, `${what}: ${r.fps} fps at ${CPU}× slower CPU (${r.slow}% of frames over 25 ms, worst ${r.worst} ms)`)
  if (mode === 'rain') {
    // Everything that animates moves only transform and opacity (no layout, no paint-heavy filters).
    const props = await page.evaluate(() => {
      const seen = new Set()
      for (const a of document.getAnimations()) for (const k of a.effect?.getKeyframes?.() ?? []) for (const p of Object.keys(k)) if (!['offset', 'easing', 'composite', 'computedOffset'].includes(p)) seen.add(p)
      return [...seen]
    })
    check(props.every((p) => p === 'transform' || p === 'opacity'), `animations move only transform and opacity (${props.join(', ')})`)
    check(await page.locator('canvas.gl-amb').count() === 1, 'rain, stars and fireflies draw on one canvas')
    // Hidden app: the garden pauses.
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')) })
    // A one-off transition that started just before may still be finishing; nothing may keep running.
    await page.waitForTimeout(2000)
    const paused = await page.evaluate(() => ({ cls: document.querySelector('section.gl')?.classList.contains('paused'), running: document.getAnimations().filter((a) => a.playState === 'running').map((a) => `${a.animationName ?? a.transitionProperty ?? a.id} on ${a.effect?.target?.className?.baseVal ?? a.effect?.target?.className ?? a.effect?.target?.tagName}`) }))
    check(paused.cls && paused.running.length === 0, `hidden app: garden paused (${paused.running.length} animations still running${paused.running.length ? ': ' + paused.running.join(', ') : ''})`)
  }
  if (mode === 'day') {
    // Stage 13: the animals' reactions, each measured from the moment it is set off.
    const closeCards = async () => { for (let i = 0; i < 4 && await page.locator('.reward[role=dialog]').count(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(500) } }
    const k = () => `e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    for (const [what, go, re] of [
      ['task approved: a finch brings a seed', () => ev.task(2), /gl-finch/],
      ['lesson passed: an owl lands', () => ev.lesson(), /gl-owl/],
      ['money planted: bees visit the new plant', () => plant(page, k), /gl-visit/],
    ]) {
      await closeCards(); await page.waitForTimeout(800)
      const said = await go().catch((e) => `error ${String(e.message).slice(0, 80)}`)
      if (said === 'no lesson left') { console.log(`       ${what}: skipped (every lesson is passed in this copy)`); continue }
      // Wait for the animal (the app reads the change first; reward cards come first and the garden
      // waits behind them, so they are closed as they open), then measure while it moves.
      const has = () => page.evaluate((src) => [...document.querySelectorAll('.gl-fxi')].some((n) => new RegExp(src).test(String(n.className))), re.source)
      let seen = false
      for (const end = Date.now() + 40000; !seen && Date.now() < end;) { await closeCards(); seen = await has(); if (!seen) await page.waitForTimeout(150) }
      const r = await fps(page, 4)
      results.push({ what, ...r })
      check(seen && r.fps >= 55, `${what}${typeof said === 'string' && said.startsWith('error') ? ` (${said})` : ''}: ${seen ? `${r.fps} fps at ${CPU}× slower CPU (${r.slow}% of frames over 25 ms, worst ${r.worst} ms)` : 'the animal never came'}`)
      await page.waitForTimeout(3000)
    }
  }
  if (mode === 'night') {
    // Planting: a level approved while watching (seeds fly from the jar, plants grow).
    // The credits and cash are put in first (the jar fills); then only the approval is measured.
    await ev.prepareLevel()
    await page.waitForTimeout(4000)
    // Close the reward cards ("+N credits", "Level reached"); garden moments wait while one is open.
    for (let i = 0; i < 4 && await page.locator('.reward[role=dialog]').count(); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(700) }
    await page.waitForTimeout(1500)
    const p = fps(page, 8)
    await page.waitForTimeout(300)
    const what2 = await ev.approveLevel().catch((e) => `error ${e.message}`)
    const r2 = await p
    results.push({ what: 'planting', ...r2 })
    check(r2.fps >= 55, `planting (${what2}): ${r2.fps} fps at ${CPU}× slower CPU (${r2.slow}% of frames over 25 ms, worst ${r2.worst} ms)`)
  }
  await ctx.close()
}

// Reduced motion: a still scene.
{
  const { page, ctx } = await phone({ mode: 'night', reduced: true })
  await page.waitForTimeout(1000)
  const st = await page.evaluate(() => ({ running: document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName ?? a.id).slice(0, 5), rm: document.querySelector('section.gl')?.classList.contains('rm') }))
  check(st.rm && st.running.length === 0, `reduced motion: still scene, nothing animating (${st.running.join(', ') || 'none'})`)
  const r = await fps(page, 3)
  console.log(`       reduced motion frames: ${r.fps} fps (the page is idle; the canvas draws one still frame)`)
  await ctx.close()
}

// Garden code size (gzip).
const dist = new URL('../../dist/assets/', import.meta.url).pathname
const files = fs.readdirSync(dist).filter((f) => /^(Garden|useGardenModel|arrange|postcard|LiveGarden|art|visitors)-.*\.(js|css)$/.test(f))
const sizes = files.map((f) => [f, gzipSync(fs.readFileSync(dist + f)).length])
const js = sizes.filter(([f]) => f.endsWith('.js')).reduce((a, [, n]) => a + n, 0)
const css = sizes.filter(([f]) => f.endsWith('.css')).reduce((a, [, n]) => a + n, 0)
console.log(`       garden files: ${sizes.map(([f, n]) => `${f.replace(/-[\w-]+\./, '.')} ${(n / 1024).toFixed(1)} KB`).join(', ')}`)
check(js + css <= 60 * 1024, `garden code ${((js + css) / 1024).toFixed(1)} KB gzip (JS ${(js / 1024).toFixed(1)} + CSS ${(css / 1024).toFixed(1)}), limit 60 KB, now counting the art and the visitors; Arrange and Postcard load only when opened`)

fs.writeFileSync(process.env.PERF_OUT ?? '/dev/null', JSON.stringify(results, null, 2))
await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
