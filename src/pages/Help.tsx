import { Layout } from '../components/Layout'
import { Back } from './Privacy'

const QA: [string, string][] = [
  ['Is any of this real money?', 'No. Everything is practice money and the funds and prices are made up.'],
  ['How does my teen earn credits?', 'By finishing tasks you approve, by shout-outs you reward, and by passing learning modules (3 credits the first time they pass).'],
  ['What happens at a milestone?', 'When your teen has as many credits as the milestone amount, you approve it. That amount of practice money is invested in the milestone plan and the next learning topic unlocks.'],
  ['Why is my order waiting?', 'Orders fill on weekdays between 10 am and 4 pm Sydney time. Outside those hours they wait for the next open. You can cancel a waiting order (except milestone orders).'],
  ['My teen forgot their PIN.', 'Account → Reset teen PIN / New invite code. Choose a new PIN and tell them in person.'],
  ['I lost my authenticator app.', 'For now, contact the app owners so they can reset it.'],
  ['How do I delete everything?', 'Account → Delete our family\'s data. You\'ll need your password and an authenticator code.'],
]

/** Help: a short FAQ (placeholder). */
export default function Help() {
  return (
    <Layout side="neutral" title="Help">
      <Back />
      <h1>Help</h1>
      <p className="lead">Short answers to common questions. Still stuck? Tap Feedback on any screen.</p>
      {QA.map(([q, a]) => (
        <details className="card" key={q}>
          <summary><b>{q}</b></summary>
          <p style={{ marginBottom: 0 }}>{a}</p>
        </details>
      ))}
    </Layout>
  )
}
