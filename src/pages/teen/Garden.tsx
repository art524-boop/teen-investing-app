import { useMemo, useState } from 'react'
import { Link, useNavigate } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { TeenTabs } from '../../components/Tabs'
import { Avatar, Spinner } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { currentTopic, useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { milestoneState, money, progressText } from '../../lib/invest'
import { FLORA, WXN, growthSteps, type GardenState } from '../../lib/garden'
import { monthEnd, monthStart, useGarden } from '../../lib/gardenData'
import { GardenScene, WxIcon } from '../../components/GardenScene'
import { TeenMilestoneCard } from '../../components/MilestoneProgress'
import { Disc, Practice } from '../../components/invest'
import { WeeklyRecap } from '../../components/WeeklyRecap'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthLabel = (d: string) => `${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`
function monthsFrom(start: string, end: string) {
  const out: string[] = []
  let [y, m] = start.split('-').map(Number)
  const [ey, em] = end.split('-').map(Number)
  while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, '0')}-01`); m++; if (m > 12) { m = 1; y++ } }
  return out
}

// v6 weather card wording, without rain and without anything alarming.
const WX_CARD = {
  sun: 'Sunny skies: prices rose a little this month. Sunny spells come and go too.',
  part: 'Mostly sunny: prices barely moved this month.',
  cloud: 'Cloudy skies: markets move around — your plants keep growing with time. Clouds pass.',
}

/** v6 cmpText: then versus now. */
function compareText(then: GardenState, now: GardenState, label: string) {
  const dd = now.deposits - then.deposits
  const gs = growthSteps(now) - growthSteps(then)
  const nk = now.plants.length - then.plants.length
  return `${label} → now: ${dd} more deposit${dd === 1 ? '' : 's'}, ${gs} more growth step${gs === 1 ? '' : 's'}${nk > 0 ? `, ${nk} new kind${nk === 1 ? '' : 's'} of plant` : ''}. Your garden grows with deposits and time, whatever the weather was.`
}

/** Teen home: the garden (v6 tGarden). */
export default function Garden() {
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const fam = useFamily()
  const inv = useInvest()
  const me = fam.teens[0]
  const teenId = me?.id ?? ''
  const passedN = fam.progress.filter((p) => p.passed_at).length
  const approvedN = inv.milestones.filter((m) => m.approved_at).length
  const refreshKey = `${passedN}|${me?.unlocked_level}|${approvedN}`
  const now = useGarden(teenId, null, refreshKey)
  const today = now.snap?.state.at ?? new Date().toISOString().slice(0, 10)
  const months = useMemo(() => {
    const s = now.snap?.state
    const start = s?.first_fill ?? s?.started ?? today
    return monthsFrom(monthStart(start), monthStart(today))
  }, [now.snap, today])
  const [idx, setIdx] = useState<number | null>(null)
  const last = months.length - 1
  const i = idx == null ? last : Math.min(idx, last)
  const at = i < last ? monthEnd(months[i]) : null
  const then = useGarden(teenId, at, refreshKey)

  if (fam.loading || inv.loading || !now.snap) {
    return <Layout side="teen" title="Garden" tabs={<TeenTabs />}>{now.error ? <p className="err" role="alert">{now.error}</p> : <Spinner />}</Layout>
  }

  const N = now.snap.state
  const W = now.snap.weather
  const shown = at ? then.snap : now.snap
  const plan = inv.plans.find((p) => p.teen_id === teenId && p.kind === 'milestone')
  const st = milestoneState(fam.balances[teenId] ?? 0, plan, inv.milestones.filter((m) => m.teen_id === teenId))
  const due = fam.tasks.filter((t) => t.status === 'open').length
  const cur = me ? currentTopic(me, fam.topics, fam.modules, fam.progress) : undefined
  const nextMod = fam.modules.find((m) => cur && m.topic_id === cur.id && !fam.progress.some((p) => p.module_id === m.id && p.passed_at))
  const hs = inv.holdings.filter((h) => h.teen_id === teenId)
  const value = hs.reduce((a, h) => a + h.value, 0), put = hs.reduce((a, h) => a + h.invested, 0)
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  // The plant's fund card: the biggest holding of that kind.
  const fundFor = (cat: string) => hs.filter((h) => byCode[h.etf_code]?.category === cat).sort((a, b) => b.value - a.value)[0]?.etf_code

  return (
    <Layout side="teen" title="Garden" tabs={<TeenTabs />}>
      <div className="topbar">
        <span className="lbl">{fam.familyName}</span>
        {me && <Avatar avatar={me.avatar} size={40} />}
      </div>
      <h1>Hi {me?.nickname}</h1>
      {(fam.error || inv.error) && <p className="err" role="alert">{fam.error || inv.error}</p>}
      <div className="today" aria-label="Today">
        <Link to="/teen/tasks">{due} task{due === 1 ? '' : 's'} ready to do</Link>
        <Link to="/teen/learn">{nextMod ? `Next module: ${nextMod.title}` : 'Modules: all caught up'}</Link>
        <Link to="/teen/journey">{progressText(st)}</Link>
      </div>

      {at && (
        <div className="row" style={{ marginBottom: 6 }}>
          <span className="chip wait">Looking back: {monthLabel(months[i])}</span>
          <button type="button" className="btn sm" onClick={() => setIdx(null)}>Back to now</button>
        </div>
      )}
      {shown ? (
        <GardenScene state={shown.state} weather={shown.weather.weather} progress={at ? null : Math.min(1, st.credits / st.z)}
          who={`${me?.nickname}'s`} when={at ? `in ${monthLabel(months[i])}` : 'now'} teenId={teenId} now={!at}
          live={!at} onPlant={(cat) => { const code = fundFor(cat); if (code) navigate(`/teen/investments/${code}`) }} />
      ) : <div className="garden" aria-busy="true" />}

      {me && <WeeklyRecap teenId={me.id} name={me.nickname} teen />}

      {N.plants.length === 0 && (
        <div className="card">
          <b>Your first plant arrives with your first milestone</b>
          <p className="fine">Earn {st.z} credits from tasks, shout-outs and learning modules. When {fam.parentName} approves your milestone, it's invested for you and your first plant appears here.</p>
        </div>
      )}

      {months.length > 1 && (
        <div className="card">
          <label className="lbl" htmlFor="gAt" style={{ display: 'block' }}>Garden over time: <b>{at ? monthLabel(months[i]) : `Now (${monthLabel(months[last])})`}</b></label>
          <input id="gAt" type="range" min={0} max={last} step={1} value={i} aria-valuetext={at ? monthLabel(months[i]) : 'Now'}
            onChange={(e) => setIdx(Number(e.target.value) === last ? null : Number(e.target.value))} />
          <p className="fine" aria-live="polite">
            {at ? (then.snap ? compareText(then.snap.state, N, monthLabel(months[i])) : 'Loading…') : 'Drag the slider back to see how your garden looked in an earlier month.'}
          </p>
        </div>
      )}

      <div className={`card ${W.weather === 'cloud' ? 'calm' : ''}`}>
        <div className="row al"><b>This month's garden weather</b><span className="wxi"><WxIcon w={W.weather} /></span></div>
        <p className="fine" style={{ marginTop: 2 }}>
          {WX_CARD[W.weather]} The weather changes; your plants don't shrink. The garden counts deposits and time, not daily prices.
          {W.pct != null ? ` About ${W.pct >= 0 ? '+' : '−'}${Math.abs(W.pct).toFixed(1)}% this month.` : ''}
        </p>
        {W.categories.length ? W.categories.map((c) => (
          <div className="wx" key={c.category}>
            <WxIcon w={c.weather} />
            <div><b>{c.title}: {WXN[c.weather]}</b>
              <p className="fine" style={{ margin: '2px 0 0' }}>{c.note}{c.pct != null ? ` About ${c.pct >= 0 ? '+' : '−'}${Math.abs(c.pct).toFixed(1)}% this month.` : ''}</p></div>
          </div>
        )) : <p className="fine">Once something is planted, you will see the weather for each kind of ETF here.</p>}
        {W.categories.length > 0 && <p className="fine">Example market notes, made up for this practice app.</p>}
        <Disc />
      </div>

      <TeenMilestoneCard />

      <div className="card">
        <b>What's growing</b>
        {N.plants.length > 0 && <p className="fine" style={{ marginTop: 2 }}>Tap a plant in the garden, or a name here, to see its fund.</p>}
        {N.plants.map((p) => (
          <div className="leg" key={p.category}>
            <div className="row al">
              <span><span className="swc" style={{ background: FLORA[p.category].col }} aria-hidden="true" />
                {fundFor(p.category) ? <Link to={`/teen/investments/${fundFor(p.category)}`}>{FLORA[p.category].plant}</Link> : FLORA[p.category].plant}, growth step {p.stage + 1}</span>
              <span className="lbl">{p.title}</span>
            </div>
            <div className="lbl" style={{ paddingLeft: 20 }}>{p.etfs.map((c) => byCode[c]?.short_name ?? c).join(', ')}</div>
          </div>
        ))}
        {N.plants.length === 0 && <p className="fine">Nothing planted yet.</p>}
        <p className="fine">One plant for each kind of ETF your family holds. Each grows a step with every deposit and every two months it stays planted. Finished learning topics add things to the garden.</p>
        <Disc />
      </div>

      <div className="card" id="garden-value">
        <div className="row al"><div className="lbl">What's in your garden is worth</div><Practice /></div>
        <div className="big">{money(value)}</div>
        <div className="calm-chg">{value >= put ? '+' : '−'}{money(Math.abs(value - put))} on {money(put)} put in</div>
        <p className="fine">Values go up and down. The garden only counts what's planted and how long it's held, so it never shrinks.</p>
        <Link className="btn pri wide" to="/teen/investments">See what's in your garden</Link>
      </div>
      <button type="button" className="btn wide" onClick={() => signOut('/teen/login')}>Log out</button>
    </Layout>
  )
}
