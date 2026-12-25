// account-security: changes to how a parent logs in. Every one ends in an entry in the activity log
// and an alert, and none of them can be done from a stolen, unlocked phone alone.
//
//   password        current password + code + new password → changed, other phones logged out
//   email           current password + code + new address → a link to BOTH addresses; both must be opened
//   codes           current password + code → ten one-time backup codes, shown once, stored hashed
//   add             current password + code → a second authenticator may be added in the next 15 minutes
//   remove          current password + code + authenticator id → that one removed (never the last)
//   use_code        after the password step: a backup code → the old authenticator removed, so a new one can be set up
//   ask             after the password step: ask us to replace the authenticator (identity checked by a person, then a wait)
//   finish          after that wait: the old authenticator removed
// Never logs emails, passwords, codes or tokens.
import { HttpError, ORIGINS, adminClient, json, requireParent, serve } from '../_shared/common.ts'
import { checkPerson, parentAnyLevel, removeAuthenticators, savePassword } from '../_shared/identity.ts'
import { originAllowed } from '../_shared/network.ts'

const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(40))).filter((n) => n < 248).slice(0, 10).map((n) => ABC[n % 31]).join('')
async function codeHash(parent: string, code: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${parent}:${code}`))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
async function notDemo(familyId: string) {
  const { data, error } = await adminClient().from('families').select('is_demo').eq('id', familyId).single()
  if (error) throw error
  if (data.is_demo) throw new HttpError(403, 'demo', "The demo's login can't be changed. In your own account, this works.")
}
const svc = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await adminClient().rpc(fn, args)
  if (error) throw error
  return data
}

serve(async (req, body) => {
  const action = body.action
  if (action === 'use_code' || action === 'ask' || action === 'finish') return await stuck(req, body, action)

  const parent = await requireParent(req)
  await notDemo(parent.familyId)
  const { sessionId } = await parentAnyLevel(req)
  const admin = adminClient()

  if (action === 'password') {
    const next = typeof body.new_password === 'string' ? body.new_password : ''
    if (next.length < 10 || next.length > 128) throw new HttpError(400, 'weak_password', 'Please use a password of at least 10 characters.')
    const { client } = await checkPerson(parent.id, body.password, body.code)
    const refused = await savePassword(req, parent.id, next)
    await client.auth.signOut({ scope: 'local' }).catch(() => {}) // the change may have ended it already
    if (refused === 'same_password') throw new HttpError(400, refused, 'That’s the password you already have. Choose a new one.')
    if (refused) throw new HttpError(400, refused, 'That password is too easy to guess. Try a longer one.')
    await svc('svc_security_changed', { p_parent: parent.id, p_what: 'password_changed', p_keep: sessionId })
    return json(200, { ok: true })
  }

  if (action === 'email') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!EMAIL_RE.test(email) || email.endsWith('@teens.invalid')) throw new HttpError(400, 'bad_email', 'Check the new email address.')
    const { client, email: now } = await checkPerson(parent.id, body.password, body.code)
    try {
      if (email === now.toLowerCase()) throw new HttpError(400, 'same_email', 'That is already your email.')
      await svc('svc_email_change_allow', { p_parent: parent.id, p_email: email })
      const origin = req.headers.get('origin')
      const { error } = await client.auth.updateUser({ email }, { emailRedirectTo: `${origin && originAllowed(origin, ORIGINS) ? origin : ORIGINS.site}/parent/account/security` })
      // The same answer whether or not another account has this address.
      if (error && error.code !== 'email_exists') throw error
    } finally { await client.auth.signOut({ scope: 'local' }) }
    return json(200, { ok: true })
  }

  // Checked here; the page then adds the new authenticator itself (the server refuses it without this step).
  if (action === 'add') {
    const { client } = await checkPerson(parent.id, body.password, body.code)
    await client.auth.signOut({ scope: 'local' })
    await svc('svc_factor_allow', { p_parent: parent.id })
    return json(200, { ok: true })
  }

  if (action === 'codes') {
    const { client } = await checkPerson(parent.id, body.password, body.code)
    await client.auth.signOut({ scope: 'local' })
    const codes = Array.from({ length: 10 }, newCode)
    await svc('svc_backup_codes_set', { p_parent: parent.id, p_hashes: await Promise.all(codes.map((c) => codeHash(parent.id, c))) })
    return json(200, { codes: codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`) })
  }

  if (action === 'remove') {
    const { client } = await checkPerson(parent.id, body.password, body.code)
    await client.auth.signOut({ scope: 'local' })
    const { data: f, error } = await admin.auth.admin.mfa.listFactors({ userId: parent.id })
    if (error) throw error
    const ok = (f?.factors ?? []).filter((x) => x.status === 'verified')
    if (!ok.some((x) => x.id === body.factor)) throw new HttpError(404, 'not_found', 'That authenticator is already gone.')
    if (ok.length < 2) throw new HttpError(400, 'last_one', 'Add another authenticator before you remove this one.')
    await removeAuthenticators(parent.id, String(body.factor))
    await svc('svc_security_changed', { p_parent: parent.id, p_what: 'authenticator_removed' })
    return json(200, { ok: true })
  }
  throw new HttpError(400, 'bad_request', 'Unknown action.')
})

/** The parent has entered their password but has no authenticator to finish logging in with. */
async function stuck(req: Request, body: Record<string, unknown>, action: string) {
  const p = await parentAnyLevel(req)
  await notDemo(p.familyId)
  // A password (or the link we emailed) in the last 30 minutes, so an old half-finished log-in can't be picked up later.
  const pw = p.amr.find((a) => ['password', 'otp', 'recovery'].includes(a.method ?? ''))
  if (!pw?.timestamp || Date.now() / 1000 - pw.timestamp > 1800) throw new HttpError(403, 'log_in_again', 'Please log in with your password again first.')

  if (action === 'use_code') {
    const code = (typeof body.backup === 'string' ? body.backup : '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    const r = code.length === 10 ? await svc('svc_backup_code_use', { p_parent: p.id, p_hash: await codeHash(p.id, code) }) : 'no'
    if (r === 'limited') throw new HttpError(429, 'limited', 'Too many tries. Please wait an hour, or ask us for help.')
    if (r !== 'ok') throw new HttpError(400, 'bad_backup', "That code didn't work. Each backup code works once. Check it and try again.")
    await removeAuthenticators(p.id)
    await svc('svc_authenticator_replaced', { p_parent: p.id, p_how: 'backup_code', p_keep: p.sessionId })
    return json(200, { ok: true })
  }
  if (action === 'ask') {
    const r = await svc('svc_recovery_ask', { p_parent: p.id })
    if (r === 'closed') throw new HttpError(403, 'closed', 'We can’t replace an authenticator from here yet. A backup code still works.')
    if (r === 'limited') throw new HttpError(429, 'limited', 'You have asked several times this week. We will answer the message you sent.')
    return json(200, { ok: true })
  }
  if (!(await svc('svc_recovery_ready', { p_parent: p.id }))) throw new HttpError(403, 'not_ready', 'This isn’t ready yet.')
  await removeAuthenticators(p.id)
  await svc('svc_authenticator_replaced', { p_parent: p.id, p_how: 'recovery', p_keep: p.sessionId })
  return json(200, { ok: true })
}
