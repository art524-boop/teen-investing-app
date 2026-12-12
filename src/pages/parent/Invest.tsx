import { useMemo, useState } from 'react'
import { Link, useSearchParams } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { ParentTabs } from '../../components/Tabs'
import { Sheet, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { fmtDay, useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { cents, milestoneState, money, parseAmount, whole } from '../../lib/invest'
import { Disc, EtfRow, MarketCard, OrderSteps, orderTitle } from '../../components/invest'
import { MilestonePanel, OrderSheet, SteadyPanel, WalletCard } from './InvestPanels'

type Tab = 'funds' | 'plans' | 'orders'
type Plan = 'steady' | 'mile'

/**
 * Parent → Invest, in three parts: Funds (the ETF list and the order being put together),
 * Plans (steady plan and milestones) and Orders (waiting and past orders). The wallet is one tap
 * away in the header, and an order in progress stays in a bar at the bottom of every part.
 */
export default function Invest() {
  const { teens, balances, loading: famLoading } = useFamily()
  const inv = useInvest()
  const { etfs, cats, quotes, orders, holdings, plans, milestones, basket, setBasket, minPerEtf, wallets } = inv
  const [params, setParams] = useSearchParams()
  // ?way=mile / ?way=steady (older links) open Plans on that plan.
  const way = params.get('way')
  const tab: Tab = (params.get('tab') as Tab) || (way === 'mile' || way === 'steady' ? 'plans' : 'funds')
  const plan: Plan = way === 'steady' ? 'steady' : way === 'mile' ? 'mile' : (params.get('plan') as Plan) || 'steady'
  const go = (t: Tab, p?: Plan) => setParams(() => {
    const n = new URLSearchParams()
    n.set('tab', t)
    if (t === 'plans') n.set('plan', p ?? plan)
    return n
  }, { replace: true })
  const teenId = inv.teenId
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
  const history = mine.filter((o) => o.status !== 'waiting').slice(0, 20)
  const held = new Set(holdings.filter((h) => h.teen_id === teenId && h.units > 0).map((h) => h.etf_code))
  const mplan = plans.find((p) => p.teen_id === teenId && p.kind === 'milestone')
  const st = milestoneState(balances[teenId] ?? 0, mplan, milestones.filter((m) => m.teen_id === teenId))
  const free = wallets[teenId]?.free_cash ?? 0

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    const catTitle = Object.fromEntries(cats.map((c) => [c.code, c.title]))
    const riskN = (r: string) => ['Lowest', 'Lower', 'Medium', 'Higher', 'Highest'].indexOf(r)
    return etfs
      .filter((e) => (cat === 'all' || e.category === cat) && (!t || `${e.name} ${e.code} ${catTitle[e.category]} ${e.description}`.toLowerCase().includes(t)))
      .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : sort === 'fee' ? a.fee - b.fee : sort === 'risk' ? riskN(a.risk) - riskN(b.risk) : a.code.localeCompare(b.code))
  }, [etfs, cats, q, cat, sort])

  const basketTotal = cents(basket.reduce((a, l) => a + (parseAmount(l.amount) > 0 ? parseAmount(l.amount) : 0), 0))
  // Add practice money: on Funds, the wallet card opens in place; elsewhere (a milestone short of
  // money, the header chip) it opens in a sheet so the parent keeps their place.
  const [walletSheet, setWalletSheet] = useState(false)
  const openAdd = () => {
    setAddOpen(true)
    if (tab !== 'funds') return setWalletSheet(true)
    window.setTimeout(() => document.getElementById('wallet')?.scrollIntoView({ block: 'start' }), 50)
  }
  const editOrder = () => { setSheet(false); if (tab !== 'funds') go('funds'); window.setTimeout(() => document.getElementById('order')?.scrollIntoView({ block: 'start' }), 50) }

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
      <div className="row al">
        <h1>Invest</h1>
        {teen && <button type="button" className="walletchip" onClick={openAdd} aria-label={`Practice wallet: ${money(free)} free. Add money`}>Wallet {money(free)}</button>}
      </div>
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

          <div className="seg three-up" role="group" aria-label="Invest sections" id="invest-sections">
            <button type="button" aria-pressed={tab === 'funds'} onClick={() => go('funds')}>Funds</button>
            <button type="button" aria-pressed={tab === 'plans'} onClick={() => go('plans')}>
              Plans{st.pending ? <span className="segdot" aria-label=", milestone reached">!</span> : null}
            </button>
            <button type="button" aria-pressed={tab === 'orders'} onClick={() => go('orders')}>
              Orders{waiting.length ? <span className="segdot" aria-label={`, ${waiting.length} waiting`}>{waiting.length}</span> : null}
            </button>
          </div>

          {tab === 'funds' && (
            <>
              <WalletCard teenId={teenId} openAdd={addOpen} onAddOpen={setAddOpen} />
              <p className="fine">
                Tap any ETF and add an amount, from the {whole(minPerEtf)} minimum per ETF. On a trading day between 10 am and 4 pm (Sydney) it is bought straight away; otherwise it waits for the market to open.
              </p>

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
                  <p className="fine">Free to invest: {money(free)}.</p>
                  <button type="button" className="btn" onClick={() => setBasket([])}>Clear the order</button>
                </div>
              )}

              <span className="sec">ASX-listed ETFs (made up)</span>
              <div className="card">
                <label className="lbl" htmlFor="q">Search by code, name or what it holds</label>
                <input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example EX08, global, bonds" autoComplete="off" />
                <div className="chips" role="group" aria-label="Category" style={{ marginTop: 8 }}>
                  <button type="button" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>All</button>
                  {cats.map((c) => <button key={c.code} type="button" aria-pressed={cat === c.code} onClick={() => setCat(c.code)}>{c.title}</button>)}
                </div>
                <div className="sortrow">
                  <span className="lbl" role="status">{list.length} of {etfs.length} example ETFs</span>
                  <span className="sortfield">
                    <label htmlFor="qsort">Sort by</label>
                    <select id="qsort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                      <option value="code">Code</option><option value="name">Name</option><option value="fee">Lowest fee</option><option value="risk">Lowest risk</option>
                    </select>
                  </span>
                </div>
                {list.map((e) => <EtfRow key={e.code} e={e} q={quotes[e.code]} held={held.has(e.code)} to={`/parent/invest/etf/${e.code}`} />)}
                {list.length === 0 && <p className="fine">No ETFs match. Try another word or category.</p>}
                <p className="fine">Prices, fees and codes are made up. One price per trading day. Sorting is not a ranking or a recommendation.</p>
                <Disc />
              </div>
              <p className="fine">Latest prices from {quotes.EX01 ? fmtDay(quotes.EX01.date) : '—'}.</p>
            </>
          )}

          {tab === 'plans' && (
            <div className="card">
              <div className="seg two-up" role="group" aria-label="Plans" style={{ marginTop: 0 }}>
                <button type="button" aria-pressed={plan === 'steady'} onClick={() => go('plans', 'steady')}>Steady plan</button>
                <button type="button" aria-pressed={plan === 'mile'} onClick={() => go('plans', 'mile')}>
                  Milestones{st.pending ? <span className="segdot" aria-label=", milestone reached">!</span> : null}
                </button>
              </div>
              {plan === 'steady' && <SteadyPanel teenId={teenId} />}
              {plan === 'mile' && <MilestonePanel teenId={teenId} onAddMoney={openAdd} />}
            </div>
          )}

          {tab === 'orders' && (
            <>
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
              {history.length === 0 && waiting.length === 0 && <div className="card lock"><p className="fine" style={{ margin: 0 }}>No orders yet. Orders from Funds and Plans show up here.</p></div>}
              {history.length > 0 && <span className="sec">Order history</span>}
              {history.map((o) => (
                <div className="card" key={o.id}>
                  <div className="row al"><b>{orderTitle(o)}</b><span className={`chip ${o.status === 'cancelled' ? 'no' : 'ok'}`}>{o.status === 'cancelled' ? 'Cancelled' : 'Bought'}</span></div>
                  <div className="lbl">{money(o.amount)}{o.status === 'filled' && o.lines.length === 1 ? ` · filled at ${money(o.lines[0].price ?? 0)}` : ''}</div>
                  <OrderSteps o={o} />
                </div>
              ))}
            </>
          )}

          {basket.length > 0 && (
            <>
              <div className="orderbar-space" aria-hidden="true" />
              <div className="orderbar" role="region" aria-label="Order in progress">
                <span id="orderbar-text">Order: {basket.length} ETF{basket.length === 1 ? '' : 's'} · {money(basketTotal)}</span>
                <button type="button" className="btn pri sm" onClick={() => setSheet(true)} aria-describedby="orderbar-text">Review</button>
              </div>
            </>
          )}
          <Sheet open={walletSheet} onClose={() => { setWalletSheet(false); setAddOpen(false) }} title="Practice wallet">
            {walletSheet && tab !== 'funds' && <WalletCard teenId={teenId} openAdd={addOpen} onAddOpen={setAddOpen} />}
            <button type="button" className="btn wide" style={{ marginTop: 8 }} onClick={() => { setWalletSheet(false); setAddOpen(false) }}>Close</button>
          </Sheet>
          <OrderSheet open={sheet} onClose={() => setSheet(false)} onEdit={editOrder} teenId={teenId} onAddMoney={openAdd} />
        </>
      )}
    </Layout>
  )
}
