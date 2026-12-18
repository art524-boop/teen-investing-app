// Stage 13 Part F: the parent's 6-digit PIN for one phone.
// Actions (POST JSON, signed-in parent with two-step verification):
//   status { device_id }        → { enabled, has_pin, disabled }
//   set    { device_id, pin }   → needs a full log-in in the last 10 minutes or a recent unlock
//   unlock { device_id, pin }   → records the unlock for this sign-in session (5 minutes)
//   remove { device_id }        → turns the PIN off on this phone (needs a recent unlock or full log-in)
// The PIN is stored only as HMAC-SHA256(PARENT_PIN_SECRET, "<parent_id>:<device_id>:<pin>").
// Never log PINs, hashes, tokens or the secret. Without PARENT_PIN_SECRET the feature reports
// enabled: false and refuses to set or check PINs.
import { adminClient, HttpError, json, serve } from '../_shared/common.ts'

const PIN_RE = /^\d{6}$/
const DEVICE_RE = /^[A-Za-z0-9_-]{16,64}$/
const MAX_FAILS = 5

function secret(): string | null {
  const s = Deno.env.get('PARENT_PIN_SECRET')
  return s && s.length >= 16 ? s : null
}

/** Too easy to guess: one digit, straight runs, repeated pairs or triples, or a date (DDMMYY, MMDDYY, YYMMDD). */
export function easyPin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true
  const up = '01234567890123', down = '98765432109876'
  if (up.includes(pin) || down.includes(pin)) return true
  if (/^(\d\d)\1\1$/.test(pin) || /^(\d\d\d)\1$/.test(pin)) return true
  const n = (a: number, b: number) => Number(pin.slice(a, b))
  const day = (d: number) => d >= 1 && d <= 31, mon = (m: number) => m >= 1 && m <= 12
  if (day(n(0, 2)) && mon(n(2, 4))) return true // DDMMYY
  if (mon(n(0, 2)) && day(n(2, 4))) return true // MMDDYY
  if (mon(n(2, 4)) && day(n(4, 6))) return true // YYMMDD
  return false
}

async function pinHash(key: string, parentId: string, deviceId: string, pin: string): Promise<string> {
  const enc = new TextEncoder()
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', k, enc.encode(`${parentId}:${deviceId}:${pin}`))
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('')
}

function sameHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

interface Caller { id: string; familyId: string; sessionId: string; fresh: boolean }

/** Signed-in parent with two-step verification; `fresh` = authenticator code entered in the last 10 minutes. */
async function caller(req: Request): Promise<Caller> {
  const auth = req.headers.get('Authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!token) throw new HttpError(401, 'not_signed_in', 'Please log in again.')
  const { data, error } = await adminClient().auth.getClaims(token)
  const c = data?.claims as Record<string, unknown> | undefined
  if (error || !c?.sub) throw new HttpError(401, 'not_signed_in', 'Please log in again.')
  const meta = (c.app_metadata ?? {}) as Record<string, unknown>
  if (meta.role !== 'parent' || typeof meta.family_id !== 'string') throw new HttpError(403, 'parents_only', 'Only a parent can do this.')
  if (c.aal !== 'aal2') throw new HttpError(403, 'needs_two_step', 'Enter your authenticator code first.')
  const amr = Array.isArray(c.amr) ? (c.amr as { method?: string; timestamp?: number }[]) : []
  const totp = Math.max(0, ...amr.filter((a) => a.method === 'totp' || a.method === 'mfa/totp').map((a) => Number(a.timestamp) || 0))
  return { id: String(c.sub), familyId: meta.family_id, sessionId: String(c.session_id ?? ''), fresh: Date.now() / 1000 - totp < 600 }
}

serve(async (req, body) => {
  const who = await caller(req)
  const action = String(body.action ?? '')
  const deviceId = String(body.device_id ?? '')
  if (!DEVICE_RE.test(deviceId)) throw new HttpError(400, 'bad_device', 'Please reopen the app and try again.')
  const key = secret()
  const db = adminClient()
  const { data: row, error: rowErr } = await db.from('parent_pins').select('id, pin_hash, failures, disabled_at')
    .eq('parent_id', who.id).eq('device_id', deviceId).maybeSingle()
  if (rowErr) throw rowErr

  if (action === 'status') {
    return json(200, { enabled: !!key, has_pin: !!row && !row.disabled_at, disabled: !!row?.disabled_at })
  }
  if (!key) throw new HttpError(503, 'pin_off', 'The parent PIN is not switched on yet.')

  const recentUnlock = async () => {
    if (!who.sessionId) return false
    const { data } = await db.from('parent_unlocks').select('unlocked_at').eq('session_id', who.sessionId).eq('parent_id', who.id).maybeSingle()
    return !!data && Date.now() - new Date(data.unlocked_at as string).getTime() < 5 * 60_000
  }
  const recordUnlock = async () => {
    if (!who.sessionId) return
    const { error } = await db.from('parent_unlocks').upsert({ session_id: who.sessionId, parent_id: who.id, device_id: deviceId, unlocked_at: new Date().toISOString() })
    if (error) throw error
  }
  const audit = (act: string) => db.from('audit_log').insert({ family_id: who.familyId, actor: who.id, action: act, amount: 0, details: { device: deviceId.slice(0, 6) } })

  if (action === 'set') {
    if (!who.fresh && !(await recentUnlock())) throw new HttpError(403, 'needs_login', 'Log in again to set a new PIN.')
    const pin = String(body.pin ?? '')
    if (!PIN_RE.test(pin)) throw new HttpError(400, 'bad_pin', 'The PIN must be exactly 6 digits.')
    if (easyPin(pin)) throw new HttpError(400, 'weak_pin', 'That PIN is too easy to guess (like 123456, 111111 or a date). Try a less obvious one.')
    const pin_hash = await pinHash(key, who.id, deviceId, pin)
    const { error } = await db.from('parent_pins').upsert(
      { parent_id: who.id, family_id: who.familyId, device_id: deviceId, pin_hash, failures: 0, disabled_at: null, created_at: new Date().toISOString(), last_used_at: new Date().toISOString() },
      { onConflict: 'parent_id,device_id' })
    if (error) throw error
    await recordUnlock()
    await audit('parent_pin_set')
    return json(200, { ok: true })
  }

  if (action === 'unlock') {
    if (!row) throw new HttpError(404, 'no_pin', 'There is no PIN on this phone. Log in to set one.')
    if (row.disabled_at) throw new HttpError(423, 'pin_disabled', 'The PIN was switched off after 5 wrong tries. Log in again to set a new one.')
    const pin = String(body.pin ?? '')
    // Take a try slot first (atomic, row-locked), so tries sent at once can't check more than 5 PINs.
    const { data: slot, error: slotErr } = await db.rpc('svc_parent_pin_begin', { p_id: row.id })
    if (slotErr) throw slotErr
    if (slot == null) throw new HttpError(423, 'pin_disabled', 'The PIN was switched off after 5 wrong tries. Log in again to set a new one.')
    const ok = PIN_RE.test(pin) && sameHex(await pinHash(key, who.id, deviceId, pin), String(row.pin_hash))
    const { data: after, error: endErr } = await db.rpc('svc_parent_pin_end', { p_id: row.id, p_ok: ok })
    if (endErr) throw endErr
    if (!ok) {
      const failures = Number(after)
      const off = failures >= MAX_FAILS
      await new Promise((r) => setTimeout(r, 400))
      if (off) {
        await audit('parent_pin_disabled')
        throw new HttpError(423, 'pin_disabled', 'That was the 5th wrong PIN, so the PIN is now off on this phone. Log in again to set a new one.')
      }
      throw new HttpError(401, 'wrong_pin', `That PIN isn't right. ${MAX_FAILS - failures} ${MAX_FAILS - failures === 1 ? 'try' : 'tries'} left.`, { left: MAX_FAILS - failures })
    }
    if (after == null) throw new HttpError(423, 'pin_disabled', 'The PIN was switched off after 5 wrong tries. Log in again to set a new one.')
    await recordUnlock()
    return json(200, { ok: true })
  }

  if (action === 'remove') {
    if (!who.fresh && !(await recentUnlock())) throw new HttpError(403, 'needs_unlock', 'Enter your PIN first.')
    if (row) {
      const { error } = await db.from('parent_pins').delete().eq('id', row.id)
      if (error) throw error
      await audit('parent_pin_removed')
    }
    return json(200, { ok: true })
  }

  throw new HttpError(400, 'bad_action', 'Unknown action.')
})
