// own-name: a young adult (18 or over, by the birth date on file) makes their own login, so the
// account their parent holds for them can move into their own name. Called by the teen's session.
// They then confirm the email, set up an authenticator, check their identity and accept the
// documents like any account holder. Nothing moves until all of that is done and the parent is told.
// Never logs emails, passwords or tokens.
import { HttpError, ORIGINS, adminClient, json, serve } from '../_shared/common.ts'
import { plainClient } from '../_shared/identity.ts'
import { originAllowed } from '../_shared/network.ts'

serve(async (req, body) => {
  const auth = req.headers.get('Authorization') ?? ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  const admin = adminClient()
  const { data, error } = token ? await admin.auth.getClaims(token) : { data: null, error: true }
  const c = data?.claims as Record<string, unknown> | undefined
  if (error || !c?.sub) throw new HttpError(401, 'not_signed_in', 'Please log in again.')
  if (((c.app_metadata ?? {}) as Record<string, unknown>).role !== 'teen') throw new HttpError(403, 'teens_only', 'Open this from your own login.')
  const teen = String(c.sub)

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : ''
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email) || /@(teens|demo)\.invalid$/.test(email)) throw new HttpError(400, 'bad_email', 'Check your email address.')
  if (password.length < 10 || password.length > 128) throw new HttpError(400, 'weak_password', 'Please use a password of at least 10 characters.')
  if (!name) throw new HttpError(400, 'bad_name', 'Enter your first name.')

  const { data: id, error: be } = await admin.rpc('svc_handover_begin', { p_teen: teen, p_email: email })
  if (be) throw new HttpError(400, 'not_yet', be.message)
  const origin = req.headers.get('origin')
  const { data: made, error: se } = await plainClient().auth.signUp({
    email, password,
    options: { data: { display_name: name, family_name: name, consent: 'true' }, emailRedirectTo: `${origin && originAllowed(origin, ORIGINS) ? origin : ORIGINS.site}/parent` },
  })
  if (se?.code === 'weak_password') throw new HttpError(400, 'weak_password', 'That password is too easy to guess. Try a longer one.')
  if (se?.code === 'over_email_send_rate_limit') throw new HttpError(429, 'limited', 'We can’t send the email just now. Please try again in an hour.')
  if (se && se.code !== 'user_already_exists') throw se
  // An address that already has an account comes back without an identity.
  if (se || !made.user || !(made.user.identities ?? []).length) throw new HttpError(400, 'email_used', 'Use a different email. This one can’t be used for a new login.')
  const { error: le } = await admin.rpc('svc_handover_login', { p_id: id, p_user: made.user.id })
  if (le) throw new HttpError(400, 'email_used', 'Use a different email. This one can’t be used for a new login.')
  return json(200, { ok: true })
})
