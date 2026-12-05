import { Link, useNavigate } from 'react-router-dom'
import { Layout } from '../components/Layout'
import type { ReactNode } from 'react'

export function Draft() {
  return <p className="draft" role="note"><b>Draft — for internal review.</b> Not final. Not legal advice and not a claim of compliance with any law.</p>
}
export function Back() {
  const nav = useNavigate()
  return <p><button type="button" className="btn ghost sm" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}>← Back</button></p>
}
const Sec = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="card"><h2 style={{ marginTop: 0 }}>{title}</h2>{children}</div>
)

/** Privacy policy for parents — plain English, written from what the app actually does. */
export default function Privacy() {
  return (
    <Layout side="neutral" title="Privacy policy">
      <Back />
      <h1>Privacy policy</h1>
      <Draft />
      <p className="lead">This is a test app run by two founding families. It uses practice money only. Here is exactly what it keeps, who can see it, and how to delete it.</p>

      <Sec title="What we collect">
        <ul>
          <li><b>About you (the parent):</b> your name, your email address, your password (stored scrambled by our login provider, we never see it), your family's name, and the authenticator app link used for two-step sign-in.</li>
          <li><b>About your teen:</b> a nickname, an age band (13 to 17), an avatar picture from our set, a username and a 6-digit PIN (turned into a scrambled password on our server).</li>
          <li><b>When you add a teen:</b> the date you confirmed you are their parent or guardian and agreed to this policy.</li>
          <li><b>What your family does in the app:</b> tasks and their approvals, notes your teen types when finishing a task, shout-outs and task ideas, credits, quiz answers and scores, the practice wallet, practice orders and holdings, milestones, and a log of these actions.</li>
          <li><b>Feedback</b> you or your teen send with the Feedback button.</li>
          <li><b>App errors:</b> when something breaks, the error message, the screen and the app version. Email addresses, ids and long numbers in the message are blanked out first.</li>
          <li><b>To stop guessing:</b> a short-lived record of wrong invite or demo codes from a device or internet address, used to block repeated guesses for 15 minutes.</li>
        </ul>
      </Sec>

      <Sec title="What we never collect">
        <ul>
          <li>Your teen's email address, phone number, date of birth, photos or location.</li>
          <li>Bank or card details. There is no real money in this app.</li>
        </ul>
      </Sec>

      <Sec title="Where it's stored">
        <p>The app's data is stored with Supabase in their Sydney, Australia data centre. The app itself is delivered by Netlify. Login is handled by Supabase Auth.</p>
        <p style={{ marginBottom: 0 }}>On your phone, the app keeps your sign-in and a few conveniences (such as a quiz in progress) in the browser's storage.</p>
      </Sec>

      <Sec title="Who can see it">
        <ul>
          <li><b>You</b> see everything for your family. Your teen sees their own tasks, credits, learning and garden, and dollar amounts only if you turn on "show real values".</li>
          <li><b>Other families</b> can't see anything about yours. Each family's data is locked to that family in the database.</li>
          <li><b>The app owners</b> can read feedback (with your family name, but no teen names), app error messages, and totals such as how many families were active each week. As the people running the service, they can also access the database if something needs fixing.</li>
          <li><b>Our service providers</b> (Supabase for the database and login, Netlify for hosting) store or process data so the app can run.</li>
        </ul>
      </Sec>

      <Sec title="What we never do">
        <ul>
          <li>No ads, no third-party trackers and no third-party analytics. Usage totals are counted inside our own database.</li>
          <li>We don't sell or share your data for marketing.</li>
          <li>No chat between families and no public profiles.</li>
          <li>No real money: everything is practice money, and the funds and prices are made up.</li>
        </ul>
      </Sec>

      <Sec title="Deleting everything">
        <p>In <b>Account → Delete our family's data</b>, enter your password and an authenticator code, then type your family name. We delete your account, your teens' accounts and every record for your family straight away, and sign out every phone.</p>
        <p style={{ marginBottom: 0 }}>We keep only an anonymous note that a family was deleted: a random number, the date and the number of teens.</p>
      </Sec>

      <Sec title="Questions">
        <p style={{ margin: 0 }}>Email us at <b>[contact email to be added]</b>. You can also use the Feedback button on any screen.</p>
      </Sec>
      <p className="fine">Teens: there's a shorter version for you — <Link to="/privacy/teen">Teen privacy guide</Link>.</p>
    </Layout>
  )
}
