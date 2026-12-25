// Stage 15: selling. Only a parent can sell, behind the parent PIN. The words stay neutral: what
// will be sold, when, the fee, and the day the money reaches the cash account.
import { useEffect, useLayoutEffect, useState } from 'react'
import { Link, useNavigate, useParams } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { cantBuy, countdown, money, newKey, parseAmount, sydDate, units, unitsFull, type OrderStatus } from '../../lib/invest'
import { useMarketNow } from '../../components/invest'
import { FundPlant } from '../../components/plant13'
import { openWords } from '../../lib/fundInside'
import { Disclaimer, Flow, Info, LoadProblem, RowsLoading, Segments, useBack, useUi } from '../../components/rd'
import { useTeen } from './common'

interface Quote { units: number; units_free: number; price: number; price_date: string; most: number; all: boolean; gross: number; fee: number; net: number; trade_day: string; cash_on: string; market_open: boolean; problem: string | null }
const QN = ['units', 'units_free', 'price', 'most', 'gross', 'fee', 'net'] as const

export function Sell() {
  const { code = '' } = useParams<{ code: string }>()
  const teen = useTeen()
  const fam = useFamily()
  const inv = useInvest()
  const navigate = useNavigate()
  const back = useBack(`/parent/invest/etf/${code}`)
  const mkt = useMarketNow()
  const { say } = useUi()
  const [step, setStep] = useState(1)
  const [how, setHow] = useState<'some' | 'all'>('some')
  const [amt, setAmt] = useState('')
  const [note, setNote] = useState('')
  const [q, setQ] = useState<Quote | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [key, setKey] = useState(newKey)
  const [done, setDone] = useState<{ status: OrderStatus; amount: number; fee: number; cash_on: string; reason: string | null; note: string } | null>(null)
  const e = inv.etfs.find((x) => x.code === code)
  const h = inv.holdings.find((x) => x.teen_id === teen?.id && x.etf_code === code)
  const n = how === 'all' ? null : parseAmount(amt)
  const ask = async (all: boolean, amount: number | null) => {
    const { data, error } = await supabase.rpc('quote_sale', { p_teen: teen!.id, p_etf: code, p_amount: amount, p_all: all })
    if (error) throw error
    const r = data as Record<string, unknown>
    return { ...r, ...Object.fromEntries(QN.map((k) => [k, Number(r[k])])) } as unknown as Quote
  }
  // The most that can be sold now (units in other open sales are left out).
  const [most, setMost] = useState<Quote | null>(null)
  const ready = !!teen && !!h && !!e
  useEffect(() => {
    if (!ready) return
    let on = true
    ask(true, null).then((r) => { if (on) setMost(r) }, (x) => { if (on) setErr(errorText(x)) })
    return () => { on = false }
  }, [ready, teen?.id, code, h?.units]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (step === 1) setErr('') }, [step])

  if (inv.loading || (!teen && fam.loading)) return <Flow side="parent" title="Sell" onBack={back}><RowsLoading label="Loading the fund…" /></Flow>
  if (inv.error && !inv.loaded) return <Flow side="parent" title="Sell" onBack={back}><LoadProblem retry={inv.reload} /></Flow>
  if (!done && (!e || !h || !teen)) return <Flow side="parent" title="Sell" onBack={back}><p>{teen?.nickname ?? 'Your teen'} doesn’t hold this fund, so there’s nothing to sell.</p><Link className="b wide" to="/parent/invest/holdings">See holdings</Link></Flow>
  const name = e?.short_name ?? code
  const paused = e?.status === 'suspended'

  if (done) {
    const net = done.amount - done.fee
    const ended = done.status === 'rejected' || done.status === 'expired'
    const title = ended ? 'The sale didn’t go through' : done.status === 'filled' ? 'Sold' : 'Sale placed'
    return (
      <Flow side="parent" title={title} step={3} of={3} noBack onBack={() => navigate('/parent/invest', { replace: true })}
        footer={<div className="two"><Link className="b" to="/parent/invest/orders" replace>View order</Link><button type="button" className="b pri" onClick={() => navigate('/parent/invest', { replace: true })}>Done</button></div>}>
        <div className="card" id="sale-done" data-status={done.status}>
          {ended ? <p style={{ margin: 0 }}>{done.reason ?? 'Nothing was sold.'} The units are still held.</p> : <>
            <div className="big">{money(done.status === 'filled' ? net : done.amount)}</div>
            <p className="muted" style={{ marginBottom: 0 }}>{done.status === 'filled'
              ? <>From {name}. It reaches {teen?.nickname}'s cash account on <b>{sydDate(done.cash_on)}</b>, and you can invest or withdraw it then.</>
              : <>{name} sells {openWords(mkt.nextOpen, mkt.now)}, at the price then. You can cancel until it does.</>}</p>
          </>}
        </div>
        {!ended && <p className="hint">{teen?.nickname} can see this in their Money tab. Everything their garden has grown stays.</p>}
        <Disclaimer />
      </Flow>
    )
  }

  const review = async () => {
    setBusy(true); setErr('')
    try { setQ(await ask(how === 'all', n)); setKey(newKey()); setStep(2) } catch (x) { setErr(errorText(x)) }
    setBusy(false)
  }
  const go = async () => {
    if (busy || !q) return
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('sell_units', { p_teen: teen!.id, p_etf: code, p_amount: how === 'all' ? null : n, p_all: how === 'all', p_idempotency_key: key, p_note: note.trim() || null })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    const r = data as { status: OrderStatus; amount: unknown; fee: unknown; cash_on: string; reason: string | null }
    setDone({ status: r.status, amount: Number(r.amount), fee: Number(r.fee), cash_on: r.cash_on, reason: r.reason, note })
    say(r.status === 'filled' ? `Sold ${money(Number(r.amount))} of ${name}.` : r.status === 'waiting' ? 'Sale placed. It goes through when the market opens.' : 'The sale didn’t go through.')
    void inv.reload()
  }
  const over = n != null && most != null && n > most.most
  const bad = how === 'some' && (!(n! > 0) || over)

  if (step === 1) return (
    <Flow side="parent" title={`Sell ${name}`} step={1} of={3} onBack={back}
      footer={<button type="button" className="b pri wide" id="sell-next" data-net disabled={busy || bad || paused || !most} onClick={() => void review()}>{busy ? 'Checking…' : 'Review'}</button>}>
      <div className="card row gap">
        <FundPlant cat={e!.category} size={48} />
        <div className="grow"><b>{money(h!.value)} held</b><div className="muted small">{units(h!.units)} units · {money(h!.invested)} put in{h!.price_date ? ` · price for ${sydDate(h!.price_date)}` : ''}</div></div>
      </div>
      {paused && <p className="note warn">{cantBuy(e)} You can sell when it starts again.</p>}
      <Segments value={how} onChange={(v) => { setHow(v); setErr('') }} label="How much to sell" items={[{ v: 'some', label: 'An amount' }, { v: 'all', label: 'All of it' }]} />
      {how === 'some' ? (
        <label className="fld"><span>Amount to sell</span><span className="money-in"><span aria-hidden="true">$</span>
          <input id="sell-amount" inputMode="decimal" value={amt} aria-describedby="sell-hint" aria-invalid={over || undefined} onChange={(x) => setAmt(x.target.value.replace(/[^\d.]/g, ''))} onKeyDown={(x) => { if (x.key === 'Enter' && !bad) void review() }} /></span></label>
      ) : <p>All {most ? units(most.units_free) : units(h!.units)} units of {name}, worth about {money(most?.most ?? h!.value)} now.</p>}
      <p className={over ? 'err' : 'hint'} id="sell-hint" role={over ? 'alert' : undefined}>{most ? `You can sell up to ${money(most.most)}${most.units_free < h!.units ? '. The rest is in another open sale' : ''}.` : 'Checking what can be sold…'}</p>
      {most && <dl className="card quickfacts" id="sell-when">
        <div><dt>Sells</dt><dd>{mkt.open ? 'Now, at today’s price' : `${openWords(mkt.nextOpen, mkt.now)}, at the price then. The market is closed now`}</dd></div>
        <div><dt>Fee</dt><dd>{money(most.fee)}</dd></div>
        <div><dt>Money arrives</dt><dd>{sydDate(most.cash_on)}, in the cash account</dd></div>
        <div><dt>Tax</dt><dd>A sale can count for tax. Details are on the next screen</dd></div>
      </dl>}
      <label className="fld"><span>A note for {teen!.nickname} (optional)</span><input value={note} maxLength={200} placeholder="For example, it’s for the school trip" onChange={(x) => setNote(x.target.value)} /></label>
      <p className="hint">{teen!.nickname} sees the sale, and your note if you add one. The garden never shrinks.</p>
      {err && <p className="err" role="alert">{err}</p>}
      <Disclaimer />
    </Flow>
  )
  const share = q!.units / Number(h!.units)
  const cost = Math.round(h!.invested * share * 100) / 100
  return (
    <Flow side="parent" title="Check the sale" step={2} of={3} onBack={() => setStep(1)}
      footer={<button type="button" className="b pri wide" id="sell-confirm" data-net disabled={busy} onClick={() => void go()}>{busy ? 'Placing…' : `Sell ${money(q!.gross)}`}</button>}>
      <section className="card review" id="sell-review">
        <div className="review-head"><FundPlant cat={e!.category} size={56} /><div className="grow"><h2 className="h3" style={{ margin: 0 }}>{name}</h2><div className="review-amt">{money(q!.gross)}</div><span className="muted small one">{unitsFull(q!.units)} units at {money(q!.price)}{q!.all ? ' · all of it' : ''}</span></div></div>
        <dl>
          <div><dt>Fee</dt><dd>{money(q!.fee)}</dd></div>
          <div><dt>You get</dt><dd><b>{money(q!.net)}</b>{!q!.market_open && <span className="muted">About. The price may be different at the open.</span>}</dd></div>
          <div><dt>When</dt><dd>{q!.market_open ? 'Sells now' : `Sells ${openWords(mkt.nextOpen, mkt.now)}`}{!q!.market_open && <span className="muted">In {countdown(mkt.untilOpen)}. You can cancel until then.</span>}</dd></div>
          <div><dt>Money arrives</dt><dd>{sydDate(q!.cash_on)}<span className="muted">In {teen!.nickname}'s cash account. Sales take 2 business days to settle.</span></dd></div>
          <div><dt>Price used</dt><dd>{sydDate(q!.price_date)}</dd></div>
        </dl>
      </section>
      <div className="row gap"><p className="hint" style={{ margin: 0 }}>About {money(cost)} was put in for these units. Selling can count for tax, and it’s in the yearly tax summary.</p><Info title="Selling and tax"><p>A sale for more than you paid is a capital gain. A sale for less is a capital loss. Units bought first are counted as sold first. The rules for working out tax on gains change on 1 July 2027.</p><p>The tax summary lists every sale with what was paid and what was received. A registered tax agent can say what it means for your family.</p></Info></div>
      {note.trim() && <p className="muted">Note for {teen!.nickname}: “{note.trim()}”</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <Disclaimer />
    </Flow>
  )
}
