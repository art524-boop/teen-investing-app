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
          <li><b>To stop guessing:</b> a record of wrong invite or demo codes from a device id or internet (IP) address, used to block repeated guesses for 15 minutes. These records are deleted automatically after 24 hours.</li>
        </ul>
      </Sec>

      <Sec title="What we never collect">
        <ul>
          <li>Your teen's email address, phone number, date of birth, photos or location.</li>
          <li>Bank or card details. There is no real money in this app.</li>
        </ul>
      </Sec>

      <Sec title="Where it's stored">
        <p>Your data is stored in Sydney, Australia (Supabase). The app is delivered through Netlify's global network, so some requests are handled outside Australia.</p>
        <p><b>Login records:</b> our providers (Supabase for sign-in, Netlify for hosting) keep sign-in and request records, including IP addresses, for security.</p>
        <p style={{ marginBottom: 0 }}><b>Browser storage:</b> used only to keep you signed in and remember settings and your place in the app (such as a quiz in progress, and a random device id used to stop code guessing). No tracking cookies.</p>
      </Sec>

      <Sec title="Who can see it">
        <ul>
          <li><b>You</b> see everything for your family. Your teen sees their own tasks, credits, learning and garden, and everything about their own practice investments in dollars (value, funds, orders, wallet and plans). They can look but can't buy, add money or change plans.</li>
          <li><b>Other families</b> can't see anything about yours. Each family's data is locked to that family in the database.</li>
          <li><b>The app owners:</b> the two of us who run the app can access the database to operate and fix it. We only look at family data when needed for support or safety. Our owner screen shows feedback with a short family code (not your family name and no teen names), app error messages, and totals such as how many families were active each week.</li>
          <li><b>Our service providers</b> (Supabase for the database and login, Netlify for hosting) store or process data so the app can run.</li>
        </ul>
      </Sec>

      <Sec title="What we never do">
        <ul>
          <li>No ads. We don't use advertising or analytics trackers. Our hosting providers (Supabase and Netlify) process requests only to run the app. Usage totals are counted inside our own database.</li>
          <li>We don't sell or share your data for marketing.</li>
          <li>No chat between families and no public profiles.</li>
          <li>No real money: everything is practice money, and the funds and prices are made up.</li>
        </ul>
      </Sec>

      <Sec title="Deleting everything">
        <p>In <b>Account → Delete our family's data</b>, enter your password and an authenticator code, then type your family name. We delete your account, your teens' accounts and every record for your family straight away, and sign out every phone.</p>
        <p>We keep only an anonymous note that a family was deleted: a random number, the date and the number of teens.</p>
        <p style={{ marginBottom: 0 }}><b>Backups:</b> we're on Supabase's Free plan, which doesn't include database backups, so deleted data isn't kept in any backup we can restore. If we move to a paid plan, deleted data could stay in its daily backups for up to 7 days (Pro plan) before they expire, and we'll update this policy first.</p>
      </Sec>

      <Sec title="Questions">
        <p style={{ margin: 0 }}>Email us at <b>[contact email to be added]</b>. You can also use the Feedback button on any screen.</p>
      </Sec>
      <p className="fine">Teens: there's a shorter version for you — <Link to="/privacy/teen">Teen privacy guide</Link>.</p>
    </Layout>
  )
}
