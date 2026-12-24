// signup-code (no login needed): Stage 14 invite-only sign-up.
// Takes the 8-character invite code a parent typed. A valid code becomes a short-lived sign-up
// ticket (only its hash is stored); the parent's sign-up hands the ticket in and the database
// uses up the code when the account is created.
//
// Every wrong code gets the same answer (unknown, used, expired or turned off). Wrong codes are
// limited per device (5 in 15 minutes) and per network (10 in 15 minutes), then blocked for 15
// minutes. Never logs the code or the ticket.
import { HttpError, adminClient, clientIp, json, serve } from '../_shared/common.ts'

const BAD_CODE = "That invite code didn't work. Check it and try again."
const CODE_RE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/

function blocked(until: string): HttpError {
  return new HttpError(429, 'signup_blocked', 'Too many wrong codes. Please wait 15 minutes, then try again.', { retry_at: until })
}

async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

serve(async (req, body) => {
  const admin = adminClient()
  const keys = [`ip:${clientIp(req)}`]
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
