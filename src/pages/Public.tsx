// Stage 15 (W7, W1, C5): the public pages. How it works, safety, what it costs, who we are, and asking
// for an invitation. Facts only: no return promises, no made-up reviews, numbers, partners or licence.
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from '../lib/router'
import { APP_NAME, LICENSED } from '../lib/app'
import { ExampleLine } from '../components/ExampleLine'
import { errorText } from '../lib/api'
import { supabase } from '../lib/supabase'
import { Layout } from '../components/Layout'
import { Icon } from '../components/rd'
import { Logo } from '../art/Art'
import { gardenSVG, type GardenState } from '../lib/garden'
import './public.css'

const PAGES: [string, string][] = [['/how-it-works', 'How it works'], ['/safety', 'Safety'], ['/cost', 'What it costs'], ['/about', 'About us'], ['/help', 'Help']]
// The company details are filled in when "licensed" is switched on in app.config.json. Until then families read plain words, not a blank.
const LICENCE = !LICENSED ? `${APP_NAME} is an early project. It doesn’t hold an Australian financial services licence. A version with real money would need one, or a licensed partner. For now, prices are examples and no real money moves.` : '[Licensee name, Australian financial services licence (AFSL) number and contact details to be inserted once licensing is in place.]'

function Page({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <Layout side="neutral" title={title}>
      <div className="pub">
        <div className="pub-top"><Link to="/" className="brand" aria-label={`${APP_NAME}, start page`}><Logo size={32} />{APP_NAME}</Link><Link className="b sm" to="/parent/login">Log in</Link></div>
        <nav className="pub-nav" aria-label="About the app">{PAGES.map(([to, t]) => <Link key={to} to={to} aria-current={pathname === to ? 'page' : undefined}>{t}</Link>)}</nav>
        <h1>{title}</h1>
        <p className="lead">{lead}</p>
        <ExampleLine />
        {children}
        <p className="fine">General information only, not financial advice. Investments can go down as well as up. Past performance is not a reliable indicator of future performance.</p>
        <p className="fine"><Link to="/legal">Legal documents</Link> · <Link to="/legal/privacy">Privacy policy</Link> · <Link to="/accessibility">Accessibility</Link></p>
      </div>
    </Layout>
  )
}
const Step = ({ n, t, children }: { n: number; t: string; children: ReactNode }) => <li><span className="pub-n" aria-hidden="true">{n}</span><div><h2>{t}</h2><p>{children}</p></div></li>

export function How() {
  const svg = useMemo(() => gardenSVG({ plants: [['gl', 9], ['au', 7], ['di', 6], ['pr', 7]].map(([category, stage]) => ({ category, title: '', stage, deposits: 4, since: '2026-01-05', etfs: [] })), features: [1, 2, 3, 4], badges: { mile: 'x', six: 'x' } } as unknown as GardenState, 'sun', 0.7, new Set(), 'pub', { big: true }), [])
  return (
    <Page title="How it works" lead="You invest for your teen. They earn credits, learn how it works, and watch it grow.">
      <svg className="pub-pic" viewBox="60 60 300 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />
      <ol className="pub-steps">
        <Step n={1} t="You open the account">It’s in your name, held in trust for your teen. Money you add is a gift to them. You choose the funds and you’re the only one who can move money.</Step>
        <Step n={2} t="Your teen earns credits">They do tasks you set and pass short lessons. One credit stands for $1 of the milestone amount you choose.</Step>
        <Step n={3} t="A milestone is reached">You say yes, and the amount you chose is invested from the cash account. It isn’t extra money: the milestone decides when it’s invested. Nothing is ever invested without you.</Step>
        <Step n={4} t="Their garden grows">Each fund is a plant. It grows with money put in and time, never with prices, and it never shrinks. The dollar value is always one tap away.</Step>
        <Step n={5} t="At 18, it’s theirs">From their 18th birthday they can move the account into their own name, with its history. They don’t need your approval.</Step>
      </ol>
      <h2>What makes it different</h2>
      <p>Your teen has their own login and sees every dollar, up or down. They can’t buy, sell or withdraw. There are no streaks, prizes or leaderboards.</p>
      <h2>What could go wrong</h2>
      <p>Funds hold real businesses and bonds, so their value moves every day. Some years fall. A fall can take years to recover, so think about when your teen will need the money.</p>
      <p className="pub-act"><Link className="b pri" to="/parent/signup">I have an invite code</Link> <Link className="b" to="/safety">How it’s kept safe</Link></p>
    </Page>
  )
}

export function Safety() {
  return (
    <Page title="Safety" lead="What protects your money and your teen, what doesn’t, and what we’ll never ask for.">
      <section className="card pub-scam" id="never-ask" aria-labelledby="na-h">
        <h2 id="na-h"><Icon n="lock" size={20} /> We will never ask you for</h2>
        <ul>
          <li>Your password, your PIN or a 6-digit code, by phone, email or text</li>
          <li>A transfer to a “safe account”, or to a person</li>
          <li>Remote access to your phone or computer</li>
          <li>Gift cards or crypto</li>
        </ul>
        <p>If someone does, stop. It’s a scam, even if they know your name. <Link to="/help/ask">Tell us</Link>, call your bank, and report it at scamwatch.gov.au.</p>
      </section>
      <h2>How the account is protected</h2>
      <ul>
        <li>Parents log in with a password and a code from an app. You can add a PIN that’s asked before every money move, and we suggest you do.</li>
        <li>A teen’s login can look, learn and send you requests. It can’t move money, whatever happens to the phone.</li>
        {LICENSED && <li>Withdrawals go only to one bank account you nominate. Changing it pauses withdrawals for a while.</li>}
        <li>Every approval and money action is written down and can’t be edited.</li>
      </ul>
      <h2>Who holds what</h2>
      <p>{LICENCE}</p>
      {LICENSED && <p>The legal documents name who holds the money and the investments.</p>}
      <h2>What isn’t guaranteed</h2>
      <ul>
        <li>The value of a fund. It can fall, and nobody covers the loss.</li>
        <li>The government’s bank deposit guarantee covers bank deposits. It doesn’t cover funds.</li>
      </ul>
      <h2>Your teen’s privacy</h2>
      <p>No ads, no trackers, no chat and no public profiles. Teens choose a nickname and an animal, never a photo. They’re told what you can see.</p>
    </Page>
  )
}

export function Cost() {
  return (
    <Page title="What it costs" lead="Two kinds of cost, both shown in dollars before you buy.">
      <h2>Our fee</h2>
      <p>{APP_NAME} doesn’t charge a fee now. If that changes, we’ll tell every parent well before it starts, and you can leave without paying it.</p>
      <h2>The fund’s own fee</h2>
      <p>Every fund takes a small yearly fee from inside its price. You never get a bill for it. At 0.20% a year, $1,000 costs about $2 a year. The app shows the fee on every fund and before every order.</p>
      <h2>No fee for leaving</h2>
      <p>Selling, withdrawing for your teen and closing the account are free. They’re done in the app, by the same person who opened it.</p>
      <p>Want to see it? Your parent login has <b>Invest, Money in and out, Fees</b> with every fee in one list.</p>
    </Page>
  )
}

export function About() {
  return (
    <Page title="About us" lead="A family investing app for Australian teens and their parents.">
      <p>Most teens learn about investing from videos and friends. We think they should learn it from their own family, with the numbers in front of them and no pressure to trade.</p>
      <h2>What we promise</h2>
      <ul>
        <li>Parents decide. Teens never choose funds or trade.</li>
        <li>We never celebrate selling, and we never push you to add more.</li>
        <li>Bad news is shown as plainly as good news.</li>
        <li>Leaving is as easy as joining.</li>
      </ul>
      <h2>{LICENSED ? 'The company' : 'Where things stand'}</h2>
      <p>{LICENCE}</p>
      <h2>Talk to us</h2>
      <p>No login needed: <Link to="/help/ask">ask for help or make a complaint</Link>.</p>
    </Page>
  )
}

/** Asking for an invitation. Also the page the two emailed links open: confirm, or remove my email. */
export function Invitation() {
  const [params] = useSearchParams()
  const key = params.get('k') ?? '', what = params.get('do')
  const linked = /^[0-9a-f-]{36}$/i.test(key) && (what === 'confirm' || what === 'remove')
  const [open, setOpen] = useState<boolean | null>(null)
  const [email, setEmail] = useState(''), [adult, setAdult] = useState(false), [ok, setOk] = useState(false)
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'confirmed' | 'removed' | 'old'>('ask')
  const [error, setError] = useState('')
  useEffect(() => { if (!linked) void supabase.rpc('invitations_open').then(({ data }) => setOpen(!!data)) }, [linked])
  const send = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setState('busy')
    const { error: x } = await supabase.rpc('ask_invitation', { p_email: email, p_adult: adult, p_consent: ok })
    if (x) { setState('ask'); setError(errorText(x)) } else setState('done')
  }
  const link = async (d: 'confirm' | 'remove') => {
    setError(''); setState('busy')
    const { data, error: x } = await supabase.rpc('invitation_link', { p_key: key, p_do: d })
    if (x) { setState('ask'); setError(errorText(x)) } else setState(!data ? 'old' : d === 'confirm' ? 'confirmed' : 'removed')
  }
  return (
    <Page title="Ask for an invitation" lead="For parents and guardians. We open to a few families at a time.">
      {error && <p className="err" role="alert">{error}</p>}
      {state === 'done' ? <p className="okbox" role="status" id="inv-done">Check your email. Tap the button in it to confirm. If nothing comes, look in spam.</p>
        : state === 'confirmed' ? <p className="okbox" role="status" id="inv-confirmed">Thank you, you’re on the list. We’ll email you an invite code when there’s a place. You can take your email off at any time with the link below.</p>
        : state === 'removed' ? <p className="okbox" role="status" id="inv-removed">Your email is deleted.</p>
        : state === 'old' ? <p role="status">This link has already been used, or your email has been deleted.</p>
        : linked ? <button type="button" className="btn pri wide" id="inv-link" disabled={state === 'busy'} onClick={() => void link(what as 'confirm' | 'remove')}>{what === 'confirm' ? 'Confirm my email' : 'Delete my email'}</button>
        : open === false ? <p id="inv-closed">We aren’t taking requests yet. If you have an invite code, <Link to="/parent/signup">start here</Link>.</p>
        : open && (
          <form onSubmit={send} noValidate>
            <label className="field" htmlFor="inv-email"><span>Your email</span><input id="inv-email" type="email" autoComplete="email" value={email} maxLength={254} onChange={(e) => setEmail(e.target.value)} /></label>
            <label className="switch"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /><span>I’m 18 or over, and a parent or guardian</span></label>
            <label className="switch"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>Email me about an invitation. We use your email for nothing else and delete it after a year, or as soon as you ask.</span></label>
            <button type="submit" className="btn pri wide" id="inv-send" disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Ask for an invitation'}</button>
            <p className="fine">Under 18? Show this page to your parent. Please don’t enter your own email.</p>
          </form>
        )}
      {state === 'confirmed' && <button type="button" className="btn" onClick={() => void link('remove')}>Delete my email</button>}
    </Page>
  )
}
