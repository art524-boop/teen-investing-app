// Stage 10 Family settings (from the account menu). Tasks now live in the Tasks tab, plans in Invest;
// this page keeps the family-wide switches and links.
import { useLayoutEffect, useState } from 'react'
import { Link } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { Avatar, Flow, Icon, useBack, useUi } from '../../components/rd'

export default function Family() {
  const back = useBack('/parent')
  const { teens, autoModuleCredit, lessonCredits, sideBySide, reload, isDemo } = useFamily()
  const { familyId } = useAuth()
  const { say } = useUi()
  const [busy, setBusy] = useState(false)
  // The switch moves at once; it goes back if saving fails.
  const [on, setOn] = useState(autoModuleCredit)
  useLayoutEffect(() => { setOn(autoModuleCredit) }, [autoModuleCredit])
  const toggle = async (v: boolean) => {
    setOn(v)
    setBusy(true)
    const { error } = await supabase.from('families').update({ module_auto_credit: v }).eq('id', familyId ?? '')
    setBusy(false)
    if (error) { setOn(!v); say(errorText(error)); return }
    say(v ? 'Lesson credits will be added automatically.' : 'You will approve each lesson’s credits in Tasks.')
    await reload()
  }
  const setCredits = async (n: number) => {
    if (n === lessonCredits || busy) return
    setBusy(true)
    const { error } = await supabase.rpc('set_lesson_credits', { p_credits: n })
    setBusy(false)
    if (error) { say(errorText(error)); return }
    say(`Lessons now give ${n} credits the first time they’re passed.`)
    await reload()
  }
  const setSide = async (v: boolean) => {
    setBusy(true)
    const { error } = await supabase.from('families').update({ show_side_by_side: v }).eq('id', familyId ?? '')
    setBusy(false)
    if (error) { say(errorText(error)); return }
    await reload()
  }
  const row = (to: string, icon: string, label: string, hint: string) => (
    <li><Link className="row-link" to={to}><span className="ri"><Icon n={icon} size={20} /></span><span className="grow"><b>{label}</b><span className="muted clamp2">{hint}</span></span><Icon n="chev" size={18} /></Link></li>
  )
  return (
    <Flow side="parent" title="Family settings" onBack={back}>
      <h2 className="sec">Teens</h2>
      <ul className="rows card">
        {teens.map((t) => (
          <li key={t.id}><Link className="row-link" to={`/parent/teen-view/${t.id}`}><Avatar avatar={t.avatar} size={36} /><span className="grow"><b>{t.nickname}</b><span className="muted one">{t.username ? `@${t.username} · see what ${t.nickname} sees` : 'Not joined yet'}</span></span><Icon n="chev" size={18} /></Link></li>
        ))}
        {row('/parent/teens', 'lock', 'Usernames, PINs and invite codes', 'See a username, reset a PIN or make a new invite code')}
        {row('/parent/add-teen', 'plus', 'Add a teen', 'Ages 13 to 17')}
      </ul>

      <h2 className="sec">Learning</h2>
      <div className="card">
        <div className="lbl" id="lc-lbl">Credits for each lesson</div>
        <div className="picks" role="group" aria-labelledby="lc-lbl" id="lesson-credits">{[3, 5, 10].map((n) => <button key={n} type="button" aria-pressed={lessonCredits === n} disabled={busy} onClick={() => void setCredits(n)}>{n}</button>)}</div>
        <p className="hint">Given the first time a lesson is passed (8 out of 10). 1 credit stands for $1 of the milestone amount you choose. A change counts for lessons passed from now on.</p>
      </div>
      <div className="card">
        <label className="switch" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={on} disabled={busy} onChange={(e) => void toggle(e.target.checked)} aria-describedby="auto-h" />
          <span><b>Give lesson credits automatically</b><span className="muted" id="auto-h" style={{ display: 'block', fontSize: 14 }}>On: {lessonCredits} credits as soon as a lesson is passed. Off: you approve each one under Tasks → Approve.</span></span>
        </label>
      </div>

      {teens.length > 1 && <>
        <h2 className="sec">Several teens</h2>
        <div className="card">
          <label className="switch" style={{ alignItems: 'flex-start' }}>
            <input type="checkbox" id="side-by-side" checked={sideBySide} disabled={busy} onChange={(e) => void setSide(e.target.checked)} aria-describedby="side-h" />
            <span><b>Show totals side by side</b><span className="muted" id="side-h" style={{ display: 'block', fontSize: 14 }}>Off: the Sunday summary shows one teen at a time. Teens never see each other’s figures, whatever you choose.</span></span>
          </label>
        </div>
      </>}

      <h2 className="sec">Elsewhere</h2>
      <ul className="rows card">
        {row('/parent/tasks?s=tasks', 'tasks', 'Tasks', 'Add, change or archive tasks')}
        {row('/parent/invest/milestones', 'star', 'Milestones', 'Amount, funds and family perk')}
        {row('/parent/invest/steady', 'repeat', 'Steady plan', 'The same amount, on a schedule')}
      </ul>

      <h2 className="sec">Your data</h2>
      <ul className="rows card">
        {row('/parent/statements/download', 'list', 'Download your records', 'Statements, orders and every movement of money')}
        {!isDemo && row('/parent/family/file', 'bell', 'If something happens to you', 'A page to print for your family papers')}
        {!isDemo && row('/parent/account/close', 'lock', 'Close your account', 'Sell, withdraw, save your records, then close')}
        {row('/parent/account/delete', 'close', "Delete our family's data", 'For a family with no money in the account. Cannot be undone.')}
      </ul>
    </Flow>
  )
}
