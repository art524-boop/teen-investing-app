// Stage 15: every order and where it is up to. Open orders come from the live data; the whole
// history comes 30 at a time and can be narrowed by type and year.
import { useEffect, useState } from 'react'
import { useSearchParams, Link } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useInvest } from '../../lib/investData'
import { usePaged } from '../../lib/paged'
import { KIND, ORDER_STATUS, countdown, isOpenOrder, money, sydDate, sydWhen, unitPrice, units, type Etf, type Order } from '../../lib/invest'
import { useMarketNow } from '../../components/invest'
import { openWords } from '../../lib/fundInside'
import { Disclaimer, Empty, Flow, Info, LoadProblem, RowsLoading, Sheet, useBack, useUi } from '../../components/rd'
import { FirstTip } from '../../components/FirstTip'
import { useTeen } from './common'

const TYPES = [['', 'All'], ['open', 'Open'], ['now', 'Invest now'], ['steady', 'Steady plan'], ['milestone', 'Milestones'], ['sell', 'Sales'], ['ended', 'Didn’t go through']] as const

const HOLD: Record<string, string> = {
  price_late: 'Waiting for today’s price. It goes through as soon as the price arrives.',
  price_check: 'Waiting while we check this fund’s price. Nothing is needed from you.',
  fund_paused: 'Trading in this fund is paused. The order waits, and you can cancel it.',
}
/** Years a family can have orders in, newest first. */
export const yearsSince = (iso: string | undefined) => {
  const now = Number(new Date().toLocaleString('en-AU', { timeZone: 'Australia/Sydney', year: 'numeric' }))
  const from = iso ? Number(iso.slice(0, 4)) : now
  return Array.from({ length: Math.max(1, now - from + 1) }, (_, i) => now - i)
}

type Row = Order & { fee: number }
const clean = (o: Row): Row => ({
  ...o, amount: Number(o.amount), fee: Number(o.fee ?? 0), refunded: Number(o.refunded ?? 0), asked_amount: o.asked_amount == null ? null : Number(o.asked_amount),
  lines: o.lines.map((l) => ({ ...l, amount: Number(l.amount), units: l.units == null ? null : Number(l.units), price: l.price == null ? null : Number(l.price), sell_units: l.sell_units == null ? null : Number(l.sell_units) })),
})

/** What this order did, line by line, in words. */
export function orderLines(o: Order, name: (code: string) => string) {
  return o.lines.map((l) => `${name(l.etf_code)}${l.price && l.units ? ` · ${units(Number(l.units))} units at ${unitPrice(Number(l.price))}` : o.kind === 'sell' && l.sell_units ? ` · ${units(l.sell_units)} units` : ''}`)
}

export function OrderCard({ o, byCode, onCancel, onRetry, busy, again }: { o: Order; byCode: Record<string, Etf>; onCancel: () => void; onRetry: () => void; busy: boolean; again?: boolean }) {
  const mkt = useMarketNow()
  const sale = o.kind === 'sell'
  const open = isOpenOrder(o)
  const kind = o.kind === 'milestone' ? `Milestone · Level ${o.milestone_level}` : KIND[o.kind]
  const asked = o.asked_amount ?? o.amount
  const partly = o.status === 'filled' && o.asked_amount != null && !sale && asked - o.amount > 0.005
  return (
    <article className="card order" data-status={o.status} data-kind={o.kind}>
      <div className="row"><b>{money(o.status === 'part_filled' ? asked : o.amount || asked)} · {kind}</b><span className={`st ${o.status === 'submitted' || o.status === 'part_filled' ? 'waiting' : o.status === 'rejected' || o.status === 'expired' ? 'failed' : o.status}`}>{ORDER_STATUS[o.status]}</span></div>
      <div className="muted">{orderLines(o, (c) => byCode[c]?.short_name ?? c).map((t, i) => <div key={i}>{t}</div>)}</div>
      <div className="muted small">Placed {sydWhen(o.placed_at)}{o.filled_at ? ` · ${sale ? 'sold' : 'bought'} ${sydWhen(o.filled_at)}` : ''}{o.ended_at ? ` · ended ${sydWhen(o.ended_at)}` : ''}</div>
      {!!o.fee && <div className="muted small">Fee {money(o.fee)}</div>}
      {partly && <p className="note info">Only {money(o.amount)} of {money(asked)} could be bought. {money(o.refunded ?? 0)} went back to the cash account.</p>}
      {o.status === 'part_filled' && <p className="note info">Part of this order has gone through. The rest is still on its way.</p>}
      {(o.status === 'rejected' || o.status === 'expired') && <p className="note warn">{o.reason || 'This order didn’t go through.'}{!sale && ` ${money(o.refunded || asked)} is back in the cash account.`}</p>}
      {open && o.hold_reason && <p className="note info">{HOLD[o.hold_reason] ?? 'This order is waiting.'}</p>}
      {sale && o.status === 'filled' && o.settles_on && <div className="muted small">{money(o.amount - (o.fee ?? 0))} reaches the cash account on {sydDate(o.settles_on)}</div>}
      {o.status === 'waiting' && (
        <div className="row" style={{ marginTop: 8 }}>
          <span className="muted">{o.hold_reason ? '' : `${sale ? 'Sells' : 'Buys'} ${openWords(mkt.nextOpen, mkt.now)} · in ${countdown(mkt.untilOpen)}`}</span>
          {o.kind !== 'milestone' ? <button type="button" className="b sm" disabled={busy} onClick={onCancel}>Cancel</button> : <span className="muted small">Milestone orders can't be cancelled</span>}
        </div>
      )}
      {again && <p className="muted small" style={{ margin: '6px 0 0' }}>You placed this order again.</p>}
      {!again && (o.status === 'rejected' || o.status === 'expired') && (sale
        ? <Link className="b sm" style={{ marginTop: 8 }} to={`/parent/invest/sell/${o.lines[0]?.etf_code}`}>Sell again</Link>
        : o.kind !== 'reinvest' && <button type="button" className="b sm" style={{ marginTop: 8 }} disabled={busy} onClick={onRetry}>{busy ? 'Trying…' : 'Try this order again'}</button>)}
      {o.status === 'filled' && <Link className="linkish small" to={`/parent/statements/confirmation/${o.id}`}>Trade confirmation</Link>}
    </article>
  )
}

export function Orders() {
  const teen = useTeen()
  const inv = useInvest()
  const back = useBack('/parent/invest')
  const { say } = useUi()
  const [params, setParams] = useSearchParams()
  const type = params.get('type') ?? ''
  const year = params.get('year') ?? ''
  const set = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }) }
  const [busy, setBusy] = useState('')
  const [ask, setAsk] = useState<Order | null>(null)
  const mine = inv.orders.filter((o) => o.teen_id === teen?.id)
  const live = mine.map((o) => `${o.id.slice(0, 8)}${o.status}${o.hold_reason ?? ''}`).join()
  const key = teen && !inv.loading ? `${teen.id}|${type}|${year}|${live}` : null
  const list = usePaged<Row>('orders_page', { p_teen: teen?.id, p_year: year ? Number(year) : null, p_type: type || null }, (r) => r.placed_at, key)
  // An order that changed while the page was open shows its live state at once.
  const rows = list.rows?.map((r) => { const o = mine.find((x) => x.id === r.id); return clean(o ? { ...r, ...o, fee: o.fee ?? 0 } : r) })
  const retried = new Set([...(list.rows ?? []), ...mine].map((o) => o.retry_of).filter(Boolean))
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  const anyWaiting = mine.some((o) => o.status === 'waiting')
  useEffect(() => { if (ask && rows && !rows.some((o) => o.id === ask.id && o.status === 'waiting')) setAsk(null) }, [ask, rows])
  const cancel = async (o: Order) => {
    setAsk(null); setBusy(o.id)
    const { data, error } = await supabase.rpc('cancel_order', { p_order: o.id })
    setBusy('')
    if (error) { say(`Couldn't cancel it: ${errorText(error)}`); return }
    say((data as { cancel_asked?: boolean } | null)?.cancel_asked ? 'We’ve asked the broker to cancel. We’ll tell you what they say.' : o.kind === 'sell' ? 'Sale cancelled. Nothing was sold.' : `Order cancelled. ${money(o.amount + (o.fee ?? 0))} is back in the cash account.`)
    await inv.reload()
  }
  const retry = async (o: Order) => {
    setBusy(o.id)
    const { data, error } = await supabase.rpc('retry_order', { p_order: o.id })
    setBusy('')
    if (error) { say(`Couldn't place it again: ${errorText(error)}`); return }
    say((data as { status: string }).status === 'filled' ? 'The order went through this time.' : 'The order is placed again.')
    await inv.reload()
  }
  const none = !!rows && !rows.length
  return (
    <Flow side="parent" title="Orders" onBack={back}>
      {inv.teenId && teen && <p className="muted forteen">For {teen.nickname}</p>}
      <div className="row gap"><p className="hint" style={{ margin: 0 }}>Orders go through on trading days, 10 am–4 pm Sydney time.</p><Info title="When orders go through" terms={['market', 'waiting', 'milestone']}><p>Inside market hours an order goes through straight away at the day's price. Outside them, on weekends and on public holidays, it waits for the next open, with a countdown.</p><p>You can cancel a waiting order until then. Milestone orders can't be cancelled.</p><p>Money from a sale takes 2 business days to reach the cash account.</p></Info></div>
      {!inv.loading && <FirstTip id="orders" inline
        target={anyWaiting ? '.card.order .st.waiting' : mine.length ? '.card.order .st' : '#orders-empty .b'}
        text={anyWaiting ? 'Waiting orders go through at the next market open. Most can be cancelled until then.' : mine.length ? 'Each order shows when it went through and the price.' : 'Tap Buy a fund to place a first order. It shows up here.'} />}
      {(mine.length > 0 || type || year) && <>
        <div className="chipsx" role="group" aria-label="Type of order">{TYPES.map(([v, l]) => <button key={v} type="button" aria-pressed={type === v} onClick={() => set('type', v)}>{l}</button>)}</div>
        <div className="row sortrow"><span /><label className="sortsel"><span>Year</span><select value={year} onChange={(e) => set('year', e.target.value)}><option value="">All</option>{yearsSince(teen?.created_at).map((y) => <option key={y} value={y}>{y}</option>)}</select></label></div>
      </>}
      {inv.error && !inv.loaded ? <LoadProblem retry={inv.reload} /> : list.error ? <LoadProblem retry={list.retry} /> : !rows && <RowsLoading id="orders-loading" label="Loading orders…" />}
      {none && (type || year
        ? <p className="muted" id="orders-none">No orders match. <button type="button" className="linkish" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Show all</button></p>
        : <Empty id="orders-empty" icon="orders" title="No orders yet" text="An order buys a fund with money from the cash account. Nothing has been bought yet, so start with a fund." action={<Link className="b pri wide" to="/parent/invest/funds">Buy a fund</Link>} />)}
      {rows?.map((o) => <OrderCard key={o.id} o={o} again={retried.has(o.id)} byCode={byCode} busy={busy === o.id} onCancel={() => setAsk(o)} onRetry={() => void retry(o)} />)}
      {list.more && <button type="button" className="more-btn" disabled={list.busy} onClick={list.next}>{list.busy ? 'Loading…' : 'Show more'}</button>}
      <Disclaimer />
      <Sheet open={!!ask} onClose={() => setAsk(null)} title={ask?.kind === 'sell' ? 'Cancel this sale?' : 'Cancel this order?'}>
        {ask && <>
          <p style={{ marginTop: 0 }}>{ask.kind === 'sell' ? 'Nothing will be sold. The units stay as they are.' : <>Nothing will be bought. <b>{money(ask.amount + (ask.fee ?? 0))}</b> goes back to {teen?.nickname ? `${teen.nickname}'s` : 'the'} cash account.</>}</p>
          <p className="muted small">{ask.lines.map((l) => byCode[l.etf_code]?.short_name ?? l.etf_code).join(' · ')}</p>
          <button type="button" className="b pri wide" id="confirm-cancel" onClick={() => void cancel(ask)}>{ask.kind === 'sell' ? 'Cancel sale' : 'Cancel order'}</button>
          <button type="button" className="b ghost wide" onClick={() => setAsk(null)}>{ask.kind === 'sell' ? 'Keep the sale' : 'Keep the order'}</button>
        </>}
      </Sheet>
    </Flow>
  )
}
