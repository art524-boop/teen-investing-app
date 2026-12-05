// Demo family: the parent and teen demo links open straight in (no password or authenticator
// code), a typed code works, a wrong one is refused, and the two demo phones stay in sync.
// Run: npm run build && npm run preview, then DEMO_CODE=<the demo code> node tests/e2e/demo-ui.mjs
import { chromium, devices } from '@playwright/test'
const APP = process.env.APP_URL ?? 'http://localhost:4173'
const CODE = process.env.DEMO_CODE
if (!CODE) throw new Error('Set DEMO_CODE')
const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const b = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const p = await (await b.newContext({ ...devices['iPhone 13'] })).newPage()
const t = await (await b.newContext({ ...devices['Pixel 7'] })).newPage()
const ok = (c, m) => console.log(`${c ? 'PASS' : 'FAIL'} | ${m}`)
let t0 = Date.now()
await p.goto(`${APP}/demo?code=${CODE}&as=parent`)
await p.getByRole('heading', { name: /^Hi Alex/ }).waitFor({ timeout: 30000 })
ok(true, `parent link opens straight into Home as Alex (${Date.now() - t0} ms)`)
ok(await p.getByRole('heading', { name: "Jamie's portfolio" }).isVisible(), 'parent Home shows Jamie\'s portfolio')
t0 = Date.now()
await t.goto(`${APP}/demo?code=${CODE}&as=teen`)
await t.getByRole('heading', { name: 'Hi Jamie' }).waitFor({ timeout: 30000 })
ok(true, `teen link opens straight into the Garden as Jamie (${Date.now() - t0} ms)`)
const label = await t.locator('.garden svg[role=img]').first().getAttribute('aria-label')
ok(/gum tree/.test(label) && /bird bath/.test(label), `garden: ${label}`)
// typed code on the Start page path
const q = await (await b.newContext({ ...devices['iPhone 13'] })).newPage()
await q.goto(APP)
await q.getByRole('link', { name: /Try the demo family/ }).click()
await q.getByLabel('Demo code').fill(CODE.toLowerCase().replace('-', ' '))
await q.getByRole('button', { name: 'Open as teen' }).click()
await q.getByRole('heading', { name: 'Hi Jamie' }).waitFor({ timeout: 30000 })
ok(true, 'Start → Try the demo family → typed code (any case, with a space) → teen')
await q.goto(`${APP}/demo`)
await q.getByLabel('Demo code').fill('DEMO-NOPE99')
await q.getByRole('button', { name: 'Open as parent' }).click()
ok(await q.getByText("That demo code didn't work.").waitFor({ timeout: 15000 }).then(() => true, () => false), 'wrong code is refused')
// live sync between the two demo phones
await t.getByRole('link', { name: /^Tasks/ }).click()
await t.waitForTimeout(2500) // let the live connection settle after signing in
await p.getByRole('link', { name: /^Family/ }).click()
await p.getByRole('button', { name: 'Add a task' }).click()
const name = `Feed the dog ${Date.now().toString(36).slice(-4)}`
await p.getByLabel('Task', { exact: true }).fill(name)
await p.getByLabel('Credits', { exact: true }).fill('5')
await p.getByRole('button', { name: 'Add task' }).click()
t0 = Date.now()
const live = await t.getByText(name).waitFor({ timeout: 5000 }).then(() => true, () => false)
ok(live, `parent adds a task → teen phone shows it (${Date.now() - t0} ms)`)
// tidy: archive that task again
await p.getByRole('button', { name: `Edit ${name}` }).click()
await p.getByRole('button', { name: 'Archive this task' }).click()
if (process.env.SHOT_P) await p.screenshot({ path: process.env.SHOT_P })
await t.goto(`${APP}/teen`); await t.locator('.garden svg').first().waitFor()
if (process.env.SHOT_T) await t.screenshot({ path: process.env.SHOT_T })
await b.close()
