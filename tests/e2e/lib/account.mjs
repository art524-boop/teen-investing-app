// Stage 14 test helper: open the investment account for a made-up (@example.com) test family, so
// older suites that add money keep working. Money only clears for a family whose account is open
// and verified; the identity stub verifies made-up families straight away.
//
// Signs in separately (email + password + authenticator code from the factor's secret), so the
// browser session under test is left alone. Prints nothing personal; never prints the password.
import { createClient } from '@supabase/supabase-js'
import { env } from './session.mjs'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Opens the account for every teen in the family. Returns account_state after submitting. */
export async function openAccount({ email, password, secret, totp }) {
  const { url, key } = env()
  const c = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: e1 } = await c.auth.signInWithPassword({ email, password })
  if (e1) throw new Error(`openAccount: sign in: ${e1.message}`)
  const { data: fl } = await c.auth.mfa.listFactors()
  const factor = fl?.totp?.find((f) => f.status === 'verified')
  if (!factor) throw new Error('openAccount: no authenticator factor')
  // The browser may just have used this 30-second code; try again with the next one if refused.
  let { error: e2 } = await c.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(secret) })
  if (e2) { await sleep(31000 - (Date.now() % 30000)); ({ error: e2 } = await c.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(secret) })) }
  if (e2) throw new Error(`openAccount: authenticator: ${e2.message}`)
  const rpc = async (name, args = {}) => {
    const { data, error } = await c.rpc(name, args)
    if (error) throw new Error(`openAccount: ${name}: ${error.message}`)
    return data
  }
  const st = await rpc('account_state')
  if (st.complete) return st
  await rpc('save_parent_legal', { p: { legal_first_name: 'Sam', legal_last_name: 'Tester', date_of_birth: '1984-02-03', address_line1: '1 Test Street', suburb: 'Sydney', state: 'NSW', postcode: '2000', mobile: '0412 345 678', tax_resident_au: true } })
  const dob = new Date(Date.now() - 14.5 * 365.25 * 864e5).toISOString().slice(0, 10)
  for (const t of st.teens ?? []) {
    await rpc('save_teen_legal', { p_teen: t.teen_id, p: { legal_first_name: t.nickname, legal_last_name: 'Tester', date_of_birth: dob, relationship: 'parent' } })
    await rpc('save_tfn_choice', { p_teen: t.teen_id, p_choice: 'not_provided' })
  }
  const { data: docs } = await c.from('legal_documents').select('id,kind,version').eq('needs_acceptance', true).neq('kind', 'fsg').order('version', { ascending: false })
  const latest = Object.values(Object.fromEntries((docs ?? []).reverse().map((d) => [d.kind, d.id])))
  await rpc('accept_documents', { p_ids: latest })
  const done = await rpc('submit_account_opening')
  await c.auth.signOut({ scope: 'local' }).catch(() => {})
  return done
}
