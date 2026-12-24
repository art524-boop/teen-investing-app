// Stage 11, section 5: nothing in the garden ever becomes unclickable.
// Four teen phones (320×568, 390×844, 430×932 and 844×390 landscape) watch the same private demo
// copy for 5 minutes while every kind of garden event happens for real (credits into the jar,
// a level approved and planted, a lesson passed, notes, an order waiting in the tray and then
// leaving it) and the garden's own life runs (galahs, bees, butterflies, rain, fireflies at night).
// Stage 13: the animals' reactions too (finch, owl, kookaburra, level visitors) and the visitors' idles.
// Then, at each size, for every tappable thing on screen (garden items and every floating
// control), document.elementFromPoint at its centre must be that thing, and a real tap there
// must open it. Half the phones run at night (fireflies, possum) and half in rain.
//
// Run: npm run build && npm run preview, then
//   DEMO_CODE=<the demo code> [VISIT=<private copy token>] [MINUTES=5] node tests/e2e/stage11-taps.mjs
// Never uses the shared demo family: everything happens in a private copy (24 hours).
import './lib/guard.mjs'
import { chromium } from 'playwright'
import { demoCopy, signedIn, sceneTime } from './lib/session.mjs'
import { driver } from './lib/events.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
const MINUTES = Number(process.env.MINUTES ?? 5)
const code = process.env.DEMO_CODE
if (!code) throw new Error('Set DEMO_CODE')
const { session: parent, visit } = await demoCopy('parent', { code, visit: process.env.VISIT })
const { session: teen } = await demoCopy('teen', { code, visit })
const ev = driver(parent, teen)

let fails = 0
const check = (c, m, extra = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} | ${m}${extra && !c ? `\n       ${extra}` : ''}`) }

const SIZES = [
  { w: 320, h: 568, mode: 'night' }, { w: 390, h: 844, mode: 'rain' },
  { w: 430, h: 932, mode: 'night' }, { w: 844, h: 390, mode: 'rain' },
]
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium' })
const phones = []
for (const z of SIZES) {
  const ctx = await signedIn(b, teen, { viewport: { width: z.w, height: z.h }, deviceScaleFactor: 1, hasTouch: true, isMobile: z.w < 700 || z.h < 500 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  if (z.mode === 'night') {
    // 9 pm in Sydney: stars, fireflies and the possum.
    await sceneTime(page, 21)
  } else {
    // Rain this month at midday (the scene comes from the database; the test asks for rain).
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
  phones.push({ ...z, page, errors })
}
check(true, `4 teen phones open on one private copy (${SIZES.map((z) => `${z.w}×${z.h} ${z.mode}`).join(', ')})`)
check(await phones[0].page.locator('.gl-amb').count() === 1, 'rain, stars and fireflies share one canvas')

// ---------------- 5 minutes of events
// Stage 13: approved tasks bring the finch, lessons the owl, the level the kookaburra and a visitor.
const plan = ['credits', 'note', 'task', 'order', 'credits', 'lesson', 'cancelWaiting', 'note', 'levelUp', 'task', 'credits', 'order', 'note', 'cancelWaiting', 'credits', 'lesson', 'note']
const t0 = Date.now(), end = t0 + MINUTES * 60_000
const gap = (MINUTES * 60_000) / (plan.length + 1)
const done = []
for (const k of plan) {
  if (Date.now() > end) break
  try { done.push(`${k}: ${await ev[k]()}`) } catch (e) { done.push(`${k}: error ${e.message.slice(0, 120)}`) }
  // While events land, tap things at random on every phone (like a teen poking around).
  const stop = Math.min(end, Date.now() + gap)
  while (Date.now() < stop) {
    for (const p of phones) {
      await p.page.evaluate(() => {
        const items = [...document.querySelectorAll('button.gi')]
        const it = items[Math.floor(Math.random() * items.length)]
        if (it) it.click()
      }).catch(() => {})
      await p.page.keyboard.press('Escape').catch(() => {})
    }
    await phones[0].page.waitForTimeout(2500)
  }
}
while (Date.now() < end) await phones[0].page.waitForTimeout(1000)
console.log(`       events (${Math.round((Date.now() - t0) / 1000)} s): ${done.join(' · ')}`)
check(done.filter((d) => /error/.test(d)).length === 0, 'every event ran', done.filter((d) => /error/.test(d)).join(' | '))

// Close whatever the events left open: reward cards ("Nice!"/"Yay!") first, then sheets.
// Garden moments wait while a card is open, so keep going until nothing opens for 1.5 s.
async function settle(page, ms = 20000) {
  const closed = []
  let quiet = 0
  for (const end = Date.now() + ms; Date.now() < end && quiet < 3;) {
    const card = page.locator('.reward[role=dialog]')
    const sheet = page.locator('dialog[open]')
    if (await card.count()) {
      closed.push(`card "${((await card.first().getAttribute('aria-label').catch(() => '')) ?? '').trim()}"`)
      await card.first().getByRole('button', { name: /Nice!|Yay!/ }).click({ timeout: 2000 }).catch(() => {}); quiet = 0
    } else if (await sheet.count()) {
      closed.push(`sheet "${((await sheet.first().getAttribute('aria-labelledby').catch(() => '')) ?? '')}"`)
      await page.keyboard.press('Escape').catch(() => {}); quiet = 0
    } else quiet++
    await page.waitForTimeout(500)
  }
  return closed
}

// ---------------- then: every tappable thing answers at its centre
async function targets(page) {
  return page.evaluate(() => {
    const vw = innerWidth, vh = innerHeight
    const vis = (r) => r.width > 0 && r.height > 0 && r.x + r.width / 2 > 0 && r.x + r.width / 2 < vw && r.y + r.height / 2 > 0 && r.y + r.height / 2 < vh
    const out = []
    const name = (el) => el.getAttribute('aria-label') || el.textContent.trim().slice(0, 40) || el.id || el.className
    // Garden items: the tap pad's centre.
    for (const el of document.querySelectorAll('button.gi')) {
      const pad = el.querySelector('.gi-hit') ?? el
      const r = pad.getBoundingClientRect()
      if (vis(r)) out.push({ kind: 'item', name: name(el), x: r.x + r.width / 2, y: r.y + r.height / 2, sel: `button.gi[data-k="${el.dataset.k}"]` })
    }
    // Floating controls: everything else you can press on the home (not inside a closed sheet).
    const home = document.querySelector('.th') ?? document.body
    for (const el of document.querySelectorAll('[data-tap-test]')) delete el.dataset.tapTest
    let n = 0
    for (const el of home.querySelectorAll('button, a[href]')) {
      if (el.matches('button.gi') || el.closest('[inert], [aria-hidden="true"], .th-sheet:not(.open) .th-sheet-body')) continue
      const r = el.getBoundingClientRect()
      if (!vis(r) || getComputedStyle(el).visibility === 'hidden') continue
      el.dataset.tapTest = String(++n)
      out.push({ kind: 'control', name: name(el), x: r.x + r.width / 2, y: r.y + r.height / 2, sel: `[data-tap-test="${n}"]` })
    }
    return out
  })
}

for (const p of phones) {
  const { page } = p
  const label = `${p.w}×${p.h}`
  const left = await settle(page)
  if (left.length) console.log(`       ${label}: closed before checking: ${left.join(', ')}`)
  // Check both ends of the garden (it pans sideways when it is wider than the screen).
  const blocked = [], dead = []
  let checked = 0
  for (const end of ['start', 'end']) {
    await page.evaluate((e) => { const sc = document.querySelector('.gl-scroll'); if (sc) sc.scrollLeft = e === 'start' ? 0 : sc.scrollWidth }, end)
    await page.waitForTimeout(400)
    const list = await targets(page)
    for (const t of list) {
      // Measured again right now (closing a sheet hands focus back, which can scroll the garden).
      const r = await page.evaluate(({ sel, kind }) => {
        const el = document.querySelector(sel)
        // Gone, or hidden by design (a garden sign hides once its spot pans off screen; a tap can pan the garden).
        if (!el || getComputedStyle(el).visibility === 'hidden') return { gone: true }
        const box = (kind === 'item' ? el.querySelector('.gi-hit') ?? el : el).getBoundingClientRect()
        const x = box.x + box.width / 2, y = box.y + box.height / 2
        if (x < 0 || x > innerWidth || y < 0 || y > innerHeight) return { gone: true }
        const hit = document.elementFromPoint(x, y)
        // On a miss, say why: each element's stacking up to the garden layer (z-index, transform, opacity).
        const why = (e) => { const r = []; for (; e && !e.classList?.contains('gl-items') && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); r.push(`${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).trim().split(/\s+/).slice(0, 3).join('.')}[z=${cs.zIndex}${cs.transform !== 'none' ? ' tf' : ''}${cs.opacity !== '1' ? ' op' : ''}${cs.pointerEvents === 'none' ? ' pe-none' : ''}]`) } return r.join('<') }
        return { x, y, cover: hit && (el === hit || el.contains(hit)) ? '' : (hit ? `${hit.tagName.toLowerCase()}.${String(hit.className?.baseVal ?? hit.className).split(' ')[0]}${hit.closest('[data-k]') ? ` (in ${hit.closest('[data-k]').dataset.k})` : ''} [pad ${why(el.querySelector('.gi-hit') ?? el)} | hit ${why(hit)}]` : 'nothing') }
      }, t)
      if (r.gone) continue
      checked++
      if (r.cover) { blocked.push(`${t.kind} "${t.name}" covered by ${r.cover}`); continue }
      if (t.kind !== 'item') continue
      // A real tap at the centre opens the item's sheet.
      await page.mouse.click(r.x, r.y)
      const opened = await page.locator('dialog[open]').first().waitFor({ timeout: 1500 }).then(() => true, () => false)
      if (!opened) dead.push(t.name)
      await page.keyboard.press('Escape')
      await page.locator('dialog[open]').first().waitFor({ state: 'detached', timeout: 1500 }).catch(() => {})
      const extra = await settle(page, 6000)
      if (extra.length) console.log(`       ${label}: after "${t.name}": also closed ${extra.join(', ')}`)
    }
  }
  check(blocked.length === 0, `${label}: elementFromPoint finds every item and control at its centre (${checked} checks)`, blocked.join(' | '))
  check(dead.length === 0, `${label}: a tap at the centre opens every garden item`, dead.join(' | '))
  // Stage 13 loop 3: an animal's drawing (wings, shadow) can be bigger than its tap pad, so it must never take taps.
  const an = await page.evaluate(() => { const els = [...document.querySelectorAll('.gi.animal svg *')]; return { n: document.querySelectorAll('.gi.animal').length, tappable: els.filter((e) => getComputedStyle(e).pointerEvents !== 'none').length } })
  check(an.n > 0 && an.tappable === 0, `${label}: animal drawings never take taps, only their pads (${an.n} animals)`, `${an.tappable} tappable shapes`)
  check(p.errors.length === 0, `${label}: no page errors in ${MINUTES} minutes`, p.errors.slice(0, 3).join(' | '))
}

await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
