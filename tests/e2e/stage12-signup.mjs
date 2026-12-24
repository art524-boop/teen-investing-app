// Stage 12 Part B: sign-up made clear. Signed out only: the parent sign-up in 3 steps and the teen
// join in 3 steps (progress bar, step names, why-we-ask hints, errors and focus, Back keeps the
// data, axe on every step, 320×568 without sideways scrolling, landscape 844×390).
// Nothing is ever submitted: sign-up and teen-join calls are blocked, and the funnel counts are
// caught here (checked, never sent), so test runs don't count.
//
// Run: npm run build && npx vite preview --port 4181 --strictPort, then
//   APP=http://localhost:4181 [SHOTS=<folder>] node tests/e2e/stage12-signup.mjs
import './lib/guard.mjs'
import fs from 'node:fs'
import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'

const APP = process.env.APP ?? 'http://localhost:4173'
const SHOTS = process.env.SHOTS ?? 'shots-stage12'
fs.mkdirSync(SHOTS, { recursive: true })

let fails = 0
const check = (c, m, extra = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} | ${m}${extra && !c ? `\n       ${extra}` : ''}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium' })
const errors = []

async function open(w, h, path, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, reducedMotion: opts.reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  const tracked = []
  // Test browsers don't count in the funnel; this test turns counting on to check the calls (answered here).
  await ctx.addInitScript(() => { try { localStorage.setItem('track-in-tests', '1') } catch { /* */ } })
  const blocked = []
  await page.route('**/rest/v1/rpc/track_onboarding', async (route) => {
    try { tracked.push(JSON.parse(route.request().postData() ?? '{}')) } catch { tracked.push({}) }
    await route.fulfill({ status: 204, body: '' })
  })
  // Stage 14: sign-up starts with an invite code; the check is answered here with a dummy ticket.
  await page.route('**/functions/v1/signup-code', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ticket: 'test-ticket' }) }))
  await page.route(/\/auth\/v1\/signup|\/functions\/v1\/teen-join/, (route) => { blocked.push(route.request().url()); return route.abort() })
  page.on('pageerror', (e) => errors.push(`${w}×${h} ${path}: ${e.message}`))
  await page.goto(`${APP}${path}`)
  return { ctx, page, tracked, blocked }
}
const focusedIsHeading = (page, name) => page.waitForFunction((n) => { const a = document.activeElement; return a?.tagName === 'H1' && a.textContent.trim() === n }, name, { timeout: 3000 }).then(() => true, () => false)
async function axe(page, label) {
  // WCAG 2.1 A/AA and best practice. "region" is left out: the shared practice-money banner of every
  // full-screen flow (Flow in src/components/rd.tsx) sits above the landmarks on all such screens.
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).disableRules(['region']).analyze()
  check(r.violations.length === 0, `axe: no violations on ${label}`, r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`).join('\n       '))
}
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
const progressLabel = (page) => page.getByRole('progressbar').getAttribute('aria-label')
const stepNames = (page) => page.locator('ol.su-steps').getAttribute('aria-label')
// Step 1 of the parent sign-up (Stage 14): the invite code.
async function passCode(page) {
  await page.getByRole('heading', { name: 'Your invite code' }).waitFor({ timeout: 30000 })
  await page.getByRole('textbox', { name: 'Invite code' }).fill('ABCD2345')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('heading', { name: 'Create your family account' }).waitFor({ timeout: 15000 })
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })

// ------------------------------------------------------------------ 1. parent sign-up at 390×844
{
  const { ctx, page, tracked, blocked } = await open(390, 844, '/parent/signup')
  check(await page.getByRole('heading', { name: 'Your invite code' }).isVisible().catch(() => false) || await page.getByRole('heading', { name: 'Your invite code' }).waitFor({ timeout: 30000 }).then(() => true), 'sign-up starts with the invite code')
  await passCode(page)
  check(await page.getByText('Step 2 of 4', { exact: true }).isVisible(), 'sign-up shows "Step 2 of 4"')
  check(await progressLabel(page) === 'Step 2 of 4', 'progress bar is a progressbar "Step 2 of 4" for screen readers')
  check(await stepNames(page) === 'Step 2 of 4: You', 'step names: "Step 2 of 4: You"')
  check(await page.locator('ol.su-steps li[aria-current="step"]').textContent() === 'You', 'current step marked (aria-current)')
  check(await focusedIsHeading(page, 'Create your family account'), 'focus starts on the step heading')
  check(await page.getByText('Your teen sees this on approvals', { exact: false }).isVisible(), 'why-we-ask: Your name')
  check(await page.getByText('To log in and to reset your password. We never send marketing.').isVisible(), 'why-we-ask: Email')
  const nameDesc = await page.getByLabel('Your name').getAttribute('aria-describedby')
  check(!!nameDesc && (await page.locator(`[id="${nameDesc}"]`).textContent()).includes('approvals'), 'Your name hint is tied to the box (aria-describedby)')
  await shot(page, 'signup-1')
  await axe(page, 'sign-up step 1')

  // Errors: nothing filled in
  await page.getByRole('button', { name: 'Next' }).click()
  check(await page.getByText('Please fill in your name.').isVisible(), 'error: name missing')
  check(await page.getByText('Please enter your email address', { exact: false }).isVisible(), 'error: email missing')
  check(await page.getByLabel('Your name').evaluate((el) => el === document.activeElement), 'focus moves to the first problem (Your name)')
  check(await page.getByLabel('Your name').getAttribute('aria-invalid') === 'true', 'Your name marked invalid')
  check(await page.getByRole('heading', { name: 'Create your family account' }).isVisible(), 'still on step 1')
  await shot(page, 'signup-1-errors')
  await axe(page, 'sign-up step 1 with errors')
  await page.getByLabel('Your name').fill('Alex')
  await page.getByLabel('Email').fill('not-an-email')
  await page.getByRole('button', { name: 'Next' }).click()
  check(await page.getByLabel('Email').evaluate((el) => el === document.activeElement), 'bad email: focus moves to Email')
  await page.getByLabel('Email').fill('alex.test@example.com')
  await page.getByLabel('Email').press('Enter') // Enter works like Next

  // Step 2
  await page.getByRole('heading', { name: 'Your family' }).waitFor()
  check(await page.getByText('Step 3 of 4', { exact: true }).isVisible(), 'step 2: "Step 3 of 4"')
  check(await stepNames(page) === 'Step 3 of 4: Your family', 'step names: "Step 3 of 4: Your family"')
  check(await focusedIsHeading(page, 'Your family'), 'focus moves to the "Your family" heading')
  check(await page.getByText('Shown at the top of your teen\'s app', { exact: false }).isVisible(), 'why-we-ask: Family name')
  check(await page.locator('a[target=_blank]').first().evaluate((a) => a.textContent.includes('opens in a new tab')), 'privacy link says it opens in a new tab')
  await axe(page, 'sign-up step 2')
  await page.getByRole('button', { name: 'Next' }).click()
  check(await page.getByText('Please fill in your family name.').isVisible(), 'error: family name missing')
  check(await page.getByText('Please tick the box to agree to the privacy policy.').isVisible(), 'error: consent missing')
  check(await page.getByLabel('Family name').evaluate((el) => el === document.activeElement), 'focus moves to Family name')
  await page.getByLabel('Family name').fill('The Testers')
  await page.getByRole('button', { name: 'Next' }).click()
  check(await page.getByRole('checkbox').evaluate((el) => el === document.activeElement), 'consent unticked: focus moves to the tick box')
  await page.getByRole('checkbox').check()
  check(!(await page.getByText('Please tick the box to agree to the privacy policy.').isVisible()), 'ticking the box clears its message')
  await shot(page, 'signup-2')

  // Back keeps the data
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('heading', { name: 'Create your family account' }).waitFor()
  check(await page.getByLabel('Your name').inputValue() === 'Alex' && await page.getByLabel('Email').inputValue() === 'alex.test@example.com', 'Back to step 1 keeps name and email')
  check(await stepNames(page) === 'Step 2 of 4: You', 'Back: progress says step 1 again')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('heading', { name: 'Your family' }).waitFor()
  check(await page.getByLabel('Family name').inputValue() === 'The Testers' && await page.getByRole('checkbox').isChecked(), 'step 2 keeps family name and the tick')
  await page.getByRole('button', { name: 'Next' }).click()

  // Step 3 (never submitted)
  await page.getByRole('heading', { name: 'Secure your account' }).waitFor()
  check(await page.getByText('Step 4 of 4', { exact: true }).isVisible(), 'step 3: "Step 4 of 4"')
  check(await stepNames(page) === 'Step 4 of 4: Secure your account', 'step names: "Step 4 of 4: Secure your account"')
  check(await focusedIsHeading(page, 'Secure your account'), 'focus moves to the "Secure your account" heading')
  check(await page.getByText('At least 10 characters. Your password protects your family\'s account.').isVisible(), 'why-we-ask: Password')
  check(await page.getByRole('button', { name: 'Create account' }).isVisible(), 'Create account button on step 3')
  check(await page.locator('ol.su-steps li.done').count() === 3, 'steps 1 to 3 shown as done')
  await shot(page, 'signup-3')
  await axe(page, 'sign-up step 3')
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('heading', { name: 'Your family' }).waitFor()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('heading', { name: 'Secure your account' }).waitFor()
  const ev = tracked.map((t) => `${t.p_event}${t.p_step ? `:${t.p_step}` : ''}`)
  check(ev.join() === 'signup_started,signup_step:code,signup_step:you,signup_step:family,signup_step:secure' && tracked.every((t) => t.p_role === 'parent'),
    `funnel counts once per step, no personal data: ${ev.join(' · ')}`)
  check(tracked.every((t) => Object.keys(t).sort().join() === 'p_event,p_role,p_step'), 'funnel calls carry only event, role and step')
  check(blocked.length === 0, 'nothing submitted')
  await ctx.close()
}

// ------------------------------------------------------------------ 2. teen join at 390×844
{
  const { ctx, page, tracked, blocked } = await open(390, 844, '/teen/join', { reduced: true })
  await page.getByRole('heading', { name: 'Join your family' }).waitFor({ timeout: 30000 })
  check(await page.getByText('Step 1 of 3', { exact: true }).isVisible(), 'join shows "Step 1 of 3"')
  check(await progressLabel(page) === 'Step 1 of 3', 'join progressbar "Step 1 of 3"')
  check(await stepNames(page) === 'Step 1 of 3: Invite code', 'join step names: "Step 1 of 3: Invite code"')
  check((await page.locator('ol.su-steps li').allTextContents()).join('|') === 'Invite code|Username|PIN', 'join step labels: Invite code · Username · PIN')
  check(await page.getByText('Ask your parent for the 6-letter code from their app.').isVisible(), 'code one-liner')
  check(await focusedIsHeading(page, 'Join your family'), 'focus starts on the heading')
  await shot(page, 'join-1')
  await axe(page, 'join step 1')
  await page.getByRole('textbox', { name: 'Invite code' }).fill('ABC')
  await page.getByRole('button', { name: 'Next' }).click()
  check(await page.getByText('Invite codes are 6 letters and numbers', { exact: false }).isVisible(), 'invalid code: error shown')
  check(await page.waitForFunction(() => document.activeElement?.classList.contains('code-in') && document.activeElement.getAttribute('aria-invalid') === 'true', null, { timeout: 3000 }).then(() => true, () => false), 'invalid code: focus on the code box, marked invalid')
  await shot(page, 'join-1-error')
  await axe(page, 'join step 1 with error')
  await page.getByRole('textbox', { name: 'Invite code' }).fill('QWERTY') // well-formed, made up
  await page.getByRole('button', { name: 'Next' }).click()

  await page.getByRole('heading', { name: 'Choose a username' }).waitFor()
  check(await stepNames(page) === 'Step 2 of 3: Username', 'step names: "Step 2 of 3: Username"')
  check(await focusedIsHeading(page, 'Choose a username'), 'focus moves to the username heading')
  check(await page.getByText('Pick a name only you and your family will see. No real names needed.').isVisible(), 'username one-liner')
  await axe(page, 'join step 2')
  await page.getByRole('textbox', { name: 'Username' }).fill('ab')
  await page.getByRole('button', { name: 'Next' }).click()
  check(await page.getByText('Use 3 to 20 letters, numbers or underscores.').isVisible(), 'short username: error shown')
  await page.getByRole('textbox', { name: 'Username' }).fill('test_sprout')
  await shot(page, 'join-2')
  await page.getByRole('button', { name: 'Next' }).click()

  await page.getByRole('heading', { name: 'Choose a PIN' }).waitFor()
  check(await stepNames(page) === 'Step 3 of 3: PIN', 'step names: "Step 3 of 3: PIN"')
  check(await focusedIsHeading(page, 'Choose a PIN'), 'focus moves to the PIN heading')
  check(await page.getByText('6 digits you\'ll remember. Don\'t use your birthday.').isVisible(), 'PIN one-liner')
  check(await page.getByRole('button', { name: 'Join' }).isVisible(), 'Join button on the PIN step (not pressed)')
  await shot(page, 'join-3')
  await axe(page, 'join step 3')
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('heading', { name: 'Choose a username' }).waitFor()
  check(await page.getByRole('textbox', { name: 'Username' }).inputValue() === 'test_sprout', 'Back keeps the username')
  const ev = tracked.map((t) => `${t.p_event}${t.p_step ? `:${t.p_step}` : ''}`)
  check(ev.join() === 'join_started,join_step:username,join_step:pin' && tracked.every((t) => t.p_role === 'teen'), `join funnel counts: ${ev.join(' · ')}`)
  check(blocked.length === 0, 'nothing submitted')
  await ctx.close()
}

// ------------------------------------------------------------------ 3. small and landscape screens
for (const [w, h] of [[320, 568], [844, 390], [768, 1024]]) {
  for (const path of ['/parent/signup', '/teen/join']) {
    const { ctx, page } = await open(w, h, path)
    await page.getByRole('progressbar').waitFor({ timeout: 30000 })
    check(await noSideScroll(page), `${w}×${h} ${path}: no sideways scrolling (step 1)`)
    if (path === '/parent/signup') {
      await passCode(page)
      await page.getByLabel('Your name').fill('Alex')
      await page.getByLabel('Email').fill('alex.test@example.com')
      await page.getByRole('button', { name: 'Next' }).click()
      await page.getByRole('heading', { name: 'Your family' }).waitFor()
      check(await noSideScroll(page), `${w}×${h} ${path}: no sideways scrolling (step 2)`)
      // The fixed Next button must not cover the last control once scrolled to the end
      // (after the step heading has taken focus, which scrolls it into view).
      await focusedIsHeading(page, 'Your family')
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      const tick = await page.getByRole('checkbox').boundingBox()
      const foot = await page.locator('.rd-footer').boundingBox()
      check(!!tick && !!foot && tick.y + tick.height <= foot.y + 1, `${w}×${h}: footer doesn't cover the tick box`)
    }
    const small = await page.evaluate(() => [...document.querySelectorAll('button, a, input')].filter((el) => {
      const r = el.getBoundingClientRect(); return r.width && r.height && el.type !== 'checkbox' && el.closest('p, label') === null && (r.height < 44 || r.width < 44)
    }).map((el) => el.textContent || el.id))
    check(small.length === 0, `${w}×${h} ${path}: tap targets at least 44px`, small.join(', '))
    if (w === 320) await shot(page, `${path.split('/').pop()}-320`)
    if (w === 844) { await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: `${SHOTS}/${path.split('/').pop()}-844x390.png` }) }
    await ctx.close()
  }
}

await b.close()
check(errors.length === 0, 'no page errors', errors.join('\n       '))
if (fails) { console.log(`\n${fails} FAILED`); process.exit(1) }
console.log('\nALL PASSED')
