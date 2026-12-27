// Stage 10 parent screens: the shell (tabs + account menu), the teen switcher, Add money and
// the shared portfolio numbers.
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from '../../lib/router'
import { useAuth } from '../../lib/auth'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { money, sydDate, type Wallet } from '../../lib/invest'
import { levelLine, teenLevel } from '../../lib/stats'
import { Avatar, Bell, Icon, Sheet, Shell } from '../../components/rd'
import { HelplineLine } from '../../components/Care'
import { usePin } from '../../lib/pin'
import { AddMoneySheet, WithdrawSheet } from './cash'

/* ------------------------------------------------------------------ shell */

/** Everything waiting for the parent's yes: tasks, lessons, ideas, shout-outs and levels reached. */
export function useToApprove() {
  return useFamily().pendingCount + useLevelsWaiting().length
}
/** Levels a teen has reached that a parent hasn't approved yet. */
export function useLevelsWaiting() {
  const fam = useFamily()
  const inv = useInvest()
  return fam.teens.flatMap((teen) => {
    const st = teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones)
    return !inv.loading && (st.pending || st.reached) ? [{ teen, level: st.pending?.level ?? st.level, amount: Number(st.pending?.amount ?? st.z) }] : []
  })
}

export function PShell({ title, children, sub }: { title: string; children: ReactNode; sub?: ReactNode }) {
  const fam = useFamily()
  const [menu, setMenu] = useState(false)
  return (
    <Shell side="parent" title={title} sub={sub} badge={useToApprove()} avatar={<><Bell to="/parent/alerts" /><ParentAvatar onClick={() => setMenu(true)} /></>}>
      {fam.error && fam.loaded && <p className="err" role="alert">{fam.error}</p>}
      {children}
      <AccountSheet open={menu} onClose={() => setMenu(false)} />
    </Shell>
  )
}

export function ParentAvatar({ onClick }: { onClick: () => void }) {
  const { parentName } = useFamily()
  return <button type="button" className="av-btn" id="account-open" onClick={onClick} aria-label="Account menu"><span className="rd-av parent" aria-hidden="true">{(parentName || '?').slice(0, 1).toUpperCase()}</span></button>
}

/** The selected teen (the Invest tab, Home and Activity all follow the same choice). */
export function useTeen(): TeenLite | undefined {
  const fam = useFamily()
  const inv = useInvest()
  return fam.teens.find((t) => t.id === inv.teenId) ?? fam.teens[0]
}

/* ------------------------------------------------------------------ account menu */

export function AccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title="Account"><AccountBody onPick={onClose} /></Sheet>
}

export function AccountBody({ onPick }: { onPick?: () => void }) {
  const fam = useFamily()
  const inv = useInvest()
  const { signOut } = useAuth()
  const pin = usePin()
  const [fb, setFb] = useState(false)
  const item = (label: string, to: string) => (
    <li><Link to={to} onClick={onPick}><span>{label}</span><Icon n="chev" size={18} /></Link></li>
  )
  return (
    <>
      <div className="who">
        <span className="rd-av parent" aria-hidden="true">{(fam.parentName || '?').slice(0, 1).toUpperCase()}</span>
        <div><b>{fam.parentName}</b><div className="muted">{fam.familyName}</div></div>
      </div>
      <div className="lbl" id="teen-switch-lbl">Teen</div>
      <div className="switcher" role="group" aria-labelledby="teen-switch-lbl">
        {fam.teens.map((t) => (
          <button key={t.id} type="button" className={`teenchip ${t.id === inv.teenId ? 'on' : ''}`} aria-pressed={t.id === inv.teenId} onClick={() => { inv.setTeenId(t.id); onPick?.() }}>
            <Avatar avatar={t.avatar} size={28} />{t.nickname}
          </button>
        ))}
        {fam.loading && !fam.teens.length && <span className="teenchip skel-chip" aria-hidden="true" />}
        <Link className="teenchip add" to="/parent/add-teen" onClick={onPick}><Icon n="plus" size={18} />Add a teen</Link>
      </div>
      <ul className="menu">
        {item('Family settings', '/parent/family')}
        {!fam.isDemo && item('Investment account', '/parent/account/investing')}
        {item('Statements and confirmations', '/parent/statements')}
        {item('Your details', '/parent/account/details')}
        {item('Security', '/parent/account/security')}
        {pin.status?.enabled && item('Parent PIN', '/parent/account/pin')}
        {item('Alerts', '/parent/alerts')}
        {item('Activity', '/parent/activity')}
        {!fam.isDemo && item('Notifications', '/parent/account/notifications')}
        {item('Legal documents', '/parent/docs')}
        {item('Help', '/help')}
        <li><button type="button" className="menu-btn" onClick={() => setFb(true)}><span>Feedback</span><Icon n="chev" size={18} /></button></li>
      </ul>
      {pin.status?.has_pin && <button type="button" className="b wide" id="lock-parent" onClick={() => { onPick?.(); void pin.lock() }}>Lock parent side</button>}
      <button type="button" className="b wide" onClick={() => void signOut('/')}>Log out</button>
      <p className="hint center">App version {__APP_VERSION__}</p>
      <FeedbackSheet open={fb} onClose={() => setFb(false)} />
    </>
  )
}

/** "Send feedback" (account menu and Me). Saved with the screen it was sent from. */
export function FeedbackSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const location = useLocation()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useLayoutEffect(() => { if (open) setMsg(null) }, [open])
  const send = async () => {
    setBusy(true); setMsg(null)
    const { error } = await supabase.from('feedback').insert({ screen: `${document.title.split(' · ')[0]} (${location.pathname})`.slice(0, 60), text: text.trim() })
    setBusy(false)
    if (error) setMsg({ ok: false, text: errorText(error) })
    else { setText(''); setMsg({ ok: true, text: 'Thanks! Your feedback was sent.' }) }
  }
  return (
    <Sheet open={open} onClose={onClose} title="Send feedback">
      <p className="muted" style={{ marginTop: 0 }}>Tell us what's confusing, broken or great.</p>
      <label className="fld"><span>Your feedback</span><textarea value={text} maxLength={2000} rows={4} onChange={(e) => setText(e.target.value)} /></label>
      <HelplineLine />
      {msg && <p className={msg.ok ? 'ok-msg' : 'err'} role="status">{msg.text}</p>}
      <button type="button" className="b pri wide" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Sending…' : 'Send'}</button>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ teen bar (Home) */

/** `plain`: only who it is (Home shows the milestone in its own row). */
export function TeenBar({ teen, wallet, plain }: { teen: TeenLite; wallet?: boolean; plain?: boolean }) {
  const fam = useFamily()
  const inv = useInvest()
  const [open, setOpen] = useState(false)
  const st = teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones)
  return (
    <div className="teenbar">
      <Avatar avatar={teen.avatar} size={36} />
      <div className="grow"><b>{teen.nickname}</b></div>
      {wallet && <WalletChip teen={teen} />}
      {fam.teens.length > 1 && <button type="button" className="b sm ghost" onClick={() => setOpen(true)} aria-label={`Switch teen (showing ${teen.nickname})`}>Switch</button>}
      {/* Its own line under the name, so the chip and Switch never squeeze it into a narrow column. */}
      {!plain && <span className="muted tb-level">{levelLine(st)}</span>}
      <Sheet open={open} onClose={() => setOpen(false)} title="Show which teen?">
        <div className="switcher">
          {fam.teens.map((t) => (
            <button key={t.id} type="button" className={`teenchip ${t.id === teen.id ? 'on' : ''}`} aria-pressed={t.id === teen.id} onClick={() => { inv.setTeenId(t.id); setOpen(false) }}>
              <Avatar avatar={t.avatar} size={28} />{t.nickname}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  )
}

/* ------------------------------------------------------------------ wallet chip */

/** The cash that isn't free yet: held for open orders, and sale money still settling. */
export function CashExtras({ w }: { w?: Wallet }) {
  return <>
    {(w?.held_cash ?? 0) > 0 && <div id="cash-held"><span>Held for open orders</span><b>{money(w!.held_cash)}</b></div>}
    {(w?.settling_cash ?? 0) > 0 && <div id="cash-settling"><span>From sales, still settling</span><b>{money(w!.settling_cash)}{w!.settles_on ? <span className="muted small"> · {sydDate(w!.settles_on)}</span> : null}</b></div>}
  </>
}

/** Stage 12b: the small "Cash $950" chip on parent Home. It opens the cash account with Add money
 *  and Withdraw, and its number follows the account as soon as money is added or invested. */
export function WalletChip({ teen }: { teen: TeenLite }) {
  const inv = useInvest()
  const [open, setOpen] = useState(false)
  const [add, setAdd] = useState(false)
  const [out, setOut] = useState(false)
  const w = inv.wallets[teen.id]
  const free = w?.free_cash ?? 0
  return (
    <>
      <button type="button" className="walletchip sm" id="wallet-chip" onClick={() => setOpen(true)} aria-label={`Cash ${money(free)}, free to invest. Open the cash account`}>
        <Icon n="wallet" size={16} /><span aria-hidden="true">Cash <b>{inv.loading && !w ? '…' : money(free)}</b></span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Cash account">
        <div className="facts" id="wallet-facts">
          <div><span>Free to invest</span><b>{money(free)}</b></div>
          <div><span>Saved for the steady plan</span><b>{money(w?.steady_cash ?? 0)}</b></div>
          <CashExtras w={w} />
        </div>
        <p className="hint">{teen.nickname}'s cash account holds money that isn't invested yet.</p>
        <button type="button" className="b pri wide" id="wallet-add" onClick={() => { setOpen(false); setAdd(true) }}>Add money</button>
        <button type="button" className="b wide" id="wallet-withdraw" style={{ marginTop: 8 }} onClick={() => { setOpen(false); setOut(true) }}>Withdraw</button>
        <Link className="b ghost wide" to="/parent/invest/money" style={{ marginTop: 8 }}>Money in and out</Link>
      </Sheet>
      <AddMoneySheet open={add} onClose={() => setAdd(false)} teen={teen} />
      <WithdrawSheet open={out} onClose={() => setOut(false)} teen={teen} />
    </>
  )
}

export { AddMoneySheet } from './cash'

export { usePortfolio, usePortfolioHistory, pctText, firstFill, type HistPoint } from '../../lib/portfolio'
