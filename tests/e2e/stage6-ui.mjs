// Stage 6 browser test: Home wallet chip, account menu and teen switcher, Activity feed (live, chips,
// search, details), privacy pages, offline banner, owner screen locked to owners, axe accessibility
// checks on every main screen, and "Delete our family's data" end to end (both phones signed out).
//
// Needs a fresh confirmed parent with no authenticator (see README.md) and:
//   APP_URL (default http://localhost:4173), E2E_PASSWORD, E2E_PARENT_C, SHOTS (optional)
//   SKIP_DELETE=1 to leave the family in place (the delete step removes the test family for good)
// Run: npm run build && npm run preview, then node tests/e2e/stage6-ui.mjs
import { chromium, devices } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { createHmac } from 'node:crypto'
import { mkdirSync } from 'node:fs'

const APP = process.env.APP_URL ?? 'http://localhost:4173'
const PW = process.env.E2E_PASSWORD
const EMAIL = process.env.E2E_PARENT_C
const SHOTS = process.env.SHOTS
if (!PW || !EMAIL) throw new Error('Set E2E_PASSWORD and E2E_PARENT_C')
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

function base32(s) {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += abc.indexOf(c).toString(2).padStart(5, '0')
  const out = []
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(out)
}
function totp(secret) {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)))
  const h = createHmac('sha1', base32(secret)).update(buf).digest()
  const o = h[h.length - 1] & 15
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0')
}

const results = []
const check = (ok, name, info = '') => {
  results.push(ok)
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${!ok && info ? `  -> ${info}` : ''}`)
}
const seen = (locator, timeout = 10000) => locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false)
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 10000 }).catch(() => {}) }

/** axe on the current screen: no serious or critical WCAG 2.1 A/AA problems. */
const axeFails = []
async function axe(page, name) {
  await page.waitForTimeout(600)
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  if (bad.length) axeFails.push(`${name}: ${bad.map((v) => `${v.id} (${v.nodes.length}) ${v.nodes[0]?.target}`).join('; ')}`)
  check(bad.length === 0, `axe: ${name}`, bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).slice(0, 3).join(' | ')}`).join(' ; '))
}

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined
const browser = await chromium.launch({ proxy, executablePath: process.env.PW_CHROMIUM || undefined })
const pctx = await browser.newContext({ ...devices['iPhone 13'] })
const p = await pctx.newPage()
const t = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage()
const stamp = Date.now().toString(36).slice(-4)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
t.on('pageerror', (e) => errors.push(e.message))

try {
  // ---------------- start, privacy pages (signed out)
  await p.goto(APP)
  await axe(p, 'Start')
  for (const [link, heading] of [['Privacy policy', /Privacy policy/], ['Teen privacy guide', /Your privacy/], ['Practice money notice', /Practice money and general information/]]) {
    await p.goto(APP)
    await p.getByRole('link', { name: link }).first().click()
    await p.getByRole('heading', { level: 1, name: heading }).waitFor()
    check(await seen(p.getByText('Draft — for internal review').first()), `${link}: linked from Start, marked "Draft — for internal review"`)
    await axe(p, link)
  }
  await shot(p, 's6-01-privacy')
  await p.goto(`${APP}/help`)
  await axe(p, 'Help')

  // ---------------- set up: parent with authenticator, teen joined
  await p.goto(`${APP}/parent/login`)
  await p.getByLabel('Email').fill(EMAIL)
  await p.getByLabel('Password').fill(PW)
  await p.getByRole('button', { name: 'Log in' }).click()
  await p.getByRole('heading', { name: 'Set up two-step verification' }).waitFor()
  const secret = (await p.locator('.secret').textContent()).trim()
  await p.getByLabel(/6-digit code/).fill(totp(secret))
  await p.getByRole('button', { name: 'Continue' }).click()
  await p.getByRole('heading', { name: /^Hi Sam/ }).waitFor()
  const usedWindow = Math.floor(Date.now() / 30000)
  check(await seen(p.getByRole('link', { name: 'Add a teen' })), 'Home with no teen: "Add a teen" empty state')
  await axe(p, 'parent Home (empty)')
  await p.getByRole('link', { name: 'Add a teen' }).click()
  check(await seen(p.getByRole('link', { name: /Teen privacy guide/ })), 'Add teen links to the teen privacy guide')
  await p.getByLabel('Nickname').fill('Mia')
  await p.getByRole('button', { name: '14' }).click()
  await p.getByRole('button', { name: 'Koala' }).click()
  await p.getByLabel(/parent or guardian/).check()
  await p.getByRole('button', { name: /Add teen and get invite code/ }).click()
  const code = (await p.locator('.code').textContent()).trim()
  await p.getByRole('link', { name: 'Done' }).click()

  await t.goto(APP)
  await t.getByRole('link', { name: /I'm a teen/ }).click()
  await t.getByLabel('Invite code').fill(code)
  await t.getByRole('button', { name: 'Next' }).click()
  await t.getByLabel('Username').fill(`mia_${stamp}`)
  await t.getByRole('button', { name: 'Next' }).click()
  await t.getByLabel('PIN', { exact: true }).fill('580274')
  await t.getByLabel('Enter your PIN again').fill('580274')
  await t.getByRole('button', { name: 'Join' }).click()
  await t.getByRole('heading', { name: 'Hi Mia' }).waitFor()
  check(true, 'set-up: parent signed in with authenticator, Mia joined on the second phone')
  for (const [tab, name] of [['Garden', 'teen Garden'], ['Tasks', 'teen Tasks'], ['Learn', 'teen Learn'], ['Journey', 'teen Journey']]) {
    await t.getByRole('link', { name: new RegExp(`^${tab}`) }).click()
    await axe(t, name)
  }
  await t.getByRole('link', { name: /^Garden/ }).click()

  // ---------------- Home: wallet chip → wallet sheet → Add practice money
  await p.reload()
  await p.getByRole('heading', { name: /^Hi Sam/ }).waitFor()
  const chip = p.getByRole('button', { name: /Practice wallet for Mia: \$0\.00 free/ })
  check(await seen(chip), 'Home: wallet chip top-left shows $0.00 free')
  const boxes = await Promise.all([chip.boundingBox(), p.getByRole('link', { name: 'Account menu' }).boundingBox()])
  check(boxes[0] && boxes[1] && boxes[0].x < boxes[1].x && boxes[0].height >= 44 && boxes[1].height >= 44, 'wallet chip left, profile button right, both 44px tall')
  const order = await p.evaluate(() => {
    const sec = document.querySelector('section[aria-label$="practice portfolio"]')
    if (!sec) return ''
    const txt = sec.innerText
    return ['practice value', 'Holdings', 'milestone', 'learning', 'See all activity'].map((w) => txt.indexOf(w)).join(',')
  })
  const idx = order.split(',').map(Number)
  check(idx.every((v) => v >= 0) && idx.every((v, i) => i === 0 || v > idx[i - 1]), 'Home order: total/change/chart, holdings, teen snapshot, "See all activity"', order)
  check(await seen(p.locator('#value').getByText('Practice money')), 'Home value card says "Practice money"')
  await axe(p, 'parent Home')
  await shot(p, 's6-02-home')
  await chip.click()
  await p.getByRole('dialog', { name: 'Practice wallet' }).waitFor()
  await p.getByRole('button', { name: 'Add practice money' }).click()
  await p.getByRole('button', { name: '$500' }).click()
  await p.getByRole('button', { name: 'Add $500.00' }).click()
  check(await seen(p.getByRole('dialog').getByText('$500.00').first()), 'wallet sheet: "Add practice money" adds $500')
  await axe(p, 'wallet sheet')
  await shot(p, 's6-03-wallet')
  await p.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click()
  check(await seen(p.getByRole('button', { name: /Practice wallet for Mia: \$500\.00 free/ })), 'wallet chip now shows $500.00')

  // ---------------- Activity
  await p.getByRole('link', { name: /^Activity/ }).click()
  await p.getByRole('heading', { name: 'Activity' }).waitFor()
  const dep = p.getByRole('button', { name: /Deposit · To wallet.*by Sam.*\$500\.00/ })
  check(await seen(dep), 'Activity: "Deposit · To wallet", by Sam, $500.00')
  check(await seen(p.getByRole('heading', { name: /^\d{1,2} [A-Z]{3} \d{4}$/ })), 'Activity: Sydney date heading like "5 DEC 2026"')
  check(await seen(p.getByRole('button', { name: /Teen added · Mia/ })) || await seen(p.getByRole('button', { name: /Mia/ })), 'Activity: the teen being added is listed')
  await axe(p, 'Activity')
  await shot(p, 's6-04-activity')
  // live: a parent shout-out appears without a refresh? (shout-out from the teen) → use a module-free path: teen
  // can't move money, so the parent adds money on a second tab and this page must update by itself.
  const p2 = await pctx.newPage()
  await p2.goto(`${APP}/parent`)
  await p2.getByRole('button', { name: /Practice wallet for Mia/ }).click()
  await p2.getByRole('button', { name: 'Add practice money' }).click()
  await p2.getByLabel('Amount to add ($)').fill('125')
  await p2.getByRole('button', { name: 'Add $125.00' }).click()
  await p2.getByText(/\$625\.00/).first().waitFor()
  await p2.close()
  const t0 = Date.now()
  const live = await seen(p.getByRole('button', { name: /Deposit · To wallet.*\$125\.00/ }), 8000)
  check(live, `Activity updates live (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
  // chips
  await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Tasks' }).click()
  await p.waitForTimeout(1500)
  check(!(await p.getByRole('button', { name: /Deposit · To wallet/ }).count()), 'Tasks chip hides deposits')
  await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Money' }).click()
  check(await seen(p.getByRole('button', { name: /Deposit · To wallet/ })), 'Money chip shows deposits')
  await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'All' }).click()
  await p.getByLabel('Search activity').fill('125')
  await p.waitForTimeout(1500)
  check(await p.getByRole('button', { name: /Deposit · To wallet/ }).count() === 1, 'search "125" finds just the $125 deposit')
  await p.getByLabel('Search activity').fill('zzzz-nothing')
  check(await seen(p.getByText('Nothing matches. Try another word or filter.')), 'search with no match: empty state')
  await p.getByLabel('Search activity').fill('')
  await p.getByRole('button', { name: /Deposit · To wallet.*\$500\.00/ }).click()
  const det = p.getByRole('dialog')
  check(await seen(det.getByText('$500.00').first()) && await seen(det.getByText(/Sam/).first()), 'tapping a row opens its details (read-only)')
  check(!(await det.getByRole('button', { name: /Delete|Edit|Undo/ }).count()), 'details have no edit or delete')
  await axe(p, 'Activity details')
  await shot(p, 's6-05-details')
  await det.getByRole('button', { name: 'Close' }).last().click()

  // ---------------- account menu
  await p.getByRole('link', { name: /^Home/ }).click()
  await p.getByRole('link', { name: 'Account menu' }).click()
  await p.getByRole('heading', { name: 'Account', level: 1 }).waitFor()
  for (const g of ['Family', 'Account', 'Documents and Disclosures', 'More']) check(await seen(p.getByRole('heading', { name: g, level: 2 })), `account menu: "${g}" group`)
  for (const item of ['Your details', 'Security', "Delete our family's data", 'Privacy policy', 'Teen privacy guide', 'Feedback', 'Help']) {
    check(await seen(p.getByRole(item === 'Feedback' ? 'button' : 'link', { name: new RegExp(item.replace(/[()']/g, '.')) }).first()), `account menu: ${item}`)
  }
  check(await seen(p.getByRole('button', { name: 'Log out' })) && await seen(p.getByText(/App version \d/)), 'account menu: Log out and the app version')
  await axe(p, 'Account menu')
  await shot(p, 's6-06-account')
  await p.getByRole('button', { name: /Switch or add a teen/ }).click()
  check(await seen(p.getByRole('dialog', { name: 'Switch or add a teen' }).getByRole('button', { name: /Mia/ })) && await seen(p.getByRole('dialog').getByRole('button', { name: 'Add a teen' })), 'teen switcher lists Mia and "Add a teen"')
  await axe(p, 'teen switcher')
  await p.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click()
  await p.getByRole('link', { name: /Your details/ }).click()
  await axe(p, 'Your details')
  await p.goto(`${APP}/parent/account/security`)
  check(await seen(p.getByLabel('New password')), 'Security: change password')
  await axe(p, 'Security')
  for (const [path, name] of [['/parent/invest', 'Invest'], ['/parent/approvals', 'Approvals'], ['/parent/family', 'Family settings'], ['/parent/teens', 'Your teens']]) {
    await p.goto(`${APP}${path}`)
    await p.locator('h1').first().waitFor()
    await axe(p, name)
  }

  // ---------------- offline banner
  await p.goto(`${APP}/parent`)
  await p.getByRole('heading', { name: /^Hi Sam/ }).waitFor()
  await pctx.setOffline(true)
  check(await seen(p.getByText("You're offline — changes will sync when you're back.")), 'offline: banner shown')
  await shot(p, 's6-07-offline')
  await pctx.setOffline(false)
  check(await p.getByText("You're offline").waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false), 'back online: banner goes')

  // ---------------- owner screen is owners only
  await p.goto(`${APP}/owner`)
  await p.waitForTimeout(2000)
  check(!p.url().includes('/owner') && !(await p.getByRole('heading', { name: 'Owner' }).count()), 'a parent opening /owner is sent away')
  await t.goto(`${APP}/owner`)
  await t.waitForTimeout(2000)
  check(!t.url().includes('/owner'), 'a teen opening /owner is sent away')
  const ownerRpc = await p.evaluate(async () => {
    const k = Object.keys(localStorage).find((x) => x.includes('auth-token'))
    return k ? 'has-session' : 'none'
  })
  check(ownerRpc === 'has-session', 'parent still signed in after the owner redirect')

  // ---------------- delete our family's data
  if (process.env.SKIP_DELETE) {
    console.log('SKIP_DELETE set: delete step skipped')
  } else {
    await p.goto(`${APP}/parent/account/delete`)
    await p.getByRole('heading', { name: "Delete our family's data" }).waitFor()
    await axe(p, 'Delete our family\'s data')
    const fname = (await p.getByLabel(/Type your family name to confirm/).evaluate((el) => document.querySelector(`label[for="${el.id}"]`)?.textContent ?? '')).split(': ').slice(1).join(': ').trim()
    await p.getByLabel('Your password').fill(PW)
    await p.getByLabel(/6-digit code/).fill('000000')
    await p.getByLabel(/Type your family name/).fill('Wrong name')
    check(await p.getByRole('button', { name: 'Delete everything for our family' }).isDisabled(), 'delete button stays off until the family name matches')
    await p.getByLabel(/Type your family name/).fill(fname)
    await p.getByRole('button', { name: 'Delete everything for our family' }).click()
    check(await seen(p.getByRole('alert')), 'a wrong authenticator code is refused', fname)
    // a fresh 30-second window so the code isn't the one used at sign-in
    while (Math.floor(Date.now() / 30000) === usedWindow) await p.waitForTimeout(1000)
    await p.getByLabel('Your password').fill(PW)
    await p.getByLabel(/6-digit code/).fill(totp(secret))
    await shot(p, 's6-08-delete')
    await p.getByRole('button', { name: 'Delete everything for our family' }).click()
    await p.waitForURL(/\?deleted=1/, { timeout: 20000 })
    check(await seen(p.getByText(/deleted/i)), 'after deleting: start screen says the family data was deleted')
    await p.goto(`${APP}/parent`)
    await p.waitForTimeout(2500)
    check(!p.url().includes('/parent') || p.url().includes('/login'), 'parent phone is signed out')
    await t.goto(`${APP}/teen`)
    await t.waitForTimeout(4000)
    check(!/\/teen(\/|$)/.test(new URL(t.url()).pathname) || await seen(t.getByText(/Welcome back|deleted/i), 3000), 'teen phone is signed out too', t.url())
    await p.goto(`${APP}/parent/login`)
    await p.getByLabel('Email').fill(EMAIL)
    await p.getByLabel('Password').fill(PW)
    await p.getByRole('button', { name: 'Log in' }).click()
    check(await seen(p.getByRole('alert')), 'the deleted parent can no longer log in')
    console.log(`DELETED_EMAIL ${EMAIL}`)
  }
} catch (e) {
  check(false, 'browser flow crashed', e.message.split('\n')[0])
  await shot(p, 'zz-parent-error')
  await shot(t, 'zz-teen-error')
}
check(errors.length === 0, 'no page errors', errors.slice(0, 3).join(' | '))
await browser.close()
if (axeFails.length) console.log('\naxe problems:\n' + axeFails.join('\n'))
const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} passed`)
process.exit(passed === results.length ? 0 : 1)
