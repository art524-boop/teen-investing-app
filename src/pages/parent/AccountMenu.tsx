import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Layout } from '../../components/Layout'
import { ParentTabs } from '../../components/Tabs'
import { Avatar, Sheet } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'

function Item({ to, onClick, label, hint }: { to?: string; onClick?: () => void; label: string; hint?: string }) {
  const body = <><span><b>{label}</b>{hint && <span className="lbl">{hint}</span>}</span><span aria-hidden="true" className="chev">›</span></>
  return to ? <Link className="mitem" to={to}>{body}</Link> : <button type="button" className="mitem" onClick={onClick}>{body}</button>
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="mhead">{title}</h2>
      <div className="card mgroup">{children}</div>
    </section>
  )
}

/** Account menu (profile button on Home): teen switcher, Family, Account, Documents, More. */
export default function AccountMenu() {
  const { session, signOut } = useAuth()
  const fam = useFamily()
  const inv = useInvest()
  const nav = useNavigate()
  const [switcher, setSwitcher] = useState(false)
  const teen = fam.teens.find((t) => t.id === inv.teenId)

  return (
    <Layout side="parent" title="Account" tabs={<ParentTabs />}>
      <p><Link to="/parent">← Home</Link></p>
      <h1>Account</h1>
      <p className="lbl" style={{ marginTop: -6 }}>{fam.parentName} · {fam.familyName}{session?.user.email ? ` · ${session.user.email}` : ''}</p>

      <button type="button" className="card teenswitch" onClick={() => setSwitcher(true)} aria-label={teen ? `${teen.nickname} selected. Switch or add a teen` : 'Add a teen'}>
        {teen ? <Avatar avatar={teen.avatar} size={44} /> : <span className="initial" aria-hidden="true">+</span>}
        <span><b>{teen ? teen.nickname : 'No teen yet'}</b><span className="lbl">Switch or add a teen</span></span>
        <span aria-hidden="true" className="chev">›</span>
      </button>

      <Group title="Family">
        <Item to="/parent/family" label="Family settings" hint="Tasks, module credits, show real values" />
        <Item to="/parent/invest?way=mile" label="Milestone and steady plan settings" hint="Amount, ETFs, family perk, regular deposits" />
        <Item to="/parent/teens" label="Reset teen PIN / New invite code" />
      </Group>
      <Group title="Account">
        <Item to="/parent/account/details" label="Your details" hint="Your name and family name" />
        <Item to="/parent/account/security" label="Security" hint="Password and authenticator" />
        {!fam.isDemo && <Item to="/parent/account/delete" label="Delete our family's data" />}
      </Group>
      <Group title="Documents and Disclosures">
        <Item to="/privacy" label="Privacy policy" hint="Draft — for internal review" />
        <Item to="/privacy/teen" label="Teen privacy guide" hint="Draft — for internal review" />
        <Item to="/notice" label="Practice money and general-information notice" hint="Draft — for internal review" />
      </Group>
      <Group title="More">
        <Item onClick={() => document.getElementById('feedback-open')?.click()} label="Feedback" hint="Tell us what's confusing, broken or great" />
        <Item to="/help" label="Help" hint="Short answers to common questions" />
      </Group>

      <button type="button" className="btn wide" style={{ marginTop: 16 }} onClick={() => signOut('/')}>Log out</button>
      <p className="fine" style={{ textAlign: 'center' }}>App version {__APP_VERSION__}</p>

      <Sheet open={switcher} onClose={() => setSwitcher(false)} title="Switch or add a teen">
        <div className="mgroup">
          {fam.teens.map((t) => (
            <button key={t.id} type="button" className="mitem" aria-pressed={t.id === inv.teenId}
              onClick={() => { inv.setTeenId(t.id); setSwitcher(false) }}>
              <span className="row start" style={{ gap: 10 }}><Avatar avatar={t.avatar} size={36} /><span><b>{t.nickname}</b><span className="lbl">{t.username ? `@${t.username}` : 'Not joined yet'}</span></span></span>
              <span aria-hidden="true">{t.id === inv.teenId ? '✓' : ''}</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn pri wide" style={{ marginTop: 10 }} onClick={() => { setSwitcher(false); nav('/parent/add-teen') }}>Add a teen</button>
        <button type="button" className="btn wide" style={{ marginTop: 8 }} onClick={() => setSwitcher(false)}>Close</button>
      </Sheet>
    </Layout>
  )
}
