import { Link } from '../../lib/router'
import { LICENSED } from '../../lib/app'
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

/** Legal documents. */
export function Docs() {
  const back = useBack('/parent')
  const item = (label: string, hint: string, to: string) => (
    <li><Link className="row-link" to={to}><span className="grow"><b>{label}</b><span className="muted one">{hint}</span></span><Icon n="chev" size={18} /></Link></li>
  )
  return (
    <Flow side="parent" title="Legal documents" onBack={back}>
      <ul className="rows card">
        {item('What changed', 'New versions, and what you accepted', '/parent/documents')}
        {LICENSED && item('Financial Services Guide', 'Who we are, our services and fees', '/legal/fsg')}
        {item('General advice warning', 'General information, not personal advice', '/legal/advice_warning')}
        {item('Terms and conditions', 'The agreement for your account', '/legal/terms')}
        {item('Privacy policy', 'What we collect and why', '/legal/privacy')}
        {item('Teen guide', 'Privacy and notifications, for your teen', '/legal/teen_guide')}
      </ul>
      <p className="hint">Each fund's Product Disclosure Statement and Target Market Determination are on its fund page.</p>
    </Flow>
  )
}
