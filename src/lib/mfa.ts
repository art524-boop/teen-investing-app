// Stage 15 (A2): a parent can have two authenticators, so a code from either one counts.
import { supabase } from './supabase'
import { errorText } from './api'

/** Checks a 6-digit code against every authenticator. Returns what to show, or '' when it's right. */
export async function verifyCode(code: string): Promise<string> {
  const { data, error } = await supabase.auth.mfa.listFactors()
  if (error) return errorText(error)
  const mine = data.totp.filter((x) => x.status === 'verified')
  if (!mine.length) return 'No authenticator app is set up for this account.'
  let last = ''
  for (const f of mine) {
    const { error: e } = await supabase.auth.mfa.challengeAndVerify({ factorId: f.id, code })
    if (!e) return ''
    last = e.code === 'mfa_verification_failed' || /invalid|expired/i.test(e.message) ? 'That code didn’t match. Codes change every 30 seconds, so try the current one.' : errorText(e)
  }
  return last
}
