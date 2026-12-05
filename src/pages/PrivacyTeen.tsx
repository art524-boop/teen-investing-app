import { Link } from 'react-router-dom'
import { Layout } from '../components/Layout'
import { Back, Draft } from './Privacy'

/** Teen privacy guide — the same as the policy, in short, friendly sentences. */
export default function PrivacyTeen() {
  return (
    <Layout side="teen" title="Teen privacy guide">
      <Back />
      <h1>Your privacy, the short version</h1>
      <Draft />
      <div className="card">
        <ul className="pts">
          <li>We only know your <b>nickname, age band, avatar, username</b> and your PIN (scrambled, so nobody can read it).</li>
          <li>We never ask for your email, phone number, birthday, photos or where you are.</li>
          <li>Your parent sees your tasks, credits, learning and garden. Other families can't see anything about you.</li>
          <li>Notes you type when you finish a task go to your parent. Keep them about the task.</li>
          <li>There are no ads, no trackers and no chat with strangers.</li>
          <li>All the money here is practice money. The funds and prices are made up.</li>
          <li>Your parent can delete everything about your family at any time.</li>
          <li>Something wrong or confusing? Tap <b>Feedback</b> on any screen.</li>
        </ul>
      </div>
      <p className="fine">Your parent has the full version: <Link to="/privacy">Privacy policy</Link>.</p>
    </Layout>
  )
}
