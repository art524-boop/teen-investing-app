import { Link } from '../../lib/router'
import { Flow, Icon, useBack } from '../../components/rd'
import { AccountBody } from './common'

/** The account menu as a page (the avatar opens the same menu as a sheet). */
export default function Account() {
  const back = useBack('/parent')
  return (
    <Flow side="parent" title="Account" onBack={back}>
      <AccountBody />
    </Flow>
  )
}

/** Documents and disclosures. */
export function Docs() {
  const back = useBack('/parent')
  const item = (label: string, hint: string, to: string) => (
    <li><Link className="row-link" to={to}><span className="grow"><b>{label}</b><span className="muted one">{hint}</span></span><Icon n="chev" size={18} /></Link></li>
  )
  return (
    <Flow side="parent" title="Documents and disclosures" onBack={back}>
      <ul className="rows card">
        {item('Privacy policy', 'Draft — for internal review', '/privacy')}
        {item('Teen privacy guide', 'Draft — for internal review', '/privacy/teen')}
        {item('Practice money and general-information notice', 'Draft — for internal review', '/notice')}
      </ul>
    </Flow>
  )
}
