import { useState } from 'react'
import { Link, useNavigate } from '../lib/router'
import { useAuth } from '../lib/auth'
import { Flow, GlossarySheet, Icon, useBack, useUi } from '../components/rd'
import { Helplines } from '../components/Care'
import { ExampleLine } from '../components/ExampleLine'
import { ANSWERS, LICENSED } from '../lib/app'
import { resetTips } from '../components/FirstTip'
import { resetFirstRun, startTour, useTour } from '../tour/store'
import { GuideList } from './p/Guides'

const QA: [string, string][] = [
  ['Where does the money go?', LICENSED
    ? 'Into your teen’s account, held in your name as trustee for them (for example “Alex Smith ATF Jamie Smith”). You add money by PayTo or bank transfer, invest it in the funds you choose, and can withdraw to your nominated bank account. Money you add is a gift to your teen, so withdrawals are only for them, and you say what each one is for.'
    : 'In this example, it goes into your teen’s account, held in your name in trust for them. You add example money, invest it in the funds you choose, and can take it out again. The money you add is a gift to your teen, so withdrawals are only for them, and you say what each one is for. Nothing leaves your bank.'],
  ['How does my teen earn credits?', 'By finishing tasks you approve, by shout-outs you reward, and by passing lessons (3, 5 or 10 credits the first time they pass: you choose in Family settings).'],
  ['What happens at a milestone?', 'When your teen has as many credits as the milestone amount, you approve it. That amount is invested from the cash account, in the funds you chose for milestones.'],
  ['How do I sell or take money out?', 'Open a fund you hold and tap Sell. You see the fee, the day the money arrives and a note about tax before you confirm. Sale money reaches the cash account 2 business days after the sale. To take cash out, go to Invest, Money in and out, then Withdraw. The money belongs to your teen, so you say what it’s for.'],
  ['What happens when my teen turns 18?', 'The account is theirs. From their 18th birthday they can set up their own login and move it into their own name. They don’t need your approval, and we tell you when they start. Nothing is sold.'],
  ['What if the value falls?', 'Prices move every trading day and some years fall. A fund may not recover, and nobody covers the loss. You can see what moved under “Why it moved” in Holdings.'],
  ['Why is my order waiting?', 'Orders go through on trading days between 10 am and 4 pm Sydney time: weekdays that aren’t public holidays. Outside those hours they wait for the next open. You can cancel a waiting order (except milestone orders).'],
  ['I forgot my password.', 'On the parent log-in screen, tap “Forgot password?” and enter the email you signed up with. If it has an account, we email you a link (it works for 1 hour). Open it, choose a new password, then enter the 6-digit code from your authenticator app as usual: a new password always needs the code. Any other phone signed in to your account is logged out. No email? Check spam, and ask again after a minute.'],
  ['My teen forgot their PIN.', 'Account → Family settings → Your teens. Choose a new PIN and tell them in person.'],
  ['My teen forgot their username.', 'Account → Family settings → Your teens shows each teen\'s username, next to Reset PIN and New invite code.'],
  ['I lost my authenticator app.', 'Log in with your email and password, then tap “Lost your authenticator?”. A backup code works straight away. Without one, that screen shows what else can get you in. We can’t always replace a lost authenticator, so save your backup codes now, in Account → Security.'],
  ['I lost a phone.', 'On another phone or computer, log in and open Account → Security. Tap “Log out” next to the lost phone. It stops working straight away. For a teen’s phone, do the same under their name, then give them a new PIN. If your authenticator was on it, use a backup code to log in.'],
  ['How do I delete everything?', 'Account → Family settings → Delete our family\'s data. You\'ll need your password and an authenticator code.' + (LICENSED ? ' If you ever added money, the money records and who they belong to are locked away for 7 years, the time financial businesses are generally asked to keep records.' : ' Everything about your family is deleted, including the example money. We keep only a note with a random number, the date and how many teens there were, plus any complaint you made.') + ' If a message to us may be about someone\'s safety, we keep it, who it\'s about and what we did, even after the rest is deleted.'],
]

/** The same kind of list for a teen, in their words. */
const TEEN_QA: [string, string][] = [
  ['Whose money is it?', `Yours. Your parent looks after the account until you’re 18, and money can only be taken out for you.${LICENSED ? '' : ' Prices are examples, and no real money moves yet.'}`],
  ['How do I earn credits?', 'Finish a task and have it approved, send a shout-out your parent rewards, or pass a lesson for the first time. “Not yet” never costs you anything: read the reason and send it again.'],
  ['What happens when I reach a milestone?', 'Your parent approves it. Then the milestone amount is invested from the cash account, and you see it in your garden and under Money.'],
  ['Why can’t I choose the funds?', 'Your parent is responsible for the account until you’re 18, so they choose. You can see every fund you hold, what it costs, and why it was chosen if they wrote it down.'],
  ['What if the value goes down?', 'Prices move every trading day and some years fall. A fund may not recover. “Why it moved” under Money shows what changed. Your plants never shrink: they show time and money put in, not the price.'],
  ['Can I take money out?', 'Your parent does that, and says what it’s for. It has to be for you. Ask them.'],
  ['What happens when I turn 18?', 'The account is yours to take over. You set up your own login and move it into your own name. You don’t need anyone’s approval, and nothing is sold.'],
  ['What can my parent see?', 'Your tasks, lessons, credits and investments. They can’t see your PIN or what you write to us from Help. The full list is under Me, “What your parent can see”.'],
  ['I forgot my PIN or username.', 'Ask your parent. They can see your username and set a new PIN in Account, Family settings. After 5 wrong tries the log-in locks for 15 minutes.'],
  ['I lost my phone.', 'Tell your parent straight away. They can log that phone out and give you a new PIN.'],
  ['Can you delete what you know about me?', 'You can ask us to show, fix or delete it. Tap “Get help” above. You don’t have to ask your parent first.'],
]

const ANCHOR: Record<string, string> = { 'I forgot my password.': 'forgot-password', 'I lost a phone.': 'lost-phone', 'I lost my authenticator app.': 'lost-authenticator' }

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
      <p className="muted" style={{ marginTop: -6 }}>Short answers to common questions.</p>
      <ExampleLine />
      <ul className="rows card" id="help-ways">
        <li><Link className="row-link" to="/help/ask" id="get-help"><span className="grow"><b>Get help</b><span className="muted" style={{ display: 'block' }}>Ask us anything. {ANSWERS.short}</span></span><Icon n="chev" size={18} /></Link></li>
        {me && <li><Link className="row-link" to={me === 'teen' ? '/teen/help/messages' : '/parent/help/messages'}><span className="grow"><b>My messages</b></span><Icon n="chev" size={18} /></Link></li>}
        <li><Link className="row-link" to="/help/ask?about=not_me"><span className="grow"><b>I don’t recognise something</b></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/help/ask?kind=complaint"><span className="grow"><b>Make a complaint</b></span><Icon n="chev" size={18} /></Link></li>
      </ul>
      {side === 'teen' ? <Helplines /> : <p className="card soft" id="money-worries"><b>Money worries at home?</b> The National Debt Helpline is free and confidential, on weekdays: <a href="tel:1800007007" className="nowrap">1800 007 007</a>.</p>}
      {me && (
        <div className="help-tour">
          {canResume && <button type="button" className="b pri wide" onClick={() => go(tour!.step, !!tour!.all)} id="resume-tour">Resume tour</button>}
          <button type="button" className={`b wide ${canResume ? '' : 'pri'}`} onClick={() => go(0, true)} id="tour-again" style={{ marginTop: canResume ? 8 : 0 }}>Take the tour again</button>
        </div>
      )}
      <button type="button" className="b wide" onClick={() => setWords(true)} style={{ margin: '8px 0 12px' }} id="open-glossary">Words to know (glossary)</button>
      {me && <ul className="rows card"><li><Link className="row-link" to={me === 'teen' ? '/teen/learn/ask' : '/parent/help/ask'} id="help-ask-money"><span className="grow"><b>Money questions</b><span className="muted" style={{ display: 'block' }}>Shares, funds, tax and what a fall means</span></span><Icon n="chev" size={18} /></Link></li></ul>}
      {me === 'parent' && <GuideList />}
      {side === 'parent' && <h2 className="sec">Common questions</h2>}
      {(side === 'teen' ? TEEN_QA : QA).map(([q, a]) => (
        <details className="card" key={q} id={ANCHOR[q]} open={ANCHOR[q] && window.location.hash === `#${ANCHOR[q]}` ? true : undefined}>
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
