// Checks that the person really is the account holder: password and a fresh authenticator code.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2'
import { HttpError, adminClient } from './common.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
export const plainClient = () => createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, flowType: 'implicit' } })

/** The signed-in parent, whether or not they have entered their code yet. */
export async function parentAnyLevel(req: Request): Promise<{ id: string; familyId: string; aal: string; sessionId: string | null; amr: { method?: string; timestamp?: number }[] }> {
  const auth = req.headers.get('Authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  const { data, error } = token ? await adminClient().auth.getClaims(token) : { data: null, error: true }
  const c = data?.claims as Record<string, unknown> | undefined
  const meta = (c?.app_metadata ?? {}) as Record<string, unknown>
  if (error || !c?.sub) throw new HttpError(401, 'not_signed_in', 'Please log in again.')
  if (meta.role !== 'parent' || typeof meta.family_id !== 'string') throw new HttpError(403, 'parents_only', 'Only a parent can do this.')
  return { id: String(c.sub), familyId: meta.family_id, aal: String(c.aal ?? 'aal1'), sessionId: (c.session_id as string) ?? null, amr: Array.isArray(c.amr) ? c.amr as { method?: string; timestamp?: number }[] : [] }
}

/** Signs in afresh with the password, then the code if one is given. The new session is closed again by the caller. */
export async function checkPerson(userId: string, password: unknown, code: unknown): Promise<{ client: SupabaseClient; email: string }> {
  const admin = adminClient()
  if (typeof password !== 'string' || !password) throw new HttpError(400, 'bad_password', 'Enter your current password.')
  const digits = typeof code === 'string' ? code.replace(/\s/g, '') : ''
  if (!/^\d{6}$/.test(digits)) throw new HttpError(400, 'bad_code', 'Enter the 6-digit code from your authenticator app.')
  const { data: u, error } = await admin.auth.admin.getUserById(userId)
  if (error || !u.user?.email) throw new HttpError(400, 'no_user', 'Please log in again.')
  const client = plainClient()
  const { error: pw } = await client.auth.signInWithPassword({ email: u.user.email, password })
  if (pw) throw new HttpError(401, 'wrong_password', "That password isn't right.")
  await checkCode(client, digits)
  return { client, email: u.user.email }
}

/** A code from any of the person's authenticators. */
export async function checkCode(client: SupabaseClient, digits: string) {
  const { data: f, error } = await client.auth.mfa.listFactors()
  if (error) throw error
  const mine = f.totp.filter((x) => x.status === 'verified')
  if (!mine.length) throw new HttpError(403, 'no_factor', 'Set up your authenticator app first.')
  for (const x of mine) {
    const { error: e } = await client.auth.mfa.challengeAndVerify({ factorId: x.id, code: digits })
    if (!e) return
  }
  await client.auth.signOut({ scope: 'local' })
  throw new HttpError(401, 'wrong_code', "That authenticator code isn't right. Wait for a new one and try again.")
}
export async function removeAuthenticators(userId: string, only?: string) {
  const admin = adminClient()
  const { data: f, error } = await admin.auth.admin.mfa.listFactors({ userId })
  if (error) throw error
  for (const x of f?.factors ?? []) {
    if (only && x.id !== only) continue
    const { error: e } = await admin.auth.admin.mfa.deleteFactor({ id: x.id, userId })
    if (e) throw e
  }
}

/**
 * Save a new password with the person's own sign-in, which keeps the phone they are holding logged in
 * and ends every other session. An older sign-in the service won't accept for this falls back to the
 * admin route: then every phone is logged out, this one too. Returns the refusal code, or null.
 */
export async function savePassword(req: Request, userId: string, password: string): Promise<string | null> {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', apikey: ANON_KEY, Authorization: req.headers.get('Authorization') ?? '' }, body: JSON.stringify({ password }),
  })
  if (r.ok) return null
  const code = String(((await r.json().catch(() => null)) as { error_code?: string } | null)?.error_code ?? r.status)
  if (code === 'same_password' || code === 'weak_password') return code
  const { error } = await adminClient().auth.admin.updateUserById(userId, { password })
  if (!error) return null
  if (error.code === 'same_password' || error.code === 'weak_password') return error.code
  throw error
}
