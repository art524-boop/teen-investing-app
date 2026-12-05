import { useEffect, useState } from 'react'
import { Layout } from '../../components/Layout'
import { TeenTabs } from '../../components/Tabs'
import { Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { fmtDay, useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { whole } from '../../lib/invest'
import { Chart } from '../../components/Chart'
import { Portfolio, TeenMilestoneCard } from '../../components/MilestoneProgress'

interface JourneyData {
  credits: { date: string; added: number; balance: number }[]
  milestones: { level: number; credits_total: number; perk: string | null; reached_at: string; approved_at: string | null; invested_at: string | null; amount?: number }[]
  topics: { id: number; title: string; sort_order: number; passed: number; total: number; done_at: string | null }[]
  badges: Partial<Record<string, string>>
}

// v6 tJourney badges (name, colour). "Held through a dip": held on through a cloudy month.
export const BADGES: [string, string, string][] = [
  ['task', 'First task', '#3fae5a'], ['mod', 'First module passed', '#6c9bb8'], ['mile', 'First milestone', '#ffc83d'],
  ['dip', 'Held through a dip', '#4aa3d8'], ['six', 'Six months planted', '#2f8f5b'], ['cert', 'First topic certificate', '#e46a4f'],
]
const STAR = Array.from({ length: 10 }, (_, i) => { const a = (Math.PI / 5) * i - Math.PI / 2, r = i % 2 ? 7 : 15; return `${(26 + r * Math.cos(a)).toFixed(1)},${(26 + r * Math.sin(a)).toFixed(1)}` }).join(' ')

export function Badge({ on, name, colour, when }: { on: boolean; name: string; colour: string; when?: string }) {
  return (
    <div className={`bdg ${on ? '' : 'off'}`}>
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r="24" fill={on ? colour : '#e6ebe8'} />
        <circle cx="26" cy="26" r="18" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2" />
        <polygon points={STAR} fill={on ? '#fff' : '#c9d2cd'} />
      </svg>
      {name}{on ? (when ? <><br /><span className="lbl">{fmtDay(when)}</span></> : null) : <><br />not yet</>}
    </div>
  )
}

/** Teen → Journey (v6 tJourney): credits over time, milestones, topics, badges, recent credit changes. */
export default function Journey() {
  const fam = useFamily()
  const { milestones } = useInvest()
  const me = fam.teens[0]
  const [data, setData] = useState<JourneyData | null>(null)
  const [error, setError] = useState('')
  const key = `${fam.ledger.length}|${fam.ledger[0]?.id}|${fam.progress.filter((p) => p.passed_at).length}|${milestones.map((m) => `${m.level}${m.approved_at ? 'a' : ''}${m.order_id ?? ''}`).join(',')}`
  useEffect(() => {
    if (!me) return
    let live = true
    supabase.rpc('journey', { p_teen: me.id }).then(({ data: d, error: e }) => {
      if (!live) return
      if (e) setError(errorText(e)); else { setError(''); setData(d as JourneyData) }
    })
    return () => { live = false }
  }, [me, key])

  const balance = me ? fam.balances[me.id] ?? 0 : 0
  const real = !!me?.show_real_values
  const lifetime = data?.credits.length ? data.credits[data.credits.length - 1].added : 0

  return (
    <Layout side="teen" title="Journey" tabs={<TeenTabs />}>
      <h1>My journey</h1>
      {error && <p className="err" role="alert">{error}</p>}
      {(!data || fam.loading) && !error ? <Spinner /> : data && (
        <>
          <div className="card">
            <div className="lbl">Credits added over time</div>
            <div className="big">{lifetime} credits</div>
            <p className="fine" style={{ margin: 0 }}>Your credits now: <b>{balance}</b>. Milestones use credits; what you've earned stays on this chart.</p>
            {data.credits.length > 0 ? (
              <>
                <Chart data={data.credits} series={[{ key: 'added', colour: '#2f9a4f', fill: '#ffc83d55', step: true }]}
                  summary={`Credits added over time: ${lifetime} in total since ${fmtDay(data.credits[0].date)}.`} />
                <div className="legend"><span><span className="k" style={{ ['--c' as string]: '#2f9a4f' }} />Credits added</span></div>
              </>
            ) : <p className="fine">Finish a task to earn your first credits.</p>}
          </div>

          <TeenMilestoneCard />

          <div className="card">
            <b>Milestones reached</b>
            {data.milestones.length === 0 && <p className="fine">None yet.</p>}
            {data.milestones.map((m) => (
              <div className="act" key={m.level}>
                <div className="row al">
                  <span>Level {m.level}{m.perk ? ` · perk: ${m.perk}` : ''}</span>
                  <b>{real && m.amount != null ? whole(m.amount) : `${m.credits_total} credits`}</b>
                </div>
                <ol className="steps" aria-label={`Level ${m.level} steps`}>
                  <li className="on"><span>Reached</span><span>{fmtDay(m.reached_at)}</span></li>
                  <li className={m.approved_at ? 'on' : ''}><span>{m.approved_at ? 'Approved' : `Waiting for ${fam.parentName}`}</span><span>{m.approved_at ? fmtDay(m.approved_at) : ''}</span></li>
                  {m.approved_at && <li className={m.invested_at ? 'on' : ''}><span>{m.invested_at ? 'Invested' : 'Invested when the market opens'}</span><span>{m.invested_at ? fmtDay(m.invested_at) : ''}</span></li>}
                </ol>
              </div>
            ))}
          </div>

          <div className="card">
            <b>Learning topics</b>
            {data.topics.map((t) => (
              <div className="act row" key={t.id}>
                <span>{t.title}<br /><span className="lbl">{t.passed} of {t.total} modules passed</span></span>
                {t.done_at ? <span className="chip ok">✓ Done {fmtDay(t.done_at)}</span> : <span className="lbl">{t.sort_order - 1 <= (me?.unlocked_level ?? 0) ? 'Open' : 'Locked'}</span>}
              </div>
            ))}
          </div>

          <div className="card">
            <b>Badges</b>
            <div className="badges" style={{ marginTop: 10 }}>
              {BADGES.map(([k, n, c]) => <Badge key={k} on={!!data.badges[k]} name={n} colour={c} when={data.badges[k]} />)}
            </div>
          </div>

          {real && me ? <Portfolio teenId={me.id} name={me.nickname} compact /> : <p className="fine">{fam.parentName} can choose to show real dollar values here.</p>}

          <span className="sec">Recent changes</span>
          {fam.ledger.length === 0 ? (
            <div className="card lock"><p className="fine" style={{ margin: 0 }}>Nothing yet. Finish a task to earn your first credits.</p></div>
          ) : (
            <div className="card">
              {fam.ledger.slice(0, 30).map((l, i) => (
                <div className={i ? 'act row' : 'row'} key={l.id} style={i ? undefined : { padding: '8px 0' }}>
                  <span>{l.reason}<br /><span className="lbl">{fmtDay(l.created_at)}</span></span>
                  <span className={`amt ${l.change > 0 ? 'up' : ''}`}>{l.change > 0 ? '+' : ''}{l.change}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Layout>
  )
}
