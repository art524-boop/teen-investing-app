import { Link } from '../lib/router'
import { useAuth } from '../lib/auth'
import { Flow, useBack } from '../components/rd'

const QA: [string, string][] = [
  ['Is any of this real money?', 'No. Everything is practice money and the funds and prices are made up.'],
  ['How does my teen earn credits?', 'By finishing tasks you approve, by shout-outs you reward, and by passing learning modules (3 credits the first time they pass).'],
  ['What happens at a milestone?', 'When your teen has as many credits as the milestone amount, you approve it. That amount of practice money is invested in the milestone plan and the next learning topic unlocks.'],
  ['Why is my order waiting?', 'Orders fill on weekdays between 10 am and 4 pm Sydney time. Outside those hours they wait for the next open. You can cancel a waiting order (except milestone orders).'],
  ['My teen forgot their PIN.', 'Account → Family settings → Your teens. Choose a new PIN and tell them in person.'],
  ['I lost my authenticator app.', 'For now, contact the app owners so they can reset it.'],
  ['How do I delete everything?', 'Account → Family settings → Delete our family\'s data. You\'ll need your password and an authenticator code.'],
]

/** Help: a short FAQ, and the intro again. */
export default function Help() {
  const { role } = useAuth()
  const side = role === 'teen' ? 'teen' : 'parent'
  const back = useBack(role === 'teen' ? '/teen/me' : role === 'parent' ? '/parent' : '/')
  return (
    <Flow side={side} title="Help" onBack={back}>
      <p className="muted" style={{ marginTop: -6 }}>Short answers to common questions. Still stuck? Send feedback from the account menu.</p>
      {(role === 'parent' || role === 'teen') && <Link className="b wide" to={`/${role}/intro`} style={{ marginBottom: 12 }}>See the intro again</Link>}
      {QA.map(([q, a]) => (
        <details className="card" key={q}>
          <summary><b>{q}</b></summary>
          <p style={{ marginBottom: 0 }}>{a}</p>
        </details>
      ))}
    </Flow>
  )
}
