// Stage 13 Part B: the garden's animals react to real progress, on a private demo copy.
//   1. First open on a phone: nothing already there is replayed.
//   2. A task approved (for real): a finch carries a seed to the jar — once.
//   3. A lesson passed (for real, 10/10): an owl lands nearby — once.
//   4. A level approved (for real): a kookaburra laughs, every plant grows a little, the level's
//      visitor flies in — once.
//   5. Money planted: an order fills (for real in market hours; otherwise the test plays the fill by
//      answering the app's next investing load with the order filled and a new plant): the plant
//      sprouts, bees or butterflies visit, "Alex planted $50.00 in …" — and the teen's reward card
//      says who planted what. A waiting order says "Ready to plant when the market opens …".
//   6. A reload plays nothing again (remembered per teen on this phone).
//   7. Me → My garden → Garden visitors: who has arrived and how, who's still to come.
//   8. Tap an animal: a money fact, different each time, no repeats until all 30 have been seen;
//      facts carry no advice words.
//   9. Reduced motion: still animals (reactions fade in place, nothing moves).
//  10. Garden sounds: nothing plays before the first tap; a reaction sound after it (sounds on).
//  11. The garden code stays within the stage 11 size budget (60 KB gzip, now counting the art).
// Screenshots of each reaction mid-animation, the visitors list and an animal fact go to SHOTS.
//
// Run: npm run build && npm run preview, then
//   DEMO_CODE=<the demo code> [VISIT=<private copy token>] [SHOTS=<folder>] node tests/e2e/stage13-garden.mjs
// Never uses the shared demo family: everything happens in a private copy (24 hours).
import './lib/guard.mjs'
import fs from 'node:fs'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { demoCopy, signedIn, rpcAs, sceneTime } from './lib/session.mjs'
import { driver } from './lib/events.mjs'

/** Read-only calls retry twice when the shared test database is busy (statement timeout). */
async function read(session, fn, args = {}) {
  for (let i = 0; ; i++) {
    try { return await rpcAs(session, fn, args) } catch (e) {
      if (i >= 2 || !/57014|statement timeout/.test(String(e.message))) throw e
      await new Promise((r) => setTimeout(r, 4000))
    }
  }
}

const APP = process.env.APP ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS ?? 'shots-stage13'
fs.mkdirSync(SHOTS, { recursive: true })
const code = process.env.DEMO_CODE
if (!code) throw new Error('Set DEMO_CODE')
const { session: parent, visit } = await demoCopy('parent', { code, visit: process.env.VISIT })
const { session: teen } = await demoCopy('teen', { code, visit })
const ev = driver(parent, teen)
const teenId = await ev.id()
const parentName = (await read(parent, 'family_snapshot')).family?.parent_name ?? null

let fails = 0
const check = (c, m, extra = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} | ${m}${extra && !c ? `\n       ${extra}` : ''}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium' })
const errors = []
const k = () => `e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

// Every effect the garden adds (and every plant or animal that sprouts, cheers or flies in) is
// written down as it happens, so a reaction can be counted after it has finished.
const RECORD = () => {
  window.__fx = []
  window.__audio = 0
  const A = window.AudioContext
  if (A) window.AudioContext = class extends A { constructor(...a) { super(...a); window.__audio++ } }
  const obs = new MutationObserver((ms) => {
    for (const m of ms) {
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue
        if (n.classList?.contains('gl-fxi')) window.__fx.push({ c: String(n.className), t: Date.now(), text: n.textContent })
        // A plant or animal that is new to the page arrives with its entrance class already on.
        for (const g of [n, ...n.querySelectorAll('.gi')]) if (g.classList?.contains('gi') && /\b(sprout|cheer|enter-fly|fadein)\b/.test(g.className)) window.__fx.push({ c: `gi ${g.dataset.k} ${g.className}`, t: Date.now() })
      }
      if (m.type === 'attributes' && m.target.classList?.contains('gi') && /\b(sprout|cheer|enter-fly|fadein)\b/.test(m.target.className)) window.__fx.push({ c: `gi ${m.target.dataset.k} ${m.target.className}`, t: Date.now() })
    }
  })
  obs.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
}

async function phone({ w = 390, h = 844, reduced = false, hold = null } = {}) {
  const ctx = await signedIn(b, teen, { viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, reducedMotion: reduced ? 'reduce' : 'no-preference' })
  await ctx.addInitScript(RECORD)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${w}×${h}: ${e.message}`))
  await sceneTime(page, 12)
  if (hold) await hold(page)
  await page.goto(`${APP}/teen`)
  // The shared test database is sometimes slow: one reload before giving up (with a picture).
  if (!(await page.locator('section.gl').waitFor({ timeout: 30000 }).then(() => true, () => false))) {
    await page.screenshot({ path: `${SHOTS}/_slow-garden.png` }).catch(() => {})
    await page.reload()
    await page.locator('section.gl').waitFor({ timeout: 45000 })
  }
  return { ctx, page }
}
const fx = (page) => page.evaluate(() => window.__fx ?? [])
const cards = []
async function closeCards(page) {
  for (let i = 0; i < 6; i++) {
    const c = page.locator('.reward[role=dialog]')
    if (!(await c.count())) return
    cards.push(`${((await c.first().getAttribute('aria-label').catch(() => '')) ?? '').trim()} — ${((await c.first().textContent().catch(() => '')) ?? '').replace(/\s+/g, ' ').trim()}`)
    await c.first().getByRole('button', { name: /Nice!|Yay!/ }).click({ timeout: 2000 }).catch(() => {})
    await page.waitForTimeout(400)
  }
}
/** Wait for an effect whose class matches `re` (closing reward cards on the way); screenshot it `after` ms in. */
async function waitFx(page, re, { ms = 30000, from = 0, shot = null, after = 1000 } = {}) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    await closeCards(page)
    const hit = (await fx(page)).slice(from).find((f) => re.test(f.c))
    if (hit) {
      if (shot) { await page.waitForTimeout(after); await page.screenshot({ path: `${SHOTS}/${shot}.png` }) }
      return hit
    }
    await page.waitForTimeout(150)
  }
  return null
}
const toastText = (page) => page.evaluate(() => `${document.querySelector('.gl-toast')?.textContent ?? ''} | ${document.querySelector('.gl [aria-live]')?.textContent ?? ''}`)
const count = async (page, re, from = 0) => (await fx(page)).slice(from).filter((f) => re.test(f.c)).length

// ------------------------------------------------------------------ 1. first open: nothing replays
const A = await phone()
{
  const { page } = A
  await page.waitForTimeout(5000)
  await closeCards(page)
  const seen = await page.evaluate((id) => { try { return JSON.parse(localStorage.getItem(`garden-reacted:${id}`) ?? 'null') } catch { return 'blocked' } }, teenId)
  check(Array.isArray(seen), `first open on this phone: what's already there is marked as seen (${Array.isArray(seen) ? seen.length : seen} events)`)
  check(await count(page, /gl-finch|gl-owl|gl-kooka/) === 0, 'first open: no reaction replays old progress')
  check(await page.locator('.gl-fx').evaluate((el) => getComputedStyle(el).pointerEvents) === 'none', 'the effects layer never takes taps (pointer-events: none)')
}

// ------------------------------------------------------------------ 2. task approved: a finch brings a seed
{
  const { page } = A
  const from = (await fx(page)).length
  const title = await ev.task(4)
  const hit = await waitFx(page, /gl-finch/, { from, shot: 'reaction-task-finch', after: 1300 })
  const said = await toastText(page)
  check(!!hit, `task approved ("${title}"): a finch flies in (${said.split(' | ')[0]})`)
  check(/finch/.test(said) && /approved/.test(said), 'the garden says what happened (toast and screen reader)', said)
  await page.waitForTimeout(6000); await closeCards(page)
  check(await count(page, /gl-finch/, from) === 1, `the finch came once (${await count(page, /gl-finch/, from)})`)
  // The seed lands in the jar (a seed effect follows the finch).
  check((await fx(page)).slice(from).some((f) => /gl-fxi\s*$/.test(f.c) || f.c === 'gl-fxi '), 'a seed drops into the jar')
}

// ------------------------------------------------------------------ 3. lesson passed: an owl lands
{
  const { page } = A
  const from = (await fx(page)).length
  const what = await ev.lesson()
  if (/no lesson left/.test(what)) console.log('       (every lesson in this copy is passed already: the owl check is skipped)')
  else {
    const hit = await waitFx(page, /gl-owl/, { from, shot: 'reaction-lesson-owl', after: 2200 })
    const said = await toastText(page)
    check(!!hit, `lesson passed (${what}): an owl lands nearby (${said.split(' | ')[0]})`)
    check(/owl/.test(said) && /Lesson passed/.test(said), 'the owl line says the lesson was passed', said)
    await page.waitForTimeout(7000); await closeCards(page)
    check(await count(page, /gl-owl/, from) === 1, `the owl came once (${await count(page, /gl-owl/, from)})`)
  }
}

// ------------------------------------------------------------------ 4. level approved: the kookaburra laughs
let levelNow = 0
{
  const { page } = A
  await ev.prepareLevel()
  await page.waitForTimeout(3000); await closeCards(page); await page.waitForTimeout(2500); await closeCards(page)
  const from = (await fx(page)).length
  const what = await ev.approveLevel().catch((e) => `error ${e.message}`)
  const hit = await waitFx(page, /gl-kooka/, { from, shot: 'reaction-level-kookaburra', after: 2400, ms: 40000 })
  const said = await toastText(page)
  check(!!hit, `level approved (${what}): a kookaburra lands and laughs`, said)
  levelNow = Number(/Level (\d+) approved/.exec(said)?.[1] ?? 0)
  check(/kookaburra is laughing/.test(said), `"${said.split(' | ')[0]}"`)
  // The "ha ha" never covers the seedling tray's tag (orders ready to plant), sampled as it laughs.
  let overlaps = 0, tagSeen = false
  for (let i = 0; i < 8; i++) {
    const o = await page.evaluate(() => {
      const t = document.querySelector('.gl-tag')?.getBoundingClientRect()
      if (!t || !t.width) return null
      return [...document.querySelectorAll('.gl-ha')].filter((h) => { const r = h.getBoundingClientRect(); return r.left < t.right && t.left < r.right && r.top < t.bottom && t.top < r.bottom && getComputedStyle(h).opacity > 0.05 }).length
    })
    if (o !== null) { tagSeen = true; overlaps += o }
    await page.waitForTimeout(175)
  }
  if (tagSeen) check(overlaps === 0, `the laugh keeps clear of the "ready to plant" tag (${overlaps} overlaps)`)
  const ha = (await fx(page)).slice(from).filter((f) => /gl-ha/.test(f.c)).length
  check(ha >= 3, `it laughs ("ha" × ${ha})`)
  await page.waitForTimeout(5000); await closeCards(page)
  const after = (await fx(page)).slice(from)
  const plants = await page.locator('button.gi[data-k^="pl-"]').count()
  check(!plants || after.some((f) => /\bcheer\b/.test(f.c)), `every plant grows a little (visual only): ${after.filter((f) => /\bcheer\b/.test(f.c)).length} of ${plants} plants cheered`)
  const vis = ['wren', 'lorikeet', 'wombat', 'koala', 'glider', 'platypus', 'frogmouth', 'wallaby'][levelNow - 1]
  if (vis) {
    check(after.some((f) => f.c.includes(`vi-${vis}`) && /enter-fly/.test(f.c)), `the Level ${levelNow} visitor (${vis}) flies in`)
    check(await page.locator(`button.gi[data-k="vi-${vis}"]`).count() === 1, `the ${vis} stays in the garden (a button you can tap)`)
  } else console.log(`       (Level ${levelNow}: every visitor has arrived already)`)
  check(await count(page, /gl-kooka/, from) === 1, `the kookaburra came once (${await count(page, /gl-kooka/, from)})`)
}

// ------------------------------------------------------------------ 5. money planted: bees visit, "Alex planted …"
/** An order is planted while the teen watches `page`. `full`: also the waiting order and the reward card. */
async function planted(page, { size = '390×844', full = true } = {}) {
  const inv = await read(parent, 'invest_snapshot')
  const gs = await read(teen, 'garden_state', { p_teen: teenId, p_at: null })
  const have = new Set((gs.state?.plants ?? gs.plants ?? []).map((p) => p.category))
  const etfs = (await read(teen, 'reference_data')).etfs
  // A kind of fund the garden doesn't have yet, so the new plant sprouts (else any fund grows one).
  const pick = etfs.find((e) => !have.has(e.category)) ?? etfs.find((e) => e.code === 'EX07')
  const open = inv.market?.open
  let orderId = ''
  let fillNow = false
  if (!open) {
    // Outside market hours the order waits for the open. The test plays the fill: the app's next
    // investing load answers with this order filled, and the next garden load with its new plant.
    await page.route(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/, async (route) => {
      const go = fillNow
      try {
        const r = await route.fetch(); const j = await r.json()
        if (go) for (const o of j.orders ?? []) if (o.id === orderId) { o.status = 'filled'; o.filled_at = new Date().toISOString(); for (const l of o.lines ?? []) { l.price = 1; l.units = l.amount } }
        await route.fulfill({ response: r, json: j })
      } catch { await route.continue().catch(() => {}) }
    })
    await page.route('**/rest/v1/rpc/garden_state', async (route) => {
      const go = fillNow
      try {
        const r = await route.fetch(); const j = await r.json()
        const list = j.plants ?? j.state?.plants
        if (go && list && !list.some((p) => p.category === pick.category)) list.push({ category: pick.category, title: pick.short_name, stage: 0, since: new Date().toISOString().slice(0, 10), deposits: 1, etfs: [pick.code] })
        await route.fulfill({ response: r, json: j })
      } catch { await route.continue().catch(() => {}) }
    })
  }
  const placed = (await fx(page)).length
  await rpcAs(parent, 'request_deposit', { p_teen: teenId, p_amount: 50, p_method: 'payto', p_idempotency_key: k() })
  const r = await rpcAs(parent, 'invest_now', { p_teen: teenId, p_lines: [{ etf_code: pick.code, amount: 50 }], p_idempotency_key: k() })
  orderId = r?.order_id ?? r?.id ?? r?.order?.id ?? ''
  if (!open) {
    // The waiting order: calm words, no celebration.
    await page.waitForTimeout(4000); await closeCards(page)
    if (full) {
    await page.locator('#sheet-toggle').click(); await page.waitForTimeout(600)
    const banner = (await page.locator('#waiting-banner').textContent().catch(() => '')) ?? ''
    check(/Ready to plant when the market opens \w{3} 10:00\s?am · in /.test(banner), `waiting order: "${banner.replace(/\s+/g, ' ').trim()}"`)
    await page.keyboard.press('Escape'); await page.waitForTimeout(500)
    const tag = (await page.locator('.gl-tag').textContent().catch(() => '')) ?? ''
    check(/ready to plant/.test(tag), `seedling tray tag: "${tag.replace(/\s+/g, ' ').trim()}"`)
    check(await count(page, /gl-visit|gl-cap/, placed) === 0, 'nothing is celebrated while the order waits')
    }
    fillNow = true
    // Something real changes so the app reads its investing data again (a little money added).
    await rpcAs(parent, 'request_deposit', { p_teen: teenId, p_amount: 1, p_method: 'payto', p_idempotency_key: k() })
  }
  const from = (await fx(page)).length
  let hit = await waitFx(page, /gl-visit/, { from, ms: open ? 40000 : 25000 })
  if (!hit && !open) {
    // The live update can be missed on a busy shared test database: one more small change.
    console.log(`       ${size}: no live update yet; adding $1 more to make the app read again`)
    await rpcAs(parent, 'request_deposit', { p_teen: teenId, p_amount: 1, p_method: 'payto', p_idempotency_key: k() })
    hit = await waitFx(page, /gl-visit/, { from, ms: 25000 })
  }
  const cap = page.locator('.gl-cap')
  const capOk = await cap.first().waitFor({ timeout: 8000 }).then(() => true, () => false)
  if (capOk) { await page.waitForTimeout(700); await page.screenshot({ path: `${SHOTS}/reaction-planted-bees${full ? '' : `-${size}`}.png` }) }
  const line = ((await cap.first().textContent().catch(() => '')) ?? '').trim()
  // The whole line shows: inside the screen (12 px clear of each side) and never cut off.
  const box = capOk ? await cap.first().evaluate((el) => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: innerWidth, h: innerHeight, cut: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 } }) : null
  check(!!box && box.l >= 8 && box.r <= box.w - 8 && box.t >= 0 && box.b <= box.h && !box.cut, `${size}: the planted line fits the screen, nothing cut off (${box ? `${box.l}–${box.r} of ${box.w} px${box.cut ? ', text cut' : ''}` : 'no line'})`)
  const why = hit ? '' : JSON.stringify(await page.evaluate((cat) => ({ plant: !!document.querySelector(`.gi[data-k="pl-${cat}"]`), reward: !!document.querySelector('.reward[role=dialog]'), toast: document.querySelector('.gl-toast')?.textContent ?? '', fx: (window.__fx ?? []).slice(-6).map((f) => f.c) }), pick.category))
  check(!!hit, `${size}: money planted (${open ? 'filled now: the market is open' : 'the fill played by the test'}): ${hit && /gl-flap/.test(hit.c) ? 'butterflies' : 'bees'} visit the new plant`, why)
  check(/^.+ planted \$50\.00 in .+$/.test(line) && (!parentName || line.startsWith(parentName)), `"${line}"`)
  check(line.includes(pick.short_name), `the line names the fund's friendly name (${pick.short_name})`)
  await page.waitForTimeout(600)
  const all = (await fx(page)).slice(from)
  check(all.some((f) => f.c.includes(`pl-${pick.category}`) && /\b(sprout|cheer)\b/.test(f.c)), `the plant ${have.has(pick.category) ? 'grows a little' : 'sprouts'} (${pick.category})`)
  if (full) check(cards.some((c) => /planted \$50\.00/.test(c)), `the teen's reward card says who planted what (${(cards.find((c) => /planted \$50\.00/.test(c)) ?? cards.slice(-2).join(' · ')).slice(0, 140)})`)
  await page.waitForTimeout(6000); await closeCards(page)
  check(await count(page, /gl-cap/, from) === 1, `planted once (${await count(page, /gl-cap/, from)} caption)`)
  if (!open && orderId) await rpcAs(parent, 'cancel_order', { p_order: orderId }).catch(() => {})
  await page.unroute(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/).catch(() => {})
  await page.unroute('**/rest/v1/rpc/garden_state').catch(() => {})
}
await planted(A.page)

// ------------------------------------------------------------------ 6. a reload plays nothing again
{
  const { page } = A
  await page.reload()
  await page.locator('section.gl').waitFor({ timeout: 30000 })
  for (let i = 0; i < 16; i++) { await page.waitForTimeout(500); await closeCards(page) }
  const again = (await fx(page)).filter((f) => /gl-finch|gl-owl|gl-kooka|gl-cap/.test(f.c))
  check(again.length === 0, `after a reload no reaction plays again (${again.map((f) => f.c).join(', ') || 'none'})`)
  // ...and a cancelled order (the one the test placed) is never celebrated.
  check(!(await fx(page)).some((f) => /planted/.test(f.text ?? '')), 'a cancelled order brings no celebration')
}

// ------------------------------------------------------------------ 6b. the planted line on a small phone and in landscape
for (const [w, h] of [[320, 568], [844, 390]]) {
  const q = await phone({ w, h })
  await q.page.waitForTimeout(4000); await closeCards(q.page)
  await planted(q.page, { size: `${w}×${h}`, full: false })
  await q.ctx.close()
}

// ------------------------------------------------------------------ 7. Me → Garden visitors
{
  const { page } = A
  await page.goto(`${APP}/teen/me`)
  const row = page.locator('#row-visitors')
  check(await row.waitFor({ timeout: 15000 }).then(() => true, () => false), 'Me → My garden: "Garden visitors" row')
  // While the level loads the row says "…" (never a wrong "0 of 8").
  await page.waitForFunction(() => /\d+ of 8 arrived/.test(document.querySelector('#row-visitors')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {})
  const rowText = ((await row.textContent()) ?? '').replace(/\s+/g, ' ').trim()
  const n = Number(/(\d+) of 8 arrived/.exec(rowText)?.[1] ?? -1)
  check(n === Math.min(8, levelNow) || (levelNow === 0 && n >= 0), `row: "${rowText}" (Level ${levelNow})`)
  // Stage 15: Me is one column of full rows, so it scrolls; nothing may be cut off sideways.
  const fit = await page.evaluate(() => ({ sw: document.scrollingElement.scrollWidth, iw: innerWidth }))
  check(fit.sw <= fit.iw, 'Me has no sideways scroll at 390×844')
  await row.click()
  check(await page.waitForURL(/\/teen\/me\/visitors/, { timeout: 5000 }).then(() => true, () => false), 'the row opens Garden visitors')
  await page.locator('.vis-list').first().waitFor({ timeout: 10000 }).catch(() => {})
  const here = await page.locator('[aria-labelledby="vis-here"] li').allInnerTexts()
  const next = await page.locator('[aria-labelledby="vis-next"] li').allInnerTexts()
  check(here.length === n && here.every((t) => /Arrived at Level \d+ — earned with \d+ credits/.test(t)), `arrived: ${here.length} (${(here[0] ?? '').split('\n').slice(0, 2).join(' · ')})`)
  check(next.length === 8 - n && next.every((t) => /Arrives at Level \d+/.test(t)), `still to come: ${next.length} as silhouettes ("${(next[0] ?? '').split('\n')[0]}")`)
  check(await page.locator('.vis-pic.dim').count() === next.length && await page.locator('.vis-pic.dim svg').first().evaluate((el) => getComputedStyle(el).filter.includes('brightness(0)')).catch(() => next.length === 0), 'upcoming visitors are silhouettes (no name until they arrive)')
  check(await page.getByText(/never bought/).count() > 0, 'says visitors are earned, never bought')
  await page.screenshot({ path: `${SHOTS}/visitors-list.png`, fullPage: true })
  const small = await page.evaluate(() => [...document.querySelectorAll('a, button')].filter((e) => e.getBoundingClientRect().height && e.getBoundingClientRect().height < 44).map((e) => e.textContent?.trim()))
  check(small.length === 0, 'every button on the page is at least 44 px tall', small.join(' | '))
}

// ------------------------------------------------------------------ 8. tap an animal: a money fact, no repeats
{
  const { page } = A
  await page.goto(`${APP}/teen`)
  await page.locator('section.gl').waitFor({ timeout: 30000 })
  await page.waitForTimeout(2500); await closeCards(page)
  const animal = page.locator('button.gi[data-k^="vi-"], button.gi[data-k^="cr-"], button.gi[data-k^="bf-"]').first()
  check(await animal.count() > 0, `an animal to tap (${await animal.getAttribute('aria-label').catch(() => 'none')})`)
  const src = fs.readFileSync(new URL('../../src/garden/visitors.ts', import.meta.url), 'utf8')
  const list = [...src.slice(src.indexOf('MONEY_FACTS')).matchAll(/^\s+'((?:[^'\\]|\\.)+)',$/gm)].map((m) => m[1].replace(/\\'/g, "'"))
  check(list.length === 30, `30 money facts (${list.length})`)
  const advice = list.filter((f) => /\b(should|must|buy|sell|best|recommend|you need)\b/i.test(f))
  check(advice.length === 0, 'facts carry no advice or product words', advice.join(' | '))
  const got = []
  for (let i = 0; i < 31; i++) {
    await animal.evaluate((el) => el.click())
    const bubble = page.locator('dialog[open] .bubble')
    await bubble.waitFor({ timeout: 3000 }).catch(() => {})
    got.push(((await bubble.evaluate((el) => { const c = el.cloneNode(true); c.querySelectorAll('.sr-only').forEach((x) => x.remove()); return c.textContent }).catch(() => '')) ?? '').trim())
    if (i === 0) { await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/animal-fact.png` }) }
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'detached', timeout: 2000 }).catch(() => {})
  }
  const first30 = got.slice(0, 30)
  check(first30.every((f) => list.includes(f)), 'every tap shows one of the money facts', first30.filter((f) => !list.includes(f)).slice(0, 2).join(' | '))
  check(new Set(first30).size === 30, `30 taps, 30 different facts (no repeats until all are seen: ${new Set(first30).size} different)`)
  check(list.includes(got[30]) && got[30] !== got[29], 'then a new round starts (and never with the fact just shown)')
  const sr = await page.evaluate(async () => { const b = document.querySelector('button.gi[data-k^="vi-"], button.gi[data-k^="cr-"]'); b?.click(); await new Promise((r) => setTimeout(r, 300)); const t = document.querySelector('dialog[open] .bubble')?.textContent ?? ''; return t })
  check(/says: /.test(sr), `screen readers hear who says it ("${sr.slice(0, 50)}…")`)
  await page.keyboard.press('Escape')
  // Reload: the round carries on (no fact from earlier in this round comes back).
  await page.reload(); await page.locator('section.gl').waitFor({ timeout: 30000 }); await page.waitForTimeout(1500); await closeCards(page)
  await page.locator('button.gi[data-k^="vi-"], button.gi[data-k^="cr-"], button.gi[data-k^="bf-"]').first().evaluate((el) => el.click())
  const afterReload = ((await page.locator('dialog[open] .bubble').evaluate((el) => { const c = el.cloneNode(true); c.querySelectorAll('.sr-only').forEach((x) => x.remove()); return c.textContent }).catch(() => '')) ?? '').trim()
  check(afterReload !== got[30] && list.includes(afterReload), 'after a reload the facts carry on where they left off')
  await page.keyboard.press('Escape')
  await A.ctx.close()
}

// ------------------------------------------------------------------ 9. reduced motion: still animals
{
  const { ctx, page } = await phone({ reduced: true })
  await page.waitForTimeout(4000); await closeCards(page)
  check(await page.locator('section.gl.rm').count() === 1, 'reduced motion: the garden is still')
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)
  check(moving === 0, `reduced motion: no animal moves (${moving} running animations)`)
  // Still means still, not gone: every plant stays drawn and visible.
  const plants = await page.evaluate(() => [...document.querySelectorAll('section.gl .sway')].map((el) => { const r = el.getBoundingClientRect(); return getComputedStyle(el).display !== 'none' && r.width > 0 && r.height > 0 }))
  check(plants.length > 0 && plants.every(Boolean), `reduced motion: the plants are still there (${plants.filter(Boolean).length} of ${plants.length} visible)`)
  // Watch every animation that starts during the reaction: only fades, never movement.
  await page.evaluate(() => {
    window.__moves = []
    const t = setInterval(() => {
      // Garden only (the reward card is checked by the stage 10 tests).
      for (const a of document.querySelector('section.gl')?.getAnimations({ subtree: true }) ?? []) for (const kf of a.effect?.getKeyframes?.() ?? []) if (kf.transform && kf.transform !== 'none') window.__moves.push(String(a.effect?.target?.className ?? ''))
    }, 50)
    window.__stopMoves = () => clearInterval(t)
  })
  const from = (await fx(page)).length
  await ev.task(2)
  let said = ''
  for (const end = Date.now() + 25000; Date.now() < end && !/finch/.test(said);) { await closeCards(page); said = await toastText(page); await page.waitForTimeout(200) }
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${SHOTS}/reaction-task-reduced-motion.png` })
  const moves = await page.evaluate(() => { window.__stopMoves(); return [...new Set(window.__moves)] })
  check(/finch/.test(said), `reduced motion: the reaction is still told ("${said.split(' | ')[0]}")`)
  check((await fx(page)).slice(from).some((f) => /gl-fxi/.test(f.c)) && moves.length === 0, `reduced motion: the finch appears still (fades only; ${moves.length ? `moving: ${moves.join(', ')}` : 'nothing moved'})`)
  await ctx.close()
}

// ------------------------------------------------------------------ 10. sounds: only when on, never before a tap
{
  const was = (await read(teen, 'garden_home', { p_teen: teenId })).layout?.sounds ?? false
  await rpcAs(teen, 'save_garden', { p_name: null, p_fence: null, p_layout: null, p_sounds: true })
  const { ctx, page } = await phone()
  await page.waitForTimeout(4000)
  await ev.task(1)
  await page.waitForTimeout(9000)
  // Reward cards are left open on purpose (closing one is a tap): the garden waits behind them,
  // so close them with the keyboard-free route: no gesture has happened yet.
  const before = await page.evaluate(() => window.__audio)
  check(before === 0, `sounds on, but nothing plays before the first tap (${before} audio started)`)
  await closeCards(page) // a tap
  const from = (await fx(page)).length
  await ev.task(1)
  await waitFx(page, /gl-finch/, { from, ms: 25000 })
  await page.waitForTimeout(1500)
  const afterTap = await page.evaluate(() => window.__audio)
  check(afterTap >= 1, `after a tap, the finch chirps (sounds on: ${afterTap} audio context)`)
  await ctx.close()
  await rpcAs(teen, 'save_garden', { p_name: null, p_fence: null, p_layout: null, p_sounds: was })
  // Sounds off: never.
  const q = await phone()
  await q.page.mouse.click(200, 300); await q.page.keyboard.press('Escape')
  const f2 = (await fx(q.page)).length
  await ev.task(1)
  await waitFx(q.page, /gl-finch/, { from: f2, ms: 25000 })
  await q.page.waitForTimeout(1500)
  if (!was) check(await q.page.evaluate(() => window.__audio) === 0, 'sounds off: the finch is silent')
  await q.ctx.close()
}

// ------------------------------------------------------------------ 11. garden code size
{
  const dist = new URL('../../dist/assets/', import.meta.url).pathname
  const files = fs.readdirSync(dist).filter((f) => /^(Garden|useGardenModel|arrange|postcard|LiveGarden|art|visitors)-.*\.(js|css)$/.test(f))
  const total = files.reduce((a, f) => a + gzipSync(fs.readFileSync(dist + f)).length, 0)
  check(total <= 60 * 1024, `garden code with the new animals ${(total / 1024).toFixed(1)} KB gzip (limit 60 KB, art included)`)
}

check(errors.length === 0, 'no page errors', errors.slice(0, 5).join(' | '))
console.log(`       reward cards seen: ${cards.length}`)
await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
