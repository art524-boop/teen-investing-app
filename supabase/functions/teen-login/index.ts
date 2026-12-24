// teen-login (no login needed)
// Username + 6-digit PIN. Each try is counted before the PIN is checked. Five wrong PINs rest the
// login for 15 minutes; one phone and one network also have limits across all usernames.
// Unknown, wrong, resting and limited all get the same words after the same wait, so the answer
// never says whether a username exists. Returns a session on success.
import { HttpError, PIN_RE, USERNAME_RE, adminClient, clientIp, json, serve, signInTeen, sleep } from '../_shared/common.ts'

const NO = 'That username or PIN isn\'t right. After 5 wrong tries, a login rests for 15 minutes. Your parent can unlock it or reset your PIN.'
const FLOOR_MS = 900

serve(async (req, body) => {
  const t0 = Date.now()
  const refuse = async (): Promise<never> => {
    await sleep(Math.max(0, FLOOR_MS - (Date.now() - t0)) + Math.random() * 120)
    throw new HttpError(401, 'wrong', NO)
  }
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
  const pin = typeof body.pin === 'string' ? body.pin : ''
  if (!USERNAME_RE.test(username) || !PIN_RE.test(pin)) return await refuse()

  const admin = adminClient()
  const p_device = req.headers.get('x-device-id') ?? ''
  const p_ip = clientIp(req)
  const { data, error } = await admin.rpc('svc_teen_login_begin', { p_username: username, p_device, p_ip })
  if (error) throw error
  const a = data as { ok: boolean; teen?: string; known?: boolean; attempt?: number }
  if (!a.ok || !a.teen) return await refuse()

  const { session, status } = await signInTeen(a.teen, pin)
  // Only the sign-in service's own "wrong password" (400) is a wrong PIN. Busy or down gives the try back.
  if (!session && status !== 400) {
    await admin.rpc('svc_teen_login_undo', { p_teen: a.teen, p_device, p_ip, p_known: !!a.known })
    throw new HttpError(429, 'busy', 'Too many logins right now. Please wait a minute and try again.')
  }
  const { error: endErr } = await admin.rpc('svc_teen_login_end', { p_teen: a.teen, p_device, p_ip, p_ok: !!session, p_known: !!a.known, p_attempt: a.attempt ?? 0 })
  if (endErr) throw endErr
  if (!session) return await refuse()
  return json(200, { session })
})
