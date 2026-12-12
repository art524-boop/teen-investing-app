import { useLayoutEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { fmtDay, useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import {
  FREQ, PER_MONTH, cents, milestoneState, money, progressText, newKey, parseAmount, splitParts, splitTotal, sydDate, sydDayTime, unitsFull, whole,
  type Order, type Split,
} from '../../lib/invest'
import { Countdown, Disc, Practice, SplitEditor, useMarketNow } from '../../components/invest'
import { Bar } from '../teen/Learn'
import { Sheet } from '../../components/ui'

type Msg = { ok: boolean; text: string; addMoney?: boolean } | null
const errOf = (e: { message?: string; hint?: string } | null): Msg =>
  e ? { ok: false, text: errorText(e as never), addMoney: e.hint === 'add_money' } : null

/** v6 walletCard + moneyPanel: free cash, steady cash, money waiting in orders, Add practice money. */
export function WalletCard({ teenId, openAdd, onAddOpen }: { teenId: string; openAdd: boolean; onAddOpen: (o: boolean) => void }) {
  const { wallets, orders, walletMax, reload } = useInvest()
  const w = wallets[teenId] ?? { free_cash: 0, steady_cash: 0 }
  const waiting = orders.filter((o) => o.teen_id === teenId && o.status === 'waiting').reduce((a, o) => a + o.amount, 0)
  const [amt, setAmt] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const [key, setKey] = useState(newKey)
  const a = parseAmount(amt)
  const room = cents(walletMax - w.free_cash)
  const problem = !amt ? '' : !(a > 0) ? 'Enter an amount in dollars, like 250 or 99.50.' : a > room ? `The practice wallet can hold up to ${whole(walletMax)}. You can add up to ${money(room)} more.` : ''
  useLayoutEffect(() => { if (openAdd) { setKey(newKey()); setMsg(null) } }, [openAdd])

  const add = async () => {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('add_practice_money', { p_teen: teenId, p_amount: a, p_idempotency_key: key })
    setBusy(false)
    if (error) return setMsg(errOf(error))
    setMsg({ ok: true, text: `Added ${money(Number((data as { added: number }).added))}. Free to invest: ${money(Number((data as { free_cash: number }).free_cash))}.` })
    setAmt(''); setKey(newKey()); onAddOpen(false)
    await reload()
  }

  return (
    <div className="card" id="wallet">
      <div className="row"><b>Practice wallet</b><Practice /></div>
      <div className="kv">
        <div><span>Free to invest</span><b>{money(w.free_cash)}</b></div>
        <div><span>Steady plan</span><b>{money(w.steady_cash)}</b></div>
        <div><span>{waiting ? 'Waiting for open' : 'In orders'}</span><b>{money(waiting)}</b></div>
      </div>
      <p className="fine">Practice money: nothing real is bought or paid. The free wallet holds up to {whole(walletMax)}.</p>
      <div role="status" aria-live="polite">{msg && !openAdd && <p className={msg.ok ? 'ok' : 'err'}>{msg.text}</p>}</div>
      {!openAdd ? (
        <button type="button" className="btn pri wide" onClick={() => onAddOpen(true)}>Add practice money</button>
      ) : (
        <div className="quote" style={{ marginTop: 10 }}>
          <label className="lbl" htmlFor="addAmt">Amount to add ($)</label>
          <input id="addAmt" type="text" inputMode="decimal" placeholder="0.00" value={amt} onChange={(e) => setAmt(e.target.value)} autoFocus
            aria-describedby="addAmt-help" />
          <div className="chips" role="group" aria-label="Quick amounts">
            {[50, 100, 250, 500, 1000].map((v) => <button key={v} type="button" aria-pressed={a === v} onClick={() => setAmt(String(v))}>${v}</button>)}
          </div>
          <p className="fine" id="addAmt-help" style={{ marginTop: 0 }}>Practice money appears in the wallet straight away. In the live app this would come from your bank.</p>
          {problem && <p className="warn" role="alert">{problem}</p>}
          {msg && !msg.ok && <p className="err" role="alert">{msg.text}</p>}
          <div className="two">
            <button type="button" className="btn" onClick={() => { onAddOpen(false); setAmt('') }}>Cancel</button>
            <button type="button" className="btn pri" disabled={busy || !(a > 0) || !!problem} onClick={add}>{busy ? 'Adding…' : `Add ${a > 0 ? money(a) : ''}`}</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Confirm sheet for an Invest now order, then the result ("Filled at $x" or the countdown). */
/**
 * The general-information tick, asked once per account (Stage 8). Before the first confirm it's a
 * checkbox; after that it's a short reminder line with the date it was confirmed.
 */
export function AckTick({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const { generalInfoAckAt } = useFamily()
  if (generalInfoAckAt) return <p className="fine ack-note">General information, not advice (you confirmed this on {fmtDay(generalInfoAckAt)}).</p>
  return <label className="chk"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />I understand this is general information, not advice.</label>
}
export function useAck() {
  const { generalInfoAckAt, ackGeneralInfo } = useFamily()
  return {
    ackOk: (ticked: boolean) => !!generalInfoAckAt || ticked,
    recordAck: () => { if (!generalInfoAckAt) void ackGeneralInfo().catch(() => {}) },
  }
}

export function OrderSheet({ open, onClose, onEdit, teenId, onAddMoney }: { open: boolean; onClose: () => void; onEdit?: () => void; teenId: string; onAddMoney: () => void }) {
  const { basket, setBasket, etfs, wallets, minPerEtf, reload } = useInvest()
  const { generalInfoAckAt, ackGeneralInfo } = useFamily()
  // The general-information tick is asked once per account; after that it's a reminder line.
  const needAck = !generalInfoAckAt
  const { open: mktOpen, nextOpen } = useMarketNow()
  const [chk, setChk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const [key, setKey] = useState(newKey)
  const [result, setResult] = useState<Order | null>(null)
  useLayoutEffect(() => { if (open) { setChk(false); setMsg(null); setResult(null); setKey(newKey()) } }, [open])
  const byCode = Object.fromEntries(etfs.map((e) => [e.code, e]))
  const lines = basket.map((l) => ({ ...l, n: parseAmount(l.amount) }))
  const total = cents(lines.reduce((a, l) => a + (l.n > 0 ? l.n : 0), 0))
  const free = wallets[teenId]?.free_cash ?? 0
  const small = lines.filter((l) => !(l.n >= minPerEtf)).map((l) => l.etf_code)
  const problem = !lines.length ? 'Add an amount for at least one ETF.'
    : small.length ? `Each ETF in an order must be at least ${whole(minPerEtf)}. Change: ${small.join(', ')}.`
    : total > free ? `The wallet has ${money(free)} free. Add ${money(total - free)} to the wallet first.` : ''

  const confirm = async () => {
    setBusy(true); setMsg(null)
    if (needAck) {
      try { await ackGeneralInfo() } catch (e) { setBusy(false); return setMsg(errOf(e as Parameters<typeof errOf>[0])) }
    }
    const { data, error } = await supabase.rpc('invest_now', {
      p_teen: teenId, p_lines: lines.map((l) => ({ etf_code: l.etf_code, amount: l.n })), p_idempotency_key: key,
    })
    setBusy(false)
    if (error) return setMsg(errOf(error))
    const r = data as { order_id: string; status: Order['status']; amount: number; placed_at: string; filled_at: string | null; lines: Order['lines'] }
    setResult({ id: r.order_id, teen_id: teenId, kind: 'now', amount: Number(r.amount), status: r.status, placed_at: r.placed_at, filled_at: r.filled_at, cancelled_at: null, milestone_level: null, lines: r.lines })
    setBasket([])
    await reload()
  }

  return (
    <Sheet open={open} onClose={onClose} title={result ? (result.status === 'filled' ? 'Order filled' : 'Waiting for the market') : mktOpen ? `Buy ${money(total)} now?` : `Buy ${money(total)} when the market opens?`}>
      {result ? (
        <div role="status">
          {result.status === 'filled' ? (
            <ul className="fine">
              {result.lines.map((l) => <li key={l.etf_code}><b>{l.etf_code}</b>: filled at {money(Number(l.price))} · {unitsFull(Number(l.units))} units for {money(Number(l.amount))}</li>)}
            </ul>
          ) : (
            <p className="fine"><b>Waiting for the market — opens in <Countdown /></b><br />It buys when the ASX opens ({sydDayTime(nextOpen)}). You can cancel it until then.</p>
          )}
          <p className="fine">Your order is recorded in the log.</p>
          <Disc />
          <button type="button" className="btn pri wide" onClick={onClose}>Done</button>
        </div>
      ) : (
        <>
          <p className="fine" style={{ marginTop: 0 }}>
            {money(total)} comes from the practice wallet ({money(free)} free). {mktOpen ? 'The market is open, so it is bought straight away at the current price.' : `The market is closed, so it waits and is bought when the ASX opens (${sydDayTime(nextOpen)}).`}
          </p>
          <ul className="fine">
            {lines.map((l) => <li key={l.etf_code}>{byCode[l.etf_code]?.short_name ?? l.etf_code} ({l.etf_code}): {l.n > 0 ? money(l.n) : '—'}</li>)}
          </ul>
          <p className="fine">Values can fall as well as rise.</p>
          {problem && <p className="warn" role="alert">{problem}</p>}
          {msg && <p className="err" role="alert">{msg.text}</p>}
          {(msg?.addMoney || total > free) && <button type="button" className="btn sm" onClick={() => { onClose(); onAddMoney() }}>Add practice money</button>}
          <Disc />
          <AckTick checked={chk} onChange={setChk} />
          <div className="two" style={{ marginTop: 12 }}>
            <button type="button" className="btn" onClick={onEdit ?? onClose}>{onEdit ? 'Edit order' : 'Back'}</button>
            <button type="button" className="btn pri" disabled={busy || (needAck && !chk) || !!problem} onClick={confirm}>
              {busy ? 'Placing…' : mktOpen ? `Buy now ${money(total)}` : `Buy at market open ${money(total)}`}
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}

/** v6 steadyPanel. */
export function SteadyPanel({ teenId }: { teenId: string }) {
  const { plans, wallets, etfs, minPerEtf, reload } = useInvest()
  const plan = plans.find((p) => p.teen_id === teenId && p.kind === 'steady')
  const w = wallets[teenId] ?? { free_cash: 0, steady_cash: 0 }
  const [amt, setAmt] = useState('')
  const [freq, setFreq] = useState<'weekly' | 'fortnightly' | 'monthly'>('fortnightly')
  const [auto, setAuto] = useState('')
  const [split, setSplit] = useState<Split>({})
  const [editing, setEditing] = useState(false)
  const [chk, setChk] = useState(false)
  const { ackOk, recordAck } = useAck()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const reset = () => {
    if (!plan) return
    setAmt(String(plan.amount)); setFreq(plan.frequency ?? 'fortnightly'); setAuto(String(plan.auto_amount ?? 100)); setSplit(plan.etf_split); setEditing(false); setChk(false)
  }
  useLayoutEffect(reset, [plan?.teen_id, plan?.amount, plan?.frequency, plan?.auto_amount, plan?.active, JSON.stringify(plan?.etf_split)]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!plan) return null

  const a = parseAmount(amt), au = parseAmount(auto)
  const { bad } = splitParts(split, au > 0 ? au : 0, minPerEtf)
  const changed = a !== plan.amount || freq !== plan.frequency || au !== plan.auto_amount || JSON.stringify(split) !== JSON.stringify(plan.etf_split)
  const problem = !(a > 0) ? 'Enter how much to add each time.'
    : !(au >= 100) ? 'The auto-invest amount must be at least $100.'
    : splitTotal(split) !== 100 ? `The plan adds up to ${splitTotal(split)}%. It must add up to 100%.`
    : bad.length ? `At ${whole(au)}, ${bad.join(', ')} would be under the ${whole(minPerEtf)} minimum per ETF. Raise the auto-invest amount or use fewer ETFs.` : ''
  const perMonth = plan.active ? plan.amount * PER_MONTH[plan.frequency ?? 'fortnightly'] : 0
  const left = Math.max(0, (plan.auto_amount ?? 100) - w.steady_cash)
  const byCode = Object.fromEntries(etfs.map((e) => [e.code, e]))

  const save = async (active: boolean) => {
    setBusy(true); setMsg(null)
    const { error } = await supabase.rpc('save_steady_plan', {
      p_teen: teenId, p_amount: active ? a : plan.amount, p_frequency: active ? freq : plan.frequency,
      p_split: active ? split : plan.etf_split, p_auto_amount: active ? au : plan.auto_amount, p_active: active,
    })
    setBusy(false)
    if (error) return setMsg(errOf(error))
    setMsg({ ok: true, text: active ? 'Steady plan saved.' : 'Steady plan paused. Nothing more is added until you turn it back on.' })
    if (active) recordAck()
    setEditing(false); setChk(false)
    await reload()
  }

  return (
    <div>
      <div className="row" style={{ marginTop: 6 }}><b>Steady plan</b><span className={`chip ${plan.active ? 'ok' : ''}`}>{plan.active ? 'On' : 'Off'}</span></div>
      <p className="fine" style={{ marginTop: 2 }}>
        Practice money is added to the steady part of the wallet on each due day at 9 am Sydney time. When it reaches the auto-invest amount, it is invested in your steady plan ETFs automatically. Separate from milestones.
      </p>
      <div className="two">
        <div><label className="lbl" htmlFor="s-amt">Add each time ($)</label><input id="s-amt" type="text" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></div>
        <div><label className="lbl" htmlFor="s-freq">How often</label>
          <select id="s-freq" value={freq} onChange={(e) => setFreq(e.target.value as typeof freq)}>
            {(['weekly', 'fortnightly', 'monthly'] as const).map((f) => <option key={f} value={f}>{FREQ[f]}</option>)}
          </select></div>
      </div>
      <label className="lbl" htmlFor="s-auto" style={{ display: 'block', marginTop: 8 }}>Auto-invest when it reaches ($, at least 100)</label>
      <input id="s-auto" type="text" inputMode="decimal" value={auto} onChange={(e) => setAuto(e.target.value)} />
      <div className="kv">
        <div><span>Per month</span><b>{whole(perMonth)}</b></div>
        <div><span>Built up</span><b>{money(w.steady_cash)}</b></div>
        <div><span>Next deposit</span><b>{plan.active && plan.next_due ? sydDate(plan.next_due) : 'paused'}</b></div>
      </div>
      <Bar value={w.steady_cash} max={plan.auto_amount ?? 100} label="Steady plan money built up" />
      <p className="fine">{plan.active ? (left > 0 ? `${money(left)} more until it auto-invests ${whole(plan.auto_amount ?? 100)}.` : 'Ready to auto-invest at the next 9 am run.') : 'Turn the plan on to start adding practice money.'}</p>
      {editing ? (
        <SplitEditor split={split} onChange={setSplit} amount={au > 0 ? au : 0} min={minPerEtf} etfs={etfs} title="Steady plan ETFs" note="Each automatic buy is split across these ETFs." />
      ) : (
        <div style={{ marginTop: 10 }}>
          {Object.keys(split).sort().map((id) => <div className="row trow" key={id}><span>{byCode[id]?.short_name ?? id} <span className="lbl">{id}</span></span><b className="amt">{split[id]}%</b></div>)}
          <button type="button" className="btn sm dash" style={{ marginTop: 8 }} onClick={() => setEditing(true)}>Change steady plan ETFs</button>
        </div>
      )}
      <Disc />
      {problem && (changed || !plan.active) && <p className="warn" role="alert">{problem}</p>}
      {msg && <p className={msg.ok ? 'ok' : 'err'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
      {(changed || !plan.active) && (
        <>
          <AckTick checked={chk} onChange={setChk} />
          <div className="two" style={{ marginTop: 10 }}>
            <button type="button" className="btn" onClick={reset} disabled={!changed}>Cancel</button>
            <button type="button" className="btn pri" disabled={busy || !ackOk(chk) || !!problem} onClick={() => save(true)}>{busy ? 'Saving…' : plan.active ? 'Save steady plan' : 'Turn on steady plan'}</button>
          </div>
        </>
      )}
      {plan.active && !changed && <button type="button" className="btn wide" style={{ marginTop: 10 }} disabled={busy} onClick={() => save(false)}>Pause steady plan</button>}
    </div>
  )
}

/** v6 milePanel + the approve sheet. */
export function MilestonePanel({ teenId, onAddMoney }: { teenId: string; onAddMoney: () => void }) {
  const { teens, balances, topics } = useFamily()
  const { plans, milestones, wallets, etfs, minPerEtf, reload } = useInvest()
  const { open: mktOpen, nextOpen } = useMarketNow()
  const teen = teens.find((t) => t.id === teenId)
  const plan = plans.find((p) => p.teen_id === teenId && p.kind === 'milestone')
  const ms = useMemo(() => milestones.filter((m) => m.teen_id === teenId), [milestones, teenId])
  const st = milestoneState(balances[teenId] ?? 0, plan, ms)
  const free = wallets[teenId]?.free_cash ?? 0
  const name = teen?.nickname ?? 'Your teen'
  const nextTopic = topics.find((t) => t.unlock_level === (teen?.unlocked_level ?? 0) + 1)

  const [amt, setAmt] = useState('')
  const [perk, setPerk] = useState('')
  const [split, setSplit] = useState<Split>({})
  const [editing, setEditing] = useState(false)
  const [chk, setChk] = useState(false)
  const { ackOk, recordAck } = useAck()
  const [und, setUnd] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const [done, setDone] = useState<{ level: number; order: Order; unlocked: number } | null>(null)
  const reset = () => {
    if (!plan) return
    setAmt(String(plan.amount)); setPerk(plan.perk ?? ''); setSplit(plan.etf_split); setEditing(false); setChk(false)
  }
  useLayoutEffect(reset, [plan?.teen_id, plan?.amount, plan?.perk, JSON.stringify(plan?.etf_split)]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!plan) return null

  const a = parseAmount(amt)
  const { bad } = splitParts(split, a > 0 ? a : 0, minPerEtf)
  const changed = a !== plan.amount || (perk.trim() || null) !== (plan.perk ?? null) || JSON.stringify(split) !== JSON.stringify(plan.etf_split)
  const problem = !(a >= 100) ? 'The milestone amount must be at least $100.'
    : a !== Math.floor(a) ? 'Use a whole-dollar amount (1 credit stands for $1).'
    : splitTotal(split) !== 100 ? `The plan adds up to ${splitTotal(split)}%. It must add up to 100%.`
    : bad.length ? `Each ETF in an order must be at least ${whole(minPerEtf)}. Use fewer ETFs in the milestone plan, or larger shares.` : ''
  // v6 mileCheck, for the approve card
  const z = st.pending ? st.pending.amount : st.z
  const parts = splitParts(plan.etf_split, z, minPerEtf)
  const check = !Object.keys(plan.etf_split).length ? 'Set up the milestone plan first.'
    : parts.bad.length ? `Each ETF in an order must be at least ${whole(minPerEtf)}. Use fewer ETFs in the milestone plan, or larger shares.`
    : free < z ? `The wallet has ${money(free)} free. Add ${money(z - free)} to the wallet first.` : ''
  const byCode = Object.fromEntries(etfs.map((e) => [e.code, e]))

  const save = async () => {
    setBusy(true); setMsg(null)
    const { error } = await supabase.rpc('save_milestone_plan', { p_teen: teenId, p_amount: a, p_split: split, p_perk: perk.trim() || null })
    setBusy(false)
    if (error) return setMsg(errOf(error))
    setMsg({ ok: true, text: 'Milestone plan saved.' })
    recordAck()
    setEditing(false); setChk(false)
    await reload()
  }
  const approve = async () => {
    if (!st.pending) return
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('approve_milestone', { p_teen: teenId, p_level: st.pending.level })
    setBusy(false)
    if (error) { setSheet(false); return setMsg(errOf(error)) }
    const r = data as { level: number; unlocked_level: number; order: { order_id: string; status: Order['status']; amount: number; placed_at: string; filled_at: string | null; lines: Order['lines'] } }
    setDone({
      level: r.level, unlocked: r.unlocked_level,
      order: { id: r.order.order_id, teen_id: teenId, kind: 'milestone', amount: Number(r.order.amount), status: r.order.status, placed_at: r.order.placed_at, filled_at: r.order.filled_at, cancelled_at: null, milestone_level: r.level, lines: r.order.lines },
    })
    recordAck()
    setUnd(false)
    await reload()
  }

  return (
    <div>
      <b style={{ display: 'block', marginTop: 6 }}>{name}'s milestones</b>
      <p className="fine" style={{ marginTop: 2 }}>
        Milestones keep {name} learning. Each level needs as many credits as the milestone amount, and invests that amount from your wallet into the milestone plan.
      </p>
      <label className="lbl" htmlFor="m-amt" style={{ display: 'block', marginTop: 8 }}>Milestone amount for each level ($, at least 100, no upper limit)</label>
      <input id="m-amt" type="text" inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value)} />
      <div className="amt progress-line" style={{ marginTop: 8 }}>{progressText(st)}</div>
      <Bar value={st.credits} max={st.z} label={`${name}'s credits toward Level ${st.level}`} />
      <label className="lbl" htmlFor="m-perk" style={{ display: 'block', marginTop: 10 }}>Family perk for the Level {st.level} milestone (lives outside the app)</label>
      <input id="m-perk" type="text" maxLength={60} placeholder="For example, movie night" value={perk} onChange={(e) => setPerk(e.target.value)} />
      {editing ? (
        <SplitEditor split={split} onChange={setSplit} amount={a > 0 ? a : 0} min={minPerEtf} etfs={etfs} title="Milestone plan"
          note={<>Every {a > 0 ? whole(a) : 'milestone'} milestone buys this same mix. A plan works best when it stays the same for years. Changes apply to future milestones only; nothing already invested is sold.</>} />
      ) : (
        <div style={{ marginTop: 10 }}>
          {Object.keys(split).length === 0 && <p className="warn">No milestone plan yet. Choose the ETFs each milestone buys.</p>}
          {Object.keys(split).sort().map((id) => <div className="row trow" key={id}><span>{byCode[id]?.short_name ?? id} <span className="lbl">{id}</span></span><b className="amt">{split[id]}% · {money(((a > 0 ? a : 0) * split[id]) / 100)}</b></div>)}
          <button type="button" className="btn sm dash" style={{ marginTop: 8 }} onClick={() => setEditing(true)}>{Object.keys(split).length ? 'Change milestone plan' : 'Set up milestone plan'}</button>
        </div>
      )}
      <Disc />
      {changed && (
        <>
          {problem && <p className="warn" role="alert">{problem}</p>}
          <AckTick checked={chk} onChange={setChk} />
          <div className="two" style={{ marginTop: 10 }}>
            <button type="button" className="btn" onClick={reset}>Cancel</button>
            <button type="button" className="btn pri" disabled={busy || !ackOk(chk) || !!problem} onClick={save}>{busy ? 'Saving…' : 'Save milestone plan'}</button>
          </div>
        </>
      )}
      {msg && (
        <div role={msg.ok ? 'status' : 'alert'}>
          <p className={msg.ok ? 'ok' : 'err'}>{msg.text}</p>
          {msg.addMoney && <button type="button" className="btn sm" onClick={onAddMoney}>Add practice money</button>}
        </div>
      )}

      {done && (
        <div className="quote" style={{ marginTop: 12 }} role="status">
          <b>Level {done.level} approved.</b>
          {done.order.status === 'filled'
            ? <ul className="fine">{done.order.lines.map((l) => <li key={l.etf_code}>{l.etf_code}: filled at {money(Number(l.price))} · {unitsFull(Number(l.units))} units</li>)}</ul>
            : <p className="fine"><b>Waiting for the market — opens in <Countdown /></b>. Milestone orders can't be cancelled.</p>}
          <p className="fine">A new learning topic is open for {name}.</p>
          <button type="button" className="btn sm" onClick={() => setDone(null)}>OK</button>
        </div>
      )}

      {st.pending && !editing && !done && (
        <div className="quote" style={{ marginTop: 12 }} id="approve-card">
          <b>Level {st.pending.level} reached: invest {whole(z)}</b>
          <ul className="fine">
            <li>{whole(z)} comes from your practice wallet ({money(free)} free).</li>
            <li>{mktOpen ? 'It is bought straight away at the current price.' : `The market is closed, so it is bought when the ASX opens (${sydDayTime(nextOpen)}).`}</li>
            <li>Milestone orders can't be cancelled.</li>
            <li>Values can fall as well as rise.</li>
            {nextTopic && <li>{name} unlocks a new learning topic: <b>{nextTopic.title}</b>.</li>}
            {st.pending.perk && <li>Family perk: <b>{st.pending.perk}</b></li>}
          </ul>
          {check && <p className="warn">{check}</p>}
          {free < z && <button type="button" className="btn sm" onClick={onAddMoney}>Add practice money</button>}
          <AckTick checked={und} onChange={setUnd} />
          <button type="button" className="btn pri wide" style={{ marginTop: 10 }} disabled={!!check || !ackOk(und)} onClick={() => setSheet(true)}>Approve {whole(z)}</button>
        </div>
      )}

      {st.done.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <span className="lbl">Milestones so far</span>
          {[...st.done].reverse().map((m) => (
            <div className="act row" key={m.id}><span>Level {m.level} ({m.credits_total} credits){m.perk ? ` · ${m.perk}` : ''}</span><b>{whole(m.amount)}</b></div>
          ))}
        </div>
      )}

      <Sheet open={sheet} onClose={() => setSheet(false)} title={`Invest ${whole(z)} for ${name}'s Level ${st.pending?.level ?? st.level} milestone?`}>
        <p className="fine" style={{ marginTop: 0 }}>
          {whole(z)} comes from your practice wallet. {mktOpen ? 'It is bought straight away at the current price.' : `The market is closed, so it is bought when the ASX opens (${sydDayTime(nextOpen)}).`} Your approval is recorded. Practice money: nothing real happens.
        </p>
        <ul className="fine">{parts.parts.map((p) => <li key={p.etf_code}>{byCode[p.etf_code]?.short_name ?? p.etf_code} ({p.etf_code}): {money(p.amount)} ({p.pct}%)</li>)}</ul>
        <Disc />
        <div className="two" style={{ marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => setSheet(false)}>Back</button>
          <button type="button" className="btn pri" disabled={busy} onClick={async () => { await approve(); setSheet(false) }}>{busy ? 'Approving…' : 'Confirm'}</button>
        </div>
      </Sheet>
    </div>
  )
}
