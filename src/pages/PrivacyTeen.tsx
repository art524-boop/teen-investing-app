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
          <li>Your parent sees your tasks, credits, learning and garden. You see all of your own practice investments in dollars. Other families and your brothers or sisters can't see yours.</li>
          <li>Notes you type when you finish a task go to your parent. Keep them about the task.</li>
          <li>There are no ads and no chat with strangers. We don't use advertising or analytics trackers. Our hosting companies (Supabase and Netlify) handle requests only to run the app.</li>
          <li>Your info is stored in Sydney, Australia. The app reaches your phone through Netlify's worldwide network, so some requests pass through other countries.</li>
          <li>The two people who run the app can open the database to keep it working. They only look at a family's info when it's needed for support or safety.</li>
          <li>Our providers keep sign-in records, including internet (IP) addresses, for security. Wrong invite codes are noted for 24 hours to stop guessing, then deleted.</li>
          <li>Your browser only remembers that you're signed in and your settings and place in the app. No tracking cookies.</li>
          <li>All the money here is practice money. The funds and prices are made up.</li>
          <li>Your parent can delete everything about your family at any time. It's gone straight away (we have no backup copies on our current plan).</li>
          <li>Something wrong or confusing? Tap <b>Feedback</b> on any screen.</li>
        </ul>
      </div>
      <p className="fine">Your parent has the full version: <Link to="/privacy">Privacy policy</Link>.</p>
    </Layout>
  )
}
