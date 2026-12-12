// Stage 10 teen Garden tab: the full-width garden, three tiles, the weather pill, every waiting
// order, the weekly recap and the money tip. The parent's "What Jamie sees" shows the same body read-only.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from '../../lib/router'
import { currentTopic, useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { money, countdown, sydDayTime } from '../../lib/invest'
import { describeGarden, growthSteps, sydneyEvening, WXN, wxIconSVG, type GardenState, type Weather } from '../../lib/garden'
import { monthEnd, monthStart, useGarden } from '../../lib/gardenData'
import { MONTHS, levelParts, nextModule, plural, weekStats, weekTip } from '../../lib/stats'
import { useMarketNow } from '../../components/invest'
import { Coin, Disclaimer, Flow, GardenPic, Icon, Ring, Sheet, useBack } from '../../components/rd'
import { TShell, cap, useLevel, useMe } from './common'

export default function Garden() {
  const me = useMe()
  return <TShell title={`Hi ${me?.nickname ?? ''}`}>{me && <GardenBody teen={me} />}</TShell>
}

/** Parent → "What Jamie sees": the teen's Garden tab, read-only. */
export function WhatTeenSees() {
  const { teenId = '' } = useParams()
  const fam = useFamily()
  const back = useBack('/parent')
  const teen = fam.teens.find((t) => t.id === teenId)
  return (
    <Flow side="parent" title={`What ${teen?.nickname ?? 'your teen'} sees`} onBack={back}>
      <p className="hint" style={{ marginTop: 0 }}>Read-only: this is {teen?.nickname ?? 'your teen'}'s Garden tab right now.</p>
      {teen && <GardenBody teen={teen} readOnly />}
    </Flow>
  )
}

const WX_WORDS: Record<Weather, string> = {
  sun: 'Prices rose a little so far this month. Sunny spells come and go.',
  part: 'Prices barely moved so far this month.',
  cloud: 'Markets moved around so far this month. Clouds pass, and your plants keep growing.',
}
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monthName = (d: string) => MONTHS[Number(d.slice(5, 7)) - 1]
const monthLabel = (d: string) => `${MON3[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`
function monthsFrom(start: string, end: string) {
  const out: string[] = []
  let [y, m] = start.split('-').map(Number)
  const [ey, em] = end.split('-').map(Number)
  while (y < ey || (y === ey && m <= em)) { out.push(`${y}-${String(m).padStart(2, '0')}-01`); m++; if (m > 12) { m = 1; y++ } }
  return out
}
const pctText = (p: number) => `${p >= 0 ? '+' : '−'}${Math.abs(p).toFixed(1)}%`

export function GardenBody({ teen, readOnly }: { teen: TeenLite; readOnly?: boolean }) {
  const fam = useFamily()
  const inv = useInvest()
  const g = useGarden(teen.id, null)
  const st = useLevel(teen.id)
  const [wx, setWx] = useState(false)
  const [past, setPast] = useState(false)
  // Day or evening sky by Sydney time (checked again every 10 minutes).
  const [evening, setEvening] = useState(() => sydneyEvening())
  useEffect(() => { const t = window.setInterval(() => setEvening(sydneyEvening()), 600_000); return () => clearInterval(t) }, [])
  const { untilOpen, nextOpen, open } = useMarketNow()
  const [l1, l2] = levelParts(st)
  const ready = fam.tasks.filter((t) => t.teen_id === teen.id && t.status === 'open').length
  const next = nextModule(teen, fam.topics, fam.modules, fam.progress)
  const waiting = inv.orders.filter((o) => o.teen_id === teen.id && o.status === 'waiting')
  const waitSum = waiting.reduce((a, o) => a + Number(o.amount), 0)
  const byCode = Object.fromEntries(inv.etfs.map((e) => [e.code, e]))
  const wk = weekStats(teen.id, { ledger: fam.ledger, submissions: fam.submissions, orders: inv.orders, progress: fam.progress })
  const topic = currentTopic(teen, fam.topics, fam.modules, fam.progress)
  const tip = weekTip(topic?.id)
  const tipMod = fam.modules.find((m) => m.id === tip.module)
  const tipOpen = !!tipMod && (fam.topics.find((t) => t.id === tipMod.topic_id)?.unlock_level ?? 99) <= teen.unlocked_level
  const progress = st.pending ? 1 : Math.min(1, st.credits / st.z)

  // Tiles are links for the teen; plain boxes in the parent's read-only view.
  // The tile's own words are its name (no aria-label, so what is heard matches what is seen).
  const tile = (to: string, body: ReactNode) => readOnly
    ? <div className="tile">{body}</div>
    : <Link className="tile" to={to}>{body}</Link>

  const W = g.snap?.weather
  const S = g.snap?.state
  const month = W ? monthName(W.month ?? S?.at ?? '') : ''
  return (
    <>
      <div className="garden-wrap">
        {S && W ? <GardenPic g={S} weather={W.weather} progress={progress} evening={evening} label={`${describeGarden(S, W.weather, `${teen.nickname}'s`, 'now')}${evening ? ' Evening sky.' : ''}`} />
          : <div className="garden" style={{ aspectRatio: '400 / 260', background: '#e2f5fb' }} aria-busy="true" />}
        {W && (
          <button type="button" className="wxpill" id="weather-pill" onClick={() => setWx(true)} aria-haspopup="dialog">
            <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<svg width="22" height="22" viewBox="0 0 32 32">${wxIconSVG(W.weather)}</svg>` }} />
            {cap(WXN[W.weather])} so far in {month}
          </button>
        )}
      </div>
      {g.error && <p className="err" role="alert">{g.error}</p>}

      <div className="tiles">
        {tile('/teen/me', <>
          <Ring value={Math.min(st.credits, st.z)} max={st.z} size={54} stroke={6}><Icon n="star" size={20} /></Ring>
          <span><b>{l1}</b><span className="muted">{l2}</span></span>
        </>)}
        {tile('/teen/tasks', <>
          <span className="tile-ic"><Icon n="tasks" size={24} /></span>
          <span><b>Tasks</b><span className="muted">{ready} ready</span></span>
        </>)}
        {tile(next ? `/teen/learn/m/${next.id}` : '/teen/learn', <>
          <span className="tile-ic"><Icon n="learn" size={24} /></span>
          <span><b>Next lesson</b><span className="muted clamp2">{next?.title ?? 'All caught up'}</span></span>
        </>)}
      </div>

      {waiting.length > 0 && (() => {
        const head = waiting.length === 1
          ? `${money(waitSum)} ${byCode[waiting[0].lines?.[0]?.etf_code ?? '']?.short_name ?? ''} on its way`.replace('  ', ' ')
          : `${plural(waiting.length, 'order')} on their way · ${money(waitSum)}`
        const sub = open ? 'Buying now: the market is open' : `Arrives ${sydDayTime(nextOpen)} · in ${countdown(untilOpen)}`
        const body = <><span className="seedico" aria-hidden="true">🌱</span><span className="grow"><b>{head}</b><span className="muted one">{sub}</span></span></>
        return readOnly ? <div className="waitbanner" id="waiting-banner">{body}</div> : <Link className="waitbanner" id="waiting-banner" to="/teen/money">{body}</Link>
      })()}

      <section className="card recap" aria-labelledby="recap-h" id="your-week">
        <div className="row"><h2 id="recap-h" className="h3">Your week</h2><span className="muted small">{wk.label}</span></div>
        <ul className="recap-list">
          {wk.credits > 0 && <li><Coin n={wk.credits} /><span>credits earned</span></li>}
          {wk.tasks > 0 && <li><span className="seedico" aria-hidden="true">✅</span><span>{plural(wk.tasks, 'task')} approved</span></li>}
          {wk.modules > 0 && <li><span className="seedico" aria-hidden="true">📘</span><span>{plural(wk.modules, 'lesson')} passed</span></li>}
          {wk.invested > 0 && <li><span className="seedico" aria-hidden="true">🌳</span><span>{money(wk.invested)} invested</span></li>}
          {wk.waitingCount > 0 && <li><span className="seedico" aria-hidden="true">🌱</span><span>{money(wk.waiting)} waiting for the market ({plural(wk.waitingCount, 'order')})</span></li>}
          {!wk.credits && !wk.tasks && !wk.modules && !wk.invested && !wk.waitingCount && <li><span>A quiet week so far. Tasks and lessons show up here.</span></li>}
        </ul>
      </section>

      <section className="card tip" id="money-tip">
        <div className="lbl">Money tip of the week</div>
        <p>{tip.text}</p>
        {tipOpen && tipMod && !readOnly && <Link className="row-link" style={{ padding: '6px 0', minHeight: 44 }} to={`/teen/learn/m/${tipMod.id}`}><span className="grow"><b>Lesson: {tipMod.title}</b></span><Icon n="chev" size={18} /></Link>}
      </section>

      {S && S.plants.length === 0 && (
        <div className="card">
          <b>Your first plant arrives with your first milestone</b>
          <p className="muted" style={{ marginBottom: 0 }}>Earn {st.z} credits from tasks, shout-outs and lessons. When {fam.parentName} approves your milestone, it's invested and your first plant appears.</p>
        </div>
      )}
      {S && (S.first_fill ?? S.started) && <button type="button" className="more-btn" onClick={() => setPast(true)}>See your garden over time</button>}

      <Sheet open={wx} onClose={() => setWx(false)} title={W ? `${cap(WXN[W.weather])} so far in ${month}` : 'Weather'}>
        {W && <>
          <p className="muted">{WX_WORDS[W.weather]} The weather shows how markets moved this calendar month so far and changes once a month. Your plants keep growing either way — the garden never shrinks.</p>
          {W.categories.length > 0 ? (
            <ul className="rows">
              {W.categories.map((c) => (
                <li key={c.category} className="row-static">
                  <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<svg width="26" height="26" viewBox="0 0 32 32">${wxIconSVG(c.weather)}</svg>` }} />
                  <span className="grow"><b>{c.title}</b><span className="muted clamp2">{c.note}</span></span>
                  {c.pct != null && <span className={c.pct >= 0 ? 'up' : 'down'}>{pctText(c.pct)}</span>}
                </li>
              ))}
            </ul>
          ) : <p className="muted">Once something is planted, you'll see the weather for each kind of fund here.</p>}
          <p className="hint">Fund pages show a rolling “1 month” change, so their numbers can differ from this calendar-month weather. Example market notes, made up for practice.</p>
        </>}
      </Sheet>
      {S && <PastSheet open={past} onClose={() => setPast(false)} teen={teen} now={S} />}
      <Disclaimer />
    </>
  )
}

/** v6 cmpText: then versus now. */
function compareText(then: GardenState, now: GardenState, label: string) {
  const dd = now.deposits - then.deposits
  const gs = growthSteps(now) - growthSteps(then)
  const nk = now.plants.length - then.plants.length
  return `${label} → now: ${plural(dd, 'more deposit')}, ${plural(gs, 'more growth step')}${nk > 0 ? `, ${plural(nk, 'new kind')} of plant` : ''}. Your garden grows with deposits and time, whatever the weather was.`
}

/** "Garden over time": a month slider (the garden then, compared with now). */
function PastSheet({ open, onClose, teen, now }: { open: boolean; onClose: () => void; teen: TeenLite; now: GardenState }) {
  const months = useMemo(() => monthsFrom(monthStart(now.first_fill ?? now.started ?? now.at), monthStart(now.at)), [now])
  const last = months.length - 1
  const [i, setI] = useState(Math.max(0, last - 1))
  const at = i < last ? monthEnd(months[i]) : null
  const then = useGarden(teen.id, open ? at : null)
  const shown = at ? then.snap : null
  return (
    <Sheet open={open} onClose={onClose} title="Your garden over time">
      {shown ? <GardenPic g={shown.state} weather={shown.weather.weather} progress={null} small label={describeGarden(shown.state, shown.weather.weather, `${teen.nickname}'s`, `in ${monthLabel(months[i])}`)} />
        : at ? <div className="garden small" style={{ aspectRatio: '400 / 190', background: '#e2f5fb' }} aria-busy="true" /> : <GardenPic g={now} weather="sun" progress={null} small label={describeGarden(now, 'sun', `${teen.nickname}'s`, 'now')} />}
      {last > 0 && (
        <div className="fld" style={{ marginTop: 12 }}>
          <label htmlFor="g-at"><span>Month: <b>{at ? monthLabel(months[i]) : 'Now'}</b></span></label>
          <input id="g-at" type="range" min={0} max={last} step={1} value={i} aria-valuetext={at ? monthLabel(months[i]) : 'Now'} onChange={(e) => setI(Number(e.target.value))} style={{ width: '100%', minHeight: 44 }} />
        </div>
      )}
      <p className="muted" aria-live="polite">{at ? (shown ? compareText(shown.state, now, monthLabel(months[i])) : 'Loading…') : 'Drag back to see an earlier month.'}</p>
    </Sheet>
  )
}
