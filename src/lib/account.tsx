// Stage 14: the parent's account (opening steps, identity check, teens' account names, bank account,
// documents). One shared copy for the parent area, loaded from account_state().
import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { errorText } from './api'
import { APP_NAME } from './app'

export type Identity = 'not_started' | 'pending' | 'verified' | 'review' | 'needs_more_info' | 'failed' | 'expired'
export type Missing = 'you' | 'teen' | 'tfn' | 'documents' | 'submit'
export interface ParentLegal {
  legal_first_name: string; legal_middle_names: string | null; legal_last_name: string; date_of_birth: string
  address_line1: string; address_line2: string | null; suburb: string; state: string; postcode: string; mobile: string
  tax_resident_au: boolean; other_tax_countries: string | null
  other_names?: string | null; public_role?: boolean | null
  account_purpose?: string | null; money_from?: string | null
}
export interface TeenAccount {
  teen_id: string; nickname: string; legal_first_name: string | null; legal_last_name: string | null; date_of_birth: string | null
  relationship: 'parent' | 'legal_guardian' | null; tfn_choice: 'provided' | 'not_provided' | null; account_name: string | null; reference: string
  locked?: boolean // the legal name and birth date can't be changed by the parent alone
}
export interface LegalDocLite { id: string; kind: string; version: number; title: string; summary: string; accepted_at: string | null }
export interface AccountState {
  demo: boolean; own_name?: boolean
  /** False: this family isn't asked for names, birth dates, an address or a bank account, because nothing needs them yet. */
  details?: boolean
  complete: boolean; missing: Missing[]
  identity: Identity; identity_reason: string | null; identity_method: string | null; identity_at: string | null; identity_needs?: 'details' | 'document' | null
  parent: ParentLegal | null; teens: TeenAccount[]; documents: LegalDocLite[]
  bank: { account_name: string; bsb: string; account_last3: string } | null
}

let cache: AccountState | null = null
let inflight: Promise<AccountState> | null = null
const subs = new Set<(a: AccountState | null) => void>()
const publish = (a: AccountState | null) => { cache = a; subs.forEach((f) => f(a)) }

async function load(): Promise<AccountState> {
  inflight ??= (async () => {
    const { data, error } = await supabase.rpc('account_state')
    if (error) throw error
    return data as AccountState
  })().finally(() => { inflight = null })
  const a = await inflight
  publish(a)
  return a
}
/** Use the answer of a save (every save returns the new account state). */
export const setAccount = (a: AccountState) => publish(a)
export const clearAccount = () => publish(null)

export function useAccount() {
  const [acct, setAcct] = useState<AccountState | null>(cache)
  const [error, setError] = useState('')
  useEffect(() => {
    subs.add(setAcct)
    if (!cache) load().catch((e) => setError(errorText(e)))
    return () => { subs.delete(setAcct) }
  }, [])
  const reload = useCallback(() => load().then(() => setError('')).catch((e) => setError(errorText(e))), [])
  return { acct, error, reload }
}

/** Is this family asked for identity and bank details? */
export const asksDetails = (a: AccountState | null) => !!a && a.details !== false
/** Said wherever a parent might look for a detail we don't ask for. */
export const NOT_ASKED = 'We haven’t asked for legal names, birth dates, an address or a bank account. No real money moves yet, so nothing needs them. If that changes, we’ll ask you first and say why.'

export const IDENTITY_TEXT: Record<Identity, string> = {
  not_started: 'Not started', pending: 'Being checked', verified: 'Verified', review: 'A person is checking', needs_more_info: 'Needs more information', failed: 'Not confirmed', expired: 'Needs checking again',
}
export const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'] as const
export const bsbText = (b: string) => `${b.slice(0, 3)}-${b.slice(3)}`
/** Placeholder transfer details: BSB 000-000 is not a real branch, so no bank will accept them. */
export const TRANSFER_TO = { name: `${APP_NAME} Client Account`, bsb: '000-000', account: '00000000' }

supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') { cache = null; if (event === 'SIGNED_OUT') publish(null) } })
