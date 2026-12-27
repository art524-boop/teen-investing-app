// Teen Me (via the avatar), Stage 12b: a short menu that fits on one phone screen, and a page for
// each part. Nothing was removed, only regrouped:
//   top: avatar, nickname, level progress, Edit (avatar and nickname)
//   tiles: Level, Badges (x of y), Credits all time — each opens its page
//   My progress: Levels and perks · Badges · Credits history (chart + full list)
//   My garden: Garden name · Garden visitors (Stage 13) · Decorations (the garden's ✎ Arrange) · Garden sounds
//   Account: username, "Forgot PIN? Ask your parent" · Privacy · Log out
//   Help: Take the tour again · Help · Send feedback
// No leaderboards, no streaks.
import { errorText } from '../../lib/api'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from '../../lib/router'
import { useAuth } from '../../lib/auth'
import { bumpLive, rpc, useCached } from '../../lib/cache'
import { usePaged } from '../../lib/paged'
import type { CreditRow } from '../History'
import { useFamily } from '../../lib/familyData'
import { milestoneMoneyWord, money } from '../../lib/invest'
import { useGarden } from '../../lib/gardenData'
import { useInvest } from '../../lib/investData'
import { BADGES, auDate, sydDay } from '../../lib/stats'
import { avatarChoices } from '../../lib/avatars'
import { Avatar, Flow, Icon, LoadProblem, RowsLoading, Sheet, TimeChart, useBack, useUi } from '../../components/rd'
import { FeedbackSheet } from '../p/common'
import { TeenLoading, useLevel, useMe } from './common'
import { useGardenHome } from '../../garden/useGardenModel'
import { useStartTour } from '../../tour/Tour'
import { VISITORS, visitorsAt } from '../../garden/visitors'
import { Animal, Pic, type PicName } from '../../art/Art'

interface JourneyData { credits: { date: string; added: number; balance: number }[] }

/** Credits earned over time (the chart) and in total. */
function useLifetime(teenId: string) {
  const fam = useFamily()
  const key = `${fam.ledger.length}|${fam.ledger[0]?.id}`
  const { data: jr, error } = useCached(teenId ? `journey:${teenId}:${key}` : null, () => rpc<JourneyData>('journey', { p_teen: teenId }))
  const credits = (jr?.credits ?? []).map((c) => ({ date: c.date, added: Number(c.added) }))
  return { credits, lifetime: credits.length ? credits[credits.length - 1].added : 0, loaded: !!jr, error }
}

/** Garden sounds: on or off, saved with the garden. */
function useSounds(teenId: string, nickname: string) {
  const { home, reload } = useGardenHome(teenId)
  const ui = useUi()
  const [now, setNow] = useState<boolean | null>(null)
  const on = now ?? !!home?.layout?.sounds
  const set = async (v: boolean) => {
    setNow(v)
    try { await rpc('save_garden', { p_name: null, p_fence: null, p_layout: null, p_sounds: v }); reload(); ui.say(v ? 'Garden sounds on' : 'Garden sounds off') } catch (e) { setNow(null); ui.say(errorText(e)) }
  }
  return { on, set, name: home?.layout?.name || (nickname ? `${nickname}'s garden` : '') }
}

const Row = ({ to, onClick, children, id, pic }: { to?: string; onClick?: () => void; children: ReactNode; id?: string; pic?: PicName }) => (
  <li>{to
    ? <Link className="row-link" to={to} id={id}>{pic && <Pic n={pic} size={32} />}<span className="grow">{children}</span><Icon n="chev" size={16} /></Link>
    : <button type="button" className="row-link" onClick={onClick} id={id}>{pic && <Pic n={pic} size={32} />}<span className="grow">{children}</span><Icon n="chev" size={16} /></button>}
  </li>
)

export default function Me() {
  const me = useMe()
  const ui = useUi()
  const fam = useFamily()
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const back = useBack('/teen')
  const teenId = me?.id ?? ''
  const st = useLevel(teenId)
  // The level needs the family's credits and the milestones: until both are here, no numbers.
  const invLoading = !useInvest().loaded || fam.loading
  const g = useGarden(teenId, null)
  const { lifetime, loaded } = useLifetime(teenId)
  const sounds = useSounds(teenId, me?.nickname ?? '')
  const tour = useStartTour('teen')
  const [plain, setPlain] = useState<boolean | null>(null)
  const simple = plain ?? !!me?.simple_home
  const setSimple = async (on: boolean) => {
    setPlain(on)
    try { await rpc('set_simple_home', { p_on: on }); await fam.reload(); ui.say(on ? 'Your home screen is now Money first' : 'Your home screen is your garden again') } catch (e) { ui.say(errorText(e)) } finally { setPlain(null) }
  }
  const [fb, setFb] = useState(false)
  if (!me) return <TeenLoading />
  const earnedN = BADGES.filter((b) => g.snap?.state.badges?.[b.key]).length
  const n = st.done.length
  const have = Math.min(st.credits, st.z)
  const levelNow = invLoading ? '…' : st.pending ? st.pending.level : n || 'Starting out'
  return (
    <Flow side="teen" title="Me" onBack={back}>
      <div className="me-head">
        <Avatar avatar={me.avatar} size={56} />
        <div className="grow">
          <b className="name">{me.nickname}</b>
          {invLoading ? <span className="muted one" aria-hidden="true" id="me-level-loading"><span className="skel in" style={{ width: 130 }} /></span>
            : <span className="muted one">{st.pending ? `Level ${st.pending.level} · waiting for approval` : `${have} of ${st.z} to Level ${n + 1}`}</span>}
          {invLoading ? <span className="me-bar" aria-hidden="true" /> : !st.pending && <span className="me-bar" role="progressbar" aria-label={`Progress to Level ${n + 1}`} aria-valuemin={0} aria-valuemax={st.z} aria-valuenow={have} aria-valuetext={`${have} of ${st.z} credits`}><span style={{ width: `${st.z ? (have / st.z) * 100 : 0}%` }} /></span>}
        </div>
        <Link className="b sm" to="/teen/me/edit" id="me-edit">Edit<span className="sr-only"> avatar and nickname</span></Link>
      </div>

      <nav className="me-tiles" aria-label="My numbers">
        <Link className="me-tile" to="/teen/me/levels" id="tile-level"><span className="lbl">Level</span><b>{levelNow}</b><span className="muted small">see the perks</span></Link>
        <Link className="me-tile" to="/teen/me/badges" id="tile-badges"><span className="lbl">Badges</span><b>{g.snap ? `${earnedN} of ${BADGES.length}` : '…'}</b><span className="muted small">earned</span></Link>
        <Link className="me-tile" to="/teen/me/credits" id="tile-credits"><span className="lbl">All credits</span><b>{loaded ? lifetime : '…'}</b><span className="muted small">earned so far</span></Link>
      </nav>

      <div className="me-groups">
        <section aria-labelledby="g-prog">
          <h2 className="me-gh" id="g-prog">My progress</h2>
          <ul className="rows card me-rows">
            <Row to="/teen/me/levels" id="row-levels" pic="level">Levels and perks</Row>
            <Row to="/teen/me/badges" pic="party">Badges</Row>
            <Row to="/teen/me/credits" id="row-credits" pic="task">Credits history</Row>
          </ul>
        </section>
        <section aria-labelledby="g-garden">
          <h2 className="me-gh" id="g-garden">My garden</h2>
          <ul className="rows card me-rows">
            <Row to="/teen/me/garden-name" id="row-garden-name" pic="sprig">Garden sign<span className="muted one">{[sounds.name, me.goal].filter(Boolean).join(' · ')}</span></Row>
            <Row to="/teen/me/visitors" id="row-visitors" pic="seed">Garden visitors<span className="muted one">{invLoading ? '…' : `${visitorsAt(n).length} of ${VISITORS.length} arrived`}</span></Row>
            <Row onClick={() => navigate('/teen/garden?arrange=1')} id="row-decorations" pic="tree">Decorations</Row>
            <li><label className="row-link sw-row" htmlFor="sounds-sw"><span className="grow">Garden sounds</span><input id="sounds-sw" type="checkbox" role="switch" className="sw" checked={sounds.on} onChange={(e) => void sounds.set(e.target.checked)} /></label></li>
          </ul>
        </section>
        <section aria-labelledby="g-acct">
          <h2 className="me-gh" id="g-acct">Account</h2>
          <ul className="rows card me-rows">
            <li className="row-static" id="me-username"><span className="grow"><span className="muted small">Username</span><b className="one">{me.username}</b><span className="muted small">Forgot PIN? Ask your parent</span></span></li>
            {(me.age_band >= 16 || simple) && <li><label className="row-link sw-row" htmlFor="simple-sw"><span className="grow">Simpler home screen<span className="muted one">Money first. Your garden stays one tap away</span></span><input id="simple-sw" type="checkbox" role="switch" className="sw" checked={simple} onChange={(e) => void setSimple(e.target.checked)} /></label></li>}
            <Row to="/teen/alerts" id="row-alerts" pic="notes">Alerts</Row>
            {!fam.isDemo && <Row to="/teen/me/notifications" id="row-notifications" pic="clock">Alert settings</Row>}
            <Row to="/teen/me/own-name" id="row-turn-18" pic="gift">When I turn 18</Row>
            <Row to="/teen/me/privacy" id="row-privacy" pic="shield">What your parent can see</Row>
            <li><button type="button" className="row-link" id="me-logout" onClick={() => void signOut('/teen/login')}><span className="grow">Log out</span></button></li>
          </ul>
        </section>
        <section aria-labelledby="g-help">
          <h2 className="me-gh" id="g-help">Help</h2>
          <ul className="rows card me-rows">
            <Row onClick={() => tour(0, true)} id="me-tour" pic="search">Take the tour again</Row>
            <Row to="/help" pic="help">Help</Row>
            <Row onClick={() => setFb(true)} id="me-feedback" pic="idea">Send feedback</Row>
          </ul>
          {/* Stage 13: under Help (the shorter column), so Me still fits one screen with Garden visitors. */}
          <p className="hint me-ver">App version {__APP_VERSION__}</p>
        </section>
      </div>
      <FeedbackSheet open={fb} onClose={() => setFb(false)} />
    </Flow>
  )
}

/* ------------------------------------------------------------------ Levels and perks */
export function MeLevels() {
  const me = useMe()
  const fam = useFamily()
  const back = useBack('/teen/me')
  const st = useLevel(me?.id ?? '')
  const inv = useInvest()
  const { orders } = inv
  if (!me) return <TeenLoading />
  if (!inv.loaded || fam.loading) return <Flow side="teen" title="Levels and perks" onBack={back}>{inv.error && !inv.loading ? <LoadProblem retry={inv.reload} /> : <RowsLoading id="levels-loading" label="Loading your levels…" />}</Flow>
  const nextTopic = fam.topics.find((t) => t.unlock_level === st.done.length + 1)
  return (
    <Flow side="teen" title="Levels and perks" onBack={back}>
      <section className="card perk"><Pic n="gift" size={56} /><div><div className="lbl">Your next perk</div><b>{st.perk || `Ask ${fam.parentName} to set one`}</b></div></section>
      <section className="card" aria-labelledby="lv-h" id="levels">
        <h2 className="h3" id="lv-h">Levels</h2>
        <ol className="timeline">
          {st.done.map((m) => (
            <li key={m.id} className="done"><span className="tl-dot" aria-hidden="true"><Icon n="check" size={14} /></span><span><b>Level {m.level}</b><span className="muted">Reached {auDate(sydDay(m.reached_at))} · {money(Number(m.amount))} {milestoneMoneyWord(m, orders)}{m.perk ? ` · ${m.perk}` : ''}</span></span></li>
          ))}
          {st.pending && <li className="cur"><span className="tl-dot" aria-hidden="true" /><span><b>Level {st.pending.level} reached</b><span className="muted">Waiting for {fam.parentName} to approve · {money(Number(st.pending.amount))} to invest</span></span></li>}
          {!st.pending && <li className="cur"><span className="tl-dot" aria-hidden="true" /><span><b>Level {st.done.length + 1}</b><span className="muted">{Math.min(st.credits, st.z)} of {st.z} credits · {money(st.z)} invested when you reach it{nextTopic ? ` · unlocks ${nextTopic.title}` : ''}</span></span></li>}
          <li className="lock"><span className="tl-dot" aria-hidden="true" /><span><b>Level {st.done.length + 2}</b><span className="muted">After that · {st.z} more credits</span></span></li>
        </ol>
      </section>
      <p className="hint">Each level invests {money(st.z)}, the milestone amount your parent chooses. It comes from the cash account: a level decides when that money is invested. It isn’t extra money.</p>
    </Flow>
  )
}

/* ------------------------------------------------------------------ Badges */
export function MeBadges() {
  const me = useMe()
  const fam = useFamily()
  const back = useBack('/teen/me')
  const g = useGarden(me?.id ?? '', null)
  const [badge, setBadge] = useState<string | null>(null)
  const earned = g.snap?.state.badges ?? {}
  const b = BADGES.find((x) => x.key === badge)
  if (!me) return <TeenLoading />
  if (!g.snap) return <Flow side="teen" title="Badges" onBack={back}>{g.error ? <LoadProblem retry={fam.reload} /> : <RowsLoading id="badges-loading" label="Loading your badges…" />}</Flow>
  return (
    <Flow side="teen" title="Badges" onBack={back}>
      <p className="muted" style={{ marginTop: -6 }}>{BADGES.filter((x) => earned[x.key]).length} of {BADGES.length} earned. Tap one to see how to earn it.</p>
      <div className="badges">
        {BADGES.map((x) => { const on = earned[x.key]; return (
          <button key={x.key} type="button" className={`bd ${on ? 'on' : ''}`} onClick={() => setBadge(x.key)}>
            <span className="bdi" aria-hidden="true"><Pic n={x.pic} size={52} /></span><span className="bdn">{x.name}</span><span className="sr-only">{on ? `, earned ${auDate(on.slice(0, 10))}` : ', not earned yet:'}</span>{!on && <span className="bdh">{x.how}</span>}
          </button>
        ) })}
      </div>
      <Sheet open={!!b} onClose={() => setBadge(null)} title={b?.name ?? ''}>
        {b && <div className="center"><span className="badge-big" aria-hidden="true"><Pic n={b.pic} size={104} /></span><p>{earned[b.key] ? `Earned ${auDate(earned[b.key]!.slice(0, 10))}.` : `How to earn it: ${b.how}.`}</p></div>}
      </Sheet>
    </Flow>
  )
}

/* ------------------------------------------------------------------ Credits history */
export function MeCredits() {
  const me = useMe()
  const fam = useFamily()
  const back = useBack('/teen/me')
  const teenId = me?.id ?? ''
  const { credits, lifetime, loaded, error } = useLifetime(teenId)
  const ledger = usePaged<CreditRow>('history_page', { p_kind: 'credits', p_teen: teenId }, (r) => r.created_at, teenId ? `${teenId}:${fam.balances[teenId] ?? 0}` : null)
  if (!me || fam.loading) return <TeenLoading />
  if (!loaded) return <Flow side="teen" title="Credits history" onBack={back}>{error ? <LoadProblem retry={fam.reload} /> : <RowsLoading id="credits-loading" label="Loading your credits…" />}</Flow>
  return (
    <Flow side="teen" title="Credits history" onBack={back}>
      <section className="card" aria-labelledby="cr-h" id="lifetime">
        <h2 className="h3" id="cr-h">Credits earned, all time</h2>
        <div className="big">{lifetime}</div>
        {credits.length > 1
          ? <TimeChart data={credits} series={[{ key: 'added', label: 'Credits added', colour: '#c99400', fill: '#ffc83d33', step: true }]} unit="" legend={false} summary={`Credits earned over time: ${lifetime} in total since ${auDate(credits[0].date)}.`} />
          : <p className="hint">Finish a task to earn your first credits.</p>}
        <p className="hint">Milestones use credits; what you've earned stays on this chart. You have {fam.balances[teenId] ?? 0} now.</p>
      </section>
      <h2 className="sec" id="all-credits">Every credit</h2>
      {ledger.error ? <LoadProblem retry={ledger.retry} /> : !ledger.rows ? <RowsLoading label="Loading every credit…" /> : ledger.rows.length > 0 ? <>
        <ul className="rows card" aria-labelledby="all-credits">
          {ledger.rows.map((l) => <li key={l.id} className="row-static"><span className="grow"><b className="clamp2">{l.reason}</b><span className="muted one">{auDate(sydDay(l.created_at))}</span></span><b className={l.change > 0 ? 'up' : ''}>{l.change > 0 ? '+' : ''}{l.change}</b></li>)}
        </ul>
        {ledger.more && <button type="button" className="more-btn" disabled={ledger.busy} onClick={ledger.next}>{ledger.busy ? 'Loading…' : 'Show more'}</button>}
      </> : <p className="hint">Nothing yet. Tasks, shout-outs and passed lessons show up here.</p>}
    </Flow>
  )
}

/* ------------------------------------------------------------------ Edit avatar and nickname */
export function MeEdit() {
  const me = useMe()
  const fam = useFamily()
  const ui = useUi()
  const navigate = useNavigate()
  const back = useBack('/teen/me')
  const [nick, setNick] = useState<string | null>(null)
  const [pick, setPick] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!me) return <TeenLoading />
  const nickname = nick ?? me.nickname
  const avatar = pick ?? me.avatar
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!nickname.trim()) return setError('Enter a nickname.')
    setBusy(true)
    try {
      await rpc('teen_update_profile', { p_nickname: nickname.trim(), p_avatar: avatar })
      await fam.reload()
      ui.say('Saved')
      navigate('/teen/me', { replace: true })
    } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  return (
    <Flow side="teen" title="Edit avatar and nickname" onBack={back}>
      <form onSubmit={save} noValidate id="me-edit-form">
        <label className="fld" htmlFor="nick"><span>Nickname</span>
          <input id="nick" value={nickname} maxLength={30} onChange={(e) => setNick(e.target.value)} aria-describedby="nick-hint" autoComplete="off" /></label>
        <p className="hint" id="nick-hint">What your family sees. Up to 30 characters.</p>
        <fieldset className="av-pick">
          <legend>Avatar</legend>
          <div className="av-grid">
            {avatarChoices(me?.avatar).map((a) => (
              <button key={a.key} type="button" className="av-opt" aria-pressed={avatar === a.key} onClick={() => setPick(a.key)} style={{ background: a.bg }}>
                <Animal k={a.key} size={52} /><span className="sr-only">{a.label}</span>
              </button>
            ))}
          </div>
        </fieldset>
        {error && <p className="err" role="alert">{error}</p>}
        <button type="submit" className="b pri wide" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Flow>
  )
}

/* ------------------------------------------------------------------ Garden name */
export function MeGardenName() {
  const me = useMe()
  const ui = useUi()
  const navigate = useNavigate()
  const back = useBack('/teen/me')
  const { home, reload } = useGardenHome(me?.id ?? '')
  const [v, setV] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const name = v ?? (home ? home.layout?.name || `${me?.nickname ?? ''}'s garden` : '')
  const ok = name.trim().length >= 2 && name.trim().length <= 24
  const fam = useFamily()
  const [g, setG] = useState<string | null>(null)
  const [error, setError] = useState('')
  const goal = g ?? me?.goal ?? ''
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!ok) return
    setBusy(true); setError('')
    try {
      if (g !== null && g.trim() !== (me?.goal ?? '')) await rpc('set_my_goal', { p_text: g.trim() })
      if (v !== null) await rpc('save_garden', { p_name: name.trim(), p_fence: null, p_layout: null, p_sounds: null })
      await fam.reload(); bumpLive(); reload(); ui.say('Your sign is saved'); navigate('/teen/me', { replace: true })
    } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  return (
    <Flow side="teen" title="Garden sign" onBack={back}>
      <form onSubmit={save} noValidate>
        <label className="fld" htmlFor="gname"><span>Garden name (shown on the gate)</span>
          <input id="gname" value={name} maxLength={24} onChange={(e) => setV(e.target.value)} aria-describedby="gname-hint" autoComplete="off" /></label>
        <p className="hint" id="gname-hint">2 to 24 characters. Only your family sees it.</p>
        <label className="fld" htmlFor="ggoal"><span>What I’m growing towards (optional)</span>
          <input id="ggoal" value={goal} maxLength={40} placeholder="My first car" onChange={(e) => setG(e.target.value)} aria-describedby="ggoal-hint" autoComplete="off" /></label>
        <p className="hint" id="ggoal-hint">A few words, no amounts. {fam.parentName || 'Your parent'} can see it and can take it down.</p>
        {error && <p className="err" role="alert">{error}</p>}
        <button type="submit" className="b pri wide" disabled={!ok || busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </Flow>
  )
}
