// signup-code (no login needed): Stage 14 invite-only sign-up.
// Takes the 8-character invite code a parent typed. A valid code becomes a short-lived sign-up
// ticket (only its hash is stored); the parent's sign-up hands the ticket in and the database
// uses up the code when the account is created.
//
// Every wrong code gets the same answer (unknown, used, expired or turned off). Wrong codes are
// limited per device (5 in 15 minutes) and per network (10 in 15 minutes), then blocked for 15
// minutes. Never logs the code or the ticket.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'

// Self-contained (no shared imports), so it deploys on its own.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-device-id',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) { super(message) }
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const adminClient = () => createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  { auth: { persistSession: false, autoRefreshToken: false } })
function serve(handler: (req: Request, body: Record<string, unknown>) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed', message: 'Use POST.' })
    try {
      let body: Record<string, unknown> = {}
      try { const p = await req.json(); if (p && typeof p === 'object') body = p as Record<string, unknown> } catch { throw new HttpError(400, 'bad_request', 'The request was not valid JSON.') }
      return await handler(req, body)
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { error: e.code, message: e.message, ...e.extra })
      const err = (e ?? {}) as { message?: unknown; code?: unknown }
      console.error('Unexpected error:', String(err.message ?? 'unknown'), String(err.code ?? ''))
      return json(500, { error: 'server_error', message: 'Something went wrong on our side. Please try again.' })
    }
  })
}

const BAD_CODE = "That invite code didn't work. Check it and try again."
const CODE_RE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/

/** The caller's network address as the edge sees it: Cloudflare's own header first (a client
 *  can't set it), then the gateway's forwarded-for entry. */
function networkIp(req: Request): string {
  const cf = req.headers.get('cf-connecting-ip')
  if (cf) return cf.trim()
  const xff = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return xff[0] || req.headers.get('x-real-ip') || 'unknown'
}

function blocked(until: string): HttpError {
  return new HttpError(429, 'signup_blocked', 'Too many wrong codes. Please wait 15 minutes, then try again.', { retry_at: until })
}

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

serve(async (req, body) => {
  const admin = adminClient()
  const keys = [`ip:${networkIp(req)}`]
  const device = req.headers.get('x-device-id') ?? ''
  if (/^[0-9a-f-]{36}$/i.test(device)) keys.push(`dev:${device.toLowerCase()}`)

  const { data: until0, error: bErr } = await admin.rpc('svc_signup_blocked', { p_keys: keys })
  if (bErr) throw bErr
  if (until0) throw blocked(String(until0))

  const code = (typeof body.code === 'string' ? body.code : '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  const wrong = async () => {
    const { data: until, error } = await admin.rpc('svc_signup_failure', { p_keys: keys })
    if (error) throw error
    if (until) throw blocked(String(until))
    throw new HttpError(400, 'bad_code', BAD_CODE)
  }
  if (!CODE_RE.test(code)) return await wrong()

  const raw = new Uint8Array(32)
  crypto.getRandomValues(raw)
  const ticket = [...raw].map((b) => b.toString(16).padStart(2, '0')).join('')
  const { data: ok, error } = await admin.rpc('svc_signup_ticket', { p_code: code, p_ticket_hash: await sha256Hex(ticket) })
  if (error) throw error
  if (!ok) return await wrong()
  return json(200, { ticket })
})
