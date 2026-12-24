// Pictures of every screen on the local copy, phone (390x844) and wide (1280x800).
//   node scripts/shots.mjs <out folder> [name-part ...]     (after "source /tmp/stage15-local/env.sh")
// SHOTS_URL points at a running preview; without it this starts one from ./dist (FROM: another checkout) on port 4195.
// SIZES=phone,wide  STATE=demo (a private demo copy, with data).  Also lists console errors, sideways
// scrolling and accessibility faults per screen in <out folder>/notes.json.
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
process.env.LOCAL_ONLY = '1'
await import('../tests/e2e/lib/guard.mjs')
const { chromium } = await import('playwright').catch(() => import('@playwright/test'))
const { demoCopy, signedIn } = await import('../tests/e2e/lib/session.mjs')
const [out, ...want] = process.argv.slice(2)
if (!out) throw new Error('Give an out folder')
fs.mkdirSync(out, { recursive: true })
const DB = process.env.DB, PORT = Number(process.env.PORT ?? 4195)
let APP = process.env.SHOTS_URL
if (!APP) {
  const s = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'], { cwd: process.env.FROM ?? '.', stdio: 'ignore', detached: true })
  process.on('exit', () => { try { process.kill(-s.pid) } catch { /* gone */ } })
  APP = `http://localhost:${PORT}`
  for (let i = 0; i < 100 && !(await fetch(APP).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 200))
}
// FAMILY=money: a made-up family with four months of history and one of each problem, not the demo story.
let parent, teen, owner
if (process.env.FAMILY === 'money') {
  const f = await (await import('../tests/e2e/lib/family.mjs')).moneyFamily()
  parent = await f.parentSession(); teen = await f.teenSession()
  if (want.some((w) => w.includes('owner'))) {
    const { makeFamily, sql } = await import('../tests/e2e/lib/family.mjs')
    const o = await makeFamily({ parent: 'Owner' })
    sql(`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"owner"}' where id = '${o.parentId}'`)
    owner = await o.parentSession()
  }
} else {
  const p = await demoCopy('parent', { visit: process.env.VISIT })
  parent = p.session; teen = (await demoCopy('teen', { visit: p.visit })).session
}
if (DB) execFileSync('psql', [DB, '-qAt', '-c', 'update private.demo_visits set ip_key = null'])
const id = (s) => JSON.parse(Buffer.from(s.access_token.split('.')[1], 'base64url').toString()).sub
const one = (q) => execFileSync('psql', [DB, '-qAt', '-c', q], { encoding: 'utf8' }).trim().split('\n')[0]
const fam = one(`select family_id from public.teens where id = '${id(teen)}'`)
const order = one(`select id from public.orders where family_id = '${fam}' and status = 'filled' order by placed_at desc limit 1`)
const etf = one(`select etf_code from public.order_lines l join public.orders o on o.id = l.order_id where o.family_id = '${fam}' limit 1`)
const extra = fs.existsSync('scripts/shots.json') ? JSON.parse(fs.readFileSync('scripts/shots.json', 'utf8')) : []
const list = extra.map(([who, name, path]) => [who, name, path.replace('$ORDER', order).replace('$ETF', etf).replace('$TEEN', id(teen))]).filter(([w, n]) => (w !== 'owner' || owner) && (!want.length || want.some((w) => n.includes(w))))
const SIZES = { phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, wide: { viewport: { width: 1280, height: 800 } } }
const sizes = (process.env.SIZES ?? 'phone,wide').split(',')
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const notes = {}
await Promise.all(sizes.flatMap((size) => ['public', 'parent', 'teen', 'owner'].map(async (who) => {
  const rows = list.filter(([w]) => w === who)
  if (!rows.length) return
  const opts = { ...SIZES[size], reducedMotion: 'reduce', serviceWorkers: 'block' }
  const ctx = who === 'public' ? await b.newContext(opts) : await signedIn(b, { parent, teen, owner }[who], opts)
  // TIPS=off: the screens as they look after the first visit, with the one-time tips already closed.
  if (process.env.TIPS === 'off') await ctx.addInitScript(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^tip:/.test(k) ? '1' : g.call(this, k) } })
  const p = await ctx.newPage()
  let errs = []
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
  p.on('pageerror', (e) => errs.push(`page: ${String(e).slice(0, 200)}`))
  for (const [, name, path] of rows) {
    errs = []
    await p.goto(APP + path)
    // The order steps start from a chosen fund.
    if (name === 'p-order') { await p.goto(`${APP}/parent/invest/etf/EX07`); await p.locator('[data-tour=buy]').click() }
    await p.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
    await p.waitForFunction(() => !document.querySelector('.skel, [aria-busy=true], .loading'), null, { timeout: 6000 }).catch(() => errs.push('still loading after 6 s'))
    await p.waitForTimeout(350)
    const side = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    if (side > 0) errs.push(`scrolls sideways by ${side}px`)
    await p.screenshot({ path: `${out}/${size}-${name}.png`, fullPage: process.env.FULL === '1' })
    if (errs.length) notes[`${size}-${name}`] = errs
  }
  await ctx.close()
})))
await b.close()
fs.writeFileSync(`${out}/notes.json`, JSON.stringify(notes, null, 1))
console.log(Object.keys(notes).length ? notes : 'no notes', `${list.length} screens`)
process.exit(0)
