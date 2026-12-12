// Stage 10 teen Me (via the avatar): level and milestones timeline, badges, lifetime credits, perk,
// settings and log out. No leaderboards, no streaks.
import { useState } from 'react'
import { Link } from '../../lib/router'
import { useAuth } from '../../lib/auth'
import { rpc, useCached } from '../../lib/cache'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { money } from '../../lib/invest'
import { useGarden } from '../../lib/gardenData'
import { BADGES, auDate, levelLine, sydDay } from '../../lib/stats'
import { Avatar, Flow, Icon, Sheet, TimeChart, useBack, useMore } from '../../components/rd'
import { FeedbackSheet } from '../p/common'
import { useLevel, useMe } from './common'
import { useGardenHome } from '../../garden/useGardenModel'
import { useUi } from '../../components/rd'

interface JourneyData { credits: { date: string; added: number; balance: number }[] }

export default function Me() {
  const me = useMe()
  const fam = useFamily()
  const inv = useInvest()
  const { signOut } = useAuth()
  const back = useBack('/teen')
  const teenId = me?.id ?? ''
  const st = useLevel(teenId)
  const g = useGarden(teenId, null)
  const [badge, setBadge] = useState<string | null>(null)
  const [fb, setFb] = useState(false)
  const key = `${fam.ledger.length}|${fam.ledger[0]?.id}`
  const { data: jr } = useCached(teenId ? `journey:${teenId}:${key}` : null, () => rpc<JourneyData>('journey', { p_teen: teenId }))
  const credits = (jr?.credits ?? []).map((c) => ({ date: c.date, added: Number(c.added) }))
  const lifetime = credits.length ? credits[credits.length - 1].added : 0
  const ledger = fam.ledger.filter((l) => l.teen_id === teenId)
  const [recent, more] = useMore(ledger)
  const earned = g.snap?.state.badges ?? {}
  const b = BADGES.find((x) => x.key === badge)
  const perk = st.perk
  const nextTopic = fam.topics.find((t) => t.unlock_level === st.done.length + 1)
  const { home, reload } = useGardenHome(teenId)
  const ui = useUi()
  const [soundsNow, setSoundsNow] = useState<boolean | null>(null)
  const sounds = soundsNow ?? !!home?.layout?.sounds
  const setSounds = async (on: boolean) => {
    setSoundsNow(on)
    try { await rpc('save_garden', { p_name: null, p_fence: null, p_layout: null, p_sounds: on }); reload(); ui.say(on ? 'Garden sounds on' : 'Garden sounds off') } catch (e) { setSoundsNow(null); ui.say(e instanceof Error ? e.message : 'Could not save that.') }
  }
  if (!me) return null
  return (
    <Flow side="teen" title="Me" onBack={back}>
      <div className="me-head"><Avatar avatar={me.avatar} size={64} /><div><b className="name">{me.nickname}</b><span className="muted clamp2">{levelLine(st)}</span><span className="muted one">@{me.username} · {fam.balances[teenId] ?? 0} credits now</span></div></div>

      <section className="card" aria-labelledby="lv-h" id="levels">
        <h2 className="h3" id="lv-h">Levels</h2>
        <ol className="timeline">
          {st.done.map((m) => (
            <li key={m.id} className="done"><span className="tl-dot" aria-hidden="true"><Icon n="check" size={14} /></span><span><b>Level {m.level}</b><span className="muted">Reached {auDate(sydDay(m.reached_at))} · {money(Number(m.amount))} invested{m.perk ? ` · ${m.perk}` : ''}</span></span></li>
          ))}
          {st.pending && <li className="cur"><span className="tl-dot" aria-hidden="true" /><span><b>Level {st.pending.level} reached</b><span className="muted">Waiting for {fam.parentName} to approve · {money(Number(st.pending.amount))} to invest</span></span></li>}
          {!st.pending && <li className="cur"><span className="tl-dot" aria-hidden="true" /><span><b>Level {st.done.length + 1}</b><span className="muted">{Math.min(st.credits, st.z)} of {st.z} credits · {money(st.z)} invested when you reach it{nextTopic ? ` · unlocks ${nextTopic.title}` : ''}</span></span></li>}
          <li className="lock"><span className="tl-dot" aria-hidden="true" /><span><b>Level {st.done.length + 2}</b><span className="muted">After that · {st.z} more credits</span></span></li>
        </ol>
      </section>

      <section className="card" aria-labelledby="bd-h">
        <h2 className="h3" id="bd-h">Badges</h2>
        <div className="badges">
          {BADGES.map((x) => { const on = earned[x.key]; return (
            <button key={x.key} type="button" className={`bd ${on ? 'on' : ''}`} onClick={() => setBadge(x.key)}>
              <span className="bdi" aria-hidden="true">{x.emoji}</span><span className="bdn">{x.name}</span><span className="sr-only">{on ? `, earned ${auDate(on.slice(0, 10))}` : ', not earned yet:'}</span>{!on && <span className="bdh">{x.how}</span>}
            </button>
          ) })}
        </div>
      </section>

      <section className="card" aria-labelledby="cr-h" id="lifetime">
        <h2 className="h3" id="cr-h">Credits earned, all time</h2>
        <div className="big">{lifetime}</div>
        {credits.length > 1
          ? <TimeChart data={credits} series={[{ key: 'added', label: 'Credits added', colour: '#c99400', fill: '#ffc83d33', step: true }]} unit="" legend={false} summary={`Credits earned over time: ${lifetime} in total since ${auDate(credits[0].date)}.`} />
          : <p className="hint">Finish a task to earn your first credits.</p>}
        <p className="hint">Milestones use credits; what you've earned stays on this chart.</p>
      </section>

      {ledger.length > 0 && <>
        <h2 className="sec">Recent credits</h2>
        <ul className="rows card">
          {recent.map((l) => <li key={l.id} className="row-static"><span className="grow"><b className="clamp2">{l.reason}</b><span className="muted one">{auDate(sydDay(l.created_at))}</span></span><b className={l.change > 0 ? 'up' : ''}>{l.change > 0 ? '+' : ''}{l.change}</b></li>)}
        </ul>
        {more}
      </>}

      <section className="card perk"><span aria-hidden="true">🎁</span><div><div className="lbl">Your next perk</div><b>{perk || `Ask ${fam.parentName} to set one`}</b></div></section>

      <h2 className="sec" id="settings-h">Settings</h2>
      <ul className="rows card" aria-labelledby="settings-h">
        <li><label className="row-link sw-row" htmlFor="sounds-sw"><span className="grow"><b>Gentle garden sounds</b><span className="muted one">Soft chimes when seeds drop and plants arrive</span></span><input id="sounds-sw" type="checkbox" role="switch" className="sw" checked={sounds} onChange={(e) => void setSounds(e.target.checked)} /></label></li>
      </ul>
      <ul className="rows card">
        <li><Link className="row-link" to="/privacy/teen"><span className="grow">Privacy</span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/teen/intro"><span className="grow">See the intro again</span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/help"><span className="grow">Help</span><Icon n="chev" size={18} /></Link></li>
        <li><button type="button" className="row-link" onClick={() => setFb(true)}><span className="grow">Feedback</span><Icon n="chev" size={18} /></button></li>
      </ul>
      <button type="button" className="b wide" onClick={() => void signOut('/teen/login')}>Log out</button>
      {inv.loading ? null : <p className="hint center">App version {__APP_VERSION__}</p>}

      <Sheet open={!!b} onClose={() => setBadge(null)} title={b?.name ?? ''}>
        {b && <div className="center"><span className="badge-big" aria-hidden="true">{b.emoji}</span><p>{earned[b.key] ? `Earned ${auDate(earned[b.key]!.slice(0, 10))}.` : `How to earn it: ${b.how}.`}</p></div>}
      </Sheet>
      <FeedbackSheet open={fb} onClose={() => setFb(false)} />
    </Flow>
  )
}
