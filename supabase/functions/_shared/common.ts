// Shared helpers for the Stage 1 Edge Functions.
// Never log request bodies, PINs, passwords, tokens or TEEN_PIN_SECRET.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import { networkAddress, originAllowed, type OriginRules } from './network.ts'
import { pinDecision, type PinState } from './pinDecision.ts'

export const AVATARS = ['koala', 'kangaroo', 'turtle', 'owl', 'dolphin', 'fox', 'frog', 'sunflower', 'wombat', 'platypus', 'echidna', 'quoll', 'cockatoo', 'wattle'] as const

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

/** Websites that may call the functions. APP_ORIGINS adds a custom domain (comma separated). */
export const ORIGINS: OriginRules = {
  site: Deno.env.get('APP_SITE') ?? 'https://teeninvest8.netlify.app',
  extra: Deno.env.get('APP_ORIGINS'),
  local: /^http:\/\/(kong|localhost|127\.0\.0\.1|host\.docker\.internal|supabase_kong[\w-]*)(:|\/|$)/.test(SUPABASE_URL),
}
/** Where this copy is running. Every answer says so, so a check can prove it is Sydney (scripts/golive/regions.mjs). */
export const REGION = { 'x-fn-region': Deno.env.get('SB_REGION') ?? 'local' }
function corsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin && originAllowed(origin, ORIGINS) ? origin : ORIGINS.site,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-device-id',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
    ...REGION,
  }
}

/** Runs after the answer has been sent, so how long it takes can't be measured from outside. */
export function later(work: Promise<unknown>): void {
  const w = work.catch((e) => console.error('later:', String((e as { message?: string })?.message ?? 'failed')))
  const rt = (globalThis as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime
  if (rt) rt.waitUntil(w)
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) {
    super(message)
  }
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Wraps a handler: known websites only, CORS preflight, POST only, JSON body, errors as JSON. */
export function serve(handler: (req: Request, body: Record<string, unknown>) => Promise<Response>) {
  Deno.serve(async (req) => {
    const origin = req.headers.get('origin')
    const cors = corsHeaders(origin)
    if (!originAllowed(origin, ORIGINS)) return new Response(JSON.stringify({ error: 'origin', message: 'Open the app at its own address.' }), { status: 403, headers: { ...cors, 'Content-Type': 'application/json' } })
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
    const res = await answer(req, handler)
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v)
    return res
  })
}
async function answer(req: Request, handler: (req: Request, body: Record<string, unknown>) => Promise<Response>): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed', message: 'Use POST.' })
  try {
    let body: Record<string, unknown> = {}
    try {
      const parsed = await req.json()
      if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>
    } catch {
      throw new HttpError(400, 'bad_request', 'The request was not valid JSON.')
    }
    return await handler(req, body)
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.code, message: e.message, ...e.extra })
    // Log only the error's message and code (database / auth errors are plain objects).
    const err = (e ?? {}) as { message?: unknown; code?: unknown }
    console.error('Unexpected error:', String(err.message ?? 'unknown'), String(err.code ?? ''))
    return json(500, { error: 'server_error', message: 'Something went wrong on our side. Please try again.' })
  }
}

/** Service-role client: bypasses RLS. Server code only. */
export function adminClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** Anon client used only to sign a teen in and get a session for them. */
function anonClient(): SupabaseClient {
  return createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export interface ParentCaller {
  id: string
  familyId: string
}

/** The caller must be a signed-in parent who has passed two-step verification (aal2). */
export async function requireParent(req: Request): Promise<ParentCaller> {
  const auth = req.headers.get('Authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!token) throw new HttpError(401, 'not_signed_in', 'Please log in again.')
  const { data, error } = await adminClient().auth.getClaims(token)
  const claims = data?.claims as Record<string, unknown> | undefined
  if (error || !claims?.sub) throw new HttpError(401, 'not_signed_in', 'Please log in again.')
  const meta = (claims.app_metadata ?? {}) as Record<string, unknown>
  if (meta.role !== 'parent' || typeof meta.family_id !== 'string') {
    throw new HttpError(403, 'parents_only', 'Only a parent can do this.')
  }
  if (claims.aal !== 'aal2') {
    throw new HttpError(403, 'needs_two_step', 'Enter your authenticator code first.')
  }
  return { id: String(claims.sub), familyId: meta.family_id }
}

/**
 * Stage 13 Part F: settings changes need the parent PIN entered in the last 5 minutes, for a parent
 * who has set a PIN (nobody else is affected). Asks the database as the caller (parent_pin_state).
 * Stage 13b: fails closed. If that check errors for a parent who has a PIN, the request is refused
 * with "Something went wrong. Try again." Logs carry only the error kind (no ids or personal data).
 */
export async function requirePinUnlocked(req: Request, parentId?: string): Promise<void> {
  const auth = req.headers.get('Authorization') ?? ''
  let state: PinState | null = null
  try {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/parent_pin_state`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON_KEY, Authorization: auth }, body: '{}',
    })
    if (r.ok) state = await r.json() as PinState
    else console.error(`pin check: parent_pin_state answered ${r.status}`)
  } catch (e) {
    console.error(`pin check: parent_pin_state failed (${(e as Error)?.name ?? 'error'})`)
  }
  let fallback: boolean | null = null
  if (!state && parentId) {
    const { data, error } = await adminClient().from('parent_pins').select('parent_id').eq('parent_id', parentId).limit(1)
    if (error) console.error('pin check: PIN lookup failed; request allowed')
    else fallback = (data?.length ?? 0) > 0
  }
  if (state?.check_failed) console.error('pin check: unlock check failed; request refused')
  const d = pinDecision(state, fallback)
  if (d === 'pin_required') throw new HttpError(403, 'pin_required', 'Enter your parent PIN to do this.')
  if (d === 'pin_check_failed') throw new HttpError(503, 'pin_check_failed', 'Something went wrong. Try again.')
}

/** Finds a teen in the caller's family, or fails. */
export async function teenInFamily(admin: SupabaseClient, teenId: unknown, familyId: string) {
  if (typeof teenId !== 'string' || !/^[0-9a-f-]{36}$/i.test(teenId)) {
    throw new HttpError(400, 'bad_teen', 'That teen was not found.')
  }
  const { data, error } = await admin
    .from('teens')
    .select('id, family_id, nickname, username')
    .eq('id', teenId)
    .eq('family_id', familyId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new HttpError(404, 'bad_teen', 'That teen was not found.')
  return data as { id: string; family_id: string; nickname: string; username: string | null }
}

// ---------------------------------------------------------------- PINs

export const PIN_RE = /^\d{6}$/
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/

/** Rejects PINs that are too easy to guess (all one digit, or a straight run). */
export function weakPin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true
  const runs = ['012345', '123456', '234567', '345678', '456789', '987654', '876543', '765432', '654321', '543210']
  return runs.includes(pin)
}

export function checkNewPin(pin: unknown): string {
  if (typeof pin !== 'string' || !PIN_RE.test(pin)) {
    throw new HttpError(400, 'bad_pin', 'The PIN must be exactly 6 digits.')
  }
  if (weakPin(pin)) {
    throw new HttpError(400, 'weak_pin', 'That PIN is too easy to guess. Try a less obvious one.')
  }
  return pin
}

/**
 * The teen's Supabase Auth password: HMAC-SHA256(TEEN_PIN_SECRET, "<teen_id>:<pin>").
 * The teen id is mixed in so the same PIN gives a different password for every teen.
 * Without the secret, the PIN alone cannot be used against Supabase Auth.
 */
export async function pinPassword(teenId: string, pin: string): Promise<string> {
  const secret = Deno.env.get('TEEN_PIN_SECRET')
  if (!secret || secret.length < 16) {
    console.error('TEEN_PIN_SECRET is missing or too short')
    throw new HttpError(500, 'server_not_ready', 'Teen logins are not set up yet. Please tell the app owner.')
  }
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${teenId}:${pin}`))
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function teenEmail(teenId: string): string {
  return `${teenId}@teens.invalid`
}

export function randomHex(bytes: number): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes))
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Signs the teen in and returns the session (access + refresh token) for the phone. */
export async function signInTeen(teenId: string, pin: string) {
  const { data, error } = await anonClient().auth.signInWithPassword({
    email: teenEmail(teenId),
    password: await pinPassword(teenId, pin),
  })
  if (error || !data.session) return { session: null, status: error ? (error.status || 503) : 503 }
  const s = data.session
  return {
    session: {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_at: s.expires_at,
    },
    status: 200,
  }
}

// ---------------------------------------------------------------- invites

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O, 1/I
export const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/
export const INVITE_DAYS = 7

export function normaliseCode(code: unknown): string {
  return typeof code === 'string' ? code.toUpperCase().replace(/[\s-]/g, '') : ''
}

function newCode(): string {
  // 32 symbols divide 256 evenly, so taking the low 5 bits is unbiased.
  const a = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(a, (b) => CODE_ALPHABET[b & 31]).join('')
}

export async function createInvite(admin: SupabaseClient, teenId: string) {
  const expires = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString()
  for (let i = 0; i < 6; i++) {
    const code = newCode()
    const { error } = await admin.from('invites').insert({ code, teen_id: teenId, expires_at: expires })
    if (!error) return { code, expires_at: expires }
    if (error.code !== '23505') throw error
  }
  throw new Error('Could not make a unique invite code')
}

// ---------------------------------------------------------------- audit log

export async function audit(
  admin: SupabaseClient,
  entry: { family_id: string; actor: string; action: string; amount?: number | null; details?: Record<string, unknown> },
) {
  const { error } = await admin.from('audit_log').insert({
    family_id: entry.family_id,
    actor: entry.actor,
    action: entry.action,
    amount: entry.amount ?? null,
    details: entry.details ?? {},
  })
  if (error) throw error
}

/** The caller's network address (see network.ts). */
export function clientIp(req: Request): string {
  return networkAddress((n) => req.headers.get(n))
}
