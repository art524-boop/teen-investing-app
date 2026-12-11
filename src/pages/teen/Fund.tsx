import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Layout } from '../../components/Layout'
import { ParentTabs, TeenTabs } from '../../components/Tabs'
import { Spinner } from '../../components/ui'
import { Chart } from '../../components/Chart'
import { Disc, Meter, OrderSteps, Practice } from '../../components/invest'
import { Back } from '../Privacy'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { fmtDay, useFamily } from '../../lib/familyData'

const fmtDate = (iso: string) =>
  new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric' })
import { useInvest } from '../../lib/investData'
import { KIND, money, units as fmtUnits } from '../../lib/invest'
import { calmChange, feeWords, monthsSince, RISK_WORDS, sourceText, useTeenInvestments, type Fund } from '../../lib/teenInvest'
import { PlantIcon } from './MyInvestments'

/** This fund's value since you first bought it: units held each day × that day's price. */
function SinceBoughtChart({ teenId, f }: { teenId: string; f: Fund }) {
  const { orders } = useInvest()
  const [prices, setPrices] = useState<{ date: string; price: number }[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    supabase.from('prices').select('date, price').eq('etf_code', f.code).gte('date', f.first_bought).order('date').limit(2000)
      .then(({ data, error: e }) => {
        if (!live) return
        if (e) return setError(errorText(e))
        setPrices((data ?? []).map((p) => ({ date: p.date, price: Number(p.price) })))
      })
    return () => { live = false }
  }, [f.code, f.first_bought, f.value])
  const pts = useMemo(() => {
    if (!prices) return null
    const fills = orders.filter((o) => o.teen_id === teenId && o.status === 'filled' && o.filled_at)
      .flatMap((o) => o.lines.filter((l) => l.etf_code === f.code).map((l) => ({
        d: new Date(o.filled_at!).toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' }), u: l.units ?? 0, a: l.amount,
      })))
    return prices.map((p) => {
      const held = fills.filter((x) => x.d <= p.date)
      const u = held.reduce((s, x) => s + x.u, 0)
      return { date: p.date, value: Math.round(u * p.price * 100) / 100, put_in: held.reduce((s, x) => s + x.a, 0) }
    })
  }, [prices, orders, teenId, f.code])
  return (
    <div className="card">
      <b>Since you first bought it</b>
      {error && <p className="err" role="alert">{error}</p>}
      {!pts ? <Spinner /> : pts.length > 0 ? (
        <>
          <Chart data={pts} unit="$" series={[{ key: 'value', colour: '#237a3c', fill: '#3fae5a26' }, { key: 'put_in', colour: '#8a9a93', step: true, dash: true, width: 2 }]}
            summary={`${f.short_name} value from ${fmtDate(pts[0].date)} (${money(pts[0].value)}) to ${fmtDate(pts[pts.length - 1].date)} (${money(pts[pts.length - 1].value)}).`} />
          <div className="legend"><span><span className="k" style={{ ['--c' as string]: '#237a3c' }} />Value</span><span><span className="k dash" />Money put in</span></div>
        </>
      ) : <p className="fine">The chart starts after the first trading day.</p>}
    </div>
  )
}

export function FundView({ teenId, code, backTo, preview }: { teenId: string; code: string; backTo: string; preview?: boolean }) {
  const fam = useFamily()
  const { orders } = useInvest()
  const { data, error } = useTeenInvestments(teenId)
  const teen = fam.teens.find((t) => t.id === teenId)
  if (!data && !error) return <Spinner />
  const f = data?.funds.find((x) => x.code === code)
  if (!f) return <>{error && <p className="err" role="alert">{error}</p>}<p className="fine">Not in your investments yet.</p><Link className="btn wide" to={backTo}>Back to My investments</Link></>
  const mine = orders.filter((o) => o.teen_id === teenId && o.lines.some((l) => l.etf_code === code))
  const mod = fam.modules.find((m) => m.id === f.learn_module)
  const topic = fam.topics.find((t) => t.id === mod?.topic_id)
  const locked = !!(topic && teen && topic.unlock_level > teen.unlocked_level)
  return (
    <>
      <div className="fund-head">
        <PlantIcon category={f.category} size={44} />
        <div><h1>{f.short_name}</h1><div className="lbl">{f.code} · {f.name} · your {f.plant.toLowerCase()}</div></div>
      </div>
      <div className="card">
        <div className="row al"><div className="lbl">Value</div><Practice /></div>
        <div className="big">{money(f.value)}</div>
        <div className="two-num">
          <div><div className="lbl">Money put in</div><div className="mid">{money(f.put_in)}</div></div>
          <div><div className="lbl">Share of your investments</div><div className="mid">{f.share_pct.toFixed(1)}%</div></div>
        </div>
        <p className="calmline">{calmChange(f.growth, f.put_in, `since you first bought it on ${fmtDate(f.first_bought)}`, monthsSince(f.first_bought))}</p>
        <p className="fine">{fmtUnits(f.units)} units at {money(f.price)} (price on {fmtDay(f.price_date)}). {sourceText(f.sources)}.</p>
      </div>

      <SinceBoughtChart teenId={teenId} f={f} />

      <div className="card">
        <b>What this is</b>
        <p style={{ margin: '4px 0' }}>{f.description}</p>
        <p className="fine"><b>{f.category_title}:</b> {f.what} {f.moves}</p>
        <b>Fee and risk, in plain words</b>
        <p className="fine" style={{ marginTop: 2 }}>Fee: {feeWords(f.fee)}</p>
        <p className="fine"><Meter risk={f.risk} /><br />{RISK_WORDS[f.risk]}</p>
        <Disc />
      </div>

      <div className="card">
        <b>Your orders in this fund</b>
        {mine.length === 0 && <p className="fine">None yet.</p>}
        {mine.map((o) => {
          const l = o.lines.find((x) => x.etf_code === code)!
          return (
            <div className="act" key={o.id}>
              <div className="row al"><span>{KIND[o.kind]}{o.milestone_level ? ` · Level ${o.milestone_level}` : ''}</span><b className="amt">{money(l.amount)}</b></div>
              <OrderSteps o={o} />
            </div>
          )
        })}
      </div>

      {mod && (
        <div className="card">
          <b>Learn more</b>
          <p className="fine" style={{ marginTop: 2 }}>The module <b>{mod.title}</b> explains funds like this one.{locked ? ` It opens with your Level ${topic!.unlock_level} milestone; you can peek at what it covers now.` : ''}</p>
          {preview ? <p className="fine">The "Learn more" button opens this module on {teen?.nickname ?? 'your teen'}'s phone.</p>
            : <Link className="btn wide" to={`/teen/learn/${mod.id}`}>Learn more: {mod.title}</Link>}
        </div>
      )}
    </>
  )
}

/** Teen → My investments → one fund. */
export default function FundPage() {
  const { code = '' } = useParams()
  const fam = useFamily()
  const me = fam.teens[0]
  return (
    <Layout side="teen" title="Fund" tabs={<TeenTabs />}>
      <Back />
      {fam.loading || !me ? <Spinner /> : <FundView teenId={me.id} code={code} backTo="/teen/investments" />}
    </Layout>
  )
}

/** Parent preview of a fund screen ("What Mia sees"). */
export function ParentTeenFund() {
  const { teenId = '', code = '' } = useParams()
  const fam = useFamily()
  return (
    <Layout side="parent" title="Teen view · fund" tabs={<ParentTabs />}>
      <Back />
      {fam.loading ? <Spinner /> : <FundView teenId={teenId} code={code} backTo={`/parent/teen-view/${teenId}`} preview />}
    </Layout>
  )
}
