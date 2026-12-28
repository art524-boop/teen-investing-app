// Demo family: the parent and teen demo links open straight in (no password or authenticator
// code), a typed code works, a wrong one is refused, and the two demo phones stay in sync.
// Run: npm run build && npm run preview, then DEMO_CODE=<the demo code> node tests/e2e/demo-ui.mjs
import './lib/guard.mjs'
import { chromium, devices } from '@playwright/test'
const APP = process.env.APP_URL ?? 'http://localhost:4173'
const CODE = process.env.DEMO_CODE
if (!CODE) throw new Error('Set DEMO_CODE')
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const b = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
// The 3-card intro is checked in stage10-ui.mjs; here it counts as seen.
const ctx = async (dev) => { const c = await b.newContext({ ...devices[dev] }); await c.addInitScript(() => { try { localStorage.setItem('intro-seen:parent', '1'); localStorage.setItem('intro-seen:teen', '1') } catch { /* private mode */ } }); return c }
const p = await (await ctx('iPhone 13')).newPage()
const t = await (await ctx('Pixel 7')).newPage()
const ok = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} | ${m}`)
let t0 = Date.now()
await p.goto(`${APP}/demo?code=${CODE}${process.env.VISIT ? `&visit=${process.env.VISIT}` : ''}&as=parent`) // VISIT reuses a private copy made earlier
await p.getByRole('heading', { name: /^Hi Alex/ }).waitFor({ timeout: 30000 })
ok(true, `parent link opens straight into Home as Alex (${Date.now() - t0} ms)`)
ok(await p.locator('.hero', { hasText: /Jamie[’']s investments/ }).waitFor({ timeout: 10000 }).then(() => true, () => false), 'parent Home shows Jamie\'s investments')
t0 = Date.now()
// Stage 11: the parent link made a private copy; the teen phone opens the same copy (never the shared demo).
const visit = await p.evaluate(() => JSON.parse(localStorage.getItem('demoVisit') ?? '{}').visit)
ok(/^[0-9a-f]{48}$/.test(visit ?? ''), 'parent link made a private copy (visit kept on this phone)')
await t.goto(`${APP}/demo?code=${CODE}&visit=${visit}&as=teen`)
await t.getByRole('heading', { name: "Jamie's garden" }).waitFor({ timeout: 30000 })
ok(true, `teen link opens straight into the Garden as Jamie (${Date.now() - t0} ms)`)
const label = await t.locator('[data-desc]').first().textContent()
ok(/garden/i.test(label ?? ''), `garden description: ${label}`)
// typed code on the Start page path
const qc = await ctx('iPhone 13')
await qc.addInitScript((v) => { try { localStorage.setItem('demoVisit', JSON.stringify({ visit: v })) } catch { /* private mode */ } }, visit) // same copy, no new one
const q = await qc.newPage()
await q.goto(APP)
await q.getByRole('link', { name: /I have a demo code/ }).click()
await q.getByLabel('Demo code').fill(CODE.toLowerCase().replace('-', ' '))
await q.getByRole('button', { name: 'Open as teen' }).click()
await q.getByRole('heading', { name: "Jamie's garden" }).waitFor({ timeout: 30000 })
ok(true, 'Start → I have a demo code → typed code (any case, with a space) → teen')
await q.goto(`${APP}/demo`)
await q.getByLabel('Demo code').fill('DEMO-NOPE99')
await q.getByRole('button', { name: 'Open as parent' }).click()
ok(await q.getByText("That demo code didn't work.").waitFor({ timeout: 15000 }).then(() => true, () => false), 'wrong code is refused')
// live sync between the two demo phones
await t.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^Tasks/ }).click()
await t.waitForTimeout(2500) // let the live connection settle after signing in
await p.goto(`${APP}/parent/tasks/new`)
const name = `Feed the dog ${Date.now().toString(36).slice(-4)}`
await p.getByLabel('Task name').fill(name)
await p.getByRole('button', { name: 'Next' }).click()
await p.getByRole('group', { name: 'Credits' }).getByRole('button', { name: '5', exact: true }).click()
await p.getByRole('button', { name: 'Next' }).click()
await p.getByRole('button', { name: 'Add task' }).click()
t0 = Date.now()
const live = await t.getByText(name).waitFor({ timeout: 5000 }).then(() => true, () => false)
ok(live, `parent adds a task → teen phone shows it (${Date.now() - t0} ms)`)
// tidy: archive that task again
await p.getByRole('link', { name: new RegExp(name) }).click()
await p.getByRole('button', { name: 'Archive' }).click()
ok(await t.getByText(name).waitFor({ state: 'detached', timeout: 5000 }).then(() => true, () => false), 'archived task leaves the teen list')
if (process.env.SHOT_P) await p.screenshot({ path: process.env.SHOT_P })
await t.goto(`${APP}/teen`); await t.locator('section.gl').first().waitFor()
if (process.env.SHOT_T) await t.screenshot({ path: process.env.SHOT_T })
await b.close()
