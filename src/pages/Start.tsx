import { Link, Navigate } from '../lib/router'
import { Banner, useTitle } from '../components/rd'
import { Spinner } from '../components/ui'
import { lastSide, useAuth } from '../lib/auth'

/** Stage 10 start screen: one sentence, the Earn → Invest → Grow picture, and two buttons. */
export default function Start() {
  const { loading, session, role, aal } = useAuth()
  useTitle('Welcome')
  if (loading) return <Spinner />
  // Someone is already signed in on this phone: open their side.
  if (session && role === 'parent') return <Navigate to={aal === 'aal2' ? '/parent' : '/parent/two-step'} replace />
  if (session && role === 'teen') return <Navigate to="/teen" replace />
  if (session && role === 'owner') return <Navigate to="/owner" replace />

  const last = lastSide()
  return (
    <div className="rd-app start">
      <Banner />
      <main className="rd-main startmain" id="main">
        {new URLSearchParams(window.location.search).get('deleted') === '1' && (
          <p className="okbox" role="status">Your family's data has been deleted and you've been signed out.</p>
        )}
        <div className="brand"><span className="logo" aria-hidden="true">🌱</span>Teen Invest</div>
        <EarnInvestGrow />
        <h1 className="start-h">Teens earn credits by doing tasks and learning. Parents turn credits into practice investments. Watch the garden grow.</h1>
        <div className="start-btns">
          <Link className="b pri wide" to="/parent/login">I'm a parent</Link>
          <Link className="b wide teenbtn" to={last === 'teen' ? '/teen/login' : '/teen/join'}>I'm a teen</Link>
          <Link className="b ghost wide" to="/demo">Try the demo family</Link>
        </div>
        <p className="start-links">
          Practice money only — no real money, no bank details. Funds, fees and returns are made up.<br />
          <Link to="/privacy">Privacy policy</Link> · <Link to="/privacy/teen">Teen privacy guide</Link> · <Link to="/notice">Practice money notice</Link>
        </p>
      </main>
    </div>
  )
}

function EarnInvestGrow() {
  return (
    <ol className="eig" aria-label="How it works: earn, invest, grow">
      <li><span className="eig-ic" aria-hidden="true"><svg viewBox="0 0 48 48" width="44" height="44"><circle cx="24" cy="24" r="17" fill="#ffc83d" /><circle cx="24" cy="24" r="12" fill="none" stroke="#c99400" strokeWidth="2" /><text x="24" y="29" textAnchor="middle" fontSize="14" fontWeight="700" fill="#6e5100">10</text></svg></span><b>Earn</b><span>tasks and lessons</span></li>
      <li aria-hidden="true" className="arrow">→</li>
      <li><span className="eig-ic" aria-hidden="true"><svg viewBox="0 0 48 48" width="44" height="44"><rect x="8" y="12" width="32" height="24" rx="5" fill="#1f6b4f" /><path d="M14 30l6-7 5 4 8-9" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg></span><b>Invest</b><span>parent turns credits into funds</span></li>
      <li aria-hidden="true" className="arrow">→</li>
      <li><span className="eig-ic" aria-hidden="true"><svg viewBox="0 0 48 48" width="44" height="44"><ellipse cx="24" cy="40" rx="16" ry="4" fill="#82c674" /><path d="M24 40V22" stroke="#4f8f3a" strokeWidth="3" strokeLinecap="round" /><ellipse cx="17" cy="22" rx="8" ry="4" fill="#6cbf5a" transform="rotate(-25 17 22)" /><ellipse cx="31" cy="18" rx="8" ry="4" fill="#6cbf5a" transform="rotate(25 31 18)" /><circle cx="24" cy="14" r="5" fill="#2f9a4f" /></svg></span><b>Grow</b><span>the garden grows</span></li>
    </ol>
  )
}
