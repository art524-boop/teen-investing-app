// Stage 10 teen Money tab (read-only, in dollars): total, growth, chart, mix, plant cards, wallet and
// steady plan; each fund's own page; and the money activity behind "See all".
import { SinceStart } from '../../components/SinceStart'
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { priceHistory, useCached } from '../../lib/cache'
import { useFamily } from '../../lib/familyData'
import { learning, lessonPath, stepById, teenPassed } from '../../courses/index'
import { useInvest } from '../../lib/investData'
import { FREQ, buying, money, signed, sydDate, units as fmtUnits } from '../../lib/invest'
import { FLORA } from '../../lib/garden'
import { useGarden } from '../../lib/gardenData'
import { firstFill, usePortfolio, usePortfolioHistory } from '../../lib/portfolio'
import { feeWords, RISK_WORDS, sourceText, useTeenInvestments } from '../../lib/teenInvest'
import { auDate, heldFor, plural, sydDay } from '../../lib/stats'
import { Cols, Disclaimer, Empty, Flow, Icon, Info, LoadProblem, MixBar, PlantArt, RangeChips, TimeChart, useBack, useMore, type Range } from '../../components/rd'
import { WhyMoved, WhyMovedPlace } from '../../components/Moved'
import { FirstTip } from '../../components/FirstTip'
import { SourceSplit } from '../../components/SourceSplit'
import { splitBySource } from '../../lib/sources'
import { WhyLine } from '../../components/WhyNote'
import { TShell, useMe } from './common'

const rangeWords: Record<Range, string> = { '5D': 'the last 5 trading days', '1M': 'the last month', '6M': 'the last 6 months', '1Y': 'the last year', '5Y': 'the last 5 years', All: 'all time' }
const SERIES = [{ key: 'value', label: 'Value', colour: '#237a3c', fill: '#2f9a4f18' }, { key: 'put_in', label: 'Money put in', colour: '#8a9a93', dash: true, step: true }]

/** Always there, up or down, so it never pushes the chart when the numbers arrive. */
const FallsLine = ({ down }: { down: boolean }) => <p className="hint" id="falls-line">{down ? 'Right now it’s worth less than the money put in. Prices go up and down, and a fall can last a while. Your plants show time and money put in, not price.' : 'Prices go up and down, and a fall can last a while. Your plants show time and money put in, not price.'}</p>

/** The chart's place while it loads: the chart's own box and legend line, so nothing moves. */
function ChartLoading() {
  return (
    <div className="tchart-wrap" id="money-chart-loading" aria-hidden="true">
      <div className="tchart skel" style={{ height: 170 }} />
      <ul className="legend" style={{ minHeight: '1.5em' }}><li><span className="skel in" style={{ width: 120 }} /></li></ul>
      <div style={{ height: 48 }} />
    </div>
  )
}

export default function Money() {
  const me = useMe()
  const fam = useFamily()
  const inv = useInvest()
  const teenId = me?.id ?? ''
  const [range, setRange] = useState<Range>('6M')
  const pf = usePortfolio(teenId)
  const { data: hist } = usePortfolioHistory(teenId, range)
  const ti = useTeenInvestments(teenId)
  const g = useGarden(teenId, null)
  const stage = (cat: string) => g.snap?.state.plants.find((p) => p.category === cat)?.stage ?? 2
  const funds = useMemo(() => [...(ti.data?.funds ?? [])].sort((a, b) => b.value - a.value), [ti.data])
  const [list, more] = useMore(funds, 6)
  const [sold, moreSold] = useMore(ti.data?.sales ?? [], 3, 10)
  const cats = useMemo(() => Object.values(funds.reduce<Record<string, { cat: string; title: string; value: number }>>((m, f) => {
    m[f.category] = { cat: f.category, title: f.category_title, value: (m[f.category]?.value ?? 0) + f.value }; return m
  }, {})), [funds])
  const w = inv.wallets[teenId]
  const steady = inv.plans.find((p) => p.teen_id === teenId && p.kind === 'steady')
  const waiting = inv.orders.filter((o) => o.teen_id === teenId && buying(o))
  const pts = hist ?? []
  // Stage 13: the total split by where it came from (milestones, steady plan, extras from the parent).
  const parts = useMemo(() => {
    const px = (code: string) => inv.holdings.find((h) => h.teen_id === teenId && h.etf_code === code)?.price ?? inv.quotes[code]?.price ?? 0
    return splitBySource(inv.sources, teenId, px, { total: pf.value })
  }, [inv.orders, inv.holdings, inv.quotes, teenId, fam.parentName, pf.value])
  // Until the numbers arrive, grey placeholders — never "No funds yet" or $0.00 for a moment.
  const fundsLoading = !ti.data && !ti.error
  // The family arrives apart from the investments: until both have, whose they are isn't known.
  const totalLoading = inv.loading || fam.loading || !me
  if (inv.error && !inv.loaded) return <TShell title="Money"><LoadProblem retry={inv.reload} /><Disclaimer /></TShell>
  return (
    <TShell title="Money" own>
      {/* Stage 13: at the top from the first paint, so it never pushes the numbers down later. */}
      <FirstTip id="money" inline target="#money-total" text="What’s invested for you, what it’s worth today, and how it got there." />
      <Cols cash side={<>
      <div className="split2" id="money-cash">
        <div className="card mini" aria-busy={totalLoading}><div className="lbl">Cash</div>{totalLoading
          ? <><b><span className="skel in" style={{ width: 90 }} /></b><span className="muted small"><span className="skel in" style={{ width: 110 }} /><br /><span className="skel in" style={{ width: 70 }} /></span></>
          : <><b>{money(w?.free_cash ?? 0)}</b><span className="muted small">cash, not invested yet</span></>}</div>
        <div className="card mini" aria-busy={totalLoading}><div className="lbl">Steady plan</div>{totalLoading
          ? <><b><span className="skel in" style={{ width: 80 }} /></b><span className="muted small"><span className="skel in" style={{ width: 110 }} /><br /><span className="skel in" style={{ width: 70 }} /></span></>
          : steady?.active
          ? <><b>{money(Number(steady.amount))}</b><span className="muted small">{FREQ[steady.frequency ?? 'fortnightly'].toLowerCase()}{steady.next_due ? ` · next ${sydDate(steady.next_due)}` : ''}{(w?.steady_cash ?? 0) > 0 ? ` · ${money(w?.steady_cash ?? 0)} saved` : ''}</span></>
          : (w?.steady_cash ?? 0) > 0
          ? <><b>Paused</b><span className="muted small" id="steady-paused-teen">{money(w?.steady_cash ?? 0)} saved stays in the plan until it’s back on</span></>
          : <><b>Off</b><span className="muted small">{fam.parentName} can start one</span></>}</div>
      </div>

      <Link className="row-link card" to="/teen/money/activity" id="money-activity"><span className="grow"><b>Activity</b><span className="muted one">Every order, deposit and milestone</span></span><span className="muted">See all</span><Icon n="chev" size={18} /></Link>
      <Link className="row-link card" style={{ marginTop: 12 }} to="/teen/me/own-name" id="row-own-name"><span className="grow"><b>When I turn 18</b><span className="muted one">Move this account into your name</span></span><Icon n="chev" size={18} /></Link>
      </>}>
      <section className="card total" aria-labelledby="m-total" aria-busy={totalLoading}>
        <div className="lbl" id="m-total">Your investments</div>
        {/* Stage 13: the placeholders take the same lines and heights as the numbers, so nothing
            below moves when they arrive (the chart, range buttons and mix bar keep their places). */}
        {totalLoading ? <>
          <span className="sr-only" role="status">Loading your money…</span>
          <div className="big" aria-hidden="true"><span className="skel in" style={{ width: 150 }} /></div>
          <div aria-hidden="true"><span className="skel in" style={{ width: 210 }} /></div>
          <div className="since-day" aria-hidden="true"><span className="skel in" style={{ width: 150 }} /></div>
          <div className="muted small" aria-hidden="true"><span className="skel in" style={{ width: 110 }} /></div>
          <FallsLine down={false} />
          <WhyMovedPlace />
        </> : <>
          <div className="big" id="money-total">{money(pf.value)}</div>
          <SinceStart pf={pf} />
          <div className="muted small">Money put in {money(pf.put)}</div>
          <FallsLine down={pf.value < pf.put} />
          {pf.holdings.length > 0 && <WhyMoved teenId={teenId} />}
        </>}
        {pts.length > 1
          ? <TimeChart data={pts} series={SERIES} summary={`Value over ${rangeWords[range]}: ${money(pts[0].value)} to ${money(pts[pts.length - 1].value)}, with ${money(pts[pts.length - 1].put_in)} put in.`} />
          : !hist || totalLoading ? <ChartLoading /> : <p className="hint">The chart starts with your first investment.</p>}
        <RangeChips value={range} onChange={setRange} since={firstFill(inv.orders, teenId)} />
        {cats.length > 0 ? <div className="mixown"><MixBar parts={cats} /></div>
          : (totalLoading || fundsLoading) && (totalLoading || fam.loading || pf.holdings.length > 0 || pf.put > 0) && <div style={{ marginTop: 12, height: 62, overflow: 'hidden' }} aria-hidden="true" id="money-mix-loading"><span className="skel" style={{ height: 14, borderRadius: 999 }} /><span className="skel in" style={{ width: 200, marginTop: 10 }} /><br /><span className="skel in" style={{ width: 140 }} /></div>}
      </section>
      {totalLoading || fam.loading
        ? <SourceSplit parts={[]} loading id="money-sources-loading" />
        : <SourceSplit parts={parts} />}

      {waiting.length > 0 && <p className="hint" id="money-waiting">{plural(waiting.length, 'order')} on {waiting.length === 1 ? 'its' : 'their'} way · {money(waiting.reduce((a, o) => a + Number(o.amount), 0))} waiting for the market</p>}

      <h2 className="sec">Your funds <Info title="How your money gets invested" terms={['credits', 'milestone', 'steady', 'etf']}><p>{fam.parentName} invests for you. Each milestone you reach invests money that’s already in your account. It isn’t extra money. A steady plan can add money on a schedule.</p><p>You can always see every dollar here. Only {fam.parentName} can buy or change things.</p></Info></h2>
      {fundsLoading ? (
        <div className="plantcards" aria-busy="true" id="funds-loading">
          <span className="sr-only" role="status">Loading your funds…</span>
          {Array.from({ length: totalLoading ? 2 : Math.min(6, Math.max(1, new Set(pf.holdings.map((h) => h.etf_code)).size)) }, (_, k) => (
            <div key={k} className="plantcard skel-card" aria-hidden="true" style={{ gap: 6 }}>
              <span className="skel" style={{ width: 64, height: 64, borderRadius: 16 }} />
              <b><span className="skel in" style={{ width: 96 }} /></b>
              <span className="muted small"><span className="skel in" style={{ width: 70 }} /></span>
              <span className="pv"><span className="skel in" style={{ width: 80 }} /></span>
              <span className="small"><span className="skel in" style={{ width: 50 }} /></span>
            </div>
          ))}
        </div>
      ) : funds.length ? <>
        <div className="plantcards">
          {list.map((f) => (
            <Link key={f.code} className="plantcard" to={`/teen/money/fund/${f.code}`}>
              <PlantArt c={f.category} st={stage(f.category)} size={64} />
              <b>{f.short_name}</b>
              <span className="muted small">{f.plant || FLORA[f.category]?.plant}</span>
              <span className="pv">{money(f.value)}</span>
              <span className={`small ${f.growth >= 0 ? 'up' : 'down'}`}>{signed(f.growth)}</span>
            </Link>
          ))}
        </div>
        {more}
      </> : ti.error ? <LoadProblem retry={inv.reload} /> : <Empty icon="seed" title="No funds yet" text={`Funds are where your money grows. Your first one arrives when ${fam.parentName} first invests for you.`} action={<Link className="b wide" to="/teen/tasks">Earn credits with tasks</Link>} />}

      {!!ti.data?.distributions && <p className="note info" id="money-dist">Your funds have paid {money(ti.data.distributions)} from what the companies in them earn. It’s part of your money here.</p>}
      {!!ti.data?.sales.length && <section id="money-sales"><h2 className="sec">Changed by {fam.parentName}</h2>
        <ul className="rows card">{sold.map((s) => <li key={s.id} className="row-static"><span className="grow"><b>{s.fund ?? 'A fund'} sold</b><span className="muted" style={{ display: 'block', fontSize: 14 }}>{auDate(sydDay(s.on))}{s.note ? ` · “${s.note}”` : ''}</span></span><b>{money(s.amount)}</b></li>)}</ul>{moreSold}</section>}
      </Cols>
      <Disclaimer />
    </TShell>
  )
}

/* ------------------------------------------------------------------ a fund */

export function TeenFund() {
  const { code = '' } = useParams()
  const me = useMe()
  const fam = useFamily()
  const inv = useInvest()
  const teenId = me?.id ?? ''
  const back = useBack('/teen/money')
  const ti = useTeenInvestments(teenId)
  const g = useGarden(teenId, null)
  const f = ti.data?.funds.find((x) => x.code === code)
  const cat = inv.cats.find((c) => c.code === f?.category)
  const { data: all } = useCached(f ? `hist:${f.code}:${f.price_date}` : null, () => priceHistory(code))
  // Value since first bought: units held each day × that day's price.
  const pts = useMemo(() => {
    if (!all || !f) return []
    const fills = inv.orders.filter((o) => o.teen_id === teenId && o.status === 'filled' && o.filled_at)
      .flatMap((o) => o.lines.filter((l) => l.etf_code === code).map((l) => ({ d: sydDay(o.filled_at!), u: (o.kind === 'sell' ? -1 : 1) * Number(l.units ?? 0), a: Number(l.amount) })))
    fills.sort((a, b) => a.d.localeCompare(b.d))
    // A sale uses up the oldest units first, as the server does, so "put in" falls by what those units cost.
    const cost = (day: string) => {
      const lots: { u: number; a: number }[] = []
      for (const x of fills) {
        if (x.d > day) break
        if (x.u >= 0) { lots.push({ u: x.u, a: x.a }); continue }
        let left = -x.u
        while (left > 1e-9 && lots.length) {
          const l = lots[0], k = Math.min(left, l.u)
          l.a -= l.a * (k / l.u); l.u -= k; left -= k
          if (l.u <= 1e-9) lots.shift()
        }
      }
      return Math.round(lots.reduce((s, l) => s + l.a, 0) * 100) / 100
    }
    return all.filter((p) => p.date >= f.first_bought && p.date <= f.price_date).map((p) => ({
      date: p.date, value: Math.round(fills.filter((x) => x.d <= p.date).reduce((s, x) => s + x.u, 0) * p.price * 100) / 100, put_in: cost(p.date),
    }))
  }, [all, f, inv.orders, teenId, code])
  const sales = inv.orders.filter((o) => o.teen_id === teenId && o.kind === 'sell' && o.status === 'filled' && o.filled_at && o.lines.some((l) => l.etf_code === code))
  if (ti.data && !f) return <Navigate to="/teen/money" replace />
  const les = stepById(f?.learn_module), learn = learning(teenPassed(teenId, fam.progress), me?.learn_level ?? 0), lesOpen = !!les && learn.courses[les.course - 1].open
  const stage = g.snap?.state.plants.find((p) => p.category === f?.category)?.stage ?? 2
  return (
    <Flow side="teen" title={f?.short_name ?? 'Fund'} onBack={back}>
      {!f ? <p className="loading" role="status">Loading…</p> : <>
        <div className="fundhero">
          <PlantArt c={f.category} st={stage} size={110} />
          <div>
            <div className="big" id="fund-value">{money(f.value)}</div>
            <div className={f.growth >= 0 ? 'up' : 'down'}>{signed(f.growth)} on {money(f.put_in)} put in</div>
            <div className="muted">Your {(f.plant || FLORA[f.category]?.plant || 'plant').toLowerCase()} · {f.code}</div>
          </div>
        </div>
        <WhyLine teenId={teenId} codes={[f.code]} />
        {pts.length > 1 && <div className="card"><div className="lbl">Since you first bought it</div>
          <TimeChart data={pts} series={SERIES} summary={`${f.short_name} from ${auDate(pts[0].date)} (${money(pts[0].value)}) to ${auDate(pts[pts.length - 1].date)} (${money(pts[pts.length - 1].value)}).`} />
          {sales.map((o) => <p className="hint" key={o.id}>{fam.parentName} sold {money(o.amount)} on {auDate(sydDay(o.filled_at!))}. That’s the step down on the chart, not a fall in price.</p>)}</div>}
        <div className="facts card" style={{ marginTop: 12 }}>
          <div className="wide"><span>What it is</span><b className="norm">{f.description || f.what}</b></div>
          <div><span>Type</span><b>{f.category_title}</b></div>
          <div><span>Ups and downs</span><b className="row gap">{f.risk}{cat && <Info title={`How ${cat.title.toLowerCase()} move`} terms={['etf', 'diversification']}><p>{RISK_WORDS[f.risk]}</p><p>{cat.purpose}</p><p>{cat.moves}</p></Info>}</b></div>
          <div><span>Held for</span><b>{heldFor(f.first_bought)}</b></div>
          <div><span>Units</span><b>{fmtUnits(f.units)}</b></div>
          <div className="wide"><span>Where it came from</span><b className="norm">{sourceText(f.sources) || '—'}</b></div>
          <div className="wide"><span>Yearly fee</span><b className="norm">{feeWords(f.fee)}</b></div>
        </div>
        {les && <Link className="row-link card" style={{ marginTop: 12 }} to={lessonPath(learn, les.id)}><span className="ri"><Icon n="learn" size={20} /></span><span className="grow"><b>Lesson: {les.title}</b><span className="muted one">{lesOpen ? 'Learn how funds like this work' : `In course ${les.course}`}</span></span><Icon n="chev" size={18} /></Link>}
        <p className="hint">Price for {auDate(f.price_date)}: {money(f.price)} a unit. One price per trading day. Past performance is not a reliable indicator of future performance.</p>
      </>}
      <Disclaimer />
    </Flow>
  )
}

/* ------------------------------------------------------------------ money activity */

interface Row { id: string; at: string; title: string; sub: string | null; amount: string | null; status: string | null }
export function TeenActivity() {
  const me = useMe()
  const fam = useFamily()
  const inv = useInvest()
  const back = useBack('/teen/money')
  const teenId = me?.id ?? ''
  const live = inv.orders.filter((o) => o.teen_id === teenId).map((o) => `${o.id}${o.status}`).join() + JSON.stringify(inv.wallets[teenId] ?? {})
  const [rows, setRows] = useState<Row[] | null>(null)
  const [next, setNext] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = async (before: string | null) => {
    setBusy(true)
    const { data, error: e } = await supabase.rpc('activity_feed', { p_teen: teenId, p_kind: 'money', p_before: before, p_limit: 20 })
    setBusy(false)
    if (e) { setError(errorText(e)); return }
    const d = data as { rows: Row[]; next: string | null }
    setError('')
    setRows((r) => (before && r ? [...r, ...d.rows] : d.rows))
    setNext(d.next)
  }
  useEffect(() => { if (teenId) void load(null) }, [teenId, live]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Flow side="teen" title="Activity" onBack={back}>
      {error && <p className="err" role="alert">{error}</p>}
      {!rows && !error && <p className="loading" role="status">Loading…</p>}
      {rows?.length === 0 && <Empty icon="orders" title="No activity yet" text={`Every deposit, order and milestone shows up here. Nothing has happened yet. Your first plant arrives when ${fam.parentName} first invests for you.`} action={<Link className="b wide" to="/teen/tasks">Earn credits with tasks</Link>} />}
      {rows && rows.length > 0 && (
        <ul className="rows card act" id="teen-activity">
          {rows.map((r) => (
            <li key={r.id} className="row-static">
              <span className="grow"><b className="clamp2">{r.title}</b><span className="muted clamp2">{auDate(sydDay(r.at))}{r.status ? ` · ${r.status === 'Filled' ? (/sale|sold/i.test(r.title) ? 'Sold' : 'Bought') : r.status === 'Waiting' ? 'Waiting for the market' : /not placed|out of time/i.test(r.status) ? 'Didn’t go through, so the money is back in cash' : r.status}` : ''}{r.sub ? ` · ${r.sub}` : ''}</span></span>
              {r.amount && <span className="amt">{r.amount}</span>}
            </li>
          ))}
        </ul>
      )}
      {next && <button type="button" className="more-btn" disabled={busy} onClick={() => load(next)}>{busy ? 'Loading…' : 'Show more'}</button>}
      {/* Shown with the list, not under "Loading…", so the list arriving doesn't push it down the screen. */}
      {(rows || error) && <Disclaimer />}
    </Flow>
  )
}
