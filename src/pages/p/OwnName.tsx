// Stage 15 (A6): turning 18, seen by the parent (agree) and by the new owner (their own set-up).
import { useCallback, useEffect, useState } from 'react'
import { Link } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { longDate, money } from '../../lib/invest'
import { useFamily } from '../../lib/familyData'
import { Flow, Icon, LoadProblem, RowsLoading, useBack, useUi } from '../../components/rd'
import { useCached, rpc } from '../../lib/cache'

export interface Handover {
  as: 'teen' | 'parent' | 'new_owner'; nickname: string; day18: string | null; can_start: boolean; status: 'none' | 'started' | 'done'
  steps: Record<'login' | 'email' | 'authenticator' | 'identity' | 'documents' | 'bank' | 'parent', boolean> | null
  details_differ?: boolean; waiting_on_money: boolean; share: boolean; done_at: string | null
}
export const STEP: [keyof NonNullable<Handover['steps']>, string][] = [
  ['login', 'Their own login'], ['email', 'Email confirmed'], ['authenticator', 'Authenticator set up'], ['identity', 'Identity checked'], ['documents', 'Documents accepted'], ['bank', 'Bank account added'], ['parent', 'You agree'],
]
export const Steps = ({ h, words = STEP }: { h: Handover; words?: [string, string][] }) => (
  <ul className="rows card" id="handover-steps">{words.map(([k, label]) => {
    const ok = h.steps?.[k as keyof NonNullable<Handover['steps']>]
    return <li className="row-static" key={k}><span className="ri"><Icon n={ok ? 'check' : 'clock'} size={20} /></span><span className="grow"><b>{label}</b></span><span className="muted">{ok ? 'Done' : 'To do'}</span></li>
  })}</ul>
)

export async function handover(p_teen?: string): Promise<Handover> {
  const { data, error } = await supabase.rpc('handover_state', p_teen ? { p_teen } : {})
  if (error) throw error
  return data as Handover
}

/** "When your teen turns 18": the parent's side. */
export default function OwnNameParent() {
  const back = useBack('/parent/account/investing')
  const fam = useFamily()
  const [list, setList] = useState<Record<string, Handover>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ui = useUi()
  const load = useCallback(async () => {
    try { setError(''); setList(Object.fromEntries(await Promise.all(fam.teens.map(async (t) => [t.id, await handover(t.id)] as const)))) } catch (e) { setError(errorText(e)) }
  }, [fam.teens])
  useEffect(() => { if (fam.teens.length) void load() }, [load, fam.teens.length])
  const agree = async (teen: string, yes: boolean) => {
    setBusy(true); setError('')
    const { data, error: e } = await supabase.rpc('agree_handover', { p_teen: teen, p_agree: yes })
    setBusy(false)
    if (e) return setError(errorText(e))
    setList((l) => ({ ...l, [teen]: data as Handover })); ui.say(yes ? 'Thanks. You agreed.' : 'Paused. Nothing moves until you agree again.')
  }
  return (
    <Flow side="parent" title="When your teen turns 18" onBack={back}>
      <p>You hold each account for your teen as trustee. From their 18th birthday, it can move into their own name. <b>Nothing is sold,</b> and their garden and history go with them.</p>
      {error && <p className="err" role="alert">{error}</p>}
      {fam.teens.length > 0 && !Object.keys(list).length && (error ? <LoadProblem retry={() => { void load() }} /> : <RowsLoading rows={2} label="Loading…" />)}
      {fam.teens.map((t) => {
        const h = list[t.id]
        if (!h) return null
        return (
          <section key={t.id} aria-labelledby={`own-${t.id}`}>
            <h2 id={`own-${t.id}`}>{t.nickname}</h2>
            {h.status === 'none' && <div className="card"><b>{h.can_start ? `${t.nickname} can start now` : h.day18 ? `From ${longDate(h.day18)}` : 'Add their birth date first'}</b>
              <p className="muted" style={{ margin: '4px 0 0' }}>{h.can_start ? `${t.nickname} starts it in Me, “When I turn 18”. Until then nothing changes.` : h.day18 ? 'We’ll remind you both 6, 3 and 1 months before.' : <Link to="/parent/open?step=teens">Add it in the account details</Link>}</p></div>}
            {h.status === 'started' && <>
              <p className="muted">{t.nickname} is setting up their own login. It moves when every step is done.</p>
              <Steps h={h} />
              {h.waiting_on_money && <p className="hint">An order or payment is still on its way. The move waits for it.</p>}
              {h.steps?.parent
                ? <button type="button" className="b wide" disabled={busy} onClick={() => void agree(t.id, false)}>Pause the move</button>
                : <><p className="hint">After the move, {t.nickname} controls the account. You won’t see inside it unless {t.nickname} shares it. <Link to="/parent/statements/download">Save a copy of your records first.</Link></p>
                  <button type="button" className="b pri wide" id="own-agree" disabled={busy} onClick={() => void agree(t.id, true)}>{busy ? 'Saving…' : `Agree to move ${t.nickname}’s account`}</button></>}
            </>}
          </section>
        )
      })}
      <Shared />
      <h2>What happens</h2>
      <ol className="plain-steps"><li>Your teen makes their own login, with their own email and authenticator.</li><li>They confirm their identity, accept the documents and add their bank account.</li><li>You agree here. Then the account moves, usually within minutes.</li></ol>
      <p className="hint">If nobody does anything, nothing changes: you stay the trustee and we keep reminding you both. Moving an account may have tax effects. A registered tax agent can explain them.</p>
    </Flow>
  )
}

/** What a young adult chose to share with the parent who used to hold the account: the value only. */
function Shared() {
  const { data } = useCached('shared-with-me', () => rpc<{ nickname: string; value: number | null }[]>('shared_with_me'))
  if (!data?.length) return null
  return <><h2>Already moved</h2><ul className="rows card" id="shared-with-me">{data.map((x) => <li className="row-static" key={x.nickname}><span className="grow"><b>{x.nickname}</b><span className="muted" style={{ display: 'block' }}>In their own name{x.value == null ? '. They haven’t shared the value.' : ''}</span></span>{x.value != null && <b>{money(Number(x.value))}</b>}</li>)}</ul></>
}

/** The new owner's Home, until the account has moved: what is left to do. */
export function NewOwner({ h, reload }: { h: Handover; reload: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const next: [keyof NonNullable<Handover['steps']>, string, string, string][] = [
    ['identity', 'Check who you are', 'Your legal name, address and birth date', '/parent/open'], ['documents', 'Read and accept the documents', 'The same ones your parent accepted', '/parent/open?step=documents'],
    ['bank', 'Add your bank account', 'Withdrawals can only go there', '/parent/account/investing'],
  ]
  const share = async (on: boolean) => {
    setBusy(true); setError('')
    const { error: e } = await supabase.rpc('share_with_parent', { p_on: on })
    setBusy(false)
    if (e) setError(errorText(e)); else reload()
  }
  return (
    <div id="new-owner">
      <div className="card soft"><b>Your account is nearly yours</b><p className="muted" style={{ margin: '4px 0 0' }}>Finish these steps. Your parent agrees on their phone. Then everything moves here, and nothing is sold.</p></div>
      <ul className="rows card">{next.map(([k, label, sub, to]) => h.steps?.[k]
        ? <li className="row-static" key={k}><span className="ri"><Icon n="check" size={20} /></span><span className="grow"><b>{label}</b></span><span className="muted">Done</span></li>
        : <li key={k}><Link className="row-link" to={to}><span className="grow"><b>{label}</b><span className="muted" style={{ display: 'block' }}>{sub}</span></span><Icon n="chev" size={18} /></Link></li>)}
        <li className="row-static"><span className="ri"><Icon n={h.steps?.parent ? 'check' : 'clock'} size={20} /></span><span className="grow"><b>Your parent agrees</b></span><span className="muted">{h.steps?.parent ? 'Done' : 'Waiting'}</span></li></ul>
      {h.details_differ && <p className="note warn" id="details-differ"><span><b>Your details don’t match this account.</b> Your legal name and birth date must be the same as the ones it was opened with. <Link to="/parent/open">Check yours</Link>, or <Link to="/help/ask?about=account">ask us to help</Link>.</span></p>}
      {h.waiting_on_money && <p className="hint">An order or payment is still on its way. The move waits for it.</p>}
      <label className="switch-row card"><span className="grow"><b>Let my parent see the total value</b><span className="muted" style={{ display: 'block' }}>Only the total. You can change this at any time.</span></span><input type="checkbox" role="switch" checked={h.share} disabled={busy} onChange={(e) => void share(e.target.checked)} /></label>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  )
}
