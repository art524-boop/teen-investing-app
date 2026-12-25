// A lean Supabase client: sign-in (auth-js) and the database API (postgrest-js) load with the app;
// the live connection (realtime-js) loads on first use, after the first screen is drawn.
// Storage and the rest of supabase-js aren't used, so they aren't downloaded at all.
// It keeps supabase-js's storage key, so anyone already signed in stays signed in.
import { offline, offlineWords } from './net'
import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
import { clearPhone } from './device'
import type { RealtimeChannel, RealtimeClient } from '@supabase/realtime-js'

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string
export const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

if (!SUPABASE_URL || !SUPABASE_KEY) {
  // Shown in the console only; the app renders a friendly message (see App.tsx).
  console.error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env.')
}

const URL_ = (SUPABASE_URL || 'http://localhost').replace(/\/+$/, '')
const KEY = SUPABASE_KEY || 'missing'

// A password-reset link that lands anywhere but /parent/reset (e.g. on the home page, when the
// site address is used instead of the reset page) is moved there before sign-in reads it.
if (typeof window !== 'undefined' && /(^|[#&])type=recovery(&|$)/.test(window.location.hash) && window.location.pathname !== '/parent/reset') {
  window.history.replaceState(window.history.state, '', `/parent/reset${window.location.hash}`)
}
// An expired or used link comes back with an error in the address; sign-in clears it, so keep it
// for the reset page to explain.
if (typeof window !== 'undefined' && /(^|[#&?])error_code=/.test(window.location.hash + window.location.search)) {
  const p = new URLSearchParams(window.location.hash.slice(1) || window.location.search.slice(1))
  ;(window as unknown as { __linkError?: string }).__linkError = p.get('error_code') ?? p.get('error') ?? 'error'
  if (window.location.pathname === '/' || window.location.pathname === '') window.history.replaceState(window.history.state, '', `/parent/reset${window.location.hash}`)
}

const auth = new AuthClient({
  url: `${URL_}/auth/v1`,
  headers: { Authorization: `Bearer ${KEY}`, apikey: KEY },
  storageKey: `sb-${new URL(URL_).hostname.split('.')[0]}-auth-token`,
  persistSession: true, // remembers who is signed in on this phone
  autoRefreshToken: true,
  detectSessionInUrl: true, // picks up the email-confirmation link
})

/** Where a server function answers. Always Sydney, next to the database, wherever the phone is. (In the address, not a
 *  header: a header would need every function's permission first.) */
export const functionUrl = (name: string) => `${URL_}/functions/v1/${name}?forceFunctionRegion=ap-southeast-2`

// Stage 13 Part G: a short timeline of this page's requests (step name and time only, no ids or
// data), sent with a "slow open" report so a rare slow start can be traced. Last 60 steps.
const timeline: { t: number; e: string }[] = []
export function markStep(e: string) {
  timeline.push({ t: Math.round(performance.now()), e: e.slice(0, 60) })
  if (timeline.length > 60) timeline.shift()
}
export const requestTimeline = () => timeline.slice()
const stepName = (input: RequestInfo | URL, method: string) => {
  const u = String(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  const path = u.replace(URL_, '').split('?')[0].replace(/^\/rest\/v1\//, '').replace(/^\/functions\/v1\//, 'fn/')
  return `${method} ${path}`
}

const sessionToken = async () => {
  const t0 = performance.now()
  const token = (await auth.getSession()).data.session?.access_token ?? null
  if (performance.now() - t0 > 300) markStep(`session ${Math.round(performance.now() - t0)}ms`)
  return token
}

// Stage 13 Part F: money and approval calls need the parent PIN entered in the last 5 minutes. The
// server says so with hint "pin_required"; the parent area registers a handler that asks for the
// PIN (true = unlocked), and the call is sent again once.
let pinHandler: (() => Promise<boolean>) | null = null
export function onPinRequired(fn: (() => Promise<boolean>) | null) { pinHandler = fn }
/** Ask for the PIN (Edge Function calls use this too). False when nobody can ask. */
export const askPin = async () => { const ask = await waitForPinHandler(4000); return ask ? ask() : false }
// Stage 14: account opening needs a recent unlock. A parent without a PIN is asked for their
// authenticator code instead (hint "totp_required"); the call is sent again once it's verified.
let totpHandler: (() => Promise<boolean>) | null = null
export function onTotpRequired(fn: (() => Promise<boolean>) | null) { totpHandler = fn }
/** The PIN handler, waiting up to `ms` for the parent area to register it (null if it never does). */
async function waitForPinHandler(ms: number): Promise<(() => Promise<boolean>) | null> {
  for (let waited = 0; !pinHandler && waited < ms; waited += 100) await new Promise((r) => setTimeout(r, 100))
  return pinHandler
}

// Stage 13 Part E: after a change that can notify someone, wake the push sender (it also runs
// every minute on the server, so this only makes it quicker).
const PUSHY = /\/rest\/v1\/(rpc\/(decide_submission|decide_shoutout|decide_module_credit|decide_idea|approve_milestone|approve_all|invest_now|request_deposit|submit_quiz)|task_submissions|task_ideas|shoutouts)(\?|$)/
let nudgeTimer: number | undefined
function nudgePush() {
  window.clearTimeout(nudgeTimer)
  nudgeTimer = window.setTimeout(() => {
    void fetch(functionUrl('push-dispatch'), { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: '{}' }).catch(() => {})
  }, 1500)
}

// A log-out someone chose here is expected. Any other end of the session (another phone logged this
// one out, or the password changed) is explained at the log-in screen.
let leaving = false, chosen = false
const endSession = auth.signOut.bind(auth)
auth.signOut = (o) => { chosen = true; return endSession(o) }
auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN') { chosen = false; try { sessionStorage.removeItem('logged-out') } catch { /* private mode */ } }
  if (event === 'SIGNED_OUT' && !chosen && /^\/(parent|teen|owner)(?!\/(login|join|signup|forgot|reset))/.test(window.location.pathname)) signedOutElsewhere()
})
function signedOutElsewhere() {
  if (leaving) return
  leaving = true
  const teen = window.location.pathname.startsWith('/teen')
  void sessionToken().then(async (t) => {
    let role = teen ? 'teen' : ''
    try { role = JSON.parse(atob((t ?? '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).app_metadata?.role ?? role } catch { /* no token left */ }
    // First, so nothing stays behind if the page is reloaded or left half way.
    const clear = () => { clearPhone(); try { sessionStorage.setItem('logged-out', '1') } catch { /* private mode */ } }
    clear()
    await auth.signOut({ scope: 'local' }).catch(() => {})
    clear() // the reason has to outlast this too: the page may be reloaded before it reaches the login
    window.location.replace(role === 'teen' ? '/teen/login?out=1' : '/parent/login?out=1')
  })
}

/** Every database call carries the signed-in user's token (or the publishable key when signed out). */
const authFetch: typeof fetch = async (input, init) => {
  const send = async () => {
    const token = await sessionToken()
    const headers = new Headers(init?.headers)
    if (!headers.has('apikey')) headers.set('apikey', KEY)
    if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${token ?? KEY}`)
    return fetch(input, { ...init, headers })
  }
  const name = stepName(input, init?.method ?? 'GET')
  // Offline: answer at once. Nothing waits to be sent later.
  if (offline() && (init?.method ?? 'GET') !== 'GET') return new Response(JSON.stringify({ message: offlineWords(name), hint: 'offline', code: 'offline' }), { status: 503, headers: { 'Content-Type': 'application/json' } })
  markStep(`${name} start`)
  let res: Response
  try { res = await send() } catch (e) { markStep(`${name} failed`); throw e }
  markStep(`${name} ${res.status}`)
  // Logged out from another phone, or the password changed: start again at the log-in screen.
  if (res.status === 401) {
    const body = await res.clone().json().catch(() => null) as { hint?: string } | null
    if (body?.hint === 'signed_out') signedOutElsewhere()
  }
  if (res.status === 403) {
    const body = await res.clone().json().catch(() => null) as { hint?: string } | null
    if (body?.hint === 'totp_required') {
      for (let waited = 0; !totpHandler && waited < 4000; waited += 100) await new Promise((r) => setTimeout(r, 100))
      if (totpHandler && await totpHandler()) res = await send()
    }
    else if (body?.hint === 'pin_required') {
      // Tapped in the first moment after the page opened: the parent area may still be loading the PIN
      // status, so give it a few seconds to be ready to ask rather than showing the raw refusal.
      const ask = await waitForPinHandler(4000)
      if (ask && await ask()) res = await send()
    }
    // Stage 13b: the server's PIN check failed for a parent with a PIN, so it refused the call. The
    // screen shows the server's message ("Something went wrong. Try again."); log the step name only.
    else if (body?.hint === 'pin_check_failed') void import('./errors').then((m) => m.reportError(`pin check failed: ${name}`, 'server'))
  }
  if (res.ok && (init?.method ?? 'GET') !== 'GET' && PUSHY.test(String(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url))) nudgePush()
  return res
}

const rest = new PostgrestClient(`${URL_}/rest/v1`, { fetch: authFetch })

let rt: Promise<RealtimeClient> | null = null
let rtToken: string | null | undefined

// The live connection isn't needed to draw the first screen, so its code loads afterwards:
// once the first data has loaded (firstScreenDone), or after 3 seconds at the latest.
let release: () => void = () => {}
const firstScreen = new Promise<void>((r) => { release = r; window.setTimeout(r, 3000) })
export const firstScreenDone = () => release()

/** The live connection, created on first use. */
export function realtime(): Promise<RealtimeClient> {
  rt ??= firstScreen.then(() => import('@supabase/realtime-js')).then(async ({ RealtimeClient }) => {
    const client = new RealtimeClient(`${URL_.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: KEY } })
    rtToken = await sessionToken()
    await client.setAuth(rtToken ?? KEY)
    return client
  })
  return rt
}

// Keep the live connection on the current token: sign-in, refresh, and the parent's
// authenticator step (which upgrades the token) all hand it the new one.
auth.onAuthStateChange((event, session) => {
  if (!rt) return
  const token = session?.access_token ?? null
  if (event === 'SIGNED_OUT') { rtToken = null; void rt.then((c) => c.setAuth(KEY)); return }
  if (token && token !== rtToken) { rtToken = token; void rt.then((c) => c.setAuth(token)) }
})

let channelSeq = 0
/**
 * Subscribe to a channel once the live connection is ready. Returns a function that removes it.
 * `setup` adds the listeners and calls subscribe().
 */
export function liveChannel(name: string, setup: (ch: RealtimeChannel) => void): () => void {
  let gone = false
  let ch: RealtimeChannel | null = null
  // A unique name per subscription: the client hands back an existing channel with the same name,
  // and one still closing (a screen left and opened again quickly) can't take new listeners.
  const topic = `${name}:${++channelSeq}`
  void realtime().then((c) => {
    if (gone) return
    ch = c.channel(topic)
    setup(ch)
  })
  return () => {
    gone = true
    if (ch) void realtime().then((c) => c.removeChannel(ch!))
  }
}

export const supabase = {
  auth,
  from: rest.from.bind(rest),
  rpc: rest.rpc.bind(rest),
}

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY)
