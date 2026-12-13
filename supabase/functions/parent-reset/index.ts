// parent-reset: "Forgot password?" for parents.
//
// action 'request' (signed out): { email, redirect } → always { ok: true }, whether or not the
//   email has an account. The database decides (svc_password_reset_request) whether a reset email
//   is sent: rate limits, parents only, never a demo family; a sent link goes to audit_log. The
//   answer takes the same time either way, so it doesn't give away who has an account.
// action 'complete' (from the email link): { password } → sets the new password, but only for a
//   session that came from the reset link (amr "recovery") and, if the parent has an
//   authenticator, only after the 6-digit code (aal2). Logs it and signs out other phones.
// Never logs emails, passwords or tokens.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import { HttpError, adminClient, clientIp, json, serve } from '../_shared/common.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/
// Where the email link may send people: the live site, its deploy previews, and a local build.
const REDIRECT_OK = /^https:\/\/((deploy-preview-\d+--)?teeninvest8\.netlify\.app)\/parent\/reset$|^http:\/\/localhost:\d{2,5}\/parent\/reset$/
const LIVE_REDIRECT = 'https://teeninvest8.netlify.app/parent/reset'
const MIN_MS = 1200

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

serve(async (req, body) => {
  if (body.action === 'request') return await request(req, body)
  if (body.action === 'complete') return await complete(req, body)
  throw new HttpError(400, 'bad_request', 'Unknown action.')
})

async function request(req: Request, body: Record<string, unknown>) {
  const t0 = Date.now()
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'bad_email', 'Enter the email you signed up with.')
  const redirect = typeof body.redirect === 'string' && REDIRECT_OK.test(body.redirect) ? body.redirect : LIVE_REDIRECT
  const { data, error } = await adminClient().rpc('svc_password_reset_request', { p_email: email, p_ip: clientIp(req) })
  if (error) throw error
  const d = (data ?? {}) as { send?: boolean; reason?: string }
  if (d.send) {
    // The anon client sends Supabase's own reset email (no paid email service).
    const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, flowType: 'implicit' } })
    const { error: e } = await anon.auth.resetPasswordForEmail(email, { redirectTo: redirect })
    if (e) console.error('reset email not sent:', String(e.code ?? e.status ?? 'error'))
  }
  const wait = MIN_MS - (Date.now() - t0)
  if (wait > 0) await sleep(wait)
  return json(200, { ok: true })
}

async function complete(req: Request, body: Record<string, unknown>) {
  const auth = req.headers.get('Authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!token) throw new HttpError(401, 'not_signed_in', 'Open the link in the email again.')
  const admin = adminClient()
  const { data, error } = await admin.auth.getClaims(token)
  const c = data?.claims as Record<string, unknown> | undefined
  if (error || !c?.sub) throw new HttpError(401, 'not_signed_in', 'Open the link in the email again.')
  const meta = (c.app_metadata ?? {}) as Record<string, unknown>
  if (meta.role !== 'parent') throw new HttpError(403, 'parents_only', 'Only a parent can do this.')
  // The session must come from the reset email, within the last hour.
  const amr = Array.isArray(c.amr) ? (c.amr as { method?: string; timestamp?: number }[]) : []
  const link = amr.find((a) => a.method === 'recovery' || a.method === 'otp')
  if (!link || !link.timestamp || Date.now() / 1000 - link.timestamp > 3600) {
    throw new HttpError(403, 'link_expired', 'This reset link has expired. Ask for a new one.')
  }
  const password = typeof body.password === 'string' ? body.password : ''
  if (password.length < 10 || password.length > 128) throw new HttpError(400, 'weak_password', 'Please use a password of at least 10 characters.')

  // A reset never skips the authenticator: with one set up, the code must be entered first.
  const { data: f, error: fe } = await admin.auth.admin.mfa.listFactors({ userId: String(c.sub) })
  if (fe) throw fe
  const twoStep = (f?.factors ?? []).some((x) => x.status === 'verified')
  if (twoStep && c.aal !== 'aal2') throw new HttpError(403, 'needs_two_step', 'Enter the 6-digit code from your authenticator app first.')

  const { error: ue } = await admin.auth.admin.updateUserById(String(c.sub), { password })
  if (ue) {
    if (ue.code === 'weak_password' || ue.code === 'same_password') {
      throw new HttpError(400, ue.code, ue.code === 'same_password' ? 'Choose a password you haven’t used here before.' : 'That password is too easy to guess. Try a longer one.')
    }
    throw ue
  }
  const { error: le } = await admin.rpc('svc_password_reset_done', { p_user: c.sub, p_keep: c.session_id ?? null, p_two_step: twoStep })
  if (le) throw le
  return json(200, { ok: true, two_step: twoStep })
}
