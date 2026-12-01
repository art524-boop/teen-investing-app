import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useInvest, useTick } from '../lib/investData'
import {
  CAT_COLOUR, KIND, RISKS, countdown, money, pct, splitParts, splitTotal, sydDayTime, sydWhen, units,
  type Etf, type Order, type PricePoint, type Split,
} from '../lib/invest'

/** v6 DISC: shown wherever an ETF is named. */
export function Disc({ extra }: { extra?: ReactNode }) {
  return <p className="fine disc">General information only, not advice. Example funds; fees and returns are made up.{extra ? <> {extra}</> : null}</p>
}

/** "Practice money" tag on every money screen. */
export function Practice() {
  return <span className="chip prac">Practice money</span>
}

export function Meter({ risk }: { risk: Etf['risk'] }) {
  const n = RISKS.indexOf(risk)
  return (
    <span className="nowrap">Risk: {risk}
      <span className="meter" aria-hidden="true">{RISKS.map((_, i) => <i key={i} className={i <= n ? 'on' : ''} />)}</span>
    </span>
  )
}

export function Spark({ pts }: { pts: PricePoint[] }) {
  const a = pts.slice(-22).map((p) => p.price)
  if (a.length < 2) return <span className="spark" />
  const lo = Math.min(...a), hi = Math.max(...a)
  const d = a.map((v, i) => `${i ? 'L' : 'M'}${(i * 60 / (a.length - 1)).toFixed(1)} ${(22 - ((v - lo) / ((hi - lo) || 1)) * 20).toFixed(1)}`).join('')
  return <svg className="spark" viewBox="0 0 60 24" aria-hidden="true"><path d={d} fill="none" stroke="#5b6b64" strokeWidth="1.6" /></svg>
}

/** Current price and change over ~1 month from the recent prices. */
export function priceInfo(pts: PricePoint[] | undefined) {
  if (!pts?.length) return { price: 0, date: '', m1: 0 }
  const last = pts[pts.length - 1]
  const first = pts[Math.max(0, pts.length - 22)]
  return { price: last.price, date: last.date, m1: first.price ? last.price / first.price - 1 : 0 }
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** v6 priceChart: area + line, three price gridlines, month labels along the bottom. */
export function PriceChart({ pts, label }: { pts: PricePoint[]; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(320)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 320))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = 170, L = 50, R = 12, T = 12, B = 24
  const arr = pts.map((p) => p.price)
  if (arr.length < 2) return <div className="fig" ref={ref} />
  const lo = Math.min(...arr), hi = Math.max(...arr), pad = (hi - lo) * 0.12 || 1, a = lo - pad, b = hi + pad
  const n = arr.length
  const x = (i: number) => L + (i * (w - L - R)) / (n - 1)
  const y = (v: number) => T + (1 - (v - a) / (b - a)) * (H - T - B)
  const d = arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')
  // a label at each new month, thinned to fit
  const marks: { i: number; t: string }[] = []
  pts.forEach((p, i) => {
    if (i === 0 || p.date.slice(0, 7) !== pts[i - 1].date.slice(0, 7)) {
      const mo = Number(p.date.slice(5, 7)) - 1
      marks.push({ i, t: mo === 0 || n > 300 ? `${MON[mo]} ’${p.date.slice(2, 4)}` : MON[mo] })
    }
  })
  const room = Math.max(1, Math.ceil(marks.length / (w < 360 ? 4 : 6)))
  const first = pts[0], last = pts[n - 1]
  const summary = `${label}: ${money(first.price)} on ${first.date} to ${money(last.price)} on ${last.date}, low ${money(lo)}, high ${money(hi)}.`
  return (
    <div className="fig" ref={ref}>
      <svg viewBox={`0 0 ${w} ${H}`} role="img" aria-label={summary}>
        <g fontSize="13" fill="#5b6b64">
          {[lo, (lo + hi) / 2, hi].map((v, k) => (
            <g key={k}>
              <line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke="#e3e9e5" />
              <text x={L - 6} y={y(v) + 4} textAnchor="end">${v.toFixed(v < 100 ? 1 : 0)}</text>
            </g>
          ))}
          {marks.filter((_, k) => k % room === 0).map((m) => (
            <text key={m.i} x={Math.min(Math.max(x(m.i), L + 14), w - R - 14)} y={H - 5} textAnchor="middle">{m.t}</text>
          ))}
        </g>
        <path d={`${d}L${x(n - 1)} ${H - B}L${x(0)} ${H - B}Z`} fill="#1f6b4f14" />
        <path d={d} fill="none" stroke="#1f6b4f" strokeWidth="2" strokeLinejoin="round" />
        <circle cx={x(n - 1)} cy={y(arr[n - 1])} r="4" fill="#1f6b4f" />
      </svg>
    </div>
  )
}

/** Server-synced clock: is the market open right now, and when does it next open? */
export function useMarketNow() {
  const { market } = useInvest()
  useTick(1000)
  const now = Date.now() + market.offset
  const open = market.open ? !market.closesAt || now < market.closesAt : now >= market.nextOpen
  return { now, open, untilOpen: Math.max(0, market.nextOpen - now), nextOpen: market.nextOpen }
}

export function Countdown() {
  const { untilOpen } = useMarketNow()
  return <span className="cd">{countdown(untilOpen)}</span>
}

/** v6 marketCard (without the demo button). */
export function MarketCard({ waiting }: { waiting: number }) {
  const { open, nextOpen } = useMarketNow()
  return (
    <div className={`card ${open ? '' : 'calm'}`}>
      <div className="row al">
        <b>{open ? 'ASX market is open' : 'ASX market is closed'}</b>
        <span className={`chip ${open ? 'ok' : 'wait'}`}>{open ? 'Buys happen now' : 'Orders wait'}</span>
      </div>
      <p className="fine" style={{ marginTop: 4 }}>
        {open ? 'ASX open · closes 4:00 pm' : <>ASX closed · opens {sydDayTime(nextOpen)} · in <Countdown /></>}. Sydney time. Weekends closed; public holidays aren't counted yet.
      </p>
      <p className="fine">
        {open ? 'Orders are filled straight away at the current price.'
          : `Orders placed now wait and are filled when the market opens.${waiting ? ` ${waiting} waiting.` : ''}`}
      </p>
    </div>
  )
}

/** v6 lifecycle steps for an order. */
export function OrderSteps({ o }: { o: Order }) {
  const placed = o.kind === 'milestone' ? 'Approved' : 'Placed'
  return (
    <ol className="steps" aria-label="Order steps">
      <li className="on"><span>{placed}<span className="note">{money(o.amount)} from the wallet</span></span><span>{sydWhen(o.placed_at)}</span></li>
      {o.status === 'waiting' && (
        <>
          <li className="on"><span>Waiting for the market<span className="note">Buys when the ASX opens</span></span><span /></li>
          <li><span>Bought at market open</span><span>in <Countdown /></span></li>
        </>
      )}
      {o.status === 'filled' && o.filled_at && (
        <li className="on"><span>Bought<span className="note">{o.lines.map((l) => `${l.etf_code}: ${units(l.units ?? 0)} units at ${money(l.price ?? 0)}`).join(' · ')}</span></span><span>{sydWhen(o.filled_at)}</span></li>
      )}
      {o.status === 'cancelled' && o.cancelled_at && (
        <li className="x"><span>Cancelled<span className="note">Money returned to the wallet</span></span><span>{sydWhen(o.cancelled_at)}</span></li>
      )}
    </ol>
  )
}

export const orderTitle = (o: Order) =>
  `${KIND[o.kind]}${o.milestone_level ? ` · Level ${o.milestone_level}` : ''} · ${o.lines.map((l) => l.etf_code).join(', ')}`

/** One ETF in a list (v6 etfrow). */
export function EtfRow({ e, pts, held, to }: { e: Etf; pts: PricePoint[] | undefined; held?: boolean; to: string }) {
  const p = priceInfo(pts)
  return (
    <Link className="etfrow" to={to} aria-label={`${e.code} ${e.name}, ${money(p.price)}`}>
      <span><b>{e.code}{held ? <> <span className="chip ok" style={{ fontSize: 12 }}>held</span></> : null}</b><span className="lbl">{e.short_name} · {e.fee.toFixed(2)}%</span></span>
      <Spark pts={pts ?? []} />
      <span className="px">{money(p.price)}<span className="lbl" style={{ textAlign: 'right' }}>{pct(p.m1)} 1M</span></span>
    </Link>
  )
}

/** v6 editor(): choose ETFs and whole-percent shares for a plan; warns about the per-ETF minimum. */
export function SplitEditor({ split, onChange, amount, min, etfs, title, note }: {
  split: Split; onChange: (s: Split) => void; amount: number; min: number; etfs: Etf[]; title: string; note: ReactNode
}) {
  const ids = Object.keys(split).sort()
  const [add, setAdd] = useState('')
  const sum = splitTotal(split)
  const { bad } = splitParts(split, amount, min)
  const byCode = Object.fromEntries(etfs.map((e) => [e.code, e]))
  const step = (id: string, dlt: number) => onChange({ ...split, [id]: Math.max(0, Math.min(100, (split[id] ?? 0) + dlt)) })
  const choices = etfs.filter((e) => !(e.code in split))
  return (
    <div className="quote">
      <b>{title}</b>
      <p className="fine">{note}</p>
      {ids.length === 0 && <p className="warn">No ETFs yet. Add one below.</p>}
      {ids.map((id) => {
        const e = byCode[id]
        const a = split[id]
        return (
          <div className="alloc" key={id}>
            <div className="row al">
              <div><b>{e?.short_name ?? id}</b><div className="lbl">{id}</div></div>
              <span className="amt">{a}% · {money((amount * a) / 100)}</span>
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <button type="button" className="btn sq" aria-label={`Less ${e?.short_name ?? id}`} disabled={a <= 0} onClick={() => step(id, -10)}>−</button>
              <div className="abar" aria-hidden="true"><i style={{ width: `${a}%`, background: CAT_COLOUR[e?.category ?? ''] ?? '#1f6b4f' }} /></div>
              <span className="pc">{a}%</span>
              <button type="button" className="btn sq" aria-label={`More ${e?.short_name ?? id}`} disabled={a >= 100} onClick={() => step(id, 10)}>+</button>
            </div>
            <div className="row">
              <label className="lbl" htmlFor={`pc-${id}`}>Exact %</label>
              <input id={`pc-${id}`} type="number" inputMode="numeric" min={0} max={100} step={1} value={a} style={{ width: 90 }}
                onChange={(ev) => onChange({ ...split, [id]: Math.max(0, Math.min(100, Math.round(Number(ev.target.value) || 0))) })} />
              <button type="button" className="btn ghost sm" onClick={() => { const s = { ...split }; delete s[id]; onChange(s) }}>Remove {id}</button>
            </div>
          </div>
        )
      })}
      <div className="two" style={{ marginTop: 10 }}>
        <select aria-label="ETF to add" value={add} onChange={(e) => setAdd(e.target.value)}>
          <option value="">Choose an ETF…</option>
          {choices.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.short_name}</option>)}
        </select>
        <button type="button" className="btn" disabled={!add} onClick={() => { onChange({ ...split, [add]: ids.length ? 0 : 100 }); setAdd('') }}>Add ETF</button>
      </div>
      <div className="row trow"><span>Total</span><b>{sum === 100 ? '✓ 100%' : `${sum}% (must be 100%)`}</b></div>
      {bad.length > 0 && (
        <p className="warn">{bad.join(', ')} would be under the {money(min).replace('.00', '')} minimum per ETF at {money(amount).replace('.00', '')}. Use fewer ETFs or larger shares.</p>
      )}
    </div>
  )
}

/** Holdings mix bar by category (v6 .mix). */
export function MixBar({ parts }: { parts: { cat: string; title: string; value: number }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0)
  if (!total) return null
  return (
    <>
      <div className="mix" aria-hidden="true">{parts.map((p) => <i key={p.cat} style={{ width: `${(p.value / total) * 100}%`, background: CAT_COLOUR[p.cat] }} />)}</div>
      <div className="legend">{parts.map((p) => <span key={p.cat}><span className="swc" style={{ background: CAT_COLOUR[p.cat] }} />{p.title} {Math.round((p.value / total) * 100)}%</span>)}</div>
    </>
  )
}
