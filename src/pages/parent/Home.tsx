import { useState } from 'react'
import { Link } from '../../lib/router'
import { Layout } from '../../components/Layout'
import { ParentTabs } from '../../components/Tabs'
import { Avatar, Sheet, Spinner } from '../../components/ui'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { money } from '../../lib/invest'
import { Portfolio } from '../../components/MilestoneProgress'
import { SnapshotCard, ValueCard } from '../../components/HomePortfolio'
import { WalletCard } from './InvestPanels'
import { SetupChecklist } from '../../components/SetupChecklist'
import { WeeklyRecap } from '../../components/WeeklyRecap'

/**
 * Parent Home: wallet chip (top left) and account menu (top right), then the selected teen's
 * practice total, change and chart, holdings, the teen snapshot and "See all activity".
 */
export default function ParentHome() {
  const fam = useFamily()
  const inv = useInvest()
  const [wallet, setWallet] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const teen = fam.teens.find((t) => t.id === inv.teenId)
  const free = teen ? inv.wallets[teen.id]?.free_cash ?? 0 : 0
  const steady = teen ? inv.wallets[teen.id]?.steady_cash ?? 0 : 0

  return (
    <Layout side="parent" title="Home" tabs={<ParentTabs />}>
      <div className="homebar">
        {teen ? (
          <button type="button" className="walletchip" onClick={() => setWallet(true)}
            aria-label={`Practice wallet for ${teen.nickname}: ${money(free)} free. Open the wallet`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7h15a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 7l12-3v3M16 14h1" /></svg>
            {money(free)}
          </button>
        ) : <span />}
        <Link className="profilebtn" to="/parent/account" aria-label="Account menu">
          {teen ? <Avatar avatar={teen.avatar} size={36} /> : <span className="initial" aria-hidden="true">{(fam.parentName || '?').slice(0, 1).toUpperCase()}</span>}
        </Link>
      </div>
      <h1 className="hi">Hi {fam.parentName || 'there'}</h1>
      {fam.loading && <Spinner />}
      {fam.error && <p className="err" role="alert">{fam.error}</p>}

      {!fam.loading && fam.pendingCount > 0 && (
        <Link className="choice" to="/parent/approvals" style={{ minHeight: 64 }}>
          <span className="chip wait">{fam.pendingCount} waiting</span>
          <span><b style={{ fontSize: 16 }}>Approvals</b><span className="lbl">Tasks, shout-outs, ideas and modules to look at</span></span>
        </Link>
      )}

      <SetupChecklist />

      {!fam.loading && fam.teens.length === 0 && (
        <div className="card">
          <b>Add your teen to get started</b>
          <p className="fine">You'll get an invite code for their phone. Then you can set tasks and practise investing for them.</p>
          <Link className="btn pri wide" to="/parent/add-teen">Add a teen</Link>
        </div>
      )}

      {teen && (
        <section aria-label={`${teen.nickname}'s practice portfolio`}>
          <h2 className="sr-only">{teen.nickname}'s portfolio</h2>
          {fam.teens.length > 1 && <p className="lbl" style={{ margin: '0 0 6px' }}>Showing {teen.nickname} · <Link to="/parent/account">switch</Link></p>}
          {!teen.username && <p className="warn">{teen.nickname} hasn't joined yet. Share their invite code from <Link to="/parent/teens">Your teens</Link>.</p>}
          <WeeklyRecap teenId={teen.id} name={teen.nickname} teen={false} />
          <ValueCard teenId={teen.id} name={teen.nickname} />
          <Portfolio teenId={teen.id} name={teen.nickname} parts={['holdings']} />
          <SnapshotCard teenId={teen.id} />
          <Link className="btn wide" to="/parent/activity">See all activity</Link>
        </section>
      )}

      <Sheet open={wallet} onClose={() => { setWallet(false); setAddOpen(false) }} title="Practice wallet">
        {teen && (
          <>
            <p className="fine" style={{ marginTop: 0 }}>{teen.nickname}'s practice wallet. Steady plan cash: <b>{money(steady)}</b>.</p>
            <WalletCard teenId={teen.id} openAdd={addOpen} onAddOpen={setAddOpen} />
            <Link className="btn wide" to="/parent/invest" onClick={() => setWallet(false)}>Go to Invest</Link>
          </>
        )}
        <button type="button" className="btn wide" style={{ marginTop: 8 }} onClick={() => { setWallet(false); setAddOpen(false) }}>Close</button>
      </Sheet>
    </Layout>
  )
}
