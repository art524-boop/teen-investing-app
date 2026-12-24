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
  const { teens, autoModuleCredit, reload, isDemo } = useFamily()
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
    say(v ? 'Module credits will be added automatically.' : 'You will approve each module credit in Tasks.')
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
        <label className="switch" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" checked={on} disabled={busy} onChange={(e) => void toggle(e.target.checked)} aria-describedby="auto-h" />
          <span><b>Give module credits automatically</b><span className="muted" id="auto-h" style={{ display: 'block', fontSize: 14 }}>On: 3 credits as soon as a module is passed (8 out of 10). Off: you approve each one under Tasks → Approve.</span></span>
        </label>
      </div>

      <h2 className="sec">Elsewhere</h2>
      <ul className="rows card">
        {row('/parent/tasks?s=tasks', 'tasks', 'Tasks', 'Add, change or archive tasks')}
        {row('/parent/invest/milestones', 'star', 'Milestones', 'Amount, funds and family perk')}
        {row('/parent/invest/steady', 'repeat', 'Steady plan', 'Regular deposits by PayTo')}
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
