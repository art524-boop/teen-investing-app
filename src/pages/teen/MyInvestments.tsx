import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Layout } from '../../components/Layout'
import { ParentTabs, TeenTabs } from '../../components/Tabs'
import { Spinner } from '../../components/ui'
import { Chart } from '../../components/Chart'
import { Countdown, Disc, OrderSteps, Practice, useMarketNow } from '../../components/invest'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { fmtDay, useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { CAT_COLOUR, FREQ, KIND, milestoneState, money, sydDate, sydDayTime } from '../../lib/invest'
import { FLORA } from '../../lib/garden'
import { calmChange, monthsSince, sourceText, useOrdersKey, useTeenInvestments, type Fund } from '../../lib/teenInvest'
import { Bar } from './Learn'

type Range = 'since' | '1M' | '6M' | '1Y' | 'All'
const RANGES: { r: Range; label: string; phrase: string; months: number | null }[] = [
  { r: 'since', label: 'Since you started', phrase: 'since you started', months: null },
  { r: '1M', label: '1M', phrase: 'this month', months: 1 },
  { r: '6M', label: '6M', phrase: 'over 6 months', months: 6 },
  { r: '1Y', label: '1Y', phrase: 'this year', months: 12 },
  { r: 'All', label: 'All', phrase: 'since you joined', months: null },
]
function monthsAgo(n: number) {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return d.toISOString().slice(0, 10)
}

/** A small leaf in the plant's colour. */
export function PlantIcon({ category, size = 28 }: { category: string; size?: number }) {
  const col = FLORA[category]?.col ?? '#2f8f5b'
  return (
    <svg className="plant-ic" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill={`${col}22`} />
      <path d="M12 20V11M12 11c0-4 3-7 8-7 0 5-3 7-8 7zM12 15c0-3-2-5-7-5 0 4 2 5 7 5z" fill="none" stroke={col} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Value over time: Since you started, 1M, 6M, 1Y, All. No 1-day view and no live prices. */
function ValueChart({ teenId, joined, firstBought }: { teenId: string; joined: string; firstBought: string | null }) {
  const key = useOrdersKey(teenId)
  const [range, setRange] = useState<Range>('since')
  const [got, setGot] = useState<{ range: Range; pts: { date: string; value: number; put_in: number }[] } | null>(null)
  const [error, setError] = useState('')
  const R = RANGES.find((x) => x.r === range)!
  useEffect(() => {
    let live = true
    supabase.rpc('portfolio_history', { p_teen: teenId, p_from: R.months ? monthsAgo(R.months) : null }).then(({ data, error: e }) => {
      if (!live) return
      if (e) return setError(errorText(e))
      setError('')
      let p = ((data ?? []) as { date: string; value: number; put_in: number }[]).map((x) => ({ date: x.date, value: Number(x.value), put_in: Number(x.put_in) }))
      // "All": from the day you joined, $0 until the first investment.
      if (range === 'All' && joined && (!p.length || joined < p[0].date)) p = [{ date: joined, value: 0, put_in: 0 }, ...p]
      setGot({ range, pts: p })
    })
    return () => { live = false }
  }, [teenId, range, key, R.months, joined])

  // Only show points fetched for the selected range, so the wording never describes another range.
  const pts = got && got.range === range ? got.pts : null
  let line = ''
  if (pts && pts.length) {
    const a = R.months ? pts[0] : { value: 0, put_in: 0 }
    const b = pts[pts.length - 1]
    const added = b.put_in - a.put_in
    line = calmChange(b.value - a.value - added, a.value + added, R.phrase, monthsSince(firstBought))
  }
  return (
    <div className="card">
      <b>Your value over time</b>
      <div className="seg five-up" role="group" aria-label="Chart range" style={{ marginTop: 8 }}>
        {RANGES.map((x) => <button key={x.r} type="button" aria-pressed={range === x.r} onClick={() => setRange(x.r)}>{x.label}</button>)}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {pts && pts.length > 0 ? (
        <>
          <Chart data={pts} unit="$" series={[{ key: 'value', colour: '#237a3c', fill: '#3fae5a26' }, { key: 'put_in', colour: '#8a9a93', step: true, dash: true, width: 2 }]}
            summary={`Your practice value from ${fmtDay(pts[0].date)} (${money(pts[0].value)}) to ${fmtDay(pts[pts.length - 1].date)} (${money(pts[pts.length - 1].value)}), with ${money(pts[pts.length - 1].put_in)} put in.`} />
          <div className="legend"><span><span className="k" style={{ ['--c' as string]: '#237a3c' }} />Value</span><span><span className="k dash" />Money put in</span></div>
          <p className="calmline" id="range-change">{line}</p>
        </>
      ) : pts && <p className="fine">The chart starts with your first investment.</p>}
      <p className="fine">One made-up price per trading day, so the chart moves once a day at most. Past performance is not a reliable indicator of future performance.</p>
    </div>
  )
}

/** Your money activity (read-only, money items only), newest first. */
function TeenActivity({ teenId }: { teenId: string }) {
  const key = useOrdersKey(teenId)
  const { wallets } = useInvest()
  const w = wallets[teenId]
  const [rows, setRows] = useState<{ id: string; at: string; title: string; sub: string | null; amount: string | null; status: string | null }[] | null>(null)
  const [next, setNext] = useState<string | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    supabase.rpc('activity_feed', { p_teen: teenId, p_kind: 'money', p_limit: 10 }).then(({ data, error: e }) => {
      if (!live) return
      if (e) return setError(errorText(e))
      const d = data as { rows: NonNullable<typeof rows>; next: string | null }
      setError(''); setRows(d.rows); setNext(d.next)
    })
    return () => { live = false }
  }, [teenId, key, w?.free_cash, w?.steady_cash])
  const more = async () => {
    const { data, error: e } = await supabase.rpc('activity_feed', { p_teen: teenId, p_kind: 'money', p_before: next, p_limit: 20 })
    if (e) return setError(errorText(e))
    const d = data as { rows: NonNullable<typeof rows>; next: string | null }
    setRows((r) => [...(r ?? []), ...d.rows]); setNext(d.next)
  }
  return (
    <div className="card" id="activity">
      <b>Activity</b>
      {error && <p className="err" role="alert">{error}</p>}
      {!rows && !error && <Spinner />}
      {rows?.length === 0 && <p className="fine">Nothing yet.</p>}
      {rows?.map((r) => (
        <div className="act" key={r.id}>
          <div className="row al"><span>{r.title}</span>{r.amount && <b className="amt">{r.amount}</b>}</div>
          <div className="lbl">{fmtDay(r.at)}{r.status ? ` · ${r.status === 'Filled' ? 'Bought' : r.status === 'Waiting' ? 'Waiting for the market' : r.status}` : ''}{r.sub ? ` · ${r.sub}` : ''}</div>
        </div>
      ))}
      {next && <button type="button" className="btn sm wide" style={{ marginTop: 8 }} onClick={more}>Show more</button>}
    </div>
  )
}

/** Practice wallet, steady plan and waiting orders with the live countdown. */
function WalletAndWaiting({ teenId, waitingOnly }: { teenId: string; waitingOnly?: boolean }) {
  const { wallets, plans, orders } = useInvest()
  const { open, nextOpen } = useMarketNow()
  const w = wallets[teenId]
  const steady = plans.find((p) => p.teen_id === teenId && p.kind === 'steady')
  const waiting = orders.filter((o) => o.teen_id === teenId && o.status === 'waiting')
  if (waitingOnly) {
    if (!waiting.length) return null
    return (
      <div className="card glow" id="waiting">
        <div className="row al"><b>On its way into your garden</b><Practice /></div>
        <p className="fine" style={{ marginTop: 2 }}>{open ? 'The market is open: buying now.' : <>The market opens {sydDayTime(nextOpen)} Sydney time · in <Countdown /></>}</p>
        {waiting.map((o) => (
          <div className="act" key={o.id}>
            <div className="row al"><span>{KIND[o.kind]}{o.milestone_level ? ` · Level ${o.milestone_level}` : ''} · {o.lines.map((l) => l.etf_code).join(', ')}</span><b className="amt">{money(o.amount)}</b></div>
            <OrderSteps o={o} />
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="card" id="wallet">
      <div className="row al"><b>Your wallet</b><Practice /></div>
      <div className="two-num">
        <div><div className="lbl">Free cash</div><div className="mid">{money(w?.free_cash ?? 0)}</div></div>
        <div><div className="lbl">Steady cash</div><div className="mid">{money(w?.steady_cash ?? 0)}</div></div>
      </div>
      <p className="fine">Free cash is waiting to be invested. Steady cash builds up from your steady plan until it's invested.</p>
      <b>Steady plan</b>
      {steady && steady.active && steady.frequency ? (
        <>
          <p className="fine" style={{ marginTop: 2 }}>{money(steady.amount)} {FREQ[steady.frequency].toLowerCase()}{steady.next_due ? ` · next deposit ${sydDate(steady.next_due)} at 9 am` : ''}.</p>
          {steady.auto_amount ? (
            <>
              <Bar value={Math.min(w?.steady_cash ?? 0, steady.auto_amount)} max={steady.auto_amount} label="Steady cash toward the auto-invest amount" />
              <p className="fine">{money(w?.steady_cash ?? 0)} of {money(steady.auto_amount)}: invested automatically when it gets there.</p>
            </>
          ) : null}
        </>
      ) : <p className="fine" style={{ marginTop: 2 }}>No steady plan yet. Your parent can set one up.</p>}
      {waiting.length === 0 && <p className="fine">No orders waiting for the market.</p>}
    </div>
  )
}

/** "You earned 300 credits → 3 milestones → $300 invested", plus steady plan and extra from a parent. */
function HowYouGotHere({ teenId }: { teenId: string }) {
  const { orders, milestones, plans } = useInvest()
  const { balances } = useFamily()
  const mine = orders.filter((o) => o.teen_id === teenId && o.status !== 'cancelled')
  const sum = (k: string, st = 'filled') => mine.filter((o) => o.kind === k && o.status === st).reduce((a, o) => a + o.amount, 0)
  const done = milestones.filter((m) => m.teen_id === teenId && m.approved_at)
  const used = done.reduce((a, m) => a + m.amount, 0)
  const mileWaiting = sum('milestone', 'waiting'), steadyWaiting = sum('steady', 'waiting'), nowWaiting = sum('now', 'waiting')
  const st = milestoneState(balances[teenId] ?? 0, plans.find((p) => p.teen_id === teenId && p.kind === 'milestone'), milestones.filter((m) => m.teen_id === teenId))
  return (
    <div className="card" id="how">
      <b>How you got here</b>
      <div className="flow">
        <span>You earned <b>{used} credits</b></span><span aria-hidden="true">→</span>
        <span><b>{done.length} milestone{done.length === 1 ? '' : 's'}</b></span><span aria-hidden="true">→</span>
        <span><b>{money(sum('milestone'))}</b> invested{mileWaiting ? ` (+${money(mileWaiting)} waiting)` : ''}</span>
      </div>
      <div className="act row"><span>Steady plan</span><b className="amt">{money(sum('steady'))}{steadyWaiting ? ` +${money(steadyWaiting)} waiting` : ''}</b></div>
      <div className="act row"><span>Extra your parent invested</span><b className="amt">{money(sum('now'))}{nowWaiting ? ` +${money(nowWaiting)} waiting` : ''}</b></div>
      <p className="fine">Next: {st.credits} of {st.z} credits toward your Level {st.pending?.level ?? st.level} milestone, which invests {money(st.z)}.</p>
    </div>
  )
}

function FundCard({ f, to }: { f: Fund; to: string }) {
  return (
    <Link className="fund" to={to}>
      <PlantIcon category={f.category} />
      <span className="fund-main">
        <b>{f.short_name} <span className="lbl" style={{ display: 'inline' }}>{f.code}</span></b>
        <span className="lbl">{f.plant} · {f.what}</span>
        <span className="lbl">{sourceText(f.sources)}</span>
      </span>
      <span className="fund-num">
        <b>{money(f.value)}</b>
        <span className="lbl">{f.share_pct.toFixed(0)}% of yours</span>
        <span className="lbl calm-chg">{f.growth >= 0 ? '+' : '−'}{money(Math.abs(f.growth))} ({f.growth >= 0 ? '+' : '−'}{Math.abs(f.growth_pct).toFixed(1)}%)</span>
      </span>
    </Link>
  )
}

/** Everything about one teen's investments (the teen's own tab, or the parent's preview). */
export function InvestmentsView({ teenId, base }: { teenId: string; base: string }) {
  const fam = useFamily()
  const inv = useInvest()
  const teen = fam.teens.find((t) => t.id === teenId)
  const { data, error } = useTeenInvestments(teenId)
  const months = monthsSince(data?.first_bought ?? null)
  const mix = useMemo(() => data?.funds ?? [], [data])
  if (!data && !error) return <Spinner />
  return (
    <>
      {(error || inv.error) && <p className="err" role="alert">{error || inv.error}</p>}
      {data && (
        <>
          <div className="card" id="headline">
            <div className="row al"><div className="lbl">Total value</div><Practice /></div>
            <div className="big">{money(data.value)}</div>
            <div className="two-num">
              <div><div className="lbl">Money put in</div><div className="mid">{money(data.put_in)}</div></div>
              <div><div className="lbl">Growth since you started</div><div className="mid calm-chg">{data.growth >= 0 ? '+' : '−'}{money(Math.abs(data.growth))} ({data.growth >= 0 ? '+' : '−'}{Math.abs(data.growth_pct).toFixed(1)}%)</div></div>
            </div>
            {data.funds.length > 0
              ? <p className="calmline">{calmChange(data.growth, data.put_in, 'since you started', months)}</p>
              : <p className="fine">Nothing invested yet. Your first milestone puts {money(milestoneState(fam.balances[teenId] ?? 0, inv.plans.find((p) => p.teen_id === teenId && p.kind === 'milestone'), []).z)} into your first fund.</p>}
          </div>

          <WalletAndWaiting teenId={teenId} waitingOnly />

          {data.funds.length > 0 && <ValueChart teenId={teenId} joined={teen?.created_at?.slice(0, 10) ?? ''} firstBought={data.first_bought} />}

          {data.funds.length > 0 && (
            <div className="card" id="mix">
              <b>Your mix</b>
              <div className="mix" aria-hidden="true" style={{ marginTop: 8 }}>{mix.map((f) => <i key={f.code} style={{ width: `${f.share_pct}%`, background: CAT_COLOUR[f.category] }} />)}</div>
              <div className="legend">{mix.map((f) => <span key={f.code}><span className="swc" style={{ background: CAT_COLOUR[f.category] }} />{f.plant} · {f.code} {f.share_pct.toFixed(0)}%</span>)}</div>
              <p className="fine">Each colour matches a plant in your garden.</p>
            </div>
          )}

          {data.funds.length > 0 && (
            <>
              <span className="sec">Your funds</span>
              <div className="card" id="funds">
                {data.funds.map((f) => <FundCard key={f.code} f={f} to={`${base}/${f.code}`} />)}
                <Disc />
              </div>
            </>
          )}

          <WalletAndWaiting teenId={teenId} />
          <HowYouGotHere teenId={teenId} />
          <TeenActivity teenId={teenId} />
          <p className="fine">You can look at everything here; only your parent can buy, add money or change plans.</p>
        </>
      )}
    </>
  )
}

/** Teen → My investments. */
export default function MyInvestments() {
  const fam = useFamily()
  const me = fam.teens[0]
  return (
    <Layout side="teen" title="My investments" tabs={<TeenTabs />}>
      <h1>My investments</h1>
      {fam.loading || !me ? <Spinner /> : <InvestmentsView teenId={me.id} base="/teen/investments" />}
    </Layout>
  )
}

/** Parent → "What Mia sees": the teen's My investments tab, read-only. */
export function ParentTeenView() {
  const { teenId = '' } = useParams()
  const fam = useFamily()
  const teen = fam.teens.find((t) => t.id === teenId)
  return (
    <Layout side="parent" title={teen ? `What ${teen.nickname} sees` : 'Teen view'} tabs={<ParentTabs />}>
      <p><Link className="btn ghost sm" to="/parent">← Home</Link></p>
      <h1>What {teen?.nickname ?? 'your teen'} sees</h1>
      <p className="lead" style={{ marginTop: 0 }}>This is {teen?.nickname ?? 'your teen'}'s <b>My investments</b> tab, exactly as it looks on their phone.</p>
      {fam.loading ? <Spinner /> : teen ? <InvestmentsView teenId={teen.id} base={`/parent/teen-view/${teen.id}`} /> : <p className="fine">Teen not found.</p>}
    </Layout>
  )
}
