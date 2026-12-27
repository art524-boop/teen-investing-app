// Stage 11: the teen's full-screen garden home, every garden interaction, all 11 screen sizes
// and orientations, and Part G (Add-money sheet, cancel confirm, no wallet limit).
// Saves a screenshot of every size to SHOTS (default: shots-stage11/).
//
// Run: npm run build && npm run preview, then
//   DEMO_CODE=<the demo code> [VISIT=<private copy token>] node tests/e2e/stage11-home.mjs
// Uses a private demo copy (24 hours), never the shared demo family.
import './lib/guard.mjs'
import fs from 'node:fs'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { demoCopy, signedIn, rpcAs, sceneTime } from './lib/session.mjs'
import { driver } from './lib/events.mjs'

const APP = process.env.APP ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS ?? 'shots-stage11'
fs.mkdirSync(SHOTS, { recursive: true })
const code = process.env.DEMO_CODE
if (!code) throw new Error('Set DEMO_CODE')
const { session: parent, visit } = await demoCopy('parent', { code, visit: process.env.VISIT })
const { session: teen } = await demoCopy('teen', { code, visit })
const ev = driver(parent, teen)
const teenId = await ev.id()

let fails = 0
const check = (c, m, extra = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} | ${m}${extra && !c ? `\n       ${extra}` : ''}`) }
const seen = (loc, timeout = 5000) => loc.first().waitFor({ timeout }).then(() => true, () => false)
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const errors = []

async function open(session, w, h, path, opts = {}) {
  const ctx = await signedIn(b, session, { viewport: { width: w, height: h }, deviceScaleFactor: opts.dsf ?? 1, hasTouch: w < 900, isMobile: w < 900 && !(w > h && w >= 1000), reducedMotion: opts.reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${w}×${h} ${path}: ${e.message}`))
  if (opts.day) { await sceneTime(page, 12) }
  await page.goto(`${APP}${path}`)
  return { ctx, page }
}

/** Layout facts for the home at the current size. */
const layout = (page) => page.evaluate(() => {
  const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width && r.height ? { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom } : null }
  const over = (a, c) => a && c && a.x < c.r - 1 && c.x < a.r - 1 && a.y < c.b - 1 && c.y < a.b - 1
  const vw = innerWidth, vh = innerHeight
  const controls = [...document.querySelectorAll('.th-tr, .th-chips, .gl-wx, .gl-jar, nav.rd-tabs, .gl-pan, .th-peek, .th-rail')].map((el) => ({ n: el.className.split(' ')[0], r: R(el) })).filter((c) => c.r)
  const labels = [...document.querySelectorAll('.gl-lbl')].filter((el) => getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden').map((el) => ({ t: el.textContent.trim(), r: R(el.querySelector('span') ?? el), fs: parseFloat(getComputedStyle(el.querySelector('span') ?? el).fontSize) })).filter((l) => l.r)
  const jar = R(document.querySelector('.gl-jar'))
  const art = [...document.querySelectorAll('button.gi[data-k^="pl-"] .gi-art, .gl-bed, button.gi[data-k^="lock"] .gi-art')].map(R).filter(Boolean).filter((r) => r.x < vw && r.r > 0)
  const gl = R(document.querySelector('section.gl'))
  return {
    vw, vh, gl,
    labelsOff: labels.filter((l) => l.r.x < 0 || l.r.r > vw + 0.5 || l.r.y < 0 || l.r.b > vh).map((l) => l.t),
    labelsUnder: labels.flatMap((l) => controls.filter((c) => over(l.r, c.r)).map((c) => `${l.t} under ${c.n}`)),
    small: labels.filter((l) => l.fs < 12).map((l) => `${l.t} ${l.fs}px`),
    jarOver: jar ? art.filter((a) => over(jar, a)).length : 0,
    nLabels: labels.length,
  }
})

// ------------------------------------------------------------------ 1. the home at 390×844
{
  const { ctx, page } = await open(teen, 390, 844, '/teen', { day: true })
  await page.locator('section.gl').waitFor({ timeout: 30000 })
  await page.waitForTimeout(1500)
  const L = await layout(page)
  check(Math.abs(L.gl.w - 390) < 1 && Math.abs(L.gl.h - 844) < 1, `garden fills the whole screen (${Math.round(L.gl.w)}×${Math.round(L.gl.h)})`)
  const wx = await page.locator('.gl-wx').boundingBox()
  check(!!wx && wx.x < 40 && wx.y < 80, 'weather pill top-left')
  const av = await page.locator('#me-open').boundingBox()
  check(!!av && av.x + av.width > 340 && av.y < 80, 'avatar top-right')
  await page.locator('#me-open').click(); check(await page.waitForURL(/\/teen\/me/, { timeout: 5000 }).then(() => true, () => false), 'avatar opens Me'); await page.goBack(); await page.locator('section.gl').waitFor()
  const jar = page.locator('.gl-jar')
  const jt = (await jar.textContent()) ?? ''
  const tabs = page.getByRole('navigation').filter({ has: page.getByRole('link', { name: /Garden/ }) }).first()
  const jb = await jar.boundingBox(), tb = await tabs.boundingBox()
  // A copy whose next level is already earned shows "Milestone N reached · waiting for <parent>" instead of the count.
  check((/\d+ of \d+/.test(jt) && /to Milestone \d/.test(jt)) || /Milestone \d+ reached[\s\S]*waiting for \S/.test(jt), `seed jar: "${jt.replace(/\s+/g, ' ').trim()}"`)
  check(!!jb && !!tb && jb.x < 120 && jb.y + jb.height <= tb.y + 1, 'seed jar bottom-left, above the tab bar')
  const names = await tabs.getByRole('link').evaluateAll((els) => els.map((e) => /Garden|Tasks|Learn|Money/.exec(e.textContent ?? '')?.[0] ?? e.textContent))
  check(names.join() === 'Garden,Learn,Tasks,Money', `tab bar: ${names.join(' · ')}`)
  const tabBg = await tabs.evaluate((el) => getComputedStyle(el).backgroundColor)
  const alpha = Number(/rgba?\([^)]*,\s*([\d.]+)\)$/.exec(tabBg)?.[1] ?? 1)
  check(alpha < 1, `tab bar is see-through (${tabBg})`)
  // Tasks badge = chip count
  const chip = (await page.locator('#chip-tasks').textContent()) ?? ''
  const nChip = /(\d+) tasks? ready/.exec(chip)?.[1] ?? '0'
  const badge = await tabs.getByRole('link', { name: /Tasks/ }).evaluate((el) => (/\d+/.exec(el.textContent ?? '')?.[0]) ?? '0')
  check(nChip === badge, `Tasks badge (${badge}) = chip "${chip.trim()}"`)
  check(await seen(page.locator('#chip-lesson', { hasText: /Next|caught up/ })) && /^(Next lesson: .+|Lessons: (all|All) caught up)$/.test(((await page.locator('#chip-lesson').textContent()) ?? '').trim()),
    `lesson chip: "${await page.locator('#chip-lesson').evaluate((el) => { const c = el.cloneNode(true); c.querySelectorAll('.sr-only').forEach((x) => x.remove()); return c.textContent.trim() })}" (screen readers: "${(await page.locator('#chip-lesson').textContent())?.trim()}")`)
  check(await page.getByText(/^Sounds$/).count() === 0 && await page.getByText(/Switches/).count() === 0, 'no Sounds tile and no Switches panel on the home')
  // text on soft backgrounds
  const bgs = await page.locator('.th-chip, .gl-wx, .gl-lbl span').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor))
  check(bgs.every((c) => c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent'), `chips, weather and signs sit on soft backgrounds (${bgs.length})`)
  // labels: on screen, not under controls, at least 12 px
  check(L.labelsOff.length === 0, `signs and tags never cut off (${L.nLabels} shown)`, L.labelsOff.join(' | '))
  check(L.labelsUnder.length === 0, 'signs and tags never under controls', L.labelsUnder.join(' | '))
  check(L.small.length === 0, 'signs and tags are 12 px or bigger', L.small.join(' | '))
  check(L.jarOver === 0, 'the seed jar covers no plant or bed')
  const ax = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze()
  check(ax.violations.length === 0, 'axe (WCAG 2.1 AA + best practice): no problems on the garden home', ax.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`).join(' | '))
  // swipe-up sheet: button, drag and Escape
  await page.locator('#sheet-toggle').click()
  const week = page.locator('#th-week')
  check(await seen(week.getByText(/Your week/i)) && await seen(week.getByText(/variety/i)), 'swipe-up sheet: Your week and Garden variety')
  check(await week.evaluate((el) => /money|tip/i.test(el.textContent ?? '')), 'swipe-up sheet: the money tip')
  await page.screenshot({ path: `${SHOTS}/interaction-sheet-open.png` })
  await page.keyboard.press('Escape'); await page.waitForTimeout(500)
  check(await page.locator('#sheet-toggle').getAttribute('aria-expanded') === 'false', 'Escape closes the sheet')
  const pk = await page.locator('.th-peek').boundingBox()
  await page.mouse.move(pk.x + pk.width - 30, pk.y + 20); await page.mouse.down(); await page.mouse.move(pk.x + pk.width - 30, pk.y - 250, { steps: 8 }); await page.mouse.up()
  await page.waitForTimeout(500)
  check(await page.locator('#sheet-toggle').getAttribute('aria-expanded') === 'true', 'dragging the sheet up opens it')
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  // pan: arrows, mouse drag, wheel; touch pans natively
  const sl = () => page.locator('.gl-scroll').evaluate((el) => el.scrollLeft)
  const canPan = await page.locator('.gl-scroll').evaluate((el) => el.scrollWidth > el.clientWidth + 2)
  if (canPan) {
    const s0 = await sl()
    await page.getByRole('button', { name: 'Look right' }).click(); await page.waitForTimeout(700)
    const s1 = await sl()
    await page.getByRole('button', { name: 'Look left' }).click(); await page.waitForTimeout(700)
    check(s1 > s0 && (await sl()) < s1, `pan arrows move the garden (${Math.round(s0)} → ${Math.round(s1)} → ${Math.round(await sl())})`)
    const sc = await page.locator('.gl-scroll').boundingBox()
    const before = await sl()
    await page.mouse.move(sc.x + 200, sc.y + sc.height * 0.3); await page.mouse.down(); await page.mouse.move(sc.x + 80, sc.y + sc.height * 0.3, { steps: 6 }); await page.mouse.up()
    check((await sl()) > before + 40, `mouse drag pans (${Math.round(before)} → ${Math.round(await sl())})`)
    check(await page.locator('.gl-scroll').evaluate((el) => /pan-x|auto|manipulation/.test(getComputedStyle(el).touchAction)), `touch pans sideways (touch-action ${await page.locator('.gl-scroll').evaluate((el) => getComputedStyle(el).touchAction)})`)
  } else check(true, 'garden fits the screen at this size (no panning needed)')
  // each garden item: a plant, a creature, a decoration, a bed, the tray, the note, the jar, the weather
  const kinds = { 'pl-': /·/, 'cr-': /./, 'de-': /./, 'lock': /New bed/, 'tray': /tray/i, 'note': /Note from/ }
  for (const [k, title] of Object.entries(kinds)) {
    const it = page.locator(`button.gi[data-k^="${k}"]`).first()
    if (!(await it.count())) { console.log(`       (no ${k} item in this garden right now)`); continue }
    await it.evaluate((el) => el.click())
    const d = page.locator('dialog[open]')
    const ok = await seen(d) && title.test((await d.locator('h2').textContent()) ?? '')
    check(ok, `tapping ${k.replace(/-$/, '')} opens its sheet ("${(await d.locator('h2').textContent().catch(() => ''))?.trim()}")`)
    if (k === 'pl-' && ok) {
      // Growth stage follows the rule (first deposit = seedling; +1 per later deposit and per two
      // whole months held), from what the server sends; and "How it was fed" lists each deposit.
      const txt = (await d.innerText()).replace(/\s+/g, ' ')
      const gs = await rpcAs(teen, 'garden_state', { p_teen: teenId, p_at: null })
      const sp = { gl: 'Gum tree', di: 'Paperbark', em: 'Banksia', se: 'Tree fern', au: 'Wattle', pr: 'Bottlebrush', et: 'Lilly pilly', sm: 'Kangaroo paw', ca: 'Tussock grass', bo: 'Saltbush' }
      const pl = (gs.state?.plants ?? gs.plants ?? []).find((x) => txt.startsWith(`${sp[x.category]} · `) || txt.includes(`${sp[x.category]} · ${x.title}`))
      const names = ['Seedling', 'Sprout', 'Young', 'Mature', 'Flourishing']
      const want = pl ? (pl.stage >= 12 ? 4 : Math.max(0, Math.min(4, pl.stage - (pl.deposits - 1)))) : -1
      check(want >= 0 && txt.includes(`${names[want]} · ${want + 1} of 5`), `plant sheet stage follows the rule (${pl ? `${pl.deposits} deposits, server steps ${pl.stage}` : 'plant not found'} → ${names[want] ?? '?'}): "${(txt.match(/Growth stage (\w+ · \d of 5)/) ?? [])[1] ?? ''}"`)
      const fed = d.locator('.ps-fed li')
      const rows = await fed.allInnerTexts()
      check(/How it was fed/.test(txt) && rows.length >= 1 && rows.every((r) => /(Milestone|Invested at |Steady plan|Invest now|Extra from \S)[\s\S]*\d{1,2} \w+ \d{4}[\s\S]*\$[\d,]+\.\d\d/.test(r)) && (!pl || rows.length >= Math.min(pl.deposits, 12)),
        `plant sheet: "How it was fed" lists ${rows.length} deposit(s) with how, when and how much ("${(rows[0] ?? '').replace(/\s+/g, ' ')}")`)
    }
    if (k === 'note') {
      const love = d.getByRole('button', { name: 'Love' })
      if (await love.count()) { await love.click(); check(await seen(d.locator('button[aria-pressed=true]')), 'reacting to a note marks the reaction') }
    }
    await page.keyboard.press('Escape'); await page.waitForTimeout(250)
  }
  for (const [sel, title] of [['.gl-jar', /Seed jar/], ['.gl-wx', /this month/]]) {
    await page.locator(sel).click()
    check(await seen(page.locator('dialog[open] h2', { hasText: title })), `tapping ${sel.slice(4)} opens its sheet`, await page.evaluate(() => [...document.querySelectorAll('dialog')].filter((d) => d.open).map((d) => d.querySelector('h2')?.textContent).join() || 'no dialog open'))
    await page.keyboard.press('Escape'); await page.waitForTimeout(250)
  }
  // ✎ menu: Arrange, Postcard, Rename
  await page.locator('#garden-edit').click()
  const menu = page.getByRole('dialog', { name: 'Edit garden' })
  check(await seen(menu.getByRole('button', { name: /Arrange/ })) && await seen(menu.getByRole('button', { name: /postcard/ })) && await seen(menu.getByRole('button', { name: /Rename/ })), '✎ menu: Arrange, Postcard, Rename')
  await menu.getByRole('button', { name: /Arrange/ }).click()
  const fence = page.getByRole('radiogroup', { name: 'Fence' })
  check(await seen(fence, 8000), 'Arrange: the panel opens (loaded when needed)')
  const was = await fence.locator('[aria-checked=true]').textContent()
  const other = fence.locator('[role=radio][aria-checked=false]:not([disabled])').first()
  if (!(await other.count())) console.log(`       (only the ${was} is unlocked at this level; picket opens at 6 months, hedge at Level 5)`)
  if (await other.count()) {
    await other.click(); await page.waitForTimeout(1200)
    const f1 = (await rpcAs(teen, 'garden_home', { p_teen: teenId })).layout?.fence
    check(!!f1 && !(was ?? '').toLowerCase().startsWith(f1), `Arrange: fence saved (${was} → ${f1})`)
    await fence.getByRole('radio', { name: was }).click(); await page.waitForTimeout(800)
  }
  const deco = page.locator('button.gi.movable').first()
  if (await deco.count()) { await deco.evaluate((el) => el.click()); check(await seen(page.locator('.gl-spot')), 'Arrange: picking a decoration shows the spots it can move to'); await deco.evaluate((el) => el.click()) }
  await page.getByRole('button', { name: 'Done' }).click()
  check(await seen(page.locator('#garden-edit')), 'Arrange: Done returns to the home')
  await page.locator('#garden-edit').click(); await menu.getByRole('button', { name: /postcard/ }).click()
  const img = page.getByRole('img', { name: /Postcard of/ })
  check(await seen(img, 10000) && /^data:image\/png/.test((await img.getAttribute('src')) ?? ''), 'Postcard: a picture made on this phone')
  await page.screenshot({ path: `${SHOTS}/interaction-postcard.png` })
  await page.keyboard.press('Escape'); await page.waitForTimeout(300)
  // Rename: the gate sign and the screen-reader description both change
  const before = (await rpcAs(teen, 'garden_home', { p_teen: teenId })).layout?.name ?? null
  await page.locator('#garden-edit').click(); await menu.getByRole('button', { name: /Rename/ }).click()
  const nm = page.getByRole('dialog', { name: 'Name your garden' })
  await nm.getByRole('textbox').fill('E2E Grove')
  await nm.getByRole('button', { name: /Save/ }).click()
  check(await page.waitForFunction(() => document.querySelector('.gl-lbl.gate')?.textContent?.includes('E2E Grove'), null, { timeout: 8000 }).then(() => true, () => false), 'Rename: the gate sign shows the new name')
  check(await page.locator('[data-desc]').evaluate((el) => el.textContent.includes('E2E Grove')), 'screen-reader description follows the rename')
  await rpcAs(teen, 'save_garden', { p_name: before ?? '', p_fence: null, p_layout: null, p_sounds: null }).catch(() => {})
  // the description follows events too (a new note)
  if (/limit/.test(await ev.note())) console.log('       (10 notes today already: the note check uses the notes already there)')
  check(await page.waitForFunction(() => /note/i.test(document.querySelector('[data-desc]')?.textContent ?? ''), null, { timeout: 8000 }).then(() => true, () => false), 'screen-reader description mentions the note')
  // spotlight and caption when a plant is planted (a level approved while watching)
  const spot = page.locator('.gl-cap')
  // On a weekend the milestone order waits for Monday's open; the test plays the fill now by
  // growing one plant in the next garden_state answer (what the server sends once it fills).
  let grow = false
  await page.route('**/rest/v1/rpc/garden_state', async (route) => {
    // Decided when the request starts: an answer already on its way before the approval must not
    // grow the plant (it would look grown before the level, and the approval would show nothing new).
    const g = grow
    try {
      const r = await route.fetch(); const j = await r.json()
      const p = j.plants?.find((x) => x.stage < 4)
      if (g && p) p.stage += 1
      await route.fulfill({ response: r, json: j })
    } catch { await route.continue().catch(() => {}) } // the page closed while it was on its way
  })
  // Credits and cash first (the teen sees the reward cards and closes them), then only the approval.
  await ev.prepareLevel()
  // Garden moments wait while a reward card is open, so close "+N credits" and "Level reached" first.
  const card = page.locator('.reward[role=dialog]')
  for (let i = 0; i < 4; i++) { if (await seen(card, i ? 2500 : 8000)) { await card.getByRole('button', { name: /Nice!|Yay!/ }).click(); await page.waitForTimeout(600) } else break }
  grow = true
  const lvl = await ev.approveLevel().catch((e) => `error ${e.message}`)
  // The approval has its own card ("Level N!"); the teen closes it, then the seeds plant.
  let shown = false, cards = []
  for (const end = Date.now() + 20000; Date.now() < end && !shown;) {
    if (await card.count()) { cards.push(((await card.getAttribute('aria-label')) ?? '').trim()); await card.getByRole('button', { name: /Nice!|Yay!/ }).click().catch(() => {}); await page.waitForTimeout(300) }
    shown = await seen(spot, 700)
  }
  if (cards.length) console.log(`       (closed first: ${cards.join(' · ')})`)
  if (shown) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/interaction-spotlight.png` }) } // once the caption has faded in
  check(shown && /^Your .+ (is planted|grew)!$/.test(((await spot.first().textContent()) ?? '').trim()), `spotlight + "${((await spot.first().textContent().catch(() => '')) ?? '').trim()}" (${lvl})`)
  await ctx.close()
}

// ------------------------------------------------------------------ 2. Me → Settings: sounds
{
  const { ctx, page } = await open(teen, 390, 844, '/teen/me')
  const sw = page.getByRole('switch', { name: /Garden sounds/ })
  check(await seen(sw, 15000), 'Me → My garden: "Garden sounds" switch')
  const was = await sw.isChecked()
  await sw.click(); await page.waitForTimeout(1200)
  await page.reload(); await sw.waitFor(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(800)
  check((await sw.isChecked()) === !was, 'sounds setting is saved')
  await sw.click(); await page.waitForTimeout(800)
  await ctx.close()
}

// ------------------------------------------------------------------ 3. reduced motion: a still scene
{
  const { ctx, page } = await open(teen, 390, 844, '/teen', { reduced: true })
  await page.locator('section.gl.rm').waitFor({ timeout: 30000 }); await page.waitForTimeout(1500)
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)
  check(running === 0, `reduced motion: nothing moves (${running} running animations)`)
  await ctx.close()
}

// ------------------------------------------------------------------ 4. all 11 sizes and orientations
const SIZES = [[320, 568], [375, 667], [360, 800], [390, 844], [430, 932], [344, 882], [768, 1024], [1024, 1366], [844, 390], [667, 375], [1280, 800]]
for (const [w, h] of SIZES) {
  const { ctx, page } = await open(teen, w, h, '/teen', { dsf: 2, day: true })
  await page.locator('section.gl').waitFor({ timeout: 30000 })
  await page.waitForTimeout(2500)
  const L = await layout(page)
  const land = w > h
  const bad = [...L.labelsOff.map((t) => `cut off: ${t}`), ...L.labelsUnder, ...L.small.map((t) => `small: ${t}`)]
  check(Math.abs(L.gl.w - w) < 1 && Math.abs(L.gl.h - h) < 1 && bad.length === 0 && L.jarOver === 0,
    `${w}×${h}${land ? ' landscape' : ''}: full screen, ${L.nLabels} signs on screen and clear of controls, jar clear of plants`, `${bad.join(' | ')}${L.jarOver ? ` | jar over ${L.jarOver}` : ''}`)
  if (land) check(await seen(page.locator('.th-rail')), `${w}×${h}: landscape uses the side rail (tabs + jar) and the garden fills the width`)
  if (w >= 1000 && land) check(await seen(page.locator('.th-panel')), `${w}×${h}: Your week sits beside the garden (not a narrow column)`)
  if (w >= 700 && !land) check(await page.locator('.th-sheet').evaluate((el) => el.getBoundingClientRect().width) >= 600, `${w}×${h}: tablet — garden full width, Your week sheet ${Math.round(await page.locator('.th-sheet').evaluate((el) => el.getBoundingClientRect().width))} px wide`)
  await page.screenshot({ path: `${SHOTS}/teen-${w}x${h}.png` })
  await ctx.close()
}

// ------------------------------------------------------------------ 4b. Stage 11b polish
{
  // Short phones: one row of top controls, chips in the swipe-up sheet, the garden zooms in.
  const { ctx, page } = await open(teen, 320, 568, '/teen', { day: true })
  await page.locator('section.gl').waitFor({ timeout: 30000 })
  await page.waitForTimeout(2000)
  const f = await page.evaluate(() => {
    const top = (sel) => document.querySelector(sel)?.getBoundingClientRect()
    const wx = top('.gl-wx'), tr = top('.th-tr')
    return {
      s: Number(document.querySelector('section.gl')?.dataset.s), row2: !!document.querySelector('.th-chips.row2'),
      oneRow: !!wx && !!tr && Math.abs(wx.top - tr.top) < 6, wx: document.querySelector('.gl-wx span')?.textContent ?? '', wxLabel: document.querySelector('.gl-wx')?.getAttribute('aria-label') ?? '',
      inSheet: document.querySelectorAll('#th-week .th-chips #chip-tasks, #th-week .th-chips #chip-lesson').length,
      cut: [...document.querySelectorAll('.th-chip > span, .gl-wx > span')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    }
  })
  check(f.oneRow && !f.row2, '320×568: one row of top controls (weather, ✎, avatar); no chip row under it')
  check(f.inSheet === 2, '320×568: the task and lesson chips are in the swipe-up sheet')
  check(f.s >= 0.85, `320×568: the garden zooms in (scale ${f.s}; was 0.766 with two rows)`)
  check(/^(Sunny|Mostly sunny|Cloudy|Rainy|Rainbow)$/.test(f.wx) && f.wxLabel.startsWith(`Weather: ${f.wx} this month`), `320×568: weather pill says "${f.wx}"; screen readers hear "${f.wxLabel}"`)
  check(f.cut.length === 0, '320×568: no cut-off chip or weather text', f.cut.join(' | '))
  await page.locator('#sheet-toggle').click(); await page.waitForTimeout(600)
  check(await seen(page.locator('#th-week #chip-lesson')), 'chips can be reached once the sheet is open')
  // Garden variety icons show each plant at the stage it has reached.
  const gardenStages = await page.locator('button.gi[data-k^="pl-"]').evaluateAll((els) => els.map((e) => /, (seedling|sprout|young|mature|flourishing)\./.exec(e.getAttribute('aria-label') ?? '')?.[1]))
  const iconSmall = await page.locator('.div-row .div-p svg').evaluateAll((els) => els.filter((e) => / 112 104$/.test(e.getAttribute('viewBox') ?? '')).length)
  const small = gardenStages.filter((x) => x === 'seedling' || x === 'sprout').length
  check(iconSmall === small, `Garden variety icons match the garden (${small} seedling/sprout in the garden, ${iconSmall} small icons)`)
  await page.keyboard.press('Escape'); await page.waitForTimeout(400)
  // Escape closes each garden sheet first time, also while the scene keeps changing.
  for (const k of ['ex-stones', 'de-', 'lock']) {
    const it = page.locator(`button.gi[data-k^="${k}"]`).first()
    if (!(await it.count())) continue
    await it.evaluate((el) => el.click())
    await page.locator('dialog[open]').first().waitFor({ timeout: 3000 }).catch(() => {})
    await page.keyboard.press('Escape'); await page.waitForTimeout(700)
    check(await page.locator('dialog[open]').count() === 0, `${k.replace(/-$/, '')} sheet closes on the first Escape`)
  }
  await ctx.close()
}
{
  // Narrow phones: short chip words; the full words for screen readers; nothing cut off.
  for (const [w, h] of [[390, 844], [430, 932]]) {
    const { ctx, page } = await open(teen, w, h, '/teen', { day: true })
    await page.locator('section.gl').waitFor({ timeout: 30000 })
    await page.waitForTimeout(1500)
    const t = await page.evaluate(() => ({ lesson: (() => { const c = document.querySelector('#chip-lesson > span')?.cloneNode(true); c?.querySelectorAll('.sr-only').forEach((x) => x.remove()); return c?.textContent ?? '' })(), wx: document.querySelector('.gl-wx span')?.textContent ?? '',
      cut: [...document.querySelectorAll('.th-chip > span, .gl-wx > span')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent) }))
    check(t.cut.length === 0 && !/so far/.test(t.wx) && !/Next lesson/.test(t.lesson), `${w}×${h}: short words fit ("${t.wx}", "${t.lesson}")`, t.cut.join(' | '))
    await ctx.close()
  }
  // Stage 13 loop 3: a long lesson name was cut off ("Next: Super and the lon…"). On narrow phones the chip
  // shows the name alone on up to two lines; the longest name must fit with nothing cut off.
  for (const [w, h] of [[320, 568], [360, 800], [390, 844]]) {
    const { ctx, page } = await open(teen, w, h, '/teen', { day: true })
    await page.locator('section.gl').waitFor({ timeout: 30000 })
    await page.waitForTimeout(1200)
    const r = await page.evaluate(() => {
      // Brief chips (top row on narrow phones) show the name alone; chips in the Your week sheet keep "Next lesson: ".
      const chip = document.querySelector('#chip-lesson'), sp = chip?.querySelector(':scope > span')
      if (!sp) return { brief: false }
      const brief = chip.classList.contains('brief')
      const sr = sp.querySelector('.sr-only'); sp.textContent = ''; if (sr) sp.append(sr); sp.append(`${brief ? '' : 'Next lesson: '}Banks, cards and staying safe`)
      const ch = document.querySelector('#chip-lesson').getBoundingClientRect()
      return { brief, cutW: sp.scrollWidth > sp.clientWidth + 1, cutH: sp.scrollHeight > sp.clientHeight + 1, h: Math.round(ch.height) }
    })
    check(!r.cutW && !r.cutH && r.h >= 44 && r.h <= 52, `${w}×${h}: the longest lesson name fits the chip (two lines at most, nothing cut off)`, JSON.stringify(r))
    await ctx.close()
  }
}

// ------------------------------------------------------------------ 5. Part G: Add money everywhere, cancel confirm, no limit
{
  const { ctx, page } = await open(parent, 390, 844, '/parent/invest/money')
  await page.locator('#money-add').click()
  check(await seen(page.getByRole('group', { name: 'Keypad' }), 15000) && await page.getByRole('group', { name: 'Quick amounts' }).count() === 0, 'Money in and out → Add money: keypad sheet, no preset amounts')
  const pad = page.getByRole('group', { name: 'Keypad' })
  for (const k of ['7', '5', '0', '0', '0', '0']) await pad.getByRole('button', { name: k, exact: true }).click()
  check(await seen(page.getByText(/Cash account now/)), 'live "Cash account now"')
  await page.getByRole('button', { name: 'Add $750,000.00' }).click()
  check(await seen(page.locator('#check-amount', { hasText: '$750,000.00' })), 'a large amount gets a second look first')
  await page.locator('#check-yes').click()
  check(await seen(page.getByRole('button', { name: 'Invest it now' }), 10000), 'no limit: $750,000 added, coin-drop confirmation with "Invest it now"')
  await page.screenshot({ path: `${SHOTS}/parent-add-money-done.png` })
  await page.getByRole('button', { name: 'Invest it now' }).click()
  check(await page.waitForURL(/\/parent\/invest\/funds/, { timeout: 5000 }).then(() => true, () => false), '"Invest it now" opens the fund list')
  await page.goto(`${APP}/parent/invest?add=1`)
  check(await seen(page.getByRole('group', { name: 'Keypad' }), 10000), 'Invest → Add money: the same sheet')
  await page.screenshot({ path: `${SHOTS}/parent-add-money.png` })
  check(await page.getByText(/up to \$5,000|room left|holds up to/).count() === 0, 'no "up to $5,000" or "room left" text')
  await page.keyboard.press('Escape')
  // cancel confirm
  const id = await ev.order(50)
  await page.goto(`${APP}/parent/invest/orders`)
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true }).first()
  if (await seen(cancel, 10000)) {
    await cancel.click()
    const sheet = page.getByRole('dialog', { name: 'Cancel this order?' })
    check(await seen(sheet), 'Cancel asks first ("Cancel this order?")')
    await page.screenshot({ path: `${SHOTS}/parent-cancel-confirm.png` })
    await sheet.getByRole('button', { name: 'Keep the order' }).click()
    check(await page.getByRole('button', { name: 'Cancel', exact: true }).count() > 0, '"Keep the order" keeps it')
    await page.getByRole('button', { name: 'Cancel', exact: true }).first().click()
    await page.getByRole('dialog', { name: 'Cancel this order?' }).getByRole('button', { name: 'Cancel order' }).click()
    check(await seen(page.getByText(/Order cancelled/)), 'confirmed: "Order cancelled · money back in the cash account"')
  } else check(!id, 'the market is open: the order filled at once (nothing to cancel)')
  // the parent's read-only view of the garden, from Home: "Visit Jamie's garden"
  await page.goto(`${APP}/parent`)
  const visit = page.getByRole('link', { name: /Visit .+[’']s garden/ })
  check(await seen(visit, 15000) && !(await page.getByText(/What .+ sees/).count()), 'parent Home: "Visit Jamie\'s garden" (not "What Jamie sees")')
  if (await visit.count()) await visit.first().click(); else await page.goto(`${APP}/parent/teen-view/${teenId}`)
  check(await seen(page.locator('section.gl'), 20000) && await seen(page.getByRole('button', { name: 'Garden notes' })), 'parent sees the same full-screen garden, read-only, with Garden notes')
  check(await page.locator('#garden-edit').count() === 0, 'parent view has no ✎ edit menu')
  // Screen readers: the garden description comes first, then the garden's things from left to right.
  const ro = await page.evaluate(() => {
    const sec = document.querySelector('section.gl')
    const first = sec?.firstElementChild
    const xs = [...sec.querySelectorAll('.gl-items > button.gi')].map((b) => b.offsetLeft + b.offsetWidth / 2)
    return { firstIsDesc: first?.matches('p[data-desc]') ?? false, ordered: xs.every((x, i) => i === 0 || x >= xs[i - 1] - 0.5), n: xs.length }
  })
  check(ro.firstIsDesc, 'read-only garden: the description is read first')
  check(ro.ordered && ro.n > 0, `read-only garden: its ${ro.n} things (beds, plants, decorations) are read left to right`)
  await page.screenshot({ path: `${SHOTS}/parent-visit.png` })
  await ctx.close()
}

// ------------------------------------------------------------------ 6. one wallet icon (no wallet emoji anywhere in the app)
const walletEmoji = /👛|💰|💳|👝|🏦/u
const srcFiles = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? srcFiles(`${d}/${e.name}`) : /\.(tsx?|css)$/.test(e.name) ? [`${d}/${e.name}`] : [])
const emo = srcFiles(new URL('../../src', import.meta.url).pathname).filter((f) => walletEmoji.test(fs.readFileSync(f, 'utf8')))
check(emo.length === 0, 'one wallet icon everywhere (the wallet line icon, no wallet emoji)', emo.join(', '))

check(errors.length === 0, 'no page errors', errors.slice(0, 5).join(' | '))
await b.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
