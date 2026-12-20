// Stage 14: money in and out of a teen's cash account. Add money by PayTo or bank transfer,
// withdraw to the family's nominated bank account. Both go through the payments provider (a stub
// until the licensed partner is connected): requested → pending → cleared/paid, or failed.
import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { useNavigate } from '../../lib/router'
import { tourEvent } from '../../tour/store'
import { useInvest } from '../../lib/investData'
import { liveChannel, supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { cents, money, newKey, parseAmount } from '../../lib/invest'
import { Icon, Sheet, useUi } from '../../components/rd'
import { Field } from '../../components/ui'
import type { TeenLite } from '../../lib/familyData'
import { TRANSFER_TO, bsbText, setAccount, useAccount, type AccountState } from '../../lib/account'

export type DepositStatus = 'requested' | 'pending' | 'cleared' | 'failed'
export type WithdrawalStatus = 'requested' | 'pending' | 'paid' | 'failed'
export interface Deposit { id: string; teen_id: string; method: 'payto' | 'bank_transfer'; source: 'parent' | 'steady_plan'; amount: number; status: DepositStatus; reference: string; requested_at: string; cleared_at: string | null; failed_at: string | null; fail_reason: string | null }
export interface Withdrawal { id: string; teen_id: string; amount: number; status: WithdrawalStatus; account_name: string; bsb: string; account_last3: string; requested_at: string; paid_at: string | null; failed_at: string | null; fail_reason: string | null }

export const METHOD: Record<Deposit['method'], string> = { payto: 'PayTo', bank_transfer: 'Bank transfer' }
export const DEP_STATUS: Record<DepositStatus, string> = { requested: 'Requested', pending: 'Pending', cleared: 'Cleared', failed: 'Failed' }
export const WD_STATUS: Record<WithdrawalStatus, string> = { requested: 'Requested', pending: 'Pending', paid: 'Paid', failed: 'Failed' }

/** The teen's deposits and withdrawals, newest first. Checks again every few seconds while any is still moving. */
export function useMoneyMoves(teenId: string | undefined) {
  const [deposits, setDeposits] = useState<Deposit[] | null>(null)
  const [withdrawals, setWithdrawals] = useState<Withdrawal[] | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    if (!teenId) return
    const [d, w] = await Promise.all([
      supabase.from('deposits').select('id, teen_id, method, source, amount, status, reference, requested_at, cleared_at, failed_at, fail_reason').eq('teen_id', teenId).order('requested_at', { ascending: false }).limit(100),
      supabase.from('withdrawals').select('id, teen_id, amount, status, account_name, bsb, account_last3, requested_at, paid_at, failed_at, fail_reason').eq('teen_id', teenId).order('requested_at', { ascending: false }).limit(100),
    ])
    if (d.error || w.error) { setError(errorText(d.error ?? w.error)); return }
    setError('')
    setDeposits((d.data ?? []).map((x) => ({ ...x, amount: Number(x.amount) })) as Deposit[])
    setWithdrawals((w.data ?? []).map((x) => ({ ...x, amount: Number(x.amount) })) as Withdrawal[])
  }, [teenId])
  useEffect(() => { void load() }, [load])
  // Live: a deposit or withdrawal changing on the server (cleared, paid, failed) shows straight
  // away. The cash balance arrives through its own live channel, so a balance change also reloads
  // the list, and so does coming back to the app; the 5-second poll below is the last fallback.
  useEffect(() => {
    if (!teenId) return
    const stop = liveChannel(`moves:${teenId}`, (ch) => {
      for (const table of ['deposits', 'withdrawals']) ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `teen_id=eq.${teenId}` }, () => void load())
      ch.subscribe((status) => { if (status === 'SUBSCRIBED') void load() })
    })
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { document.removeEventListener('visibilitychange', onVisible); stop() }
  }, [teenId, load])
  const inv = useInvest()
  const wal = teenId ? inv.wallets[teenId] : undefined
  const walletKey = wal ? `${wal.free_cash}|${wal.steady_cash}` : ''
  useEffect(() => { if (walletKey) void load() }, [walletKey, load])
  const moving = !!deposits?.some((d) => d.status === 'requested' || d.status === 'pending') || !!withdrawals?.some((w) => w.status === 'requested' || w.status === 'pending')
  useEffect(() => {
    if (!moving) return
    const t = setInterval(() => void load(), 5000)
    return () => clearInterval(t)
  }, [moving, load])
  return { deposits, withdrawals, error, reload: load }
}

/* ------------------------------------------------------------------ keypad amount */

function useAmount() {
  const [amt, setAmt] = useState('')
  const clean = (v: string) => {
    const [a, ...rest] = v.replace(/[^\d.]/g, '').split('.')
    const w = a.replace(/^0+(?=\d)/, '').slice(0, 9)
    return rest.length ? `${w || '0'}.${rest.join('').slice(0, 2)}` : w
  }
  const n = parseAmount(amt)
  return {
    amt, n, set: (v: string) => setAmt(clean(v.replace(/,/g, ''))), reset: () => setAmt(''),
    press: (k: string) => setAmt((a) => (k === 'del' ? a.slice(0, -1) : clean(a + k))),
    shown: amt ? amt.replace(/^(\d+)/, (d) => Number(d).toLocaleString('en-AU')) : '0',
    typed: !!amt && amt !== '0' && amt !== '0.',
  }
}

function Keypad({ a, describedBy, onEnter }: { a: ReturnType<typeof useAmount>; describedBy: string; onEnter: () => void }) {
  return (
    <>
      <label className="am-amt">
        <span className="sr-only">Amount in dollars</span>
        <span aria-hidden="true">$</span>
        <input value={a.shown} inputMode="none" autoComplete="off" aria-describedby={describedBy}
          onChange={(e) => a.set(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onEnter() }} />
      </label>
      <div className="keypad" role="group" aria-label="Keypad" data-tour="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'].map((k) => (
          <button key={k} type="button" onClick={() => a.press(k)} aria-label={k === 'del' ? 'Delete' : k === '.' ? 'Decimal point' : undefined}>
            {k === 'del' ? <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11v12H9l-6-6 6-6ZM12 10l4 4M16 10l-4 4" stroke="currentColor" strokeWidth="2" fill="none" strokeLinejoin="round" strokeLinecap="round" /></svg> : k}
          </button>
        ))}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ Add money */

type DepositResult = Deposit & { free_cash: number; verified: boolean }

/** One Add-money sheet from every entry point: PayTo or bank transfer, then the amount (keypad,
 *  no presets, no limit). `onInvest` replaces the default jump to the fund list (order flows). */
export function AddMoneySheet({ open, onClose, teen, onInvest }: { open: boolean; onClose: () => void; teen: TeenLite; onInvest?: () => void }) {
  const inv = useInvest()
  const navigate = useNavigate()
  const { say } = useUi()
  const { acct } = useAccount()
  const free = inv.wallets[teen.id]?.free_cash ?? 0
  const a = useAmount()
  const [method, setMethod] = useState<Deposit['method']>('payto')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<DepositResult | null>(null)
  const [key, setKey] = useState(newKey)
  const [bank, setBank] = useState(false)
  useLayoutEffect(() => { if (open) { setKey(newKey()); setErr(''); a.reset(); setDone(null) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const ok = a.n > 0 && a.n < 1e9
  const problem = !a.typed ? '' : !(a.n > 0) ? 'Enter an amount in dollars, like 250 or 99.50.' : a.n >= 1e9 ? 'That is too much to add in one go.' : ''
  const needBank = method === 'payto' && acct && !acct.demo && !acct.bank
  const add = async () => {
    if (!ok || busy) return
    if (needBank) { setBank(true); return }
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('request_deposit', { p_teen: teen.id, p_amount: a.n, p_method: method, p_idempotency_key: key })
    setBusy(false)
    if (error) { if (error.hint === 'need_bank') setBank(true); setErr(errorText(error)); return }
    const r = data as DepositResult
    r.amount = Number(r.amount)
    setDone(r)
    tourEvent('money-added', { amount: a.n })
    say(r.status === 'cleared' ? `${money(r.amount)} added. Cash account now ${money(Number(r.free_cash))}.` : `${money(r.amount)} ${METHOD[r.method]} ${DEP_STATUS[r.status].toLowerCase()}.`)
    void inv.reload()
  }
  // Follow a deposit that is still moving, so the sheet shows when it clears.
  useEffect(() => {
    if (!done || done.status === 'cleared' || done.status === 'failed') return
    const check = async () => {
      const { data } = await supabase.from('deposits').select('status, fail_reason').eq('id', done.id).maybeSingle()
      if (data && data.status !== done.status) { setDone((d) => d && { ...d, status: data.status as DepositStatus, fail_reason: data.fail_reason }); void inv.reload() }
    }
    // Also checked straight away whenever the cash account changes (inv is new then).
    void check()
    const t = setInterval(() => void check(), 5000)
    return () => clearInterval(t)
  }, [done, inv])

  const title = done ? (done.status === 'cleared' ? 'Money added' : done.status === 'failed' ? 'Payment didn’t go through' : done.method === 'bank_transfer' ? 'Make the transfer' : 'Payment on its way') : 'Add money'
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {done ? (
        <div className="am-done" data-tour="money-done" id="deposit-result">
          {done.status === 'cleared' && (
            <div className="coin-drop" aria-hidden="true">
              {[0, 1, 2].map((i) => <span key={i} className="cd-coin" style={{ animationDelay: `${i * 0.18}s`, marginLeft: `${(i - 1) * 26}px` }} />)}
              <span className="cd-wallet"><Icon n="wallet" size={48} /></span>
            </div>
          )}
          <p className="am-big">{money(done.amount)}</p>
          <p className="center" id="deposit-status" aria-live="polite"><span className={`pill st-${done.status}`}>{DEP_STATUS[done.status]}</span> · {METHOD[done.method]}</p>
          {done.status === 'cleared' && <p className="center muted" style={{ marginTop: 0 }}>is in {teen.nickname}'s cash account.<br />Cash account now: <b>{money(cents(inv.wallets[teen.id]?.free_cash ?? free))}</b></p>}
          {done.status === 'failed' && <p className="err" role="alert">{done.fail_reason ?? 'The bank declined this payment. Nothing was taken.'}</p>}
          {done.method === 'bank_transfer' && (done.status === 'requested' || done.status === 'pending') && (
            <>
              <p className="muted" style={{ marginTop: 0 }}>Transfer {money(done.amount)} from your bank to:</p>
              <div className="facts card" id="transfer-details">
                <div className="wide"><span>Account name</span><b>{TRANSFER_TO.name}</b></div>
                <div><span>BSB</span><b>{TRANSFER_TO.bsb}</b></div>
                <div><span>Account number</span><b>{TRANSFER_TO.account}</b></div>
                <div className="wide"><span>Reference (so we know it's for {teen.nickname})</span><b>{done.reference}</b></div>
              </div>
              <p className="hint">It goes into {teen.nickname}'s cash account once it arrives, usually within a business day.</p>
            </>
          )}
          {done.method === 'payto' && done.status === 'pending' && (
            <p className="hint center">{done.verified ? 'Your bank is sending it now. It usually clears within a minute.' : `This is held until the account is fully open (your identity check and ${teen.nickname}’s details), then it goes into the cash account.`}</p>
          )}
          {done.status === 'cleared' && <button type="button" className="b pri wide" onClick={() => { onClose(); if (onInvest) onInvest(); else navigate('/parent/invest/funds') }}>Invest it now</button>}
          <button type="button" className={`b ${done.status === 'cleared' ? 'ghost' : 'pri'} wide`} onClick={onClose}>Done</button>
        </div>
      ) : (
        <>
          <fieldset className="field" style={{ border: 0, padding: 0, margin: '0 0 8px' }}>
            <legend className="sr-only">How do you want to pay?</legend>
            <div className="rd-seg" role="radiogroup" aria-label="How do you want to pay?">
              {(['payto', 'bank_transfer'] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={method === m} aria-selected={method === m} onClick={() => { setMethod(m); setErr('') }}>{METHOD[m]}</button>
              ))}
            </div>
          </fieldset>
          <p className="hint" style={{ marginTop: 0 }}>{method === 'payto'
            ? acct?.bank ? `From ${acct.bank.account_name} · BSB ${bsbText(acct.bank.bsb)} · ending ${acct.bank.account_last3}. You approve it once in your banking app.` : 'Takes the money straight from your bank account. Add your bank account first.'
            : 'You transfer the money from your bank. We show you the details next.'}</p>
          <Keypad a={a} describedBy="addmoney-after addmoney-hint" onEnter={() => void add()} />
          <p className="center am-after" id="addmoney-after" aria-live="polite">Cash account now {money(free)}</p>
          <p className={problem ? 'err' : 'hint'} id="addmoney-hint" role={problem ? 'alert' : undefined}>{problem || `It goes into ${teen.nickname}'s cash account, ready to invest.`}</p>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="button" className="b pri wide" id="addmoney-go" disabled={busy || !ok} onClick={() => void add()}>
            {busy ? 'Sending…' : needBank ? 'Add your bank account' : ok ? `Add ${money(a.n)}` : 'Add'}
          </button>
        </>
      )}
      <BankSheet open={bank} onClose={() => { setBank(false); setErr('') }} />
    </Sheet>
  )
}

/* ------------------------------------------------------------------ Withdraw */

export function WithdrawSheet({ open, onClose, teen, onDone }: { open: boolean; onClose: () => void; teen: TeenLite; onDone?: () => void }) {
  const inv = useInvest()
  const { say } = useUi()
  const { acct } = useAccount()
  const free = inv.wallets[teen.id]?.free_cash ?? 0
  const a = useAmount()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<Withdrawal | null>(null)
  const [key, setKey] = useState(newKey)
  const [bank, setBank] = useState(false)
  useLayoutEffect(() => { if (open) { setKey(newKey()); setErr(''); a.reset(); setDone(null) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const ok = a.n > 0 && a.n <= free
  const problem = !a.typed ? '' : !(a.n > 0) ? 'Enter an amount in dollars.' : a.n > free ? `The cash account has ${money(free)} free to withdraw.` : ''
  const teenOpen = !!acct?.teens.find((t) => t.teen_id === teen.id)?.tfn_choice
  const blocked = !acct ? '' : acct.demo ? 'The demo family can’t withdraw money.' : acct.identity !== 'verified' ? 'Withdrawals open once your identity check is complete.'
    : !teenOpen ? `Withdrawals open once ${teen.nickname}’s account details are complete.` : ''
  const go = async () => {
    if (!ok || busy || blocked) return
    if (!acct?.bank) { setBank(true); return }
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('request_withdrawal', { p_teen: teen.id, p_amount: a.n, p_idempotency_key: key })
    setBusy(false)
    if (error) { if (error.hint === 'need_bank') setBank(true); setErr(errorText(error)); return }
    const r = data as Withdrawal
    r.amount = Number(r.amount)
    setDone(r)
    say(`${money(r.amount)} withdrawal requested.`)
    void inv.reload(); onDone?.()
  }
  return (
    <Sheet open={open} onClose={onClose} title={done ? 'Withdrawal requested' : 'Withdraw'}>
      {done ? (
        <div className="am-done" id="withdraw-result">
          <p className="am-big">{money(done.amount)}</p>
          <p className="center"><span className={`pill st-${done.status}`}>{WD_STATUS[done.status]}</span></p>
          <p className="center muted">To {done.account_name} · BSB {bsbText(done.bsb)} · ending {done.account_last3}. It usually arrives within 1–2 business days.</p>
          <button type="button" className="b pri wide" onClick={onClose}>Done</button>
        </div>
      ) : blocked ? (
        <>
          <p id="withdraw-blocked">{blocked}</p>
          <button type="button" className="b pri wide" onClick={onClose}>OK</button>
        </>
      ) : (
        <>
          <p className="hint" style={{ marginTop: 0 }}>{acct?.bank ? `To ${acct.bank.account_name} · BSB ${bsbText(acct.bank.bsb)} · ending ${acct.bank.account_last3}.` : 'Money goes to your nominated bank account. Add it first.'}</p>
          <Keypad a={a} describedBy="withdraw-after withdraw-hint" onEnter={() => void go()} />
          <p className="center am-after" id="withdraw-after" aria-live="polite">Free to withdraw: {money(free)}</p>
          <p className={problem ? 'err' : 'hint'} id="withdraw-hint" role={problem ? 'alert' : undefined}>{problem || 'Only uninvested cash can be withdrawn.'}</p>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="button" className="b pri wide" id="withdraw-go" disabled={busy || !ok} onClick={() => void go()}>{busy ? 'Sending…' : !acct?.bank ? 'Add your bank account' : ok ? `Withdraw ${money(a.n)}` : 'Withdraw'}</button>
        </>
      )}
      <BankSheet open={bank} onClose={() => setBank(false)} />
    </Sheet>
  )
}

/* ------------------------------------------------------------------ nominated bank account */

/** The family's nominated bank account. The full account number is typed here but only its
 *  last 3 digits leave the phone. */
export function BankSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { acct } = useAccount()
  const [name, setName] = useState('')
  const [bsb, setBsb] = useState('')
  const [num, setNum] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useLayoutEffect(() => { if (open) { setName(acct?.bank?.account_name ?? ''); setBsb(acct?.bank ? bsbText(acct.bank.bsb) : ''); setNum(''); setErr('') } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    const b = bsb.replace(/\D/g, ''); const n = num.replace(/\D/g, '')
    if (name.trim().length < 2) return setErr('Enter the name on the bank account.')
    if (b.length !== 6) return setErr('Enter a 6-digit BSB, like 062-000.')
    if (n.length < 5 || n.length > 10) return setErr('Enter the account number (5 to 10 digits).')
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('save_nominated_account', { p_name: name.trim(), p_bsb: b, p_last3: n.slice(-3) })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    setNum('')
    setAccount(data as AccountState)
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title={acct?.bank ? 'Change bank account' : 'Add your bank account'}>
      <p className="muted" style={{ marginTop: 0 }}>Your own Australian bank account, in your name. PayTo takes money from it and withdrawals go to it. We keep only the name, BSB and last 3 digits.</p>
      <Field label="Account name">{({ id }) => <input id={id} value={name} maxLength={60} autoComplete="cc-name" onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="BSB">{({ id }) => <input id={id} value={bsb} inputMode="numeric" autoComplete="off" maxLength={7} onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 6); setBsb(d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d) }} />}</Field>
      <Field label="Account number">{({ id }) => <input id={id} value={num} inputMode="numeric" autoComplete="off" maxLength={10} onChange={(e) => setNum(e.target.value.replace(/\D/g, '').slice(0, 10))} />}</Field>
      {err && <p className="err" role="alert">{err}</p>}
      <button type="button" className="b pri wide" id="bank-save" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save bank account'}</button>
    </Sheet>
  )
}


/* ------------------------------------------------------------------ order fee */

let feeRow: Promise<{ flat: number; percent: number; label: string }> | null = null
/** The brokerage fee for an order, from the fee settings (the same sum the server uses). */
export function useOrderFee() {
  const [f, setF] = useState<{ flat: number; percent: number; label: string } | null>(null)
  useEffect(() => {
    let live = true
    feeRow ??= Promise.resolve(supabase.from('fee_settings').select('flat, percent, label').eq('key', 'order').maybeSingle())
      .then(({ data }) => ({ flat: Number(data?.flat ?? 0), percent: Number(data?.percent ?? 0), label: data?.label ?? 'Brokerage fee' }))
    void feeRow.then((x) => { if (live) setF(x) })
    return () => { live = false }
  }, [])
  return (amount: number) => ({ fee: f ? cents(f.flat + (amount * f.percent) / 100) : 0, label: f?.label ?? 'Brokerage fee', ready: !!f })
}
