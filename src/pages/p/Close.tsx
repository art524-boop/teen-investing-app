// Stage 15: close the family's account, or one teen's. In order: sell, withdraw, save the records,
// confirm with the authenticator, then a few days to change your mind. The server checks each step.
import { useState } from 'react'
import { Link, useSearchParams } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText, fmtDate } from '../../lib/api'
import { rpc, useCached } from '../../lib/cache'
import { useFamily } from '../../lib/familyData'
import { useInvest } from '../../lib/investData'
import { money, sydDate } from '../../lib/invest'
import { plural } from '../../lib/stats'
import { Flow, Icon, LoadProblem, RowsLoading, Sheet, useBack, useUi } from '../../components/rd'

interface Left { orders?: number; holdings?: number; units?: number; settling?: number; settles_on?: string; cash?: number; coming?: number; going?: number }
interface State {
  status: 'none' | 'open' | 'cooling'; started_at: string | null; closes_at: string | null
  teens: { teen_id: string; nickname: string; left: Left; has_records: boolean }[]
  clear: boolean; only_teen: boolean; cooling_days: number; keep_years: number
}

export default function Close() {
  const fam = useFamily()
  const inv = useInvest()
  const { say } = useUi()
  const [params] = useSearchParams()
  const teenId = params.get('teen')
  const teen = fam.teens.find((t) => t.id === teenId)
  const back = useBack(teenId ? '/parent/teens' : '/parent/family')
  const [n, setN] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [sure, setSure] = useState(false)
  const money_ = inv.orders.length + Object.values(inv.wallets).reduce((a, w) => a + w.free_cash + w.steady_cash, 0)
  const st = useCached<State>(fam.loaded && !fam.isDemo ? `closing:${teenId ?? ''}:${n}:${money_}` : null, () => rpc<State>('closing_state', { p_teen: teenId }))
  const s = st.data
  const what = teen ? `${teen.nickname}’s account` : 'your account'
  const run = async (fn: string, done?: string) => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc(fn, { p_teen: teenId })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    if (done) say(done)
    setSure(false); setN((x) => x + 1); window.scrollTo(0, 0)
  }
  const title = teen ? `Close ${teen.nickname}’s account` : 'Close your account'
  if (fam.isDemo) return <Flow side="parent" title={title} onBack={back}><p>The demo family can’t be closed. It resets every night.</p></Flow>
  const go = (id: string, to: string) => () => { inv.setTeenId(id); return to }
  const rows = (pick: (l: Left) => { t: string; to?: string } | null) => (s?.teens ?? []).flatMap((t) => { const r = pick(t.left); return r ? [{ ...r, id: t.teen_id, name: t.nickname }] : [] })
  const Step = ({ k, title: h, list, done, children }: { k: number; title: string; list?: { t: string; to?: string; id: string; name: string }[]; done?: boolean; children?: React.ReactNode }) => {
    const ok = done ?? !list?.length
    return (
      <li className={ok ? 'done' : 'next'} id={`close-step-${k}`}>
        <span className="num" aria-hidden="true">{ok ? <Icon n="check" size={16} /> : k}</span>
        <span className="grow"><b>{h}</b>{ok && list && <><span className="sr-only"> (done)</span><span className="muted one">Done</span></>}
          {list?.map((r) => <span key={r.id + r.t} className="muted" style={{ display: 'block' }}>{s!.teens.length > 1 ? `${r.name}: ` : ''}{r.t}{r.to && <> · <Link to={r.to} onClick={go(r.id, r.to)}>Open</Link></>}</span>)}
          {children}</span>
      </li>
    )
  }
  const sell = rows((l) => l.orders ? { t: `${plural(l.orders, 'order')} still waiting`, to: '/parent/invest/orders' } : l.holdings ? { t: `${plural(l.units ?? 1, 'fund')} still held, worth ${money(l.holdings)}`, to: '/parent/invest' } : null)
  const settle = rows((l) => l.settling ? { t: `${money(l.settling)} from sales arrives by ${sydDate(l.settles_on!)}` } : null)
  const cash = rows((l) => l.cash ? { t: `${money(l.cash)} in the cash account`, to: '/parent/invest/money' } : l.coming ? { t: `${plural(l.coming, 'deposit')} still arriving`, to: '/parent/invest/money' } : l.going ? { t: `${plural(l.going, 'withdrawal')} on the way to your bank`, to: '/parent/invest/money' } : null)
  return (
    <Flow side="parent" title={title} onBack={back}>
      {st.error && !s ? <LoadProblem retry={() => setN((x) => x + 1)} /> : !s ? <RowsLoading label="Checking the account…" /> : s.status === 'none' ? (
        <>
          <p>We’ll take you through it one step at a time. You can stop at any point.</p>
          <ol className="plain-steps">
            <li>Sell what’s held and withdraw the money for your teen, to your bank account.</li>
            <li>Save your statements and records.</li>
            <li>Confirm with your authenticator code.</li>
            <li>After {s.cooling_days} days, {what} closes and {teen ? `${teen.nickname} is` : 'everyone is'} signed out.</li>
          </ol>
          <p className="note info">Starting this turns off the steady plan and any PayTo agreement{teen ? ` for ${teen.nickname}` : ''}. Nothing is sold or withdrawn until you do it.</p>
          <p className="muted">Selling can mean a capital gain or loss to report. That’s general information, not advice.</p>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="button" className="b pri wide" id="close-start" data-net disabled={busy} onClick={() => void run('start_closing')}>{busy ? 'One moment…' : 'Start closing'}</button>
          {!teen && fam.teens.length > 1 && <p className="muted">Only one teen? You can close a single teen’s account from <Link to="/parent/teens">Usernames, PINs and invite codes</Link>.</p>}
        </>
      ) : s.status === 'cooling' ? (
        <>
          <div className="note warn" id="close-cooling" role="status"><Icon n="clock" size={20} /><span><b>{teen ? `${teen.nickname}’s account` : 'Your account'} closes on {fmtDate(s.closes_at!)}.</b> You can stop it any time before then.</span></div>
          {s.keep_years ? <p id="close-kept"><b>What we keep for {s.keep_years} years:</b> orders, deposits, withdrawals, statements and the documents you accepted. With them we keep who they belong to: legal names, birth dates, your home address, and the BSB and last 3 digits of your bank account. That’s the time financial businesses are generally asked to keep records. They sit in a locked place the app can’t read.</p>
            : <p id="close-kept"><b>What we keep:</b> a note with a random number and the date. The money here is an example, so there are no money records to keep.</p>}
          <p>If a message to us may be about someone’s safety, we keep it, who it’s about and what we did, even after the rest is deleted.</p>
          <p><b>What we delete:</b> logins, email{s.keep_years ? ', mobile number' : ''}, nicknames, tasks, notes, lessons and the garden.</p>
          <p><Link to="/parent/statements/download">Download your records</Link> before that day. You can’t get them from the app afterwards.</p>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="button" className="b pri wide" id="close-stop" disabled={busy} onClick={() => void run('stop_closing', 'Closing stopped. The account stays open.')}>{busy ? 'One moment…' : 'Keep the account open'}</button>
        </>
      ) : (
        <>
          <ol className="checklist">
            <Step k={1} title="Sell what’s held" list={[...sell, ...settle]} />
            <Step k={2} title="Withdraw the money" list={cash} />
            <Step k={3} title="Save your records" done={false}><span className="muted" style={{ display: 'block' }}>Statements, tax summaries and every order. <Link to="/parent/statements/download">Download everything</Link></span></Step>
            <Step k={4} title="Confirm" done={false}><span className="muted" style={{ display: 'block' }}>With your authenticator code. Then {s.cooling_days} days to change your mind.</span></Step>
          </ol>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="button" className="b danger wide" id="close-confirm" data-net disabled={busy || !s.clear} onClick={() => setSure(true)}>Close {what}</button>
          {!s.clear && <p className="muted center">Finish steps 1 and 2 first.</p>}
          <button type="button" className="b wide" id="close-stop" style={{ marginTop: 8 }} disabled={busy} onClick={() => void run('stop_closing', 'Closing stopped. The account stays open.')}>Keep the account open</button>
        </>
      )}
      <Sheet open={sure} onClose={() => setSure(false)} title={`Close ${what}?`}>
        <p style={{ marginTop: 0 }}>In {s?.cooling_days} days {teen ? `${teen.nickname}’s sign-in, tasks, credits and garden are` : 'every sign-in, task, credit and garden in your family is'} deleted for good. {!!s?.keep_years && <> Money records, with your names, birth dates and home address, are kept for {s.keep_years} years.</>}</p>
        {err && <p className="err" role="alert">{err}</p>}
        <button type="button" className="b danger wide" id="close-sure" data-net disabled={busy} onClick={() => void run('confirm_closing')}>{busy ? 'One moment…' : 'Yes, close it'}</button>
        <button type="button" className="b wide" style={{ marginTop: 8 }} onClick={() => setSure(false)}>Not now</button>
      </Sheet>
    </Flow>
  )
}
