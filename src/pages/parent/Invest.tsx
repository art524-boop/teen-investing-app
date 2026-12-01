import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Layout } from '../../components/Layout'
import { ParentTabs } from '../../components/Tabs'
import { Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { cents, milestoneState, money, parseAmount, whole } from '../../lib/invest'
import { Disc, EtfRow, MarketCard, OrderSteps, Practice, orderTitle, priceInfo } from '../../components/invest'
import { MilestonePanel, OrderSheet, SteadyPanel, WalletCard } from './InvestPanels'

type Way = 'now' | 'steady' | 'mile'

/** Parent → Invest (v6 pInvest): market, wallet, ways to invest, waiting orders, the ETF list, history. */
export default function Invest() {
  const { teens, balances, loading: famLoading } = useFamily()
  const inv = useInvest()
  const { etfs, cats, recent, orders, holdings, plans, milestones, basket, setBasket, minPerEtf, wallets } = inv
  const [params, setParams] = useSearchParams()
  const way = (params.get('way') as Way) || 'now'
  const setWay = (w: Way) => setParams((p) => { p.set('way', w); return p }, { replace: true })
  const teenId = inv.teenId && teens.some((t) => t.id === inv.teenId) ? inv.teenId : teens[0]?.id ?? ''
  useEffect(() => { if (teenId && teenId !== inv.teenId) inv.setTeenId(teenId) }, [teenId]) // eslint-disable-line react-hooks/exhaustive-deps
  const teen = teens.find((t) => t.id === teenId)

  const [addOpen, setAddOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('all')
  const [sort, setSort] = useState<'code' | 'name' | 'fee' | 'risk'>('code')
  const [cancelMsg, setCancelMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [cancelling, setCancelling] = useState('')

  const mine = orders.filter((o) => o.teen_id === teenId)
  const waiting = mine.filter((o) => o.status === 'waiting')
  const history = mine.filter((o) => o.status !== 'waiting').slice(0, 10)
  const held = new Set(holdings.filter((h) => h.teen_id === teenId && h.units > 0).map((h) => h.etf_code))
  const mplan = plans.find((p) => p.teen_id === teenId && p.kind === 'milestone')
  const st = milestoneState(balances[teenId] ?? 0, mplan, milestones.filter((m) => m.teen_id === teenId))

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    const catTitle = Object.fromEntries(cats.map((c) => [c.code, c.title]))
    const riskN = (r: string) => ['Lowest', 'Lower', 'Medium', 'Higher', 'Highest'].indexOf(r)
    return etfs
      .filter((e) => (cat === 'all' || e.category === cat) && (!t || `${e.name} ${e.code} ${catTitle[e.category]} ${e.description}`.toLowerCase().includes(t)))
      .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'fee' ? a.fee - b.fee : sort === 'risk' ? riskN(a.risk) - riskN(b.risk) : a.code.localeCompare(b.code))
  }, [etfs, cats, q, cat, sort])

  const basketTotal = cents(basket.reduce((a, l) => a + (parseAmount(l.amount) > 0 ? parseAmount(l.amount) : 0), 0))
  const openAdd = () => { setAddOpen(true); window.setTimeout(() => document.getElementById('wallet')?.scrollIntoView({ block: 'start' }), 50) }

  const cancel = async (id: string) => {
    setCancelling(id); setCancelMsg(null)
    const { data, error } = await supabase.rpc('cancel_order', { p_order: id })
    setCancelling('')
    if (error) return setCancelMsg({ ok: false, text: errorText(error) })
    setCancelMsg({ ok: true, text: `Order cancelled. Money back in the wallet (${money(Number((data as { free_cash?: number }).free_cash ?? 0))} free).` })
    await inv.reload()
  }

  if (famLoading || inv.loading) return <Layout side="parent" title="Invest" tabs={<ParentTabs />}><Spinner /></Layout>

  return (
    <Layout side="parent" title="Invest" tabs={<ParentTabs />}>
      <div className="row"><h1>Invest</h1><Practice /></div>
      {inv.error && <p className="err" role="alert">{inv.error}</p>}
      {teens.length === 0 && (
        <div className="card"><p style={{ marginTop: 0 }}>Add your teen first, then you can practise investing for them.</p><Link className="btn pri wide" to="/parent/add-teen">Add a teen</Link></div>
      )}
      {teens.length > 1 && (
        <div className="chips" role="group" aria-label="Investing for">
          {teens.map((t) => <button key={t.id} type="button" aria-pressed={t.id === teenId} onClick={() => inv.setTeenId(t.id)}>{t.nickname}</button>)}
        </div>
      )}
      {teen && (
        <>
          <p className="lead" style={{ marginTop: 0 }}>Investing for {teen.nickname}, with practice money.</p>
          <MarketCard waiting={waiting.length} />
          <WalletCard teenId={teenId} openAdd={addOpen} onAddOpen={setAddOpen} />

          <div className="card">
            <b>Ways to invest</b>
            <div className="seg" role="group" aria-label="Ways to invest" style={{ marginTop: 8 }}>
              {([['now', 'Invest now'], ['steady', 'Steady plan'], ['mile', 'Milestones']] as [Way, string][]).map(([k, n]) => (
                <button key={k} type="button" aria-pressed={way === k} onClick={() => setWay(k)}>
                  {n}{k === 'mile' && st.pending ? <> <span aria-label="milestone reached">!</span></> : null}
                </button>
              ))}
            </div>
            {way === 'now' && (
              <p className="fine" style={{ marginTop: 0 }}>
                <b>Invest now:</b> add practice money to the wallet, then tap any ETF below and add an amount. Any amount from the {whole(minPerEtf)} minimum per ETF. On a trading day between 10 am and 4 pm (Sydney) it is bought straight away; otherwise it waits for the market to open.
              </p>
            )}
            {way === 'steady' && <SteadyPanel teenId={teenId} />}
            {way === 'mile' && <MilestonePanel teenId={teenId} onAddMoney={openAdd} />}
          </div>

          {basket.length > 0 && (
            <div className="card" id="order">
              <div className="row"><b>Your order</b><span className="amt">{money(basketTotal)}</span></div>
              {basket.map((l, i) => {
                const e = etfs.find((x) => x.code === l.etf_code)
                const n = parseAmount(l.amount)
                return (
                  <div className="trow" key={l.etf_code}>
                    <div className="row"><span><b>{l.etf_code}</b> <span className="lbl">{e?.short_name}</span></span>
                      <button type="button" className="btn ghost sm" onClick={() => setBasket((b) => b.filter((_, k) => k !== i))} aria-label={`Remove ${l.etf_code} from the order`}>Remove</button></div>
                    <label className="lbl" htmlFor={`b-${l.etf_code}`}>Amount for {l.etf_code} ($)</label>
                    <input id={`b-${l.etf_code}`} type="text" inputMode="decimal" value={l.amount}
                      onChange={(ev) => setBasket((b) => b.map((x, k) => (k === i ? { ...x, amount: ev.target.value } : x)))} />
                    {!(n >= minPerEtf) && <p className="warn">At least {whole(minPerEtf)} per ETF.</p>}
                  </div>
                )
              })}
              <p className="fine">Free to invest: {money(wallets[teenId]?.free_cash ?? 0)}.</p>
              <Disc />
              <div className="two">
                <button type="button" className="btn" onClick={() => setBasket([])}>Clear</button>
                <button type="button" className="btn pri" onClick={() => setSheet(true)}>Review order</button>
              </div>
            </div>
          )}

          {waiting.length > 0 && (
            <div className="card calm">
              <b>Waiting for the market to open</b>
              {waiting.map((o) => (
                <div className="act" key={o.id}>
                  <div className="row al"><span>{orderTitle(o)}</span><b className="amt">{money(o.amount)}</b></div>
                  <OrderSteps o={o} />
                  {o.kind !== 'milestone'
                    ? <button type="button" className="btn sm" style={{ marginTop: 6 }} disabled={cancelling === o.id} onClick={() => cancel(o.id)}>{cancelling === o.id ? 'Cancelling…' : 'Cancel order'}</button>
                    : <p className="fine">Milestone orders can't be cancelled.</p>}
                </div>
              ))}
            </div>
          )}
          <div role="status" aria-live="polite">{cancelMsg && <p className={cancelMsg.ok ? 'ok' : 'err'}>{cancelMsg.text}</p>}</div>

          <span className="sec">ASX-listed ETFs (made up)</span>
          <div className="card">
            <label className="lbl" htmlFor="q">Search by code, name or what it holds</label>
            <input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example EX08, global, bonds" autoComplete="off" />
            <div className="chips" role="group" aria-label="Category" style={{ marginTop: 8 }}>
              <button type="button" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>All</button>
              {cats.map((c) => <button key={c.code} type="button" aria-pressed={cat === c.code} onClick={() => setCat(c.code)}>{c.title}</button>)}
            </div>
            <div className="row">
              <span className="lbl" role="status">{list.length} of {etfs.length} example ETFs</span>
              <label className="lbl" htmlFor="qsort" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Sort
                <select id="qsort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} style={{ width: 'auto' }}>
                  <option value="code">Code</option><option value="name">Name</option><option value="fee">Lowest fee</option><option value="risk">Lowest risk</option>
                </select>
              </label>
            </div>
            {list.map((e) => <EtfRow key={e.code} e={e} pts={recent[e.code]} held={held.has(e.code)} to={`/parent/invest/etf/${e.code}`} />)}
            {list.length === 0 && <p className="fine">No ETFs match. Try another word or category.</p>}
            <p className="fine">Prices, fees and codes are made up. One price per trading day. Sorting is not a ranking or a recommendation.</p>
            <Disc />
          </div>

          {history.length > 0 && (
            <>
              <span className="sec">Order history</span>
              {history.map((o) => (
                <div className="card" key={o.id}>
                  <div className="row al"><b>{orderTitle(o)}</b><span className={`chip ${o.status === 'cancelled' ? 'no' : 'ok'}`}>{o.status === 'cancelled' ? 'Cancelled' : 'Bought'}</span></div>
                  <div className="lbl">{money(o.amount)}{o.status === 'filled' && o.lines.length === 1 ? ` · filled at ${money(o.lines[0].price ?? 0)}` : ''}</div>
                  <OrderSteps o={o} />
                </div>
              ))}
            </>
          )}
          <OrderSheet open={sheet} onClose={() => setSheet(false)} teenId={teenId} onAddMoney={openAdd} />
          <p className="fine">Current prices from {priceInfo(recent.EX01).date || '—'}.</p>
        </>
      )}
    </Layout>
  )
}
