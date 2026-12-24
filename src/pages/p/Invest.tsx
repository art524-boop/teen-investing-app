import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { tourEvent } from '../../tour/store'
import { Link, useNavigate, useParams, useSearchParams } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest, type BasketLine } from '../../lib/investData'
import { priceHistory, useCached } from '../../lib/cache'
import {
  FREQ, cents, countdown, milestoneMoneyWord, money, newKey, parseAmount, signed, splitParts, splitTotal, sydDate, sydDayTime, sydWhen, units, whole,
  type Etf, type Order, type Split,
} from '../../lib/invest'
import { useMarketNow } from '../../components/invest'
import { levelLine, plural, sydDay, teenLevel } from '../../lib/stats'
import {
  Confetti, Disclaimer, Empty, Flow, Icon, Info, MixBar, RangeChips, Sheet, Spark, TimeChart, sliceRange, useBack, useMore, useUi,
  type Range,
} from '../../components/rd'
import { Spinner } from '../../components/ui'
import { FirstTip } from '../../components/FirstTip'
import { FundPlant, HowItWorks, PlantingScene, SeedPreview, WhatsInside, plantName } from '../../components/plant13'
import { MilestoneShowMe, SteadyShowMe } from '../../components/ShowMe'
import { aboutUnits, buysWords, openWords } from '../../lib/fundInside'
import { AddMoneySheet, PShell, pctText, usePortfolio, usePortfolioHistory, useTeen } from './common'
import { useOrderFee } from './cash'

const RISK_ORDER = ['Lowest', 'Lower', 'Medium', 'Higher', 'Highest']
const rangeWords: Record<Range, string> = { '1M': '1 month', '6M': '6 months', '1Y': '1 year', All: 'all time' }

function NoTeen() {
  return <PShell title="Invest"><Empty icon="👋" title="Add your teen first" text="Each teen has their own investment account." action={<Link className="b pri wide" to="/parent/add-teen">Add a teen</Link>} /></PShell>
}

/* ------------------------------------------------------------------ overview */

export default function Invest() {
  const teen = useTeen()
  const inv = useInvest()
  const fam = useFamily()
  if (inv.loading || (!teen && fam.loading)) return <PShell title="Invest"><InvestLoading /></PShell>
  if (inv.error || (!teen && fam.error)) return <PShell title="Invest"><LoadProblem /></PShell>
  if (!teen) return <NoTeen />
  return <InvestBody teen={teen} />
}

/** Stage 13: grey cards while a screen's numbers load (no "Loading…" line, no empty state for a moment). */
function CardsLoading({ id, label, cards = 2 }: { id: string; label: string; cards?: number }) {
  return (
    <div aria-busy="true" id={id}>
      <span className="sr-only" role="status">{label}</span>
      {Array.from({ length: cards }, (_, k) => (
        <div key={k} className="card skel-block" aria-hidden="true" style={{ marginBottom: 12 }}>
          <span className="skel" style={{ width: '55%', height: 18 }} /><span className="skel" style={{ width: '80%' }} /><span className="skel" style={{ width: '40%' }} />
        </div>
      ))}
    </div>
  )
}

/** Stage 13: when the investing data couldn't load, say so and offer Try again — never "Add your
 *  teen first", "No steady plan" or $0.00, which would read as if something had been lost. */
function LoadProblem() {
  const inv = useInvest()
  const fam = useFamily()
  const [busy, setBusy] = useState(false)
  const again = async () => { setBusy(true); await Promise.all([inv.reload(), fam.error ? fam.reload() : null]); setBusy(false) }
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  return (
    <section className="card" id="load-problem" role="alert">
      <h2 className="h3" style={{ marginTop: 0 }}>Couldn't load this screen</h2>
      <p className="muted">{offline ? 'The phone looks offline.' : "The server didn't answer."} Nothing has changed: the money and orders are as they were.</p>
      <button type="button" className="b wide" disabled={busy} onClick={again}>{busy ? 'Trying again…' : 'Try again'}</button>
    </section>
  )
}

/** Grey placeholders shaped like the Invest screen while it loads: no "$0.00", "Off" or empty
 *  holdings for a moment, and nothing jumps when the numbers arrive. */
function InvestLoading() {
  return (
    <div aria-busy="true" id="invest-loading">
      <span className="sr-only" role="status">Loading investments…</span>
      <section className="card" aria-hidden="true">
        <div className="skel-block"><span className="skel" style={{ width: '50%' }} /><span className="skel" style={{ width: '45%', height: 34 }} /><span className="skel" style={{ width: '65%' }} /><span className="skel" style={{ width: '100%', height: 150, marginTop: 6 }} /></div>
      </section>
      <span className="skel" aria-hidden="true" style={{ display: 'block', width: 170, height: 44, borderRadius: 999 }} />
      <h2 className="sec" aria-hidden="true">Holdings</h2>
      <div className="card skel-rows" aria-hidden="true">{[0, 1].map((k) => <span key={k} className="skel" style={{ width: `${80 - k * 15}%`, height: 40 }} />)}</div>
      <div className="card skel-rows" aria-hidden="true">{[0, 1, 2].map((k) => <span key={k} className="skel" style={{ width: '70%', height: 40 }} />)}</div>
    </div>
  )
}

function InvestBody({ teen }: { teen: TeenLite }) {
  const fam = useFamily()
  const inv = useInvest()
  const [params, setParams] = useSearchParams()
  const [range, setRange] = useState<Range>('6M')
  const [wallet, setWallet] = useState(false)
  const [add, setAdd] = useState(params.get('add') === '1')
  const pf = usePortfolio(teen.id)
  const { data: hist } = usePortfolioHistory(teen.id, range)
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  const hold = [...pf.holdings].sort((a, b) => b.value - a.value)
  const waiting = inv.orders.filter((o) => o.teen_id === teen.id && o.status === 'waiting')
  const steady = inv.plans.find((p) => p.teen_id === teen.id && p.kind === 'steady')
  const st = teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones)
  const free = inv.wallets[teen.id]?.free_cash ?? 0
  const pts = hist ?? []
  return (
    <PShell title="Invest" sub={fam.teens.length > 1 ? `For ${teen.nickname}` : undefined}>
      {/* Stage 13: this tip sits in the page, above everything, so it never covers a row or button
          (as a bubble above the sticky Invest button it covered the Milestones row). */}
      <FirstTip id="invest" inline target="#invest-cta" text="Tap Invest at the bottom to choose a fund and buy with the cash account." />
      <section className="card" aria-labelledby="inv-total">
        <div className="lbl" id="inv-total">{teen.nickname}'s investments</div>
        <div className="big">{money(pf.value)}</div>
        <div className={pf.growth >= 0 ? 'up' : 'down'}>{signed(pf.growth)} ({pctText(pf.pct)}) <span className="muted" style={{ fontWeight: 400 }}>Growth since start</span></div>
        {pts.length > 1
          ? <TimeChart data={pts} series={[{ key: 'value', label: 'Value', colour: '#1f6b4f', fill: '#1f6b4f14' }, { key: 'put_in', label: 'Put in', colour: '#8a9a93', dash: true, step: true }]}
            summary={`Value over ${rangeWords[range]}: ${money(pts[0].value)} to ${money(pts[pts.length - 1].value)}, with ${money(pts[pts.length - 1].put_in)} put in.`} />
          : !hist ? <span className="skel" id="inv-chart-loading" aria-hidden="true" style={{ height: 196, marginTop: 8 }} /> : <p className="hint">The chart starts with the first investment.</p>}
        <RangeChips value={range} onChange={setRange} />
      </section>

      <button type="button" className="walletchip" onClick={() => setWallet(true)} aria-label={`Cash account: ${money(free)} free. Open the cash account`}><Icon n="wallet" size={18} />Cash account <b>{money(free)}</b> free<Icon n="chev" size={16} /></button>

      <h2 className="sec">Holdings</h2>
      {hold.length ? (
        <>
          <ul className="rows card">
            {hold.slice(0, 4).map((h) => {
              const e = byCode[h.etf_code], g = h.value - h.invested
              return <li key={h.etf_code}><Link className="row-link" to={`/parent/invest/etf/${h.etf_code}`}><FundPlant cat={e?.category ?? ''} size={36} /><span className="grow"><b>{e?.short_name ?? h.etf_code}</b><span className="muted one">{h.etf_code}</span></span><span className="num"><b>{money(h.value)}</b><span className={g >= 0 ? 'up' : 'down'}>{signed(g)}</span></span></Link></li>
            })}
          </ul>
          {hold.length > 0 && <Link className="more-btn" to="/parent/invest/holdings">See all holdings{hold.length > 4 ? ` (${hold.length})` : ''}</Link>}
        </>
      ) : <p className="muted">Nothing bought yet. Tap <b>Invest</b> below to buy a first fund.</p>}

      <ul className="rows card links">
        <li><Link className="row-link" to="/parent/invest/steady"><span className="ri"><Icon n="repeat" size={20} /></span><span className="grow"><b>Steady plan</b><span className="muted one">{steady?.active ? `${money(steady.amount)} ${FREQ[steady.frequency ?? 'fortnightly'].toLowerCase()}${steady.next_due ? ` · next ${sydDate(steady.next_due)}` : ''}` : 'Off'}</span></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className={`row-link ${st.pending || st.reached ? 'gold' : ''}`} to="/parent/invest/milestones"><span className="ri"><Icon n="star" size={20} /></span><span className="grow"><b>Milestones</b><span className="muted one">{st.pending || st.reached ? `Level ${st.pending?.level ?? st.level} reached — review` : levelLine(st)}</span></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/parent/invest/money"><span className="ri"><Icon n="wallet" size={20} /></span><span className="grow"><b>Money in and out</b><span className="muted one">Add money, withdraw, see payments</span></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/parent/statements"><span className="ri"><Icon n="list" size={20} /></span><span className="grow"><b>Statements</b><span className="muted one">Confirmations, monthly statements, tax summaries</span></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/parent/invest/orders"><span className="ri"><Icon n="clock" size={20} /></span><span className="grow"><b>Orders</b><span className="muted one">{waiting.length ? `${plural(waiting.length, 'order')} waiting for the market` : 'Nothing waiting'}</span></span>{waiting.length > 0 && <span className="dot inline" aria-hidden="true">{waiting.length}</span>}<Icon n="chev" size={18} /></Link></li>
      </ul>

      <div className="sticky-cta"><Link className="b pri wide" id="invest-cta" to="/parent/invest/funds">Invest</Link></div>
      <Disclaimer />
      <Sheet open={wallet} onClose={() => setWallet(false)} title="Cash account">
        <div className="facts">
          <div><span>Free to invest</span><b>{money(free)}</b></div>
          <div><span>Saved for the steady plan</span><b>{money(inv.wallets[teen.id]?.steady_cash ?? 0)}</b></div>
          <div><span>In waiting orders</span><b>{money(waiting.reduce((a, o) => a + o.amount, 0))}</b></div>
        </div>
        <p className="hint">Money that isn't invested yet.</p>
        <button type="button" className="b pri wide" onClick={() => { setWallet(false); setAdd(true) }}>Add money</button>
        <Link className="b wide" to="/parent/invest/money" style={{ marginTop: 8 }}>Withdraw or see payments</Link>
      </Sheet>
      <AddMoneySheet open={add} onClose={() => { setAdd(false); if (params.get('add')) setParams(new URLSearchParams(), { replace: true }) }} teen={teen} />
    </PShell>
  )
}

/* ------------------------------------------------------------------ holdings */

export function Holdings() {
  const teen = useTeen()
  const inv = useInvest()
  const back = useBack('/parent/invest')
  const pf = usePortfolio(teen?.id ?? '')
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  const parts = Object.values(pf.holdings.reduce<Record<string, { cat: string; title: string; value: number }>>((m, h) => {
    const c = byCode[h.etf_code]?.category ?? ''
    m[c] = { cat: c, title: inv.cats.find((k) => k.code === c)?.title ?? c, value: (m[c]?.value ?? 0) + h.value }
    return m
  }, {}))
  const [list, more] = useMore([...pf.holdings].sort((a, b) => b.value - a.value), 6)
  const fam = useFamily()
  // Stage 13 (G1): grey lines in the total card's and the rows' own places until the holdings are in
  // (never "$0.00" or "Nothing bought yet" for a moment).
  if (inv.loading || (!teen && fam.loading)) return (
    <Flow side="parent" title="Holdings" onBack={back}>
      <div aria-busy="true" id="holdings-loading">
        <span className="sr-only" role="status">Loading holdings…</span>
        <div className="card" aria-hidden="true"><div className="lbl">Total</div><div className="big"><span className="skel in" style={{ width: 140 }} /></div><div className="muted"><span className="skel in" style={{ width: 110 }} /></div>
          <div style={{ height: 62, marginTop: 12 }}><span className="skel" style={{ height: 14, borderRadius: 999 }} /><span className="skel in" style={{ width: 180, marginTop: 10 }} /></div></div>
        <ul className="rows card" aria-hidden="true">{[0, 1, 2].map((k) => (
          <li key={k}><span className="row-link"><span className="skel" style={{ width: 36, height: 36, borderRadius: 10, flex: 'none' }} /><span className="grow"><b><span className="skel in" style={{ width: 120 }} /></b><span className="muted one"><span className="skel in" style={{ width: 150 }} /></span></span><span className="num"><b><span className="skel in" style={{ width: 70 }} /></b><span><span className="skel in" style={{ width: 50 }} /></span></span></span></li>
        ))}</ul>
      </div>
      {/* The general-information note comes with the holdings: under the placeholder it was pushed
          off small screens when the real rows arrived (a layout jump). No fund is named until then. */}
    </Flow>
  )
  if (inv.error) return <Flow side="parent" title="Holdings" onBack={back}><LoadProblem /><Disclaimer /></Flow>
  return (
    <Flow side="parent" title="Holdings" onBack={back}>
      <div className="card"><div className="lbl">Total</div><div className="big">{money(pf.value)}</div><div className="muted">{money(pf.put)} put in</div>{parts.length > 0 && <MixBar parts={parts} />}</div>
      <ul className="rows card">
        {list.map((h) => { const e = byCode[h.etf_code]; return <li key={h.etf_code}><Link className="row-link" to={`/parent/invest/etf/${h.etf_code}`}><FundPlant cat={e?.category ?? ''} size={36} /><span className="grow"><b>{e?.short_name ?? h.etf_code}</b><span className="muted one">{units(h.units)} units · put in {money(h.invested)}</span></span><span className="num"><b>{money(h.value)}</b><span className={h.value >= h.invested ? 'up' : 'down'}>{signed(h.value - h.invested)}</span></span></Link></li> })}
      </ul>
      {more}
      {!pf.holdings.length && <p className="muted">Nothing bought yet.</p>}
      <Disclaimer />
    </Flow>
  )
}

/* ------------------------------------------------------------------ fund browser */

const SORTS = { name: 'Name', m1: '1-month change', fee: 'Lowest fee', risk: 'Lowest risk' } as const

function FundList({ pick, exclude = [] }: { pick?: (code: string) => void; exclude?: string[] }) {
  const inv = useInvest()
  const [q, setQ] = useState('')
  const [c, setC] = useState('all')
  const [sort, setSort] = useState<keyof typeof SORTS>('name')
  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    const l = inv.etfs.filter((e) => !exclude.includes(e.code) && (c === 'all' || e.category === c) && (!t || `${e.code} ${e.name} ${e.short_name}`.toLowerCase().includes(t)))
    return l.sort((x, y) => sort === 'name' ? x.short_name.localeCompare(y.short_name) : sort === 'fee' ? x.fee - y.fee : sort === 'risk' ? RISK_ORDER.indexOf(x.risk) - RISK_ORDER.indexOf(y.risk) : (inv.quotes[y.code]?.m1Pct ?? 0) - (inv.quotes[x.code]?.m1Pct ?? 0))
  }, [q, c, sort, inv.etfs, inv.quotes, exclude])
  const [shown, more] = useMore(list, 6)
  if (inv.loading) return <CardsLoading id="funds-loading" label="Loading funds…" cards={3} />
  if (inv.error) return <LoadProblem />
  return (
    <>
      <label className="search"><Icon n="search" size={18} /><span className="sr-only">Search funds</span><input type="search" placeholder="Search funds" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="chipsx" role="group" aria-label="Category">
        <button type="button" aria-pressed={c === 'all'} onClick={() => setC('all')}>All</button>
        {inv.cats.map((k) => <button key={k.code} type="button" aria-pressed={c === k.code} onClick={() => setC(k.code)}>{k.title}</button>)}
      </div>
      <div className="row sortrow"><span className="muted" role="status">{plural(list.length, 'fund')}</span><label className="sortsel"><span>Sort</span><select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
      <ul className="rows card">
        {shown.map((e) => (
          <li key={e.code}>{pick
            ? <button type="button" className="row-link" onClick={() => pick(e.code)}><FundRow e={e} /></button>
            : <Link className="row-link" to={`/parent/invest/etf/${e.code}`} data-tour="fund"><FundRow e={e} /></Link>}</li>
        ))}
      </ul>
      {more}
    </>
  )
}
function FundRow({ e }: { e: Etf }) {
  const inv = useInvest()
  const q = inv.quotes[e.code]
  const m1 = q?.m1Pct ?? null
  return (
    <>
      <FundPlant cat={e.category ?? ''} size={36} />
      <span className="grow"><b>{e.short_name}</b><span className="muted one">{e.code} · {inv.cats.find((k) => k.code === e.category)?.title}</span></span>
      {q && <Spark values={q.spark} />}
      <span className="num"><b>{q ? money(q.price) : '—'}</b>{m1 != null && <span className={m1 >= 0 ? 'up' : 'down'}>{pctText(m1 / 100)} <span className="sr-only">over</span>1M</span>}</span>
    </>
  )
}

/** Stage 13 (Part C): the three ways to invest, each explained in place in one sentence and 3 steps. */
export function useWays() {
  const teen = useTeen()
  const inv = useInvest()
  const name = teen?.nickname ?? 'your teen'
  return {
    now: {
      sentence: 'Buy a fund once, with money from the cash account.',
      title: 'How Invest now works',
      steps: [
        `Pick a fund. Each kind of fund grows as its own plant in ${name}'s garden.`,
        `Choose an amount, at least ${whole(inv.minPerEtf)}. It comes from the cash account.`,
        'In market hours (Mon–Fri, 10 am–4 pm Sydney) it buys straight away. Otherwise it waits for the next open, and you can cancel it until then.',
      ],
    },
    steady: {
      sentence: 'Adds the same amount on a schedule and invests it automatically.',
      title: 'How the steady plan works',
      steps: [
        'Choose how much to add, how often, and which funds it buys.',
        'On each due day at 9 am Sydney time, that much is collected from your bank account by PayTo and added to the plan. It doesn\'t use the cash account.',
        'Once it has built up to the auto-invest amount, all of it is invested in the plan\'s funds.',
      ],
    },
    milestones: {
      sentence: `Invests a set amount each time ${name} earns enough credits.`,
      title: 'How milestones work',
      steps: [
        `${name} earns credits from tasks, shout-outs and lessons. 1 credit stands for $1.`,
        'When the credits reach the milestone amount, you review the level.',
        `Approving invests that amount from the cash account and unlocks ${name}'s next learning topic.`,
      ],
    },
  }
}

export function Funds() {
  const back = useBack('/parent/invest')
  const w = useWays().now
  return <Flow side="parent" title="Choose a fund" onBack={back}><HowItWorks id="now" {...w} terms={['etf', 'market', 'waiting']} /><FundList /><Disclaimer /></Flow>
}

/* ------------------------------------------------------------------ fund page */

export function FundPage() {
  const { code = '' } = useParams<{ code: string }>()
  const inv = useInvest()
  const teen = useTeen()
  const navigate = useNavigate()
  const back = useBack('/parent/invest/funds')
  const e = inv.etfs.find((x) => x.code === code)
  const q = inv.quotes[code]
  const k = inv.cats.find((x) => x.code === e?.category)
  const [range, setRange] = useState<Range>('1M')
  const [moreFacts, setMoreFacts] = useState(false)
  const { data: prices } = useCached(e && q ? `prices:${code}:${q.date}` : null, () => priceHistory(code))
  if (inv.loading) return <Flow side="parent" title="Fund" onBack={back}><CardsLoading id="fund-loading" label="Loading the fund…" cards={3} /></Flow>
  if (inv.error) return <Flow side="parent" title="Fund" onBack={back}><LoadProblem /></Flow>
  if (!e || !q) return <Flow side="parent" title="Fund not found" onBack={back}><p className="muted">This fund isn't on the list.</p></Flow>
  const series = prices ? sliceRange(prices, range) : []
  // Change #3: "1 month" is the same rolling 1-month change the fund list shows.
  const ch = range === '1M' && q.m1Pct != null ? q.m1Pct / 100 : series.length > 1 ? series[series.length - 1].price / series[0].price - 1 : 0
  const held = teen ? inv.holdings.find((h) => h.teen_id === teen.id && h.etf_code === code) : undefined
  const buy = () => { inv.setBasket([{ etf_code: code, amount: String(Math.max(inv.minPerEtf, 100)) }]); navigate('/parent/invest/order') }
  return (
    <Flow side="parent" title={e.short_name} onBack={back} footer={<button type="button" className="b pri wide" onClick={buy} data-tour="buy">Buy</button>}>
      <div className="fundtop">
        <FundPlant cat={e.category} size={72} />
        <div className="grow">
          <div className="muted fundsub">{e.code} · {e.name}</div>
          <div className="big">{money(q.price)}</div>
          <div className={ch >= 0 ? 'up' : 'down'}>{pctText(ch)} over {rangeWords[range]}</div>
          <div className="muted small">Grows as a {plantName(e.category).toLowerCase()} in the garden</div>
        </div>
      </div>
      {series.length > 1
        ? <TimeChart data={series} unit="$" series={[{ key: 'price', label: 'Price', colour: ch >= 0 ? '#1f7a45' : '#b4382f', fill: ch >= 0 ? '#1f7a4512' : '#b4382f10' }]} summary={`${e.short_name} price over ${rangeWords[range]}: ${money(series[0].price)} to ${money(q.price)}.`} />
        : !prices && <span className="skel" id="fund-chart-loading" aria-hidden="true" style={{ height: 170, margin: '10px 0 4px' }} />}
      <RangeChips value={range} onChange={setRange} />
      <p className="hint">Price for {sydDate(q.date)}. One price per trading day.</p>
      {held && <Link className="card soft heldrow" to="/parent/invest/holdings"><span>{teen?.nickname} holds <b>{money(held.value)}</b></span><Icon n="chev" size={16} /></Link>}
      <WhatsInside code={e.code} />
      <h2 className="sec">Key facts <Info title="What is an ETF?" terms={['etf', 'market', 'cash']}><p>An ETF (exchange-traded fund) is one investment that holds many companies or bonds at once, so the money is spread out.</p><p className="muted">General information, not advice. Read the fund's PDS and TMD before deciding.</p></Info></h2>
      <div className={`facts card ${moreFacts ? '' : 'clamp'}`}>
        <div><span>Type</span><b>{k?.title}</b></div>
        <div><span>Risk</span><b><RiskMeter r={e.risk} /> {e.risk}</b></div>
        <div><span>Yearly fee</span><b>{e.fee.toFixed(2)}% · {money(e.fee)} per $100</b></div>
        {moreFacts && <>
          <div className="wide"><span>In short</span><b className="norm">{e.description}</b></div>
          {k && <div className="wide"><span>What it's for</span><b className="norm">{k.purpose}</b></div>}
          {k && <div className="wide"><span>How it moves</span><b className="norm">{k.moves}</b></div>}
          {q.y1Pct != null && <div><span>1-year change</span><b>{pctText(q.y1Pct / 100)}</b></div>}
        </>}
      </div>
      <button type="button" className="more-btn" aria-expanded={moreFacts} onClick={() => setMoreFacts(!moreFacts)}>{moreFacts ? 'Less' : 'More'}</button>
      <ul className="rows card" id="fund-docs">
        <li><Link className="row-link" to={`/legal/fund/${e.code}/pds`}><span className="grow"><b>Product Disclosure Statement (PDS)</b><span className="muted one">From the fund issuer</span></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to={`/legal/fund/${e.code}/tmd`}><span className="grow"><b>Target Market Determination (TMD)</b><span className="muted one">Who the fund is designed for</span></span><Icon n="chev" size={18} /></Link></li>
      </ul>
      <Disclaimer />
    </Flow>
  )
}
function RiskMeter({ r }: { r: string }) {
  const n = RISK_ORDER.indexOf(r) + 1
  return <span className="meter" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''} />)}</span>
}

/* ------------------------------------------------------------------ order flow: amount → review → done */

/** Stage 13: what went wrong with an order, calmly, and what to do. Nothing is ever half-done:
 *  the server places the whole order or none of it. */
function orderProblem(msg: string): { text: string; addMoney: boolean } {
  if (/wallet has|cash account has/i.test(msg)) return { text: `Nothing was bought. ${errorText({ message: msg })}`, addMoney: true }
  if (/fetch|network|offline|reach the server/i.test(msg)) return { text: "Nothing was bought: the app couldn't reach the server. Check the connection and try again.", addMoney: false }
  return { text: `Nothing was bought and no money moved. ${msg}`, addMoney: false }
}

export function OrderFlow() {
  const feeFor = useOrderFee()
  const teen = useTeen()
  const inv = useInvest()
  const fam = useFamily()
  const navigate = useNavigate()
  const back = useBack('/parent/invest/funds')
  const { say } = useUi()
  const mkt = useMarketNow()
  const [step, setStep] = useState(1)
  const [adding, setAdding] = useState(false)
  const [addMoney, setAddMoney] = useState(false)
  const [tick, setTick] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [key, setKey] = useState(newKey)
  const [done, setDone] = useState<(Order & { opens: string }) | null>(null)
  const basket = inv.basket
  const setBasket = (b: BasketLine[]) => inv.setBasket(b)
  useLayoutEffect(() => { if (step === 2) { setKey(newKey()); setErr('') } }, [step])
  const close = () => navigate('/parent/invest', { replace: true })
  // Wait for the family (who the teen is) before deciding there's no teen or no fund chosen.
  if (!teen && fam.loading) return <Flow side="parent" title="How much?" step={1} of={3} onBack={back}><Spinner /></Flow>
  if (!teen) return <NoTeen />
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  const free = inv.wallets[teen.id]?.free_cash ?? 0
  const lines = basket.map((l) => ({ ...l, n: parseAmount(l.amount) }))
  const total = cents(lines.reduce((a, l) => a + (l.n > 0 ? l.n : 0), 0))
  const bad = lines.some((l) => !(l.n >= inv.minPerEtf))
  const fee = feeFor(total)
  const over = total + fee.fee > free
  const upd = (i: number, amount: string) => setBasket(basket.map((b, k) => (k === i ? { ...b, amount: amount.replace(/[^\d.]/g, '') } : b)))
  const needAck = !fam.generalInfoAckAt
  const names = (ls: { etf_code: string }[]) => ls.map((l) => byCode[l.etf_code]?.short_name ?? l.etf_code).join(' + ')

  if (done) {
    const first = byCode[done.lines[0]?.etf_code]
    const filled = done.status === 'filled'
    const fund = names(done.lines)
    const unitsBought = done.lines.length === 1 && done.lines[0].units ? ` · ${units(Number(done.lines[0].units))} units` : ''
    return (
      <Flow side="parent" title={filled ? 'Planted' : 'Ready to plant'} step={3} of={3} noBack onBack={close}
        footer={<div className="two"><Link className="b" to="/parent/invest/orders" replace>View order</Link><button type="button" className="b pri" onClick={close}>Done</button></div>}>
        <div className="done-hero placed" id="order-placed" data-status={done.status}>
          <PlantingScene cat={first?.category ?? ''} planted={filled} />
          {filled ? <>
            <p className="lead-big">{money(done.amount)} planted in {fund}</p>
            <p className="muted">{done.lines.length === 1 ? `Bought at ${money(Number(done.lines[0]?.price ?? 0))} a unit${unitsBought}` : 'Bought at the current prices'}. It's in {teen.nickname}'s garden now.</p>
          </> : <>
            <p className="lead-big">It'll be planted when the market opens {done.opens}.</p>
            <p className="muted">{money(done.amount)} · {fund}. You can cancel it until then, in {countdown(mkt.untilOpen)}.</p>
          </>}
          <p className="live-note"><span className="pulse" aria-hidden="true" />{filled ? `${teen.nickname}'s phone shows it now` : `${teen.nickname}'s garden shows the seed waiting`}</p>
          <p className="hint">General information, not advice.</p>
        </div>
      </Flow>
    )
  }

  if (!basket.length) return (
    <Flow side="parent" title="Choose a fund first" onBack={back}><FundList pick={(code) => setBasket([{ etf_code: code, amount: String(Math.max(inv.minPerEtf, 100)) }])} /></Flow>
  )

  if (step === 1) return (
    <Flow side="parent" title="How much?" step={1} of={3} onBack={back} onClose={close}
      footer={<><div className="foot-sum"><span>Total</span><b>{money(total)}</b></div><button type="button" className="b pri wide" disabled={bad || over || !total} onClick={() => setStep(2)} data-tour="order-next">Review</button></>}>
      {basket.map((b, i) => {
        const e = byCode[b.etf_code]
        const n = parseAmount(b.amount)
        return (
          <div key={b.etf_code} className="card amtcard">
            <div className="row"><span className="row gap"><FundPlant cat={e?.category ?? ''} size={36} /><b>{e?.short_name ?? b.etf_code}</b></span>{basket.length > 1 && <button type="button" className="b sm ghost" onClick={() => setBasket(basket.filter((_, k) => k !== i))} aria-label={`Remove ${e?.short_name}`}>Remove</button>}</div>
            <div className="amtrow" data-tour={i === 0 ? 'order-amount' : undefined}>
              <label className="bigmoney"><span className="sr-only">Amount for {e?.short_name}</span><span aria-hidden="true">$</span><input inputMode="decimal" value={b.amount} onChange={(ev) => upd(i, ev.target.value)} /></label>
              <SeedPreview amount={n} min={inv.minPerEtf} cat={e?.category ?? ''} />
            </div>
            <div className="picks" role="group" aria-label={`Quick amounts for ${e?.short_name}`}>{[50, 100, 200].filter((v) => v >= inv.minPerEtf).map((v) => <button key={v} type="button" aria-pressed={n === v} onClick={() => upd(i, String(v))}>{whole(v)}</button>)}</div>
            {!(n >= inv.minPerEtf) && <p className="err" role="alert">At least {whole(inv.minPerEtf)} per fund.</p>}
          </div>
        )
      })}
      <button type="button" className="b dash wide" onClick={() => setAdding(true)}><Icon n="plus" size={18} />Add another fund</button>
      <p className="hint">Min {whole(inv.minPerEtf)} per fund · <b>{money(free)}</b> free in the cash account{over ? ' — that’s less than the total.' : ''}</p>
      {over && <button type="button" className="b wide" onClick={() => setAddMoney(true)}>Add money</button>}
      <p className="hint">The seed shows what you'd plant. In the garden, plants grow with time held, not with the amount.</p>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a fund">
        <FundList exclude={basket.map((b) => b.etf_code)} pick={(code) => { setBasket([...basket, { etf_code: code, amount: String(inv.minPerEtf) }]); setAdding(false) }} />
      </Sheet>
      <AddMoneySheet open={addMoney} onClose={() => setAddMoney(false)} teen={teen} onInvest={() => undefined} />
    </Flow>
  )

  const confirm = async () => {
    if (busy) return
    setBusy(true); setErr('')
    if (needAck) { try { await fam.ackGeneralInfo() } catch (e) { setBusy(false); setErr(errorText(e as never)); return } }
    const opens = openWords(mkt.nextOpen, mkt.now)
    const { data, error } = await supabase.rpc('invest_now', { p_teen: teen.id, p_lines: lines.map((l) => ({ etf_code: l.etf_code, amount: l.n })), p_idempotency_key: key })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    const r = data as { order_id: string; status: Order['status']; amount: number; placed_at: string; filled_at: string | null; lines: Order['lines'] }
    setDone({ id: r.order_id, teen_id: teen.id, kind: 'now', amount: Number(r.amount), status: r.status, placed_at: r.placed_at, filled_at: r.filled_at, cancelled_at: null, milestone_level: null, lines: r.lines, opens })
    setBasket([])
    say(r.status === 'filled' ? `Planted ${money(Number(r.amount))} for ${teen.nickname}` : `Ready to plant. It'll be planted when the market opens ${opens}.`)
    tourEvent('order-placed', { status: r.status, opens })
    void inv.reload()
  }
  const one = lines.length === 1 ? lines[0] : null
  const e1 = one ? byCode[one.etf_code] : undefined
  const price = (c: string) => inv.quotes[c]?.price ?? 0
  const when = buysWords(mkt.open, mkt.nextOpen, mkt.now)
  const problem = err ? orderProblem(err) : null
  return (
    <Flow side="parent" title="Check and confirm" step={2} of={3} onBack={() => setStep(1)} onClose={close}
      footer={<button type="button" className="b pri wide" disabled={busy || (needAck && !tick) || bad || over} onClick={confirm} data-tour="order-next">{busy ? 'Placing…' : `Confirm ${money(total + fee.fee)}`}</button>}>
      <section className="card review" id="order-review" aria-labelledby="rev-h">
        <div className="review-head">
          <FundPlant cat={e1?.category ?? byCode[lines[0]?.etf_code]?.category ?? ''} size={64} />
          <div className="grow">
            <h2 className="h3" id="rev-h" style={{ margin: 0 }}>{one ? e1?.short_name ?? one.etf_code : `${lines.length} funds`}</h2>
            {one && <span className="muted small one">{one.etf_code} · {inv.cats.find((c) => c.code === e1?.category)?.title}</span>}
            <div className="review-amt">{money(total)}</div>
            {one && <span className="muted small one" id="order-units">{aboutUnits(one.n, price(one.etf_code))} at {money(price(one.etf_code))} each</span>}
          </div>
        </div>
        {!one && <ul className="review-lines">{lines.map((l) => <li key={l.etf_code}><FundPlant cat={byCode[l.etf_code]?.category ?? ''} size={32} /><span className="grow"><b>{byCode[l.etf_code]?.short_name}</b><span className="muted one">{aboutUnits(l.n, price(l.etf_code))}</span></span><b>{money(l.n)}</b></li>)}</ul>}
        <dl>
          <div><dt>From</dt><dd>{teen.nickname}'s cash account<span className="muted">{money(free)} free now · {money(free - total - fee.fee)} after</span></dd></div>
          <div id="order-fee"><dt>{fee.label}</dt><dd>{money(fee.fee)}<span className="muted">Total {money(total + fee.fee)}</span></dd></div>
          <div className="when"><dt>When</dt><dd id="order-when">{when}{!mkt.open && <span className="muted">In {countdown(mkt.untilOpen)}. You can cancel it until then. The price may be different at the open.</span>}</dd></div>
        </dl>
      </section>
      {needAck && <label className="ack"><input type="checkbox" checked={tick} onChange={(e) => setTick(e.target.checked)} /><span>I understand this is general information, not advice, and I've read the fund's PDS and TMD. <span className="muted">(Asked once.)</span></span></label>}
      {problem && <div className="card soft" role="alert" id="order-problem"><p style={{ margin: 0 }}>{problem.text}</p>{problem.addMoney && <button type="button" className="b wide" style={{ marginTop: 10 }} onClick={() => setAddMoney(true)}>Add money</button>}</div>}
      <Disclaimer />
      <AddMoneySheet open={addMoney} onClose={() => setAddMoney(false)} teen={teen} onInvest={() => undefined} />
    </Flow>
  )
}


/* ------------------------------------------------------------------ orders */

export function Orders() {
  const teen = useTeen()
  const inv = useInvest()
  const back = useBack('/parent/invest')
  const { say } = useUi()
  const mkt = useMarketNow()
  const [busy, setBusy] = useState('')
  const [ask, setAsk] = useState<string | null>(null)
  const list0 = inv.orders.filter((o) => o.teen_id === teen?.id).sort((a, b) => b.placed_at.localeCompare(a.placed_at))
  const [list, more] = useMore(list0)
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  const asking = list0.find((o) => o.id === ask && o.status === 'waiting')
  const anyWaiting = list0.some((o) => o.status === 'waiting')
  const cancel = async (id: string) => {
    setAsk(null)
    setBusy(id)
    const { error } = await supabase.rpc('cancel_order', { p_order: id })
    setBusy('')
    if (error) { say(`Couldn't cancel it: ${errorText(error)}`); return }
    const o = list0.find((x) => x.id === id)
    say(`Order cancelled. ${o ? money(o.amount) : 'The money'} is back in the cash account.`)
    await inv.reload()
  }
  return (
    <Flow side="parent" title="Orders" onBack={back}>
      <div className="row gap"><p className="hint" style={{ margin: 0 }}>Orders buy Mon–Fri, 10 am–4 pm Sydney time.</p><Info title="When orders buy" terms={['market', 'waiting', 'milestone']}><p>Inside market hours an order buys straight away at the day's price. Outside them it waits for the next open, with a countdown.</p><p>You can cancel a waiting order until then and the money goes back to the cash account. Milestone orders can't be cancelled.</p></Info></div>
      {/* Stage 13: in the page above the list, so it never covers an order or its Cancel button. */}
      {inv.loading ? null : <FirstTip id="orders" inline
        target={anyWaiting ? '.card.order .st.waiting' : list0.length ? '.card.order .st' : '#orders-empty .b'}
        text={anyWaiting ? 'Waiting orders buy at the next market open. Most can be cancelled until then.' : list0.length ? 'Each order shows when it bought and the price it paid.' : 'Tap Buy a fund to place a first order. It shows up here.'} />}
      {inv.loading && <CardsLoading id="orders-loading" label="Loading orders…" cards={3} />}
      {!inv.loading && inv.error && <LoadProblem />}
      {!inv.loading && !inv.error && !list0.length && <Empty id="orders-empty" icon="🧾" title="No orders yet" text="An order buys a fund with money from the cash account. Nothing has been bought yet, so start with a fund." action={<Link className="b pri wide" to="/parent/invest/funds">Buy a fund</Link>} />}
      {list.map((o) => {
        const kind = o.kind === 'now' ? 'Invest now' : o.kind === 'steady' ? 'Steady plan' : `Milestone · Level ${o.milestone_level}`
        return (
          <article key={o.id} className="card order">
            <div className="row"><b>{money(o.amount)} · {kind}</b><span className={`st ${o.status}`}>{o.status === 'waiting' ? 'Waiting' : o.status === 'filled' ? 'Filled' : 'Cancelled'}</span></div>
            <div className="muted">{o.lines.map((l) => `${byCode[l.etf_code]?.short_name ?? l.etf_code}${l.price ? ` at ${money(Number(l.price))}` : ''}`).join(' · ')}</div>
            <div className="muted small">Placed {sydWhen(o.placed_at)}{o.filled_at ? ` · bought ${sydWhen(o.filled_at)}` : ''}</div>
            {o.status === 'waiting' && (
              <div className="row" style={{ marginTop: 8 }}>
                <span className="muted">Buys {openWords(mkt.nextOpen, mkt.now)} · in {countdown(mkt.untilOpen)}</span>
                {o.kind !== 'milestone' ? <button type="button" className="b sm" disabled={busy === o.id} onClick={() => setAsk(o.id)}>Cancel</button> : <span className="muted small">Milestone orders can't be cancelled</span>}
              </div>
            )}
          </article>
        )
      })}
      {more}
      <Disclaimer />
      <Sheet open={!!asking} onClose={() => setAsk(null)} title="Cancel this order?">
        {asking && <>
          <p style={{ marginTop: 0 }}>Nothing will be bought. <b>{money(asking.amount)}</b> goes back to {teen?.nickname ? `${teen.nickname}'s` : 'the'} cash account.</p>
          <p className="muted small">{asking.lines.map((l) => byCode[l.etf_code]?.short_name ?? l.etf_code).join(' · ')}</p>
          <button type="button" className="b pri wide" id="confirm-cancel" onClick={() => void cancel(asking.id)}>Cancel order</button>
          <button type="button" className="b ghost wide" onClick={() => setAsk(null)}>Keep the order</button>
        </>}
      </Sheet>
    </Flow>
  )
}

/* ------------------------------------------------------------------ plan editor (steady plan and milestones) */

function SplitEditor({ split, onChange, amount }: { split: Split; onChange: (s: Split) => void; amount: number }) {
  const inv = useInvest()
  const [add, setAdd] = useState('')
  const ids = Object.keys(split).sort()
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  const { bad } = splitParts(split, amount, inv.minPerEtf)
  const sum = splitTotal(split)
  const set = (id: string, v: number) => onChange({ ...split, [id]: Math.max(0, Math.min(100, Math.round(v))) })
  return (
    <div className="splited">
      <div className="lbl">Funds and shares</div>
      {ids.length === 0 && <p className="muted">No funds yet. Add one below.</p>}
      {ids.map((id) => (
        <div className="splitrow" key={id}>
          <FundPlant cat={byCode[id]?.category ?? ''} size={36} />
          <span className="grow"><b>{byCode[id]?.short_name ?? id}</b><span className="muted one">{money((amount * split[id]) / 100)} each time</span></span>
          <button type="button" className="icon-btn" aria-label={`Less ${byCode[id]?.short_name}`} disabled={split[id] <= 0} onClick={() => set(id, split[id] - 10)}>−</button>
          <label className="pcin"><span className="sr-only">Percent for {byCode[id]?.short_name}</span><input inputMode="numeric" value={split[id]} onChange={(e) => set(id, Number(e.target.value.replace(/\D/g, '')) || 0)} />%</label>
          <button type="button" className="icon-btn" aria-label={`More ${byCode[id]?.short_name}`} disabled={split[id] >= 100} onClick={() => set(id, split[id] + 10)}>+</button>
          <button type="button" className="icon-btn" aria-label={`Remove ${byCode[id]?.short_name}`} onClick={() => { const s = { ...split }; delete s[id]; onChange(s) }}><Icon n="close" size={18} /></button>
        </div>
      ))}
      <div className="row" style={{ marginTop: 8 }}>
        <label className="fld grow" style={{ margin: 0 }}><span className="sr-only">Fund to add</span>
          <select value={add} onChange={(e) => setAdd(e.target.value)}><option value="">Add a fund…</option>{inv.etfs.filter((e) => !(e.code in split)).map((e) => <option key={e.code} value={e.code}>{e.short_name} ({e.code})</option>)}</select>
        </label>
        <button type="button" className="b" disabled={!add} onClick={() => { onChange({ ...split, [add]: ids.length ? 0 : 100 }); setAdd('') }}>Add</button>
      </div>
      <p className={sum === 100 ? 'hint' : 'err'}>{sum === 100 ? 'Adds up to 100%.' : `Adds up to ${sum}% — it must be 100%.`}</p>
      {bad.length > 0 && <p className="err">{bad.join(', ')} would be under the {whole(inv.minPerEtf)} minimum per fund. Use fewer funds or larger shares.</p>}
    </div>
  )
}

function AckBox({ tick, onTick }: { tick: boolean; onTick: (v: boolean) => void }) {
  const { generalInfoAckAt } = useFamily()
  if (generalInfoAckAt) return null
  return <label className="ack"><input type="checkbox" checked={tick} onChange={(e) => onTick(e.target.checked)} /><span>I understand this is general information, not advice, and I've read the fund's PDS and TMD. <span className="muted">(Asked once.)</span></span></label>
}

/* ------------------------------------------------------------------ steady plan */

export function Steady() {
  const teen = useTeen()
  const inv = useInvest()
  const fam = useFamily()
  const back = useBack('/parent/invest')
  const { say } = useUi()
  const plan = inv.plans.find((p) => p.teen_id === teen?.id && p.kind === 'steady')
  const ways = useWays()
  const [edit, setEdit] = useState(false)
  const [d, setD] = useState({ amount: '', freq: 'fortnightly' as 'weekly' | 'fortnightly' | 'monthly', auto: '', split: {} as Split })
  const [tick, setTick] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useLayoutEffect(() => {
    if (edit && plan) { setD({ amount: String(plan.amount || 25), freq: plan.frequency ?? 'fortnightly', auto: String(plan.auto_amount ?? 100), split: { ...plan.etf_split } }); setErr(''); setTick(false) }
  }, [edit]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!teen || !plan) return <Flow side="parent" title="Steady plan" onBack={back}>{inv.loading || (!teen && fam.loading) ? <CardsLoading id="steady-loading" label="Loading the steady plan…" cards={3} /> : inv.error || fam.error ? <LoadProblem /> : <p className="muted">No steady plan for this teen.</p>}</Flow>
  const w = inv.wallets[teen.id] ?? { free_cash: 0, steady_cash: 0 }
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  const a = parseAmount(d.amount), au = parseAmount(d.auto)
  const { bad } = splitParts(d.split, au > 0 ? au : 0, inv.minPerEtf)
  const problem = !(a > 0) ? 'Enter how much to add each time.' : !(au >= 100) ? 'The auto-invest amount must be at least $100.' : Object.values(d.split).some((v) => !(v > 0)) ? 'Give each fund a share above 0%, or remove it.' : splitTotal(d.split) !== 100 ? 'The shares must add up to 100%.' : bad.length ? 'A fund would be under the minimum per fund.' : ''
  const save = async (active: boolean) => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('save_steady_plan', active
      ? { p_teen: teen.id, p_amount: a, p_frequency: d.freq, p_split: d.split, p_auto_amount: au, p_active: true }
      : { p_teen: teen.id, p_amount: plan.amount, p_frequency: plan.frequency, p_split: plan.etf_split, p_auto_amount: plan.auto_amount, p_active: false })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    if (active && !fam.generalInfoAckAt) void fam.ackGeneralInfo().catch(() => {})
    await inv.reload()
    setEdit(false)
    say(active ? 'Steady plan saved' : 'Steady plan paused. The money saved so far stays in the plan until you turn it back on.')
    if (active) tourEvent('steady-saved')
  }
  /** Turn a paused plan back on with the settings it had. */
  const resume = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('save_steady_plan', { p_teen: teen.id, p_amount: plan.amount, p_frequency: plan.frequency, p_split: plan.etf_split, p_auto_amount: plan.auto_amount, p_active: true })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    await inv.reload()
    say('Steady plan on again')
    tourEvent('steady-saved')
  }
  const canResume = !plan.active && plan.amount > 0 && (plan.auto_amount ?? 0) >= 100 && Object.keys(plan.etf_split ?? {}).length > 0
  const parts = Object.entries(plan.etf_split).map(([c, p]) => ({ cat: byCode[c]?.category ?? c, title: byCode[c]?.short_name ?? c, value: p }))
  const left = Math.max(0, (plan.auto_amount ?? 100) - w.steady_cash)
  const fundNames = (split: Split) => Object.keys(split ?? {}).map((c) => byCode[c]?.short_name ?? c).join(' and ')
  return (
    <Flow side="parent" title="Steady plan" onBack={back}>
      <HowItWorks id="steady" {...ways.steady} terms={['steady', 'autoinvest', 'cash']} />
      <div className="card" data-tour="steady">
        {plan.active ? (
          <>
            <div className="big">{money(plan.amount)} <span className="muted small">{FREQ[plan.frequency ?? 'fortnightly'].toLowerCase()}</span></div>
            <div className="muted">{plan.next_due ? `Next on ${sydDate(plan.next_due)} at 9 am` : 'Starts at the next 9 am run'}</div>
          </>
        ) : canResume
          ? <><div className="big">Paused</div><p className="muted" id="steady-paused-note">{w.steady_cash > 0 ? `The ${money(w.steady_cash)} saved so far stays in the plan until you turn it back on.` : 'Any money saved so far stays in the plan until you turn it back on.'} Nothing more is added while it’s paused.</p></>
          : <><div className="big">Off</div><div className="muted">Turn it on to invest regularly.</div></>}
        {parts.length > 0 && <MixBar parts={parts} />}
      </div>
      <div className="facts card">
        <div><span>Invests once it reaches</span><b>{money(plan.auto_amount ?? 100)}</b></div>
        <div><span>Saved so far</span><b>{money(w.steady_cash)}</b></div>
        {plan.active && <div className="wide"><span>Still to go</span><b>{left > 0 ? `${money(left)} until it invests` : 'Invests on the next deposit day (9 am)'}</b></div>}
      </div>
      <SteadyShowMe amount={plan.amount || 25} freq={plan.frequency ?? 'fortnightly'} auto={plan.auto_amount ?? 100} start={plan.active ? plan.next_due : null} funds={fundNames(plan.etf_split)} saved={plan.active ? w.steady_cash : 0} />
      {canResume
        ? <>
          <button type="button" className="b pri wide" disabled={busy} onClick={() => void resume()} data-tour="steady-on">{busy ? 'Turning on…' : 'Turn on again'}</button>
          <button type="button" className="more-btn" onClick={() => setEdit(true)}>Change plan</button>
        </>
        : <button type="button" className="b pri wide" onClick={() => setEdit(true)} data-tour="steady-on">{plan.active ? 'Change plan' : 'Set up and turn on'}</button>}
      {plan.active && <button type="button" className="more-btn" disabled={busy} onClick={() => void save(false)}>Pause the plan</button>}
      {err && !edit && <p className="err" role="alert">{err}</p>}
      <Disclaimer />
      <Sheet open={edit} onClose={() => setEdit(false)} title="Steady plan">
        <label className="fld"><span>Add each time</span><span className="money-in"><span aria-hidden="true">$</span><input inputMode="decimal" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value.replace(/[^\d.]/g, '') })} /></span></label>
        <div className="lbl">How often</div>
        <div className="segwrap"><SegFreq value={d.freq} onChange={(freq) => setD({ ...d, freq })} /></div>
        <label className="fld"><span>Invest once it reaches (at least $100)</span><span className="money-in"><span aria-hidden="true">$</span><input inputMode="decimal" value={d.auto} onChange={(e) => setD({ ...d, auto: e.target.value.replace(/[^\d.]/g, '') })} /></span></label>
        <SplitEditor split={d.split} onChange={(split) => setD({ ...d, split })} amount={au > 0 ? au : 0} />
        <AckBox tick={tick} onTick={setTick} />
        {(problem || err) && <p className="err" role="alert">{err || problem}</p>}
        <button type="button" className="b pri wide" disabled={busy || !!problem || (!fam.generalInfoAckAt && !tick)} onClick={() => void save(true)}>{busy ? 'Saving…' : plan.active ? 'Save plan' : 'Turn on'}</button>
      </Sheet>
    </Flow>
  )
}
function SegFreq({ value, onChange }: { value: 'weekly' | 'fortnightly' | 'monthly'; onChange: (v: 'weekly' | 'fortnightly' | 'monthly') => void }) {
  return (
    <div className="rd-seg" role="radiogroup" aria-label="How often" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
      {(['weekly', 'fortnightly', 'monthly'] as const).map((f) => <button key={f} type="button" role="radio" aria-checked={value === f} aria-selected={value === f} onClick={() => onChange(f)}>{FREQ[f]}</button>)}
    </div>
  )
}

/* ------------------------------------------------------------------ milestones */

export function Milestones() {
  const teen = useTeen()
  const inv = useInvest()
  const fam = useFamily()
  const back = useBack('/parent/invest')
  const { say } = useUi()
  const plan = inv.plans.find((p) => p.teen_id === teen?.id && p.kind === 'milestone')
  const ways = useWays()
  const [edit, setEdit] = useState(false)
  const [d, setD] = useState({ amount: '', perk: '', split: {} as Split })
  const [tick, setTick] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useLayoutEffect(() => { if (edit && plan) { setD({ amount: String(plan.amount), perk: plan.perk ?? '', split: { ...plan.etf_split } }); setErr(''); setTick(false) } }, [edit]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!teen || !plan) return <Flow side="parent" title="Milestones" onBack={back}>{inv.loading || (!teen && fam.loading) ? <CardsLoading id="milestones-loading" label="Loading milestones…" cards={3} /> : inv.error || fam.error ? <LoadProblem /> : <p className="muted">No milestone plan for this teen.</p>}</Flow>
  const st = teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones)
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  const a = parseAmount(d.amount)
  const { bad } = splitParts(d.split, a > 0 ? a : 0, inv.minPerEtf)
  const problem = !(a >= 100) ? 'The milestone amount must be at least $100.' : a !== Math.floor(a) ? 'Use a whole-dollar amount (1 credit stands for $1).' : Object.values(d.split).some((v) => !(v > 0)) ? 'Give each fund a share above 0%, or remove it.' : splitTotal(d.split) !== 100 ? 'The shares must add up to 100%.' : bad.length ? 'A fund would be under the minimum per fund.' : ''
  const save = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('save_milestone_plan', { p_teen: teen.id, p_amount: a, p_split: d.split, p_perk: d.perk.trim() || null })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    if (!fam.generalInfoAckAt) void fam.ackGeneralInfo().catch(() => {})
    await inv.reload()
    setEdit(false)
    say('Milestone plan saved')
    tourEvent('milestone-saved')
  }
  const due = !!(st.pending || st.reached)
  const noPlan = Object.keys(plan.etf_split ?? {}).length === 0
  const done = [...st.done].reverse()
  return (
    <Flow side="parent" title="Milestones" onBack={back}>
      <HowItWorks id="milestones" {...ways.milestones} terms={['milestone', 'credits']} />
      <div className={`card ms-now ${due ? 'gold' : ''}`}>
        <b>{levelLine(st)}</b>
        <div className="bar" role="progressbar" aria-label={`Credits toward Level ${st.done.length + 1}`} aria-valuemin={0} aria-valuemax={st.z} aria-valuenow={Math.min(st.credits, st.z)}><span style={{ width: `${Math.min(100, (st.credits / st.z) * 100)}%` }} /></div>
        <div className="muted">Each level invests {whole(st.z)}{plan.perk ? ` · next perk: ${plan.perk}` : ''}</div>
        {due && <Link className="b pri wide" to={`/parent/invest/milestone?teen=${teen.id}`} style={{ marginTop: 12 }}>Review and approve</Link>}
      </div>
      {noPlan && <p className="err">No milestone plan yet. Choose the funds each milestone buys.</p>}
      <h2 className="sec">The plan <Info title="Milestones" terms={['milestone', 'credits', 'waiting']}><p>Your teen earns credits from tasks, shout-outs and lessons. When they have enough for the next level, you review it: approving invests that level's amount in the plan's funds and unlocks the next learning topic.</p></Info></h2>
      <div className="facts card" data-tour="milestone">
        <div><span>Amount per level</span><b>{whole(plan.amount)}</b></div>
        <div><span>Perk</span><b>{plan.perk || 'None set'}</b></div>
        <div className="wide"><span>Each level buys</span><b className="norm">{noPlan ? 'Not set' : Object.entries(plan.etf_split).map(([c, p]) => `${p}% ${byCode[c]?.short_name ?? c}`).join(' · ')}</b></div>
      </div>
      <MilestoneShowMe credits={Math.min(st.credits, st.z)} z={st.z} level={st.done.length + 1} teen={teen.nickname} funds={Object.keys(plan.etf_split ?? {}).map((c) => byCode[c]?.short_name ?? c).join(' and ')} />
      <button type="button" className={`b wide ${noPlan ? 'pri' : ''}`} onClick={() => setEdit(true)}>{noPlan ? 'Set up the milestone plan' : 'Milestone settings'}</button>
      {done.length > 0 && <>
        <h2 className="sec">Reached</h2>
        <ol className="timeline">
          {done.map((m) => <li key={m.id}><span className="tl-dot" aria-hidden="true"><Icon n="check" size={14} /></span><span><b>Level {m.level}</b><span className="muted one">{money(m.amount)} {milestoneMoneyWord(m, inv.orders)}{m.perk ? ` · ${m.perk}` : ''}{m.approved_at ? ` · ${sydDate(sydDay(m.approved_at))}` : ''}</span></span></li>)}
        </ol>
      </>}
      <Disclaimer />
      <Sheet open={edit} onClose={() => setEdit(false)} title="Milestone settings">
        <label className="fld"><span>Amount per level (at least $100, no upper limit)</span><span className="money-in"><span aria-hidden="true">$</span><input inputMode="numeric" value={d.amount} onChange={(e) => setD({ ...d, amount: e.target.value.replace(/[^\d]/g, '') })} /></span></label>
        <p className="hint">Each level needs that many credits, and invests that amount from the cash account.</p>
        <label className="fld"><span>Family perk for the next level</span><input value={d.perk} maxLength={60} placeholder="For example, movie night" onChange={(e) => setD({ ...d, perk: e.target.value })} /></label>
        <SplitEditor split={d.split} onChange={(split) => setD({ ...d, split })} amount={a > 0 ? a : 0} />
        <AckBox tick={tick} onTick={setTick} />
        {(problem || err) && <p className="err" role="alert">{err || problem}</p>}
        <button type="button" className="b pri wide" disabled={busy || !!problem || (!fam.generalInfoAckAt && !tick)} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
      </Sheet>
    </Flow>
  )
}

/** Milestone approval: Review → Confirm → celebration. */
export function MilestoneFlow() {
  const [params] = useSearchParams()
  const fam = useFamily()
  const inv = useInvest()
  const current = useTeen()
  const navigate = useNavigate()
  const mkt = useMarketNow()
  const { speak } = useUi()
  const teen = fam.teens.find((t) => t.id === params.get('teen')) ?? current
  const [step, setStep] = useState(1)
  const [tick, setTick] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [addMoney, setAddMoney] = useState(false)
  const [done, setDone] = useState<{ level: number; amount: number; perk: string | null; topic: string | null; status: Order['status'] } | null>(null)
  const home = () => navigate('/parent', { replace: true })
  useEffect(() => { if (done) speak(`Level ${done.level} reached! ${money(done.amount)} ${done.status === 'waiting' ? 'will be invested' : 'invested'} for ${teen?.nickname}.${done.perk ? ` ${done.perk} unlocked.` : ''}`) }, [done]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!teen || inv.loading) return <Flow side="parent" title="Milestone" onBack={home}><Spinner /></Flow>
  const plan = inv.plans.find((p) => p.teen_id === teen.id && p.kind === 'milestone')
  const st = teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones)
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))

  if (done) return (
    <Flow side="parent" title={`Level ${done.level} reached!`} step={3} of={3} noBack onBack={home} footer={<button type="button" className="b pri wide" onClick={home}>Done</button>}>
      <div className="done-hero celebrate">
        <Confetti />
        <div className="lvl-badge" aria-hidden="true"><span>{done.level}</span></div>
        <p className="lead-big">{money(done.amount)} {done.status === 'waiting' ? 'will be invested' : 'invested'} for {teen.nickname}</p>
        <p className="muted">{[done.perk && `${done.perk} unlocked`, done.topic && `New topic: ${done.topic}`, done.status === 'waiting' && `Buys ${sydDayTime(inv.market.nextOpen)}`].filter(Boolean).join(' · ')}</p>
        <p className="live-note"><span className="pulse" aria-hidden="true" />{teen.nickname}'s phone is celebrating too</p>
      </div>
    </Flow>
  )

  if (!st.pending) return (
    <Flow side="parent" title="Not reached yet" onBack={() => navigate('/parent/invest/milestones', { replace: true })}>
      <p className="muted">{levelLine(st)}.</p>
      <Link className="b wide" to="/parent/tasks?s=approve">Go to Tasks</Link>
    </Flow>
  )
  const lvl = st.pending.level
  const amount = Number(st.pending.amount)
  const perk = st.pending.perk ?? plan?.perk ?? null
  const free = inv.wallets[teen.id]?.free_cash ?? 0
  const split = plan?.etf_split ?? {}
  const parts = splitParts(split, amount, inv.minPerEtf)
  const nextTopic = fam.topics.find((t) => t.unlock_level === teen.unlocked_level + 1)
  const problem = !Object.keys(split).length ? 'Set up the milestone plan first.' : parts.bad.length ? 'A fund in the milestone plan would be under the minimum per fund.' : free < amount ? `The cash account has ${money(free)} free. Add ${money(amount - free)} first.` : ''

  if (step === 1) return (
    <Flow side="parent" title={`${teen.nickname} reached Level ${lvl}`} step={1} of={3} onBack={home} onClose={home} footer={<button type="button" className="b pri wide" onClick={() => setStep(2)}>Next</button>}>
      <div className="card ms-hero"><div className="ring-done" aria-hidden="true"><span>{Number(st.pending.credits_total) || amount}</span></div><div><b>{plural(Number(st.pending.credits_total) || amount, 'credit')}</b><span className="muted one">earned from tasks and lessons</span></div></div>
      <div className="facts card">
        <div><span>Invests</span><b>{money(amount)}</b></div>
        <div><span>Perk</span><b>{perk || 'None set'}</b></div>
        <div className="wide"><span>Buys</span><b className="norm">{Object.keys(split).length ? Object.entries(split).map(([c, p]) => `${p}% ${byCode[c]?.short_name ?? c}`).join(' · ') : 'Not set yet'}</b></div>
        {nextTopic && <div className="wide"><span>Unlocks</span><b className="norm">New topic: {nextTopic.title}</b></div>}
      </div>
      {!Object.keys(split).length && <Link className="b wide" to="/parent/invest/milestones">Set up the milestone plan</Link>}
    </Flow>
  )

  const approve = async () => {
    setBusy(true); setErr('')
    if (!fam.generalInfoAckAt) { try { await fam.ackGeneralInfo() } catch (e) { setBusy(false); setErr(errorText(e as never)); return } }
    const { data, error } = await supabase.rpc('approve_milestone', { p_teen: teen.id, p_level: lvl })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    const r = data as { level: number; unlocked_level: number; order: { status: Order['status']; amount: number } }
    setDone({ level: r.level, amount: Number(r.order.amount), perk, topic: fam.topics.find((t) => t.unlock_level === r.unlocked_level)?.title ?? null, status: r.order.status })
    void inv.reload(); void fam.reload()
  }
  return (
    <Flow side="parent" title="Confirm" step={2} of={3} onBack={() => setStep(1)} onClose={home}
      footer={<button type="button" className="b pri wide" disabled={busy || !!problem || (!fam.generalInfoAckAt && !tick)} onClick={approve}>{busy ? 'Approving…' : `Approve and invest ${money(amount)}`}</button>}>
      <div className="facts card">
        <div><span>From the cash account</span><b>{money(amount)}</b></div>
        <div><span>Cash account after</span><b>{money(free - amount)}</b></div>
        <div className="wide"><span>When it buys</span><b>{mkt.open ? 'Now, at the current price' : `${sydDayTime(mkt.nextOpen)}, when the market opens`}</b></div>
      </div>
      <p className="hint">Milestone orders can't be cancelled once approved.</p>
      {problem && <p className="err" role="alert">{problem}</p>}
      {free < amount && <button type="button" className="b wide" onClick={() => setAddMoney(true)}>Add money</button>}
      <AckBox tick={tick} onTick={setTick} />
      {err && <p className="err" role="alert">{err}</p>}
      <Disclaimer />
      <AddMoneySheet open={addMoney} onClose={() => setAddMoney(false)} teen={teen} onInvest={() => undefined} />
    </Flow>
  )
}

