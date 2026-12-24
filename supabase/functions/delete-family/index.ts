// delete-family (parent only)
// "Delete our family's data": needs the parent's password AND a fresh authenticator code, plus the
// family name typed to confirm. Then one database function removes every row for the family (all
// tables, audit_log included), the parent's and teens' auth users (and so every session), invites
// and their feedback, and writes an anonymous deletion_log row (random id, date, number of teens).
// Teens can't call this (requireParent). The demo family can't be deleted (it resets nightly).
import { HttpError, adminClient, json, requireParent, serve } from '../_shared/common.ts'
import { checkPerson } from '../_shared/identity.ts'

serve(async (req, body) => {
  const parent = await requireParent(req)
  const password = typeof body.password === 'string' ? body.password : ''
  const code = typeof body.code === 'string' ? body.code.replace(/\s/g, '') : ''
  const confirm = typeof body.family_name === 'string' ? body.family_name.trim().toLowerCase() : ''
  if (!password) throw new HttpError(400, 'bad_password', 'Enter your password.')
  if (!/^\d{6}$/.test(code)) throw new HttpError(400, 'bad_code', 'Enter the 6-digit code from your authenticator app.')

  const admin = adminClient()
  const { data: fam, error: famErr } = await admin.from('families').select('id, name, is_demo').eq('id', parent.familyId).single()
  if (famErr || !fam) throw new HttpError(404, 'no_family', 'Your family was not found.')
  if (fam.is_demo) throw new HttpError(403, 'demo', "The demo family can't be deleted. It resets every night.")
  if (confirm !== String(fam.name).trim().toLowerCase()) {
    throw new HttpError(400, 'bad_confirm', 'Type your family name exactly as shown to confirm.')
  }

  await checkPerson(parent.id, password, code)

  const { error: delErr } = await admin.rpc('svc_delete_family', { p_family: fam.id })
  // Money or an open order: say so, and what to do about it.
  if (delErr?.hint === 'money_left') throw new HttpError(409, 'money_left', delErr.message)
  if (delErr) throw delErr
  return json(200, { deleted: true })
})
