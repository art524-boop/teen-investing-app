// Stage 15: two calm checks used wherever a parent invests or moves money.
//  - fund documents: a parent confirms they've read a fund's PDS and TMD, once per fund and per
//    version of its documents;
//  - "Please check this amount": a second look at an unusually large sum. It never says no.
import { useCallback, useState, type ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { rpc, useCached } from '../../lib/cache'
import { money } from '../../lib/invest'
import { LICENSED } from '../../lib/app'
import { Sheet } from '../../components/rd'

/** "PDS" and "TMD" for one fund. A new tab, so a half-finished order stays as it is. */
export function DocLinks({ code, name }: { code: string; name: string }) {
  return <span className="doclinks">
    <a href={`/legal/fund/${code}/pds`} target="_blank" rel="noopener" aria-label={`${name}: Product Disclosure Statement (opens in a new tab)`}>PDS</a>
    <a href={`/legal/fund/${code}/tmd`} target="_blank" rel="noopener" aria-label={`${name}: Target Market Determination (opens in a new tab)`}>TMD</a>
  </span>
}

const mine: { user: string; seen: Record<string, number> } = { user: '', seen: {} }

/** Which of these funds still need "I've read the documents", the tick box for them, and the save. */
export function useFundAcks(codes: string[]) {
  const inv = useInvest()
  const fam = useFamily()
  const { familyId } = useAuth()
  const [tick, setTick] = useState('')
  const [, bump] = useState(0)
  const { data, error: unread } = useCached<Record<string, number>>(familyId ? `fundacks:${familyId}` : null, async () => {
    const { data: d, error } = await supabase.from('fund_acknowledgements').select('etf_code, version')
    if (error) throw error
    const m: Record<string, number> = {}
    for (const r of d ?? []) m[r.etf_code] = Math.max(m[r.etf_code] ?? 0, r.version)
    return m
  })
  const seen = { ...data, ...(mine.user === familyId ? mine.seen : {}) }
  const list = fam.isDemo ? [] : codes.filter((c, i) => codes.indexOf(c) === i).flatMap((c) => inv.etfs.filter((e) => e.code === c && (seen[c] ?? 0) < (e.documents_version ?? 1)))
  // What was read before is still on its way: no tick box yet, so it can't flash up and vanish.
  const waiting = !data && !unread && !fam.isDemo && mine.user !== familyId
  const need = !fam.generalInfoAckAt || list.length > 0
  const key = list.map((e) => e.code).join()
  const ok = !waiting && (!need || tick === `ok${key}`)
  const save = async () => {
    if (!fam.generalInfoAckAt) await fam.ackGeneralInfo()
    if (!list.length) return
    const { data: d, error } = await supabase.rpc('ack_funds', { p_codes: list.map((e) => e.code) })
    if (error) throw error
    mine.user = familyId ?? ''; mine.seen = d as Record<string, number>
    bump((x) => x + 1)
  }
  const box: ReactNode = !need ? null : waiting ? <p className="hint" role="status">Checking what you’ve already read…</p> : (
    <div className="card soft ackbox">
      {list.length > 0 && <ul className="ackfunds">{list.map((e) => <li key={e.code}><span className="grow">{e.short_name}</span><DocLinks code={e.code} name={e.short_name} /></li>)}</ul>}
      <label className="ack"><input type="checkbox" checked={tick === `ok${key}`} onChange={(e) => setTick(e.target.checked ? `ok${key}` : '')} /><span>I understand this is general information, not advice{list.length ? `, and I've read ${LICENSED ? 'the PDS and TMD for' : 'what could go wrong with'} ${list.length === 1 ? 'this fund' : 'these funds'}` : ''}. <span className="muted">{list.length ? '(Asked once for each fund, and again if its documents change.)' : '(Asked once.)'}</span></span></label>
    </div>
  )
  return { ok, box, save }
}

/* ------------------------------------------------------------------ a second look at a large sum */

export interface Safety { frozen: { since: string; by_owner: boolean; reason: string | null } | null; bank_changed_at: string | null; withdraw_from: string | null; check_amount: number; max_deposit: number }
export function useSafety(on = true, stamp = '') {
  const { familyId } = useAuth()
  return useCached<Safety>(on && familyId ? `safety:${familyId}:${stamp}` : null, () => rpc<Safety>('money_safety'))
}

/** `ask(amount, go)` runs `go` straight away, or after "Yes, that's right" for a large sum. */
export function useAmountCheck() {
  const { data } = useSafety()
  const [q, setQ] = useState<{ n: number; go: () => void } | null>(null)
  const limit = Number(data?.check_amount ?? 10000)
  const ask = useCallback((n: number, go: () => void) => { if (n >= limit) setQ({ n, go }); else go() }, [limit])
  const sheet = (
    <Sheet open={!!q} onClose={() => setQ(null)} title="Please check this amount">
      {q && <>
        <p className="am-big" id="check-amount">{money(q.n)}</p>
        <p className="center muted">That’s a large amount, so we’re checking it was typed the way you meant.</p>
        <button type="button" className="b pri wide" id="check-yes" onClick={() => { const g = q.go; setQ(null); g() }}>Yes, that’s right</button>
        <button type="button" className="b ghost wide" onClick={() => setQ(null)}>Change it</button>
      </>}
    </Sheet>
  )
  return { ask, sheet }
}
