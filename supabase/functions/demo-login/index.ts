// demo-login (no login needed)
// Takes the demo code and "parent" or "teen", and returns a session for the demo family's
// parent (already through two-step verification, aal2) or teen. Nothing else to type.
//
//   * The code is checked against a SHA-256 hash in private.demo_family (never in the repo).
//   * Wrong codes count toward the same block as wrong invite codes: 10 in 15 minutes from one
//     device or IP blocks demo logins and joins from it for 15 minutes.
//   * First use creates the demo family: parent "Alex" (demo-parent@demo.invalid) and teen
//     "Jamie" (@demo_teen), each with a random password / PIN kept only in the database.
//   * Only for a family flagged is_demo (checked in svc_demo_get), and only while the
//     demo_enabled setting is 1.
//   * Self-healing: if someone changes the demo password, PIN or authenticator, the next demo
//     login puts it back.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import {
  HttpError, adminClient, audit, clientIp, json, pinPassword, randomHex, serve, signInTeen, teenEmail, weakPin,
} from '../_shared/common.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const BAD = "That demo code didn't work. Check it and try again."

interface Demo {
  parent_id: string | null
  teen_id: string | null
  parent_email: string | null
  parent_password: string | null
  factor_id: string | null
  totp_secret: string | null
  teen_pin: string | null
}

async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('')
}

function base32(s: string): Uint8Array {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += abc.indexOf(c).toString(2).padStart(5, '0')
  const out: number[] = []
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2))
  return new Uint8Array(out)
}

/** RFC 6238 TOTP (30 s, 6 digits, SHA-1), as authenticator apps compute it. */
async function totp(secret: string): Promise<string> {
  const counter = new ArrayBuffer(8)
  new DataView(counter).setBigUint64(0, BigInt(Math.floor(Date.now() / 30000)))
  const key = await crypto.subtle.importKey('raw', base32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, counter))
  const o = h[h.length - 1] & 15
  const v = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(v % 1e6).padStart(6, '0')
}

function newPin(): string {
  for (;;) {
    const pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0')
    if (!weakPin(pin)) return pin
  }
}

const userClient = () => createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })

/** First use: create the demo parent (and with them the family) and the demo teen. */
async function setup(admin: SupabaseClient): Promise<Demo> {
  const parentPassword = randomHex(24)
  const email = 'demo-parent@demo.invalid'
  const { data: p, error: pErr } = await admin.auth.admin.createUser({
    email, email_confirm: true, password: parentPassword,
    user_metadata: { display_name: 'Alex', family_name: 'Demo family', consent: 'true' },
  })
  if (pErr || !p.user) throw pErr ?? new Error('createUser returned no parent')
  const { data: fresh, error: gErr } = await admin.auth.admin.getUserById(p.user.id)
  if (gErr) throw gErr
  const familyId = (fresh.user?.app_metadata ?? {}).family_id as string | undefined
  if (!familyId) throw new Error('demo parent has no family')

  const wantedId = crypto.randomUUID()
  const pin = newPin()
  const { data: t, error: tErr } = await admin.auth.admin.createUser({
    id: wantedId, email: teenEmail(wantedId), email_confirm: true, password: randomHex(32),
    app_metadata: { role: 'teen', family_id: familyId },
  })
  if (tErr || !t.user) throw tErr ?? new Error('createUser returned no teen')
  const teenId = t.user.id
  const { error: rowErr } = await admin.from('teens').insert({
    id: teenId, family_id: familyId, nickname: 'Jamie', age_band: 14, avatar: 'fox',
    username: 'demo_teen', consent_at: new Date().toISOString(),
  })
  if (rowErr) throw rowErr
  const { error: markErr } = await admin.rpc('svc_demo_mark', { p_family: familyId })
  if (markErr) throw markErr
  const { error: pwErr } = await admin.auth.admin.updateUserById(teenId, { email: teenEmail(teenId), password: await pinPassword(teenId, pin) })
  if (pwErr) throw pwErr
  await audit(admin, { family_id: familyId, actor: p.user.id, action: 'demo_family_created', details: { teen_id: teenId } })

  const demo = { parent_id: p.user.id, teen_id: teenId, parent_email: email, parent_password: parentPassword, teen_pin: pin, factor_id: null, totp_secret: null }
  const { error: sErr } = await admin.rpc('svc_demo_save', { p: demo })
  if (sErr) throw sErr
  return demo
}

async function parentSession(admin: SupabaseClient, d: Demo) {
  const client = userClient()
  let r = await client.auth.signInWithPassword({ email: d.parent_email!, password: d.parent_password! })
  if (r.error) {
    // Password was changed in the app: put the demo password back.
    const { error } = await admin.auth.admin.updateUserById(d.parent_id!, { password: d.parent_password! })
    if (error) throw error
    r = await client.auth.signInWithPassword({ email: d.parent_email!, password: d.parent_password! })
    if (r.error) throw r.error
  }
  const { data: factors, error: fErr } = await client.auth.mfa.listFactors()
  if (fErr) throw fErr
  let factorId = d.factor_id
  let secret = d.totp_secret
  if (!factors.totp.some((f) => f.id === factorId && f.status === 'verified') || !secret) {
    // No (or a different) authenticator: start again with a fresh one only the server knows.
    for (const f of factors.all) {
      const { error } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: d.parent_id! })
      if (error) throw error
    }
    const { data: en, error: enErr } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Demo ${randomHex(3)}` })
    if (enErr || !en) throw enErr ?? new Error('enroll failed')
    factorId = en.id
    secret = en.totp.secret
    const { error: sErr } = await admin.rpc('svc_demo_save', { p: { factor_id: factorId, totp_secret: secret } })
    if (sErr) throw sErr
  }
  const { data: ch, error: chErr } = await client.auth.mfa.challenge({ factorId: factorId! })
  if (chErr || !ch) throw chErr ?? new Error('challenge failed')
  const { data: v, error: vErr } = await client.auth.mfa.verify({ factorId: factorId!, challengeId: ch.id, code: await totp(secret!) })
  if (vErr || !v) throw vErr ?? new Error('verify failed')
  return { access_token: v.access_token, refresh_token: v.refresh_token, expires_at: v.expires_in ? Math.floor(Date.now() / 1000) + v.expires_in : undefined }
}

async function teenSession(admin: SupabaseClient, d: Demo) {
  let r = await signInTeen(d.teen_id!, d.teen_pin!)
  if (!r.session) {
    // PIN was reset by the demo parent: put the demo PIN back and unlock.
    const { error } = await admin.auth.admin.updateUserById(d.teen_id!, { password: await pinPassword(d.teen_id!, d.teen_pin!) })
    if (error) throw error
    await admin.rpc('svc_pin_attempt_success', { p_teen: d.teen_id })
    r = await signInTeen(d.teen_id!, d.teen_pin!)
    if (!r.session) throw new HttpError(503, 'busy', 'The demo teen could not be signed in. Please try again.')
  }
  return r.session
}

serve(async (req, body) => {
  const admin = adminClient()
  const keys = [`ip:${clientIp(req)}`]
  const device = req.headers.get('x-device-id') ?? ''
  if (/^[0-9a-f-]{36}$/i.test(device)) keys.push(`dev:${device.toLowerCase()}`)
  const { data: blockedUntil, error: blockErr } = await admin.rpc('svc_join_blocked', { p_keys: keys })
  if (blockErr) throw blockErr
  if (blockedUntil) throw new HttpError(429, 'join_blocked', 'Too many wrong codes. Please wait 15 minutes, then try again.', { retry_at: blockedUntil })

  const code = typeof body.code === 'string' ? body.code.toUpperCase().replace(/[\s-]/g, '') : ''
  const as = body.as === 'teen' ? 'teen' : 'parent'
  const { data: found, error: getErr } = code.length >= 6 && code.length <= 32
    ? await admin.rpc('svc_demo_get', { p_code_hash: await sha256(code) })
    : { data: null, error: null }
  if (getErr) throw getErr
  if (found && (found as { disabled?: boolean }).disabled) {
    throw new HttpError(403, 'demo_off', 'The demo is switched off right now.')
  }
  if (found && (found as { refused?: boolean }).refused) {
    // The stored demo accounts don't belong to a family flagged is_demo: never sign them in.
    console.error('demo-login refused: stored accounts are not in a demo family')
    throw new HttpError(403, 'not_demo', 'This code does not open a demo family.')
  }
  if (!found) {
    const { data: until, error } = await admin.rpc('svc_join_record_failure', { p_keys: keys })
    if (error) throw error
    if (until) throw new HttpError(429, 'join_blocked', 'Too many wrong codes. Please wait 15 minutes, then try again.', { retry_at: until })
    throw new HttpError(400, 'bad_code', BAD)
  }
  let demo = found as Demo
  if (!demo.parent_id || !demo.teen_id) demo = { ...demo, ...(await setup(admin)) }

  const session = as === 'teen' ? await teenSession(admin, demo) : await parentSession(admin, demo)
  return json(200, { session, as })
})
