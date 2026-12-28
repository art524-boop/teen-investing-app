// Stage 15: everything about one teen's cash. What is free, held or settling; adding and withdrawing;
// PayTo agreements; what happens to fund payments; stopping money going out; and every movement,
// paged, by type and year.
import { LICENSED } from '../../lib/app'
import { Pic, type PicName } from '../../art/Art'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from '../../lib/router'
import { liveChannel, supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { usePaged } from '../../lib/paged'
import { FREQ, longDate, money, sydDate, sydWhen } from '../../lib/invest'
import { asksDetails, bsbText, useAccount } from '../../lib/account'
import { rpc, useCached } from '../../lib/cache'
import { Cols, Flow, Icon, Info, LoadProblem, RowsLoading, Sheet, useBack, useUi } from '../../components/rd'
import { AddMoneySheet, DEP_STATUS, METHOD, WD_STATUS, WithdrawSheet, type DepositStatus, type WithdrawalStatus } from './cash'
import { CashExtras, PShell, useTeen } from './common'
import { useSafety, type Safety } from './checks'
import { yearsSince } from './Orders'

/* ------------------------------------------------------------------ PayTo agreements */

interface Agreement { id: string; purpose: 'add_money' | 'steady'; max_amount: number; frequency: 'any_time' | 'weekly' | 'fortnightly' | 'monthly'; status: 'awaiting' | 'active' | 'paused' | 'cancelled' | 'declined'; account_name: string; bsb: string; account_last3: string; status_reason: string | null; created_at: string }
const AG_STATUS: Record<Agreement['status'], string> = { awaiting: 'Waiting for your bank app', active: 'Active', paused: 'Paused', cancelled: 'Cancelled', declined: 'Declined' }

function Agreements({ teenId, stamp }: { teenId: string; stamp: string }) {
  const { say } = useUi()
  const { acct } = useAccount()
  const [rows, setRows] = useState<Agreement[] | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<Agreement | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('payto_agreements').select('id, purpose, max_amount, frequency, status, account_name, bsb, account_last3, status_reason, created_at').eq('teen_id', teenId).order('created_at', { ascending: false }).limit(20)
    if (e) { setError(errorText(e)); return }
    setError('')
    setRows((data ?? []).map((a) => ({ ...a, max_amount: Number(a.max_amount) })) as Agreement[])
  }, [teenId])
  useEffect(() => { void load() }, [load, stamp])
  const act = async (action: 'pause' | 'resume' | 'cancel') => {
    if (!open || busy) return
    setBusy(true)
    const { error: e } = await supabase.rpc('change_agreement', { p_id: open.id, p_action: action })
    setBusy(false)
    if (e) { setOpen(null); say(errorText(e)); return }
    setOpen(null)
    say(action === 'pause' ? 'PayTo agreement paused.' : action === 'resume' ? 'PayTo agreement on again.' : 'PayTo agreement cancelled.')
    void load()
  }
  // No bank details asked for means no agreement to show.
  if (acct && !asksDetails(acct) && !rows?.length) return null
  const live = rows?.filter((a) => a.status !== 'cancelled' && a.status !== 'declined') ?? []
  const old = rows?.filter((a) => a.status === 'declined' || a.status === 'cancelled').slice(0, 3) ?? []
  const what = (a: Agreement) => (a.purpose === 'steady' ? 'Steady plan' : 'Adding money')
  return (
    <section aria-labelledby="ag-h">
      <h2 className="sec" id="ag-h">PayTo agreements <Info title="PayTo agreements"><p>A PayTo agreement lets us take money from your bank account, up to a limit you approve in your banking app. Nothing is taken above it.</p><p>You can pause or cancel one here or in your banking app at any time. A bank transfer always works without one.</p></Info></h2>
      {error && <LoadProblem retry={load} />}
      {!rows && !error && <RowsLoading rows={1} label="Loading PayTo agreements…" />}
      {rows && !live.length && <p className="muted" id="ag-none">None right now. You’ll be asked to approve one the first time you add money by PayTo or turn on a steady plan.</p>}
      {[...live, ...old].length > 0 && <ul className="rows card" id="agreements">{[...live, ...old].map((a) => {
        const ended = a.status === 'declined' || a.status === 'cancelled'
        const inner = <><span className="grow"><b>{what(a)}</b><span className="muted one">Up to {money(a.max_amount)} {a.frequency === 'any_time' ? 'each time' : FREQ[a.frequency].toLowerCase()} · ending {a.account_last3}</span></span><span className={`pill st-${a.status === 'active' ? 'cleared' : a.status === 'awaiting' ? 'pending' : ended ? 'failed' : 'requested'}`}>{AG_STATUS[a.status]}</span></>
        return <li key={a.id}>{ended ? <span className="row-link static">{inner}</span> : <button type="button" className="row-link" onClick={() => setOpen(a)}>{inner}<Icon n="chev" size={18} /></button>}</li>
      })}</ul>}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `PayTo: ${what(open).toLowerCase()}` : 'PayTo'}>
        {open && <>
          <div className="facts card">
            <div><span>Limit</span><b>{money(open.max_amount)} {open.frequency === 'any_time' ? 'each time' : FREQ[open.frequency].toLowerCase()}</b></div>
            <div><span>Status</span><b>{AG_STATUS[open.status]}</b></div>
            <div className="wide"><span>From</span><b>{open.account_name} · BSB {bsbText(open.bsb)} · ending {open.account_last3}</b></div>
          </div>
          {open.status === 'awaiting' && <p className="note info">{LICENSED ? 'Open your banking app and approve it there. Money can’t move until you do.' : 'This is an example agreement. There’s nothing to approve in your banking app.'}</p>}
          {open.status === 'active' && <button type="button" className="b wide" disabled={busy} onClick={() => void act('pause')}>Pause</button>}
          {open.status === 'paused' && <button type="button" className="b pri wide" disabled={busy} onClick={() => void act('resume')}>Resume</button>}
          <button type="button" className="b wide danger" style={{ marginTop: 8 }} disabled={busy} onClick={() => void act('cancel')}>Cancel the agreement</button>
          {open.purpose === 'steady' && <p className="hint">Cancelling also pauses the steady plan.</p>}
        </>}
      </Sheet>
    </section>
  )
}

/* ------------------------------------------------------------------ stopping money going out */

export function SafetyCard({ s, reload }: { s: Safety | undefined; reload: () => void }) {
  const fam = useFamily()
  const { say } = useUi()
  const [params, setParams] = useSearchParams()
  const [open, setOpen] = useState(params.get('s') === 'safety')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (fam.isDemo) return null
  const close = () => { setOpen(false); setErr(''); if (params.get('s')) { const p = new URLSearchParams(params); p.delete('s'); setParams(p, { replace: true }) } }
  const run = async (fn: string, args: Record<string, unknown>, done: string) => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc(fn, args)
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    say(done); reload(); close()
  }
  const frozen = s?.frozen
  return (
    <>
      {frozen && <div className="note warn" id="frozen-note" role="status"><Icon n="lock" size={20} /><span><b>Money out is frozen.</b> {frozen.by_owner ? 'We paused it to keep your family safe. ' : 'Nothing can be withdrawn until you unfreeze it.'}{frozen.by_owner && <Link to="/help/ask?about=account">Get help and we’ll sort it out together</Link>}</span></div>}
      {!frozen && s?.withdraw_from && <p className="note info" id="bank-hold">Your bank account changed, so withdrawals start again on {sydWhen(s.withdraw_from)}. This keeps your money safe.</p>}
      <ul className="rows card"><li><button type="button" className="row-link" id="safety-open" onClick={() => setOpen(true)}><span className="ri"><Icon n="lock" size={20} /></span><span className="grow"><b>Stop money going out</b><span className="muted one">{frozen ? 'On: withdrawals are frozen' : 'If something doesn’t look right'}</span></span><Icon n="chev" size={18} /></button></li></ul>
      <Sheet open={open} onClose={close} title="Stop money going out">
        {frozen ? <>
          <p style={{ marginTop: 0 }}>Withdrawals have been frozen since {longDate(frozen.since)}. Investments, tasks and lessons carry on as usual.</p>
          {frozen.by_owner ? <Link className="b pri wide" to="/help" onClick={close}>Get help</Link>
            : <button type="button" className="b pri wide" id="unfreeze" disabled={busy} onClick={() => void run('unfreeze_money_out', {}, 'Money out is on again.')}>{busy ? 'One moment…' : 'Unfreeze with my authenticator code'}</button>}
        </> : <>
          <p style={{ marginTop: 0 }}>This freezes every withdrawal for your family straight away. To turn it off again you’ll need your authenticator code.</p>
          <p className="muted">Use it if a withdrawal or a bank account change wasn’t you, or if you’ve lost your phone.</p>
          <button type="button" className="b pri wide" id="freeze-not-me" disabled={busy} onClick={() => void run('freeze_money_out', { p_reason: 'not_me' }, 'Money out is frozen.')}>This wasn’t me: freeze now</button>
          <button type="button" className="b wide" id="freeze" style={{ marginTop: 8 }} disabled={busy} onClick={() => void run('freeze_money_out', { p_reason: 'parent' }, 'Money out is frozen.')}>Freeze, just to be safe</button>
        </>}
        {err && <p className="err" role="alert">{err}</p>}
      </Sheet>
    </>
  )
}

/* ------------------------------------------------------------------ fund payments (distributions) */

function FundPayments({ teenId, choice }: { teenId: string; choice: 'cash' | 'reinvest' }) {
  const inv = useInvest()
  const { say } = useUi()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const pick = async (c: 'cash' | 'reinvest') => {
    if (c === choice) { setOpen(false); return }
    setBusy(true)
    const { error } = await supabase.rpc('set_distribution_choice', { p_teen: teenId, p_choice: c })
    setBusy(false)
    if (error) { say(errorText(error)); return }
    await inv.reload(); setOpen(false)
    say(c === 'cash' ? 'Fund payments go to the cash account.' : 'Fund payments buy more of the same fund.')
  }
  return <>
    <ul className="rows card"><li><button type="button" className="row-link" id="dist-open" onClick={() => setOpen(true)}><span className="ri"><Icon n="repeat" size={20} /></span><span className="grow"><b>Payments from funds</b><span className="muted one">{choice === 'cash' ? 'Go to the cash account' : 'Buy more of the same fund'}</span></span><Icon n="chev" size={18} /></button></li></ul>
    <Sheet open={open} onClose={() => setOpen(false)} title="Payments from funds">
      <p style={{ marginTop: 0 }}>Some funds pay out a share of what they earn, called a distribution. How often and how much changes, and some funds don’t pay any. Choose where those payments go.</p>
      <div className="stack" role="radiogroup" aria-label="Where fund payments go">
        {([['cash', 'To the cash account', 'Invest it later or withdraw it.'], ['reinvest', 'Buy more of the same fund', 'It’s invested at the next price, with no fee.']] as const).map(([c, t, h]) => (
          <button key={c} type="button" role="radio" aria-checked={choice === c} className={`choice ${choice === c ? 'on' : ''}`} disabled={busy} onClick={() => void pick(c)}><b>{t}</b><span className="muted">{h}</span></button>
        ))}
      </div>
      <p className="hint">Either way it counts for tax, even if it buys more of the fund. It counts in the financial year it relates to, which can be the year before it’s paid. The fund’s own tax statement shows which year.</p>
    </Sheet>
  </>
}

/* ------------------------------------------------------------------ every movement */

interface Move { id: string; type: 'deposit' | 'withdrawal' | 'distribution' | 'sale' | 'older'; at: string; amount: number; status: string; method: 'payto' | 'bank_transfer' | null; source: string | null; reference: string | null; reason: string | null; account: string | null; hold: string | null; etf_code: string | null; choice: string | null; due_on: string | null }
const TYPES = [['', 'All'], ['deposit', 'Money in'], ['withdrawal', 'Money out'], ['sale', 'Sales'], ['distribution', 'Fund payments']] as const

export function moveText(m: Move, fund: (c: string) => string): { title: string; sub: string; sign: string; status: string; tone: string } {
  if (m.type === 'deposit') return { title: m.source === 'steady_plan' ? 'Steady plan money' : m.status === 'failed' ? `${METHOD[m.method ?? 'payto']} payment` : m.method === 'bank_transfer' ? 'Bank transfer in' : 'Money added by PayTo', sub: m.status === 'failed' && m.reason ? m.reason : m.method === 'payto' ? 'From your bank account' : `Reference ${m.reference}`, sign: m.status === 'failed' ? '' : '+', status: DEP_STATUS[m.status as DepositStatus] ?? m.status, tone: m.status }
  if (m.type === 'withdrawal') return { title: 'Withdrawal', sub: m.status === 'failed' && m.reason ? m.reason : m.hold ? LICENSED ? 'We’re checking this one before it leaves. Usually within a business day.' : 'We’re checking this one. It’s an example, so no money is sent to your bank.' : `To ${m.account}`, sign: m.status === 'failed' ? '' : '−', status: m.hold ? 'Being checked' : WD_STATUS[m.status as WithdrawalStatus] ?? m.status, tone: m.hold ? 'pending' : m.status }
  if (m.type === 'sale') return { title: `Sale of ${fund(m.etf_code ?? '')}`, sub: m.status === 'settling' && m.due_on ? `Reaches the cash account on ${sydDate(m.due_on)}` : 'Sold. The money is in the cash account', sign: '+', status: m.status === 'settling' ? 'Settling' : 'Cleared', tone: m.status === 'settling' ? 'pending' : 'cleared' }
  if (m.type === 'distribution') return { title: `Payment from ${fund(m.etf_code ?? '')}`, sub: m.choice === 'reinvest' ? 'Bought more of the same fund' : 'To the cash account', sign: '+', status: 'Paid', tone: 'paid' }
  return { title: 'Money added', sub: 'Before payment records were kept', sign: '+', status: 'Cleared', tone: 'cleared' }
}

const MOVE_PIC: Record<Move['type'], PicName> = { deposit: 'bank', older: 'bank', withdrawal: 'orders', sale: 'orders', distribution: 'gift' }

export function MoneyPage() {
  const teen = useTeen()
  const fam = useFamily()
  const inv = useInvest()
  const [params, setParams] = useSearchParams()
  const type = params.get('type') ?? '', year = params.get('year') ?? ''
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }) }
  const [add, setAdd] = useState(false)
  const [out, setOut] = useState(false)
  // Anything that changes the money (cleared, paid, failed, settled) reads the first page again.
  const [tick, setTick] = useState(0)
  const bump = useCallback(() => setTick((t) => t + 1), [])
  const id = teen?.id
  const wait = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!id) return
    const soon = () => { window.clearTimeout(wait.current); wait.current = window.setTimeout(bump, 200) }
    const stop = liveChannel(`moves:${id}`, (ch) => {
      for (const table of ['deposits', 'withdrawals']) ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `teen_id=eq.${id}` }, soon)
      ch.subscribe((s) => { if (s === 'SUBSCRIBED') soon() })
    })
    return () => { window.clearTimeout(wait.current); stop() }
  }, [id, bump])
  const w = id ? inv.wallets[id] : undefined
  const cashKey = w ? `${w.free_cash}|${w.steady_cash}|${w.settling_cash}` : ''
  const list = usePaged<Move>('money_page', { p_teen: id, p_year: year ? Number(year) : null, p_type: type || null }, (m) => m.at, id && fam.loaded ? `${id}|${type}|${year}|${tick}|${cashKey}` : null)
  const moving = !!list.rows?.some((m) => m.status === 'requested' || m.status === 'pending')
  useEffect(() => { if (!moving) return; const t = setInterval(bump, 6000); return () => clearInterval(t) }, [moving, bump])
  const safety = useSafety(!fam.isDemo, String(tick))
  if (!teen) return <PShell title="Money in and out">{fam.error ? <LoadProblem retry={fam.reload} /> : <RowsLoading label="Loading…" />}</PShell>
  if (inv.error && !inv.loaded) return <PShell title="Money in and out"><LoadProblem retry={inv.reload} /></PShell>
  const fund = (c: string) => inv.etfs.find((e) => e.code === c)?.short_name ?? c
  return (
    <PShell title="Money in and out" sub={teen.nickname}>
      <p style={{ marginTop: 0 }}><Link className="backlink" to="/parent/invest">Invest</Link></p>
      <Cols side={<>
        {!fam.isDemo && <Agreements teenId={teen.id} stamp={`${tick}`} />}
        <h2 className="sec">Settings and safety</h2>
        <FundPayments teenId={teen.id} choice={w?.distribution_choice ?? 'cash'} />
        <SafetyCard s={safety.data} reload={bump} />
        <ul className="rows card"><li><Link className="row-link" to="/parent/invest/fees"><span className="ri"><Icon n="list" size={20} /></span><span className="grow"><b>Fees</b><span className="muted one">What each kind of order costs</span></span><Icon n="chev" size={18} /></Link></li></ul>
      </>}>
      <div className="card" id="cash-card">
        <div className="facts">
          <div><span>Cash account (free to invest)</span><b>{inv.loading ? '…' : money(w?.free_cash ?? 0)}</b></div>
          <div><span>Saved for the steady plan</span><b>{inv.loading ? '…' : money(w?.steady_cash ?? 0)}</b></div>
          <CashExtras w={w} />
        </div>
        <div className="row gap" style={{ marginTop: 12 }}>
          <button type="button" className="b pri" id="money-add" onClick={() => setAdd(true)}>Add money</button>
          <button type="button" className="b" id="money-withdraw" onClick={() => setOut(true)}>Withdraw</button>
        </div>
      </div>
      <h2 className="sec">Payments</h2>
      <div className="row sortrow filters"><label className="sortsel"><span>Show</span><select id="move-kind" value={type} onChange={(e) => set('type', e.target.value)}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className="sortsel"><span>Year</span><select value={year} onChange={(e) => set('year', e.target.value)}><option value="">All</option>{yearsSince(teen.created_at).map((y) => <option key={y} value={y}>{y}</option>)}</select></label></div>
      {list.error ? <LoadProblem retry={list.retry} /> : !list.rows ? <RowsLoading label="Loading money in and out…" /> : !list.rows.length ? <p className="muted" id="moves-none">{type || year ? 'Nothing matches.' : 'No money in or out yet.'}</p> : (
        <ul className="rows card" id="money-moves">
          {list.rows.map((m) => { const t = moveText(m, fund); return (
            <li key={`${m.type}${m.id}`} className="row-static">
              <Pic n={MOVE_PIC[m.type]} size={32} />
              <span className="grow"><b>{t.title}</b><span className="muted" style={{ display: 'block', fontSize: 14 }}>{longDate(m.at)} · {t.sub}</span></span>
              <span style={{ textAlign: 'right' }}><b>{t.sign}{money(Number(m.amount))}</b><br /><span className={`pill st-${t.tone}`}>{t.status}</span></span>
            </li>) })}
        </ul>
      )}
      {list.more && <button type="button" className="more-btn" disabled={list.busy} onClick={list.next}>{list.busy ? 'Loading…' : 'Show more'}</button>}
      </Cols>
      <AddMoneySheet open={add} onClose={() => { setAdd(false); bump() }} teen={teen} />
      <WithdrawSheet open={out} onClose={() => { setOut(false); bump() }} teen={teen} onDone={bump} />
    </PShell>
  )
}

/* ------------------------------------------------------------------ fees */

interface Fee { flat: number; percent: number }
interface Fees { now: Fee; sell: Fee; coming: (Fee & { kind: string; starts_on: string; note: string | null })[] }
const feeText = (f: Fee | null | undefined) => {
  const flat = Number(f?.flat ?? 0), pc = Number(f?.percent ?? 0)
  return !flat && !pc ? '$0, no fee' : [flat ? `${money(flat)} an order` : '', pc ? `${pc}% of the order` : ''].filter(Boolean).join(' plus ')
}
export function FeesPage() {
  const back = useBack('/parent/invest/money')
  const { data, error } = useCached<Fees>('fees_now', () => rpc<Fees>('fees_now'))
  const rows: [string, string][] = [['Invest now', feeText(data?.now)], ['Sale', feeText(data?.sell)], ['Steady plan', '$0, no fee'], ['Milestone', '$0, no fee'], ['Reinvested fund payment', '$0, no fee'], ['Adding or withdrawing money', '$0, no fee']]
  const NAMES: Record<string, string> = { now: 'Invest now', sell: 'Sales' }
  return (
    <Flow side="parent" title="Fees" onBack={back}>
      {error ? <p className="err" role="alert">{error}</p> : !data ? <RowsLoading label="Loading fees…" rows={2} /> : <>
        <p className="muted">What we charge for each kind of order. You always see the fee before you confirm, and an order keeps the fee it was placed with.</p>
        <ul className="rows card" id="fee-list">{rows.map(([k, v]) => <li key={k} className="row-static"><span className="grow">{k}</span><b>{v}</b></li>)}</ul>
        {(data.coming ?? []).map((c, i) => <p key={i} className="note info"><span><b>{NAMES[c.kind] ?? c.kind}: {feeText(c)} from {longDate(c.starts_on)}.</b> {c.note ?? ''}</span></p>)}
        <h2>Fees inside the funds</h2>
        <p>Each fund also has its own yearly fee, shown as a percentage on the fund’s page. The fund takes it out before its price is worked out, so you never pay it separately.</p>
        <Link className="b wide" to="/parent/invest/funds">See each fund’s fee</Link>
      </>}
    </Flow>
  )
}
