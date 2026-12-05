import { Link } from 'react-router-dom'
import { useFamily } from '../lib/familyData'
import { useInvest } from '../lib/investData'
import { CAT_COLOUR, milestoneState, money, signed, units, whole, type Order } from '../lib/invest'
import { Bar } from '../pages/teen/Learn'
import { Disc, MixBar, OrderSteps, Practice, orderTitle } from './invest'

/** Teen: v6 progressCard. Credits only, unless the parent has turned on "show real values". */
export function TeenMilestoneCard() {
  const { teens, balances, topics, parentName } = useFamily()
  const { plans, milestones } = useInvest()
  const me = teens[0]
  if (!me) return null
  const plan = plans.find((p) => p.teen_id === me.id && p.kind === 'milestone')
  const st = milestoneState(balances[me.id] ?? 0, plan, milestones.filter((m) => m.teen_id === me.id))
  const real = me.show_real_values
  const nextTopic = topics.find((t) => t.unlock_level === me.unlocked_level + 1)
  const last = st.done[st.done.length - 1]
  const fresh = last?.approved_at && Date.now() - new Date(last.approved_at).getTime() < 3 * 86400000
  return (
    <div className="card" id="milestone">
      <div className="row"><b>{st.pending ? `${st.pending.credits_total} of ${st.pending.credits_total} credits` : `${st.total} of ${st.next} credits`}</b><span className="lbl">Level {st.pending?.level ?? st.level}</span></div>
      <Bar value={st.pending ? 1 : st.credits} max={st.pending ? 1 : st.z} label={`Credits toward your Level ${st.level} milestone`} />
      {st.pending ? (
        <p className="ok" role="status"><b>Milestone reached — waiting for {parentName}.</b> They'll review and approve it.</p>
      ) : (
        <p className="fine">{st.z - st.credits} more credits to Level {st.level}.</p>
      )}
      {fresh && !st.pending && (
        <p className="ok"><b>Level {last.level} approved!</b> {nextTopic || me.unlocked_level > 1 ? 'A new learning topic is open in Learn.' : ''}</p>
      )}
      <p className="fine">
        Your milestones: {[0, 1, 2].map((i) => st.next + i * st.z).join(', ')} credits and on.{' '}
        {nextTopic ? <>The next one unlocks a new learning topic: <b>{nextTopic.title}</b>.</> : 'Every learning topic is unlocked.'}
      </p>
      {(st.pending?.perk || st.perk) && (
        <p className="fine">{st.pending ? <><b>Perk unlocked: {st.pending.perk ?? st.perk}!</b> Enjoy it with {parentName}.</> : <>Family perk at this milestone: <b>{st.perk}</b></>}</p>
      )}
      <p className="fine">
        Credits are points, not money. Every {st.z} credits is a milestone: when {parentName} approves, {real ? `they invest ${whole(st.z)} for you` : 'it is invested for you'}.
      </p>
      {fresh && <Link className="btn sm" to="/teen/learn">Open Learn</Link>}
    </div>
  )
}

/** Holdings by ETF with units, value and change (parent Home; teen when real values are on). */
export function Portfolio({ teenId, name, compact, parts = ['value', 'holdings', 'orders'] }: {
  teenId: string; name: string; compact?: boolean; parts?: ('value' | 'holdings' | 'orders')[]
}) {
  const { holdings, etfs, cats, orders, wallets } = useInvest()
  const hs = holdings.filter((h) => h.teen_id === teenId && h.units > 0).sort((a, b) => b.value - a.value)
  const value = hs.reduce((a, h) => a + h.value, 0)
  const put = hs.reduce((a, h) => a + h.invested, 0)
  const g = value - put
  const byCode = Object.fromEntries(etfs.map((e) => [e.code, e]))
  const catTitle = Object.fromEntries(cats.map((c) => [c.code, c.title]))
  const mix: Record<string, number> = {}
  for (const h of hs) { const c = byCode[h.etf_code]?.category ?? ''; mix[c] = (mix[c] ?? 0) + h.value }
  const recent = orders.filter((o) => o.teen_id === teenId).slice(0, compact ? 3 : 5)
  const w = wallets[teenId]
  return (
    <>
      {parts.includes('value') && <div className="card">
        <div className="row"><div className="lbl">{name}'s practice value</div><Practice /></div>
        <div className="big">{money(value)}</div>
        <div className={`chg ${g >= 0 ? 'up' : 'down'}`}>{signed(g)} ({put ? `${g >= 0 ? '+' : '−'}${Math.abs((g / put) * 100).toFixed(1)}%` : '0.0%'}) on {money(put)} put in</div>
        {w && <p className="fine">Practice wallet: {money(w.free_cash)} free{w.steady_cash ? ` · ${money(w.steady_cash)} in the steady plan` : ''}.</p>}
      </div>}
      {parts.includes('holdings') && <div className="card">
        <div className="row"><b>Holdings</b><span className="lbl">{hs.length} ETF{hs.length === 1 ? '' : 's'}</span></div>
        <MixBar parts={Object.entries(mix).map(([cat, v]) => ({ cat, title: catTitle[cat] ?? cat, value: v }))} />
        {hs.length === 0 && <p className="fine">Nothing held yet.{compact ? '' : ' Go to Invest to start.'}</p>}
        {hs.map((h) => {
          const e = byCode[h.etf_code]
          const row = (
            <>
              <span><b><span className="swc" style={{ background: CAT_COLOUR[e?.category ?? ''] }} />{h.etf_code}</b><span className="lbl">{e?.short_name} · {units(h.units)} units</span></span>
              <span />
              <span className="px">{money(h.value)}<span className={`lbl ${h.value >= h.invested ? 'up' : 'down'}`} style={{ textAlign: 'right' }}>{signed(h.value - h.invested)} ({h.invested ? `${h.value >= h.invested ? '+' : '−'}${Math.abs(((h.value - h.invested) / h.invested) * 100).toFixed(1)}%` : '0.0%'})</span></span>
            </>
          )
          return compact
            ? <div className="etfrow" key={h.etf_code}>{row}</div>
            : <Link className="etfrow" key={h.etf_code} to={`/parent/invest/etf/${h.etf_code}`} aria-label={`${h.etf_code} ${e?.short_name}, ${units(h.units)} units, value ${money(h.value)}, change ${signed(h.value - h.invested)}`}>{row}</Link>
        })}
        <Disc />
      </div>}
      {parts.includes('orders') && recent.length > 0 && (
        <div className="card">
          <b>Recent orders</b>
          {recent.map((o: Order) => (
            <div className="act" key={o.id}>
              <div className="row al"><span>{orderTitle(o)}</span><b className="amt">{money(o.amount)}</b></div>
              <div className="lbl">{o.status === 'waiting' ? 'Waiting for the market' : o.status === 'cancelled' ? 'Cancelled' : 'Bought'}</div>
              {!compact && o.status === 'waiting' && <OrderSteps o={o} />}
            </div>
          ))}
          {!compact && <Link className="btn sm wide" to="/parent/invest" style={{ marginTop: 8 }}>Go to Invest</Link>}
        </div>
      )}
    </>
  )
}

/** Parent Home: the teen's milestone (v6 pHome milestone card). */
export function ParentMilestoneCard({ teenId, name }: { teenId: string; name: string }) {
  const { balances } = useFamily()
  const { plans, milestones } = useInvest()
  const plan = plans.find((p) => p.teen_id === teenId && p.kind === 'milestone')
  const st = milestoneState(balances[teenId] ?? 0, plan, milestones.filter((m) => m.teen_id === teenId))
  return (
    <div className="card">
      <div className="row"><b>{name}'s Level {st.pending?.level ?? st.level} milestone</b><span className="amt">{st.credits} of {st.z} credits</span></div>
      <Bar value={st.credits} max={st.z} label={`${name}'s credits toward the milestone`} />
      <p className="fine">When {name} reaches it, you approve {whole(st.z)} of practice money from the wallet into the milestone plan.</p>
      {st.perk && <p className="fine">Family perk at this milestone: <b>{st.perk}</b></p>}
      {st.pending && <Link className="btn pri wide" to="/parent/invest?way=mile">Milestone reached: invest {whole(st.pending.amount)}</Link>}
    </div>
  )
}
