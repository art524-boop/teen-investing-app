// A lean Supabase client: sign-in (auth-js) and the database API (postgrest-js) load with the app;
// the live connection (realtime-js) loads on first use, after the first screen is drawn.
// Storage and the rest of supabase-js aren't used, so they aren't downloaded at all.
// It keeps supabase-js's storage key, so anyone already signed in stays signed in.
import { AuthClient } from '@supabase/auth-js'
import { PostgrestClient } from '@supabase/postgrest-js'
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

const sessionToken = async () => (await auth.getSession()).data.session?.access_token ?? null

/** Every database call carries the signed-in user's token (or the publishable key when signed out). */
const authFetch: typeof fetch = async (input, init) => {
  const token = await sessionToken()
  const headers = new Headers(init?.headers)
  if (!headers.has('apikey')) headers.set('apikey', KEY)
  if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${token ?? KEY}`)
  return fetch(input, { ...init, headers })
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
