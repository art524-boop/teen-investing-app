// Part A check: an open app moves onto a new release by itself.
// Run: node tests/e2e/stage4-update.mjs   (builds and serves the app itself on port 4174)
import './lib/guard.mjs'
import { chromium } from '@playwright/test'
import { execSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const PORT = 4174
const URL = `http://localhost:${PORT}`
let pass = 0, fail = 0
const ok = (c, m) => { c ? pass++ : fail++; console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`) }
// Its own output folder, so other suites can keep using dist while this one rebuilds.
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'stage4-update-'))
const build = () => execSync(`npx vite build --outDir ${OUT} --emptyOutDir`, { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

build()
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock', '--outDir', OUT], { stdio: 'ignore', detached: true })
// npx starts another process: stop both, or the next run talks to this one's old build.
process.on('exit', () => { try { process.kill(-server.pid) } catch { /* already gone */ } })
for (let i = 0; i < 100; i++) { // wait (up to 20 s) until the preview server answers
  if (await fetch(URL).then((r) => r.ok, () => false)) break
  await sleep(200)
}
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined })
try {
  const page = await browser.newPage()
  const version = () => page.evaluate(() => document.documentElement.dataset.version)
  const comeBack = () => page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const waitVersionChange = async (from, ms = 15000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      try { const v = await version(); if (v && v !== from) return v } catch { /* reloading */ }
      await sleep(200)
    }
    return from
  }

  await page.goto(`${URL}/privacy`)
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 })
  const v1 = await version()
  ok(!!v1, `first version loaded (${v1})`)

  // 1. Not busy: coming back to the app reloads onto the new release by itself.
  await sleep(1100); build()
  await comeBack()
  const v2 = await waitVersionChange(v1)
  ok(v2 !== v1, `came back to the app → new version without tapping (${v2})`)
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 })

  // 2. Busy (typing): no reload, banner shows, one tap updates.
  await page.goto(`${URL}/parent/login`)
  await page.getByLabel('Email').focus()
  await page.keyboard.type('half-typed@')
  await sleep(1100); build()
  await comeBack()
  await page.getByRole('button', { name: 'Update' }).waitFor({ timeout: 15000 })
  ok(await page.getByText('New version ready').isVisible(), 'mid-form → "New version ready — Update" banner')
  ok((await version()) === v2 && (await page.getByLabel('Email').inputValue()) === 'half-typed@', 'mid-form → no automatic reload, typing kept')
  await page.getByRole('button', { name: 'Update' }).click()
  const v3 = await waitVersionChange(v2)
  ok(v3 !== v2, `one tap on Update → new version (${v3})`)

  // 3. Banner waiting, then a screen change reloads automatically.
  await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 15000 })
  await page.getByLabel('Email').focus()
  await sleep(1100); build()
  await comeBack()
  await page.getByRole('button', { name: 'Update' }).waitFor({ timeout: 15000 })
  await page.getByLabel('Email').blur()
  await page.evaluate(() => { history.pushState({}, '', '/privacy'); dispatchEvent(new PopStateEvent('popstate')) })
  const v4 = await waitVersionChange(v3)
  ok(v4 !== v3, `next screen change → new version (${v4})`)
  // Stage 8: screens are separate chunks. Old chunk files are gone after a release; the app must
  // reload onto the new one instead of showing "Something went wrong".
  await page.getByRole('heading', { level: 1 }).first().waitFor()
  ok(!(await page.getByText('Something went wrong').count()) && page.url().endsWith('/privacy'), 'a screen from the old release opens fine after the update (no error screen)')

  // 4. Cache headers (Netlify) are in netlify.toml.
  const toml = (await import('node:fs')).readFileSync('netlify.toml', 'utf8')
  for (const f of ['/index.html', '/sw.js', '/manifest.webmanifest']) ok(new RegExp(`for = "${f.replace('.', '\\.')}"\\s*\\n\\s*\\[headers.values\\]\\s*\\n\\s*Cache-Control = "no-cache"`).test(toml), `${f} served no-cache`)
  ok(/for = "\/assets\/\*"\s*\n\s*\[headers.values\]\s*\n\s*Cache-Control = "public, max-age=31536000, immutable"/.test(toml), '/assets/* immutable for a year')
} finally {
  await browser.close()
  server.kill()
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exitCode = fail ? 1 : 0
}
