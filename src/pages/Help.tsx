import { useState } from 'react'
import { useNavigate } from '../lib/router'
import { useAuth } from '../lib/auth'
import { Flow, GlossarySheet, useBack, useUi } from '../components/rd'
import { resetTips } from '../components/FirstTip'
import { resetFirstRun, startTour, useTour } from '../tour/store'

const QA: [string, string][] = [
  ['Where does the money go?', 'Into your teen’s account, held in your name as trustee for them (for example “Alex Smith ATF Jamie Smith”). You add money by PayTo or bank transfer, invest it in the funds you choose, and can withdraw to your nominated bank account.'],
  ['How does my teen earn credits?', 'By finishing tasks you approve, by shout-outs you reward, and by passing learning modules (3 credits the first time they pass).'],
  ['What happens at a milestone?', 'When your teen has as many credits as the milestone amount, you approve it. That amount is invested from the cash account in the milestone plan and the next learning topic unlocks.'],
  ['Why is my order waiting?', 'Orders go through on trading days between 10 am and 4 pm Sydney time: weekdays that aren’t public holidays. Outside those hours they wait for the next open. You can cancel a waiting order (except milestone orders).'],
  ['I forgot my password.', 'On the parent log-in screen, tap “Forgot password?” and enter the email you signed up with. If it has an account, we email you a link (it works for 1 hour). Open it, choose a new password, then enter the 6-digit code from your authenticator app as usual: a new password always needs the code. Any other phone signed in to your account is logged out. No email? Check spam, and ask again after a minute.'],
  ['My teen forgot their PIN.', 'Account → Family settings → Your teens. Choose a new PIN and tell them in person.'],
  ['My teen forgot their username.', 'Account → Family settings → Your teens shows each teen\'s username, next to Reset PIN and New invite code.'],
  ['I lost my authenticator app.', 'For now, contact the app owners so they can reset it.'],
  ['How do I delete everything?', 'Account → Family settings → Delete our family\'s data. You\'ll need your password and an authenticator code.'],
]

/** Help: the tour again (or resume it), the glossary, and a short FAQ. */
export default function Help() {
  const { role, session } = useAuth()
  const side = role === 'teen' ? 'teen' : 'parent'
  const back = useBack(role === 'teen' ? '/teen/me' : role === 'parent' ? '/parent' : '/')
  const navigate = useNavigate()
  const ui = useUi()
  const uid = session?.user.id
  const tour = useTour(uid)
  const [words, setWords] = useState(false)
  const me = role === 'parent' || role === 'teen' ? role : null
  const home = me === 'teen' ? '/teen' : '/parent'
  const go = (step: number, all: boolean) => { if (uid && me) { startTour(uid, me, step, { all }); navigate(home) } }
  const canResume = !!tour && tour.tour === me && tour.status !== 'finished'
  return (
    <Flow side={side} title="Help" onBack={back}>
      <p className="muted" style={{ marginTop: -6 }}>Short answers to common questions. Still stuck? Send feedback from the account menu.</p>
      {me && (
        <div className="help-tour">
          {canResume && <button type="button" className="b pri wide" onClick={() => go(tour!.step, !!tour!.all)} id="resume-tour">Resume tour</button>}
          <button type="button" className={`b wide ${canResume ? '' : 'pri'}`} onClick={() => go(0, true)} id="tour-again" style={{ marginTop: canResume ? 8 : 0 }}>Take the tour again</button>
        </div>
      )}
      <button type="button" className="b wide" onClick={() => setWords(true)} style={{ margin: '8px 0 12px' }} id="open-glossary">Words to know (glossary)</button>
      {QA.map(([q, a]) => (
        <details className="card" key={q} id={q === 'I forgot my password.' ? 'forgot-password' : undefined} open={q === 'I forgot my password.' && window.location.hash === '#forgot-password' ? true : undefined}>
          <summary><b>{q}</b></summary>
          <p style={{ marginBottom: 0 }}>{a}</p>
        </details>
      ))}
      {__PREVIEW__ && me && (
        <section className="card soft" aria-labelledby="reset-h" style={{ marginTop: 16 }}>
          <h2 id="reset-h" className="h3">Preview only</h2>
          <p className="muted">Replay every first-run flow: the tour, tips and checklist. Your family's data stays as it is.</p>
          <button type="button" className="b wide" id="reset-first-run" onClick={() => { resetFirstRun(uid); resetTips(); ui.say('First-run reset. The tour starts again.'); if (uid && me) startTour(uid, me, 0, { all: true }); navigate(home) }}>Reset my first-run</button>
        </section>
      )}
      <GlossarySheet open={words} onClose={() => setWords(false)} />
    </Flow>
  )
}
