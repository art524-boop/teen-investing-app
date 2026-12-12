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

/** A browser context already signed in with `session` (intro screens marked as seen). */
export async function signedIn(browser, session, opts = {}) {
  const { url } = env()
  const storageKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
  const ctx = await browser.newContext(opts)
  await ctx.addInitScript(([k, v]) => {
    try { localStorage.setItem(k, v); localStorage.setItem('intro-seen:parent', '1'); localStorage.setItem('intro-seen:teen', '1') } catch { /* private mode */ }
  }, [storageKey, JSON.stringify(session)])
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
