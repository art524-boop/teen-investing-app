// Stage 15e, in the browser on the local copy: the public pages, asking for an invitation (off, on,
// confirmed and deleted from the emailed links), the owner's list, link previews, and an automatic
// accessibility check. Local copy only.   E2E_OWNER = a fresh owner login; the runner makes one.
import './lib/guard.mjs'
import fs from 'node:fs'
import { chromium } from 'playwright'
import { sql, totp } from './lib/family.mjs'

const APP = process.env.APP ?? 'http://localhost:4190', MAIL = process.env.MAIL_URL ?? 'http://127.0.0.1:54324'
let bad = 0
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${what}${ok || !more ? '' : `  -> ${String(more).slice(0, 700)}`}`) }
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
const errs = []
const open = async (viewport = { width: 360, height: 780 }) => {
  const p = await (await b.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' })).newPage()
  p.setDefaultTimeout(12000)
  p.on('console', (m) => { if (m.type() === 'error' && !/status of (400|401|403|422|429)/.test(m.text())) errs.push(`${new URL(p.url()).pathname}: ${m.text().slice(0, 160)}`) })
  p.on('pageerror', (e) => errs.push(`${p.url()}: ${String(e).slice(0, 160)}`))
  return p
}
const seen = (l, t = 12000) => l.first().waitFor({ state: 'visible', timeout: t }).then(() => true, () => false)
const axe = fs.readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
const setting = (on) => sql(`update public.app_settings set value = ${on} where key = 'invitations_open'`)
process.on('exit', () => { try { setting(0) } catch { /* the check below has the answer */ } })
setting(0)

/* ------------------------------------------------------------------ the pages */
const p = await open(), wide = await open({ width: 1280, height: 900 })
const words = {}
for (const [path, h1] of [['/how-it-works', 'How it works'], ['/safety', 'Safety'], ['/cost', 'What it costs'], ['/about', 'About us'], ['/invitation', 'Ask for an invitation']]) {
  for (const pg of [p, wide]) {
    await pg.goto(APP + path)
    if (!await seen(pg.getByRole('heading', { level: 1, name: h1 }))) { check(false, `${path} opens`); continue }
    if (await pg.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) errs.push(`${path}: scrolls sideways`)
    await pg.evaluate(axe)
    const r = await pg.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'] }))
    if (r.violations.length) errs.push(`${path}: ${r.violations.map((v) => `${v.id} ${v.nodes[0].target}`).join('; ')}`)
  }
  words[path] = await p.locator('main').last().innerText()
}
const every = Object.values(words).join('\n')
check(Object.values(words).every((w) => /not financial advice/i.test(w)), 'every public page says it is general information, not advice')
check(!/guaranteed return|risk[- ]free|best app|trusted by|\d+% (a|per) year return|thousands of families/i.test(every), 'no return promises, rankings or user numbers')
check(['/safety', '/about'].every((p) => /doesn’t hold an Australian financial services licence yet/.test(words[p])) && !Object.values(words).some((w) => /\[Lic/.test(w)), 'no licence is said in plain words, with no blanks')
check(Object.entries(words).every(([, w]) => /Example prices\. No real money moves yet\./.test(w)), 'every public page says that prices are examples', Object.entries(words).filter(([, w]) => !/Example prices/.test(w)).map(([p]) => p).join())
check(/never ask/i.test(words['/safety']) && /scamwatch/i.test(words['/safety']), 'the scam card says what we never ask for')
await p.goto(`${APP}/how-it-works`)
await p.getByRole('navigation', { name: 'About the app' }).getByRole('link', { name: 'Safety' }).focus(); await p.keyboard.press('Enter')
check(await seen(p.getByRole('heading', { level: 1, name: 'Safety' })), 'the menu works from the keyboard')

/* ------------------------------------------------------------------ link previews */
const html = await (await p.request.get(APP)).text()
const og = (k) => html.match(new RegExp(`property="og:${k}" content="([^"]*)"`))?.[1] ?? ''
const pic = await p.request.get(APP + new URL(og('image')).pathname)
check(og('title') && og('description') && pic.ok() && /png/.test(pic.headers()['content-type']), 'a shared link has a title, a line and a picture', og('image'))
check(/name="robots" content="noindex/.test(html), 'search engines are asked to stay away until the site is listed')

/* ------------------------------------------------------------------ asking for an invitation */
await p.goto(`${APP}/invitation`)
check(await seen(p.locator('#inv-closed')) && await p.locator('#inv-email').count() === 0, 'switched off: no form, and it says so')
await p.goto(`${APP}/parent/signup`)
setting(1)
sql("update private.invitation_requests set network = '' where email like 'e2e-ask-%'") // earlier runs don't use up today's five
const who = `e2e-ask-${Date.now()}@mail-catcher.dev` // the app never writes to reserved test domains; the local mailbox takes any address
await p.goto(`${APP}/invitation`)
await seen(p.locator('#inv-email'))
await p.locator('#inv-email').fill(who)
await p.locator('#inv-send').click()
check(await seen(p.getByRole('alert').filter({ hasText: /18 or over/ })), 'on: it asks for an adult before anything is saved')
await p.getByLabel(/18 or over/).check(); await p.getByLabel(/Email me about/).check()
await p.locator('#inv-send').click()
check(await seen(p.locator('#inv-done')), 'on: "Check your email"')
const mail = async () => {
  // On the local copy nothing calls the sender by itself, so ask it to send what's waiting (50 at a time).
  for (let i = 0; i < 40; i++) {
    if (i % 8 === 0) await fetch(`${process.env.VITE_SUPABASE_URL}/functions/v1/email-dispatch`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const l = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${who}"`)}`)).json()
    if (l.messages?.[0]) return (await (await fetch(`${MAIL}/api/v1/message/${l.messages[0].ID}`)).json()).HTML
    await new Promise((r) => setTimeout(r, 250))
  }
  return ''
}
const html2 = (await mail()).replaceAll('&amp;', '&')
const [link, gone] = ['confirm', 'remove'].map((d) => html2.match(new RegExp(`/invitation\\?do=${d}&k=[0-9a-f-]{36}`))?.[0])
check(!!link && />Confirm my email</.test(html2) && !/about your account/.test(html2), 'the email arrives with a confirm button, in the right words')
check(!!gone, '…and a link to delete the address')

const own = await open()
await own.goto(`${APP}/parent/login`)
await own.getByLabel('Email').fill(process.env.E2E_OWNER); await own.getByLabel('Password').fill(process.env.E2E_PASSWORD)
await own.getByRole('button', { name: 'Log in' }).click()
await own.locator('.secret').first().waitFor()
await own.getByLabel(/6-digit code/).fill(totp((await own.locator('.secret').first().textContent()).trim()))
await own.getByRole('button', { name: 'Continue' }).click()
await own.waitForURL('**/owner**').catch(() => {})
const tab = async () => { await own.getByLabel('Section', { exact: true }).selectOption('invite codes'); await seen(own.locator('#invitations')) }
await tab()
check(!(await own.locator('#invitations').innerText()).includes(who), 'the owner does not see an address before it is confirmed')
await p.goto(APP + link)
await p.locator('#inv-link').click()
check(await seen(p.locator('#inv-confirmed')), 'the emailed link confirms it, after a tap')
await own.reload(); await tab()
const row = own.locator('#invitations .act', { hasText: who })
check(await seen(row), 'now the owner sees the request')
await row.getByRole('button').click()
check(await row.waitFor({ state: 'detached' }).then(() => true, () => false), 'and marks it as answered')
await p.goto(APP + gone)
await p.locator('#inv-link').click()
check(await seen(p.locator('#inv-removed')) && sql(`select (select count(*) from private.invitation_requests where email = '${who}') + (select count(*) from private.email_outbox where to_email = '${who}')`) === '0', 'the other link deletes the email for good')
await p.goto(APP + link)
await p.locator('#inv-link').click()
check(await seen(p.getByText('already been used')), 'an old link says so')

check(!errs.length, 'no errors, sideways scrolling or accessibility faults', errs.join('\n'))
await b.close()
console.log(bad ? `\n${bad} checks FAILED` : '\nAll checks passed')
process.exit(bad ? 1 : 0)
