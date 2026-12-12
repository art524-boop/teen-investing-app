// Stage 10 parent screens: the shell (tabs + account menu), the teen switcher, Add money and
// the shared portfolio numbers.
import { useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useLocation } from '../../lib/router'
import { useAuth } from '../../lib/auth'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { rpc, useCached } from '../../lib/cache'
import { cents, money, newKey, parseAmount, whole } from '../../lib/invest'
import { levelLine, sydDay, teenLevel } from '../../lib/stats'
import { Avatar, Icon, Sheet, Shell, useUi, type Range } from '../../components/rd'

/* ------------------------------------------------------------------ shell */

export function PShell({ title, children, sub }: { title: string; children: ReactNode; sub?: ReactNode }) {
  const fam = useFamily()
  const [menu, setMenu] = useState(false)
  return (
    <Shell side="parent" title={title} sub={sub} badge={fam.pendingCount} avatar={<ParentAvatar onClick={() => setMenu(true)} />}>
      {fam.error && <p className="err" role="alert">{fam.error}</p>}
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
        <Link className="teenchip add" to="/parent/add-teen" onClick={onPick}><Icon n="plus" size={18} />Add a teen</Link>
      </div>
      <ul className="menu">
        {item('Family settings', '/parent/family')}
        {item('Your details', '/parent/account/details')}
        {item('Security', '/parent/account/security')}
        {item('Documents and disclosures', '/parent/docs')}
        {item('Help', '/help')}
        <li><button type="button" className="menu-btn" onClick={() => setFb(true)}><span>Feedback</span><Icon n="chev" size={18} /></button></li>
      </ul>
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
      {msg && <p className={msg.ok ? 'ok-msg' : 'err'} role="status">{msg.text}</p>}
      <button type="button" className="b pri wide" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Sending…' : 'Send'}</button>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ teen bar (Home) */

export function TeenBar({ teen }: { teen: TeenLite }) {
  const fam = useFamily()
  const inv = useInvest()
  const [open, setOpen] = useState(false)
  const st = teenLevel(teen.id, fam.balances[teen.id] ?? 0, inv.plans, inv.milestones)
  return (
    <div className="teenbar">
      <Avatar avatar={teen.avatar} size={36} />
      <div className="grow"><b>{teen.nickname}</b><span className="muted one">{levelLine(st)}</span></div>
      {fam.teens.length > 1 && <button type="button" className="b sm ghost" onClick={() => setOpen(true)} aria-label={`Switch teen (showing ${teen.nickname})`}>Switch</button>}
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

/* ------------------------------------------------------------------ Add practice money */

export function AddMoneySheet({ open, onClose, teen }: { open: boolean; onClose: () => void; teen: TeenLite }) {
  const inv = useInvest()
  const { say } = useUi()
  const free = inv.wallets[teen.id]?.free_cash ?? 0
  const [amt, setAmt] = useState('250')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [key, setKey] = useState(newKey)
  useLayoutEffect(() => { if (open) { setKey(newKey()); setErr(''); setAmt('250') } }, [open])
  const n = parseAmount(amt)
  const room = cents(inv.walletMax - free)
  const problem = !amt ? '' : !(n > 0) ? 'Enter an amount in dollars, like 250 or 99.50.' : n > room ? `The wallet holds up to ${whole(inv.walletMax)}. You can add up to ${money(room)} more.` : ''
  const add = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('add_practice_money', { p_teen: teen.id, p_amount: n, p_idempotency_key: key })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    await inv.reload()
    onClose()
    say(`${money(n)} practice money added`)
  }
  return (
    <Sheet open={open} onClose={onClose} title="Add practice money">
      <p className="muted" style={{ marginTop: 0 }}>Goes into {teen.nickname}'s practice wallet. Wallet now: <b>{money(free)}</b>.</p>
      <div className="picks" role="group" aria-label="Quick amounts">{[100, 250, 500].map((v) => <button key={v} type="button" aria-pressed={n === v} onClick={() => setAmt(String(v))}>{whole(v)}</button>)}</div>
      <label className="fld"><span>Amount</span><span className="money-in"><span aria-hidden="true">$</span><input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ''))} aria-describedby="addmoney-hint" /></span></label>
      <p className={problem ? 'err' : 'hint'} id="addmoney-hint" role={problem ? 'alert' : undefined}>{problem || `Practice money only. The wallet holds up to ${whole(inv.walletMax)}.`}</p>
      {err && <p className="err" role="alert">{err}</p>}
      <button type="button" className="b pri wide" disabled={busy || !(n > 0) || !!problem} onClick={add}>{busy ? 'Adding…' : `Add ${n > 0 ? money(n) : ''}`}</button>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ portfolio numbers */

export function usePortfolio(teenId: string) {
  const inv = useInvest()
  return useMemo(() => {
    const hs = inv.holdings.filter((h) => h.teen_id === teenId)
    const value = cents(hs.reduce((a, h) => a + h.value, 0))
    const put = cents(hs.reduce((a, h) => a + h.invested, 0))
    return { holdings: hs, value, put, growth: cents(value - put), pct: put ? (value - put) / put : 0 }
  }, [inv.holdings, teenId])
}

const FROM: Record<Range, number | null> = { '1M': 1, '6M': 6, '1Y': 12, All: null }
function monthsAgo(n: number) {
  const d = new Date(`${sydDay()}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - n)
  return d.toISOString().slice(0, 10)
}
export interface HistPoint { date: string; value: number; put_in: number }
/** Daily practice value and money put in (portfolio_history), cached by teen, range and fills. */
export function usePortfolioHistory(teenId: string, range: Range) {
  const inv = useInvest()
  const filledKey = inv.orders.filter((o) => o.teen_id === teenId && o.status === 'filled').length
  const n = FROM[range]
  return useCached<HistPoint[]>(teenId ? `ph:${teenId}:${range}:${sydDay()}:${filledKey}` : null, () =>
    rpc<HistPoint[]>('portfolio_history', { p_teen: teenId, p_from: n ? monthsAgo(n) : null })
      .then((d) => (d ?? []).map((p) => ({ date: p.date, value: Number(p.value), put_in: Number(p.put_in) }))))
}

export const pctText = (p: number) => `${p >= 0 ? '+' : '−'}${Math.abs(p * 100).toFixed(1)}%`

