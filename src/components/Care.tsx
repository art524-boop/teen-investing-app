// Stage 16: help from a person, right where a teen is writing. We aren't a crisis service, so the
// helplines come first and never depend on us having read anything.
import { useAuth } from '../lib/auth'
import { Link } from '../lib/router'
import { Pic } from '../art/Art'

const Kids = () => <a href="tel:1800551800" className="nowrap">1800 55 1800</a>
const Triple0 = () => <a href="tel:000">000</a>

/** `now`: the teen's own words or choice suggest they may not be safe. */
export function Helplines({ now }: { now?: boolean }) {
  return (
    <div className={`card soft care ${now ? 'now' : ''}`} id="someone-to-talk-to" role={now ? 'status' : undefined}>
      <Pic n="help" size={44} />
      <div>
        <b>{now ? 'You matter. Talk to someone now' : 'Need someone to talk to?'}</b>
        <p>Kids Helpline is free, day and night, about anything: <Kids />. In danger now? Call <Triple0 />.</p>
        <p className="muted small">We aren’t a crisis service, and we may not read this straight away.</p>
      </div>
    </div>
  )
}

/** Takes the place of the button that sends a teen's words to their parent, when those words may be about
 *  their safety: the parent may be who it's about. The server refuses to pass them on too (send_talk). */
export function StaysHere({ parentName }: { parentName: string }) {
  return (
    <div className="card" id="stays-here">
      <p style={{ margin: '0 0 12px' }}><b>This won’t be sent to {parentName}.</b> If something’s wrong, you can tell us instead. We read messages like that first.</p>
      <Link className="b wide" to="/help/ask?about=unsafe">I don’t feel safe</Link>
    </div>
  )
}

/** One line for small boxes (a reply, feedback). Shown to teens only. */
export function HelplineLine() {
  if (useAuth().role !== 'teen') return null
  return <p className="hint care-line">Feeling unsafe or need to talk? Kids Helpline is free, day and night: <Kids />. In danger, call <Triple0 />. We aren’t a crisis service.</p>
}
