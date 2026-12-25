// Stage 11 test helper: open a private demo copy (never the shared demo family) and hand back
// parent and teen sessions for it. The demo code comes from DEMO_CODE (never stored in the repo);
// VISIT reuses a copy made earlier (24 hours), so repeated runs don't make new copies.
import fs from 'node:fs'

export function env() {
  const e = fs.existsSync('.env') ? Object.fromEntries(fs.readFileSync('.env', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] })) : {}
  return { url: process.env.VITE_SUPABASE_URL ?? e.VITE_SUPABASE_URL, key: process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? e.VITE_SUPABASE_PUBLISHABLE_KEY }
}

/** { session, visit } for `as` ('parent' | 'teen') in a private demo copy. */
export async function demoCopy(as, { code = process.env.DEMO_CODE, visit = process.env.VISIT } = {}) {
  const { url, key } = env()
  const body = visit ? { code, as, visit } : { code, as, copy: true }
  const r = await fetch(`${url}/functions/v1/demo-login`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify(body) })
  const j = await r.json()
  if (!r.ok || !j.session) throw new Error(`demo-login ${r.status}: ${j.error ?? j.message ?? 'no session'}`)
  return { session: j.session, visit: j.visit ?? visit }
}

/** A browser context already signed in with `session` (intro screens marked as seen; the "Set a PIN" offer too, unless askPin). */
export async function signedIn(browser, session, { askPin = false, ...opts } = {}) {
  const { url } = env()
  const storageKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(([k, v, ask]) => {
    try { localStorage.setItem(k, v); localStorage.setItem('intro-seen:parent', '1'); localStorage.setItem('intro-seen:teen', '1')
      if (!ask) localStorage.setItem(`pin-later:${JSON.parse(v).user.id}`, String(Date.now())) } catch { /* private mode */ }
  }, [storageKey, JSON.stringify(session), askPin])
  return ctx
}

/** Call a database function as the signed-in user. */
export async function rpcAs(session, fn, args = {}) {
  const { url, key } = env()
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(args) })
  const t = await r.text()
  if (!r.ok) throw new Error(`${fn} ${r.status}: ${t}`)
  return t ? JSON.parse(t) : null
}

/** The most recent past moment (at least an hour ago) when it was `hour`:00 in Sydney. Tests set
 *  the browser clock to it for day or night scenes; a past time keeps the sign-in token valid
 *  (a future clock would make it look expired and refresh it, signing other test windows out). */
export function sydneyPast(hour) {
  let t = Math.floor((Date.now() - 3600_000) / 3600_000) * 3600_000
  const h = (x) => Number(new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', hourCycle: 'h23' }).format(x))
  while (h(t) !== hour) t -= 3600_000
  return new Date(t)
}

/** Show the garden at `hour`:00 Sydney time. The app takes "now" from the server's clock (the
 *  market answer in invest_snapshot), so the test moves that answer, not the browser clock. */
export async function sceneTime(page, hour) {
  const base = sydneyPast(hour).getTime(), t0 = Date.now()
  await page.route(/\/rpc\/(invest_snapshot|market_snapshot|family_investments)$/, async (route) => {
    // The page can close while a load is on its way (the app also reads again when its live
    // connection joins): then there is nothing left to answer, so let it go quietly.
    try {
      const r = await route.fetch(); const j = await r.json()
      if (j?.market) j.market.now = new Date(base + Date.now() - t0).toISOString()
      await route.fulfill({ response: r, json: j })
    } catch { await route.continue().catch(() => {}) }
  })
}
