import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Layout } from '../../components/Layout'
import { ParentTabs } from '../../components/Tabs'
import { Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { money, parseAmount, pct, signed, sydDayTime, units, whole, type PricePoint } from '../../lib/invest'
import { Disc, Meter, PriceChart, Practice, useMarketNow } from '../../components/invest'

/** v6 etfDetail: price, chart, holding, add an amount to the order, key facts. */
export default function EtfDetail() {
  const { code = '' } = useParams()
  const nav = useNavigate()
  const { teens } = useFamily()
  const { etfs, cats, holdings, wallets, minPerEtf, basket, setBasket, teenId, loading } = useInvest()
  const { open, nextOpen } = useMarketNow()
  const e = etfs.find((x) => x.code === code)
  const c = cats.find((x) => x.code === e?.category)
  const tid = teenId || teens[0]?.id || ''
  const teen = teens.find((t) => t.id === tid)
  const [hist, setHist] = useState<PricePoint[] | null>(null)
  const [range, setRange] = useState<'1y' | 'all'>('1y')
  const inBasket = basket.find((l) => l.etf_code === code)
  const [amt, setAmt] = useState(inBasket?.amount ?? '')
  const [added, setAdded] = useState(false)

  useEffect(() => {
    let live = true
    supabase.from('prices').select('date, price').eq('etf_code', code).order('date').limit(2000)
      .then(({ data }) => { if (live) setHist((data ?? []).map((p) => ({ date: p.date, price: Number(p.price) }))) })
    return () => { live = false }
  }, [code])

  const shown = useMemo(() => {
    if (!hist) return []
    if (range === 'all') return hist
    const from = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10)
    return hist.filter((p) => p.date >= from)
  }, [hist, range])

  if (loading || !hist) return <Layout side="parent" title="ETF" tabs={<ParentTabs />}><Spinner /></Layout>
  if (!e) return <Layout side="parent" title="ETF" tabs={<ParentTabs />}><p>That ETF isn't on the list. <Link to="/parent/invest">Back to Invest</Link></p></Layout>

  const last = hist[hist.length - 1]
  const at = (days: number) => {
    const from = new Date(new Date(`${last.date}T00:00:00Z`).getTime() - days * 86400000).toISOString().slice(0, 10)
    return hist.find((p) => p.date >= from) ?? hist[0]
  }
  const m1 = last.price / at(30).price - 1
  const y1 = last.price / at(365).price - 1
  const h = holdings.find((x) => x.teen_id === tid && x.etf_code === code)
  const free = wallets[tid]?.free_cash ?? 0
  const a = parseAmount(amt)
  const err = !amt ? '' : !(a > 0) ? 'Enter an amount in dollars.' : a < minPerEtf ? `The minimum per ETF is ${whole(minPerEtf)}.` : ''

  const addToOrder = () => {
    setBasket((b) => b.some((l) => l.etf_code === code) ? b.map((l) => (l.etf_code === code ? { ...l, amount: String(a) } : l)) : [...b, { etf_code: code, amount: String(a) }])
    setAdded(true)
  }

  return (
    <Layout side="parent" title={`${e.code} ${e.short_name}`} tabs={<ParentTabs />}>
      <div className="row">
        <button type="button" className="btn ghost sm" onClick={() => nav(-1)}>← Invest</button>
        <Practice />
      </div>
      <p className="fine" style={{ margin: 0 }}>{open ? 'ASX open · closes 4:00 pm' : `ASX closed · opens ${sydDayTime(nextOpen)}`}</p>
      <h1 style={{ marginTop: 4 }}>{e.name}</h1>
      <div className="lbl">{e.code} · {c?.title} · <Meter risk={e.risk} /></div>

      <div className="card" style={{ marginTop: 10 }}>
        <div className="big">{money(last.price)}</div>
        <div className="chg" style={{ whiteSpace: 'normal' }}>{pct(m1)} this month · {pct(y1)} over 12 months</div>
        <div className="seg two-up" style={{ marginTop: 10 }} role="group" aria-label="Chart range">
          <button type="button" aria-pressed={range === '1y'} onClick={() => setRange('1y')}>1 year</button>
          <button type="button" aria-pressed={range === 'all'} onClick={() => setRange('all')}>3 years</button>
        </div>
        <PriceChart pts={shown} label={`Unit price of ${e.code} (made up)`} />
        <p className="fine">Made-up prices, one per trading day. Past performance is not a reliable indicator of future performance.</p>
      </div>

      {h && h.units > 0 && (
        <div className="card">
          <b>{teen?.nickname ?? 'Your teen'}'s holding</b>
          <div className="kv">
            <div><span>Units</span><b>{units(h.units)}</b></div>
            <div><span>Value</span><b>{money(h.value)}</b></div>
            <div><span>Change</span><b className={h.value >= h.invested ? 'up' : 'down'}>{signed(h.value - h.invested)}</b></div>
          </div>
        </div>
      )}

      <div className="card">
        <b>Buy</b>
        <label className="lbl" htmlFor="buyAmt" style={{ display: 'block', marginTop: 8 }}>Amount ($)</label>
        <input id="buyAmt" type="text" inputMode="decimal" placeholder="0.00" value={amt} onChange={(ev) => { setAmt(ev.target.value); setAdded(false) }} />
        <div className="chips" role="group" aria-label="Quick amounts">
          {[minPerEtf, 100, 250].filter((v, i, x) => x.indexOf(v) === i).map((v) => (
            <button key={v} type="button" aria-pressed={a === v} onClick={() => { setAmt(String(v)); setAdded(false) }}>${v}</button>
          ))}
          {free >= minPerEtf && <button type="button" onClick={() => { setAmt(String(free)); setAdded(false) }}>All cash {money(free)}</button>}
        </div>
        <p className="fine" style={{ marginTop: 0 }}>
          {a > 0 ? `About ${units(a / last.price)} units at today's price. ` : ''}
          Free cash in the practice wallet: {money(free)}. Minimum {whole(minPerEtf)} per ETF. Part units allowed.{' '}
          {open ? 'The market is open, so it is filled straight away at the current price.' : `The market is closed. The order waits and is filled when the ASX opens (${sydDayTime(nextOpen)}).`}
        </p>
        {err && <p className="warn" role="alert">{err}</p>}
        <button type="button" className="btn pri wide" disabled={!(a >= minPerEtf)} onClick={addToOrder}>
          {inBasket ? `Update order: ${a > 0 ? money(a) : ''}` : `Add to order ${a > 0 ? money(a) : ''}`}
        </button>
        <div role="status" aria-live="polite">
          {added && (
            <p className="ok">Added to the order for {teen?.nickname ?? 'your teen'}. <Link to="/parent/invest?way=now#order">Review order ({basket.length} ETF{basket.length === 1 ? '' : 's'})</Link> or add another ETF.</p>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <b>Key facts</b>
        <p className="fine">
          <b>What it holds:</b> {e.description}<br />
          <b>What it's for:</b> {c?.purpose}<br />
          <b>Ups and downs:</b> {c?.moves}<br />
          <b>Fee:</b> {e.fee.toFixed(2)}% a year (made up)<br />
          <Meter risk={e.risk} />
        </p>
        <Disc />
      </div>
    </Layout>
  )
}
