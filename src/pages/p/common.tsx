// Stage 10 parent screens: the shell (tabs + account menu), the teen switcher, Add money and
// the shared portfolio numbers.
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { tourEvent } from '../../tour/store'
import { Link, useLocation, useNavigate } from '../../lib/router'
import { useAuth } from '../../lib/auth'
import { useFamily, type TeenLite } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { cents, money, newKey, parseAmount } from '../../lib/invest'
import { levelLine, teenLevel } from '../../lib/stats'
import { Avatar, Icon, Sheet, Shell, useUi } from '../../components/rd'
import { usePin } from '../../lib/pin'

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
        {item('Your details', '/parent/account/details')}
        {item('Security', '/parent/account/security')}
        {pin.status?.enabled && item('Parent PIN', '/parent/account/pin')}
        {!fam.isDemo && item('Notifications', '/parent/account/notifications')}
        {item('Documents and disclosures', '/parent/docs')}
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
      {msg && <p className={msg.ok ? 'ok-msg' : 'err'} role="status">{msg.text}</p>}
      <button type="button" className="b pri wide" disabled={busy || !text.trim()} onClick={send}>{busy ? 'Sending…' : 'Send'}</button>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ teen bar (Home) */

export function TeenBar({ teen, wallet }: { teen: TeenLite; wallet?: boolean }) {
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
      <span className="muted tb-level">{levelLine(st)}</span>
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

/** Stage 12b: the small "Wallet $950" chip on parent Home. It opens the practice wallet with
 *  Add money, and its number follows the wallet as soon as money is added or invested. */
export function WalletChip({ teen }: { teen: TeenLite }) {
  const inv = useInvest()
  const [open, setOpen] = useState(false)
  const [add, setAdd] = useState(false)
  const w = inv.wallets[teen.id]
  const free = w?.free_cash ?? 0
  const waiting = inv.orders.filter((o) => o.teen_id === teen.id && o.status === 'waiting').reduce((a, o) => a + o.amount, 0)
  return (
    <>
      <button type="button" className="walletchip sm" id="wallet-chip" onClick={() => setOpen(true)} aria-label={`Practice wallet: ${money(free)} free. Open the wallet`}>
        <Icon n="wallet" size={16} /><span aria-hidden="true">Wallet <b>{inv.loading && !w ? '…' : money(free)}</b></span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Practice wallet">
        <div className="facts" id="wallet-facts">
          <div><span>Free to invest</span><b>{money(free)}</b></div>
          <div><span>Saved for the steady plan</span><b>{money(w?.steady_cash ?? 0)}</b></div>
          <div><span>In waiting orders</span><b>{money(waiting)}</b></div>
        </div>
        <p className="hint">Practice money only. {teen.nickname}'s wallet has no limit.</p>
        <button type="button" className="b pri wide" id="wallet-add" onClick={() => { setOpen(false); setAdd(true) }}>Add practice money</button>
        <Link className="b wide" to="/parent/invest" style={{ marginTop: 8 }}>Open Invest</Link>
      </Sheet>
      <AddMoneySheet open={add} onClose={() => setAdd(false)} teen={teen} />
    </>
  )
}

/* ------------------------------------------------------------------ Add practice money */

/** Stage 11: one Add-money sheet from every entry point. A big amount with a keypad (no preset
 *  amounts, no wallet limit), a live "Wallet after", then a coin-drop confirmation with
 *  "Invest it now". `onInvest` replaces the default jump to the fund list (used inside order flows). */
export function AddMoneySheet({ open, onClose, teen, onInvest }: { open: boolean; onClose: () => void; teen: TeenLite; onInvest?: () => void }) {
  const inv = useInvest()
  const navigate = useNavigate()
  const { say } = useUi()
  const free = inv.wallets[teen.id]?.free_cash ?? 0
  const [amt, setAmt] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<{ added: number; wallet: number } | null>(null)
  const [key, setKey] = useState(newKey)
  useLayoutEffect(() => { if (open) { setKey(newKey()); setErr(''); setAmt(''); setDone(null) } }, [open])
  const n = parseAmount(amt)
  const ok = n > 0 && n < 1e9
  const problem = !amt || amt === '0' || amt === '0.' ? '' : !(n > 0) ? 'Enter an amount in dollars, like 250 or 99.50.' : n >= 1e9 ? 'That is too much to add in one go.' : ''
  const clean = (v: string) => {
    const [a, ...rest] = v.replace(/[^\d.]/g, '').split('.')
    const w = a.replace(/^0+(?=\d)/, '').slice(0, 9)
    return rest.length ? `${w || '0'}.${rest.join('').slice(0, 2)}` : w
  }
  const press = (k: string) => setAmt((a) => k === 'del' ? a.slice(0, -1) : clean(a + k))
  const add = async () => {
    if (!ok) return
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('add_practice_money', { p_teen: teen.id, p_amount: n, p_idempotency_key: key })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    const wallet = cents(free + n)
    setDone({ added: n, wallet })
    tourEvent('money-added', { amount: n })
    say(`${money(n)} practice money added. Wallet now ${money(wallet)}.`)
    void inv.reload()
  }
  const shown = amt ? amt.replace(/^(\d+)/, (d) => Number(d).toLocaleString('en-AU')) : '0'
  return (
    <Sheet open={open} onClose={onClose} title={done ? 'Practice money added' : 'Add practice money'}>
      {done ? (
        <div className="am-done" data-tour="money-done">
          <div className="coin-drop" aria-hidden="true">
            {[0, 1, 2].map((i) => <span key={i} className="cd-coin" style={{ animationDelay: `${i * 0.18}s`, marginLeft: `${(i - 1) * 26}px` }} />)}
            <span className="cd-wallet"><Icon n="wallet" size={48} /></span>
          </div>
          <p className="am-big">{money(done.added)}</p>
          <p className="center muted" style={{ marginTop: 0 }}>is in {teen.nickname}'s practice wallet.<br />Wallet now: <b>{money(done.wallet)}</b></p>
          <button type="button" className="b pri wide" onClick={() => { onClose(); if (onInvest) onInvest(); else navigate('/parent/invest/funds') }}>Invest it now</button>
          <button type="button" className="b ghost wide" onClick={onClose}>Done</button>
          <p className="hint center">Practice money only.</p>
        </div>
      ) : (
        <>
          <label className="am-amt">
            <span className="sr-only">Amount in dollars</span>
            <span aria-hidden="true">$</span>
            <input value={shown} inputMode="none" autoComplete="off" aria-describedby="addmoney-after addmoney-hint"
              onChange={(e) => setAmt(clean(e.target.value.replace(/,/g, '')))}
              onKeyDown={(e) => { if (e.key === 'Enter') void add() }} />
          </label>
          <p className="center am-after" id="addmoney-after" aria-live="polite">Wallet now {money(free)}<br /><b>Wallet after: {money(cents(free + (ok ? n : 0)))}</b></p>
          <div className="keypad" role="group" aria-label="Keypad" data-tour="keypad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map((k) => (
              <button key={k} type="button" onClick={() => press(k)} aria-label={k === 'del' ? 'Delete' : k === '.' ? 'Decimal point' : undefined}>
                {k === 'del' ? <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11v12H9l-6-6 6-6ZM12 10l4 4M16 10l-4 4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinejoin="round" strokeLinecap="round" /></svg> : k}
              </button>
            ))}
          </div>
          <p className={problem ? 'err' : 'hint'} id="addmoney-hint" role={problem ? 'alert' : undefined}>{problem || `Practice money only. It goes into ${teen.nickname}'s practice wallet.`}</p>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="button" className="b pri wide" disabled={busy || !ok} onClick={() => void add()}>{busy ? 'Adding…' : ok ? `Add ${money(n)}` : 'Add'}</button>
        </>
      )}
    </Sheet>
  )
}

export { usePortfolio, usePortfolioHistory, pctText, type HistPoint } from '../../lib/portfolio'
