import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { errorText } from '../lib/api'
import { currentTopic, fmtDay, useFamily } from '../lib/familyData'
import { useInvest } from '../lib/investData'
import { KIND, milestoneState, money, progressText, signed, whole } from '../lib/invest'
import { useGarden } from '../lib/gardenData'
import { Chart } from './Chart'
import { Practice } from './invest'
import { GardenScene } from './GardenScene'
import { Bar } from '../pages/teen/Learn'

type Range = '1M' | '6M' | '1Y' | 'All'
const FROM: Record<Range, number | null> = { '1M': 1, '6M': 6, '1Y': 12, All: null }
const LABEL: Record<Range, string> = { '1M': '1 month', '6M': '6 months', '1Y': '1 year', All: 'All' }
function monthsAgo(n: number) {
  const d = new Date()
  d.setMonth(d.getMonth() - n)
  return d.toISOString().slice(0, 10)
}

/** Practice value with a chart (1 month, 6 months, 1 year, All) from portfolio_history, total put in and change. */
export function ValueCard({ teenId, name }: { teenId: string; name: string }) {
  const { orders, holdings } = useInvest()
  const [range, setRange] = useState<Range>('All')
  const [pts, setPts] = useState<{ date: string; value: number; put_in: number }[] | null>(null)
  const [error, setError] = useState('')
  const filledKey = orders.filter((o) => o.teen_id === teenId && o.status === 'filled').length
  useEffect(() => {
    let live = true
    const n = FROM[range]
    supabase.rpc('portfolio_history', { p_teen: teenId, p_from: n ? monthsAgo(n) : null }).then(({ data, error: e }) => {
      if (!live) return
      if (e) return setError(errorText(e))
      setError('')
      setPts(((data ?? []) as { date: string; value: number; put_in: number }[]).map((p) => ({ date: p.date, value: Number(p.value), put_in: Number(p.put_in) })))
    })
    return () => { live = false }
  }, [teenId, range, filledKey])

  const hs = holdings.filter((h) => h.teen_id === teenId)
  const value = hs.reduce((a, h) => a + h.value, 0)
  const put = hs.reduce((a, h) => a + h.invested, 0)
  const g = value - put
  return (
    <div className="card" id="value">
      <div className="row"><div className="lbl">{name}'s total value</div><Practice /></div>
      <div className="big">{money(value)}</div>
      <div className={`chg ${g >= 0 ? 'up' : 'down'}`}>{signed(g)} ({put ? `${g >= 0 ? '+' : '−'}${Math.abs((g / put) * 100).toFixed(1)}%` : '0.0%'}) on {money(put)} put in</div>
      <div className="seg four-up" role="group" aria-label="Chart range" style={{ marginTop: 10 }}>
        {(['1M', '6M', '1Y', 'All'] as Range[]).map((r) => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>{LABEL[r]}</button>)}
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      {pts && pts.length > 0 ? (
        <>
          <Chart data={pts} unit="$" series={[{ key: 'value', colour: '#1f6b4f', fill: '#1f6b4f1f' }, { key: 'put_in', colour: '#8a9a93', step: true, dash: true, width: 2 }]}
            summary={`Practice value from ${fmtDay(pts[0].date)} (${money(pts[0].value)}) to ${fmtDay(pts[pts.length - 1].date)} (${money(pts[pts.length - 1].value)}), with ${money(pts[pts.length - 1].put_in)} put in.`} />
          <div className="legend"><span><span className="k" style={{ ['--c' as string]: '#1f6b4f' }} />Value</span><span><span className="k dash" />Money put in</span></div>
        </>
      ) : pts && <p className="fine">The chart starts with the first investment.</p>}
      <p className="fine">Practice money. Made-up prices, one per trading day. Past performance is not a reliable indicator of future performance.</p>
    </div>
  )
}

/** The teen at a glance: next milestone, learning, and a small garden. */
export function SnapshotCard({ teenId }: { teenId: string }) {
  const fam = useFamily()
  const inv = useInvest()
  const t = fam.teens.find((x) => x.id === teenId)
  const plan = inv.plans.find((p) => p.teen_id === teenId && p.kind === 'milestone')
  const st = milestoneState(fam.balances[teenId] ?? 0, plan, inv.milestones.filter((m) => m.teen_id === teenId))
  const passed = fam.progress.filter((p) => p.teen_id === teenId && p.passed_at).length
  const cur = t ? currentTopic(t, fam.topics, fam.modules, fam.progress.filter((p) => p.teen_id === teenId)) : undefined
  const refreshKey = `${passed}|${t?.unlocked_level}|${st.done.length}`
  const garden = useGarden(teenId, null, refreshKey)
  if (!t) return null
  return (
    <div className="card">
      <b>{t.nickname}'s next milestone</b>
      <div className="amt progress-line">{progressText(st)}</div>
      <Bar value={st.credits} max={st.z} label={`${t.nickname}'s credits toward the milestone`} />
      {st.pending && <Link className="btn pri wide" to="/parent/invest?way=mile" style={{ marginTop: 8 }}>Milestone reached: invest {whole(st.pending.amount)}</Link>}
      <div className="row" style={{ marginTop: 12 }}><b>{t.nickname}'s learning</b><span className="amt">{passed} of {fam.modules.length} modules</span></div>
      <Bar value={passed} max={fam.modules.length || 12} label="Modules passed" />
      <p className="fine" style={{ marginTop: 4 }}>{cur ? `Current topic: ${cur.title}` : 'All topics finished.'}</p>
      <Link className="btn wide" to={`/parent/teen-view/${t.id}`} style={{ marginTop: 8 }}>What {t.nickname} sees</Link>
      {garden.snap && (
        <>
          <GardenScene state={garden.snap.state} weather={garden.snap.weather.weather} progress={Math.min(1, st.credits / st.z)}
            who={`${t.nickname}'s`} when="now" teenId={`p-${teenId}`} now={false} small />
          <p className="fine" style={{ marginTop: 0 }}>
            {garden.snap.state.plants.length ? `${garden.snap.state.plants.length} plant${garden.snap.state.plants.length === 1 ? '' : 's'} growing` : 'Nothing planted yet'} · {garden.snap.weather.line.replace(/your plants/g, `${t.nickname}'s plants`)}
          </p>
        </>
      )}
    </div>
  )
}

interface Act { at: string; text: string; amount?: string }

/** Orders, approvals, milestones and module passes, newest first. */
export function ActivityCard({ teenId }: { teenId: string }) {
  const fam = useFamily()
  const inv = useInvest()
  const items = useMemo(() => {
    const a: Act[] = []
    const name = fam.teens.find((t) => t.id === teenId)?.nickname ?? 'Your teen'
    const task = (id: string) => fam.tasks.find((t) => t.id === id)?.title ?? 'a task'
    const mod = (id: string) => fam.modules.find((m) => m.id === id)?.title ?? id
    for (const o of inv.orders.filter((x) => x.teen_id === teenId)) {
      const what = `${KIND[o.kind]}${o.milestone_level ? ` · Level ${o.milestone_level}` : ''} · ${o.lines.map((l) => l.etf_code).join(', ')}`
      if (o.status === 'filled' && o.filled_at) a.push({ at: o.filled_at, text: `Bought: ${what}`, amount: money(o.amount) })
      else if (o.status === 'cancelled' && o.cancelled_at) a.push({ at: o.cancelled_at, text: `Cancelled: ${what}`, amount: money(o.amount) })
      else a.push({ at: o.placed_at, text: `Waiting for the market: ${what}`, amount: money(o.amount) })
    }
    for (const s of fam.submissions.filter((x) => x.teen_id === teenId && x.decided_at)) {
      a.push({ at: s.decided_at!, text: s.decision === 'approved' ? `Approved: ${task(s.task_id)}` : `Not yet: ${task(s.task_id)}`, amount: s.decision === 'approved' ? `+${s.credits_given ?? 0} credits` : undefined })
    }
    for (const s of fam.shoutouts.filter((x) => x.teen_id === teenId && x.decided_at)) {
      a.push({ at: s.decided_at!, text: `Shout-out: “${s.text}”`, amount: s.credits_given ? `+${s.credits_given} credits` : undefined })
    }
    for (const i of fam.ideas.filter((x) => x.teen_id === teenId && x.decided_at)) {
      a.push({ at: i.decided_at!, text: i.status === 'approved' ? `Task idea accepted: ${i.final_title ?? i.title}` : `Task idea: ${i.title} (not this time)` })
    }
    for (const p of fam.progress.filter((x) => x.teen_id === teenId && x.passed_at)) {
      a.push({ at: p.passed_at!, text: `${name} passed ${mod(p.module_id)} (${p.best_score}/10)` })
    }
    for (const m of inv.milestones.filter((x) => x.teen_id === teenId)) {
      a.push({ at: m.reached_at, text: `Level ${m.level} milestone reached` })
      if (m.approved_at) a.push({ at: m.approved_at, text: `Level ${m.level} milestone approved`, amount: money(m.amount) })
    }
    return a.sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, 10)
  }, [fam, inv.orders, inv.milestones, teenId])
  return (
    <div className="card">
      <b>Recent activity</b>
      {items.length === 0 && <p className="fine">Nothing yet.</p>}
      {items.map((it, i) => (
        <div className="act row" key={i}>
          <span>{it.text}<br /><span className="lbl">{fmtDay(it.at)}</span></span>
          {it.amount && <b className="amt">{it.amount}</b>}
        </div>
      ))}
    </div>
  )
}
