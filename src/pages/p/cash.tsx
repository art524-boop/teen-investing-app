// Stage 14: money in and out of a teen's cash account. Add money by PayTo or bank transfer,
// withdraw to the family's nominated bank account. Both go through the payments provider (a stub
// until the licensed partner is connected): requested → pending → cleared/paid, or failed.
import { useEffect, useLayoutEffect, useState } from 'react'
import { Link, useNavigate } from '../../lib/router'
import { tourEvent } from '../../tour/store'
import { useInvest } from '../../lib/investData'
import { supabase } from '../../lib/supabase'
import { rpc, useCached } from '../../lib/cache'
import { errorText } from '../../lib/api'
import { cents, money, newKey, parseAmount, sydWhen } from '../../lib/invest'
import { Icon, Sheet, useUi } from '../../components/rd'
import { ExampleLine } from '../../components/ExampleLine'
import { LICENSED } from '../../lib/app'
import { Field } from '../../components/ui'
import { useAmountCheck, useSafety } from './checks'
import type { TeenLite } from '../../lib/familyData'
import { TRANSFER_TO, asksDetails, bsbText, setAccount, useAccount, type AccountState } from '../../lib/account'

export type DepositStatus = 'requested' | 'pending' | 'cleared' | 'failed'
export type WithdrawalStatus = 'requested' | 'pending' | 'paid' | 'failed'
export interface Deposit { id: string; teen_id: string; method: 'payto' | 'bank_transfer'; source: 'parent' | 'steady_plan'; amount: number; status: DepositStatus; reference: string; requested_at: string; cleared_at: string | null; failed_at: string | null; fail_reason: string | null }
export interface Withdrawal { id: string; teen_id: string; amount: number; status: WithdrawalStatus; account_name: string; bsb: string; account_last3: string; requested_at: string; paid_at: string | null; failed_at: string | null; fail_reason: string | null; hold?: string | null }

export const METHOD: Record<Deposit['method'], string> = { payto: 'PayTo', bank_transfer: 'Bank transfer' }
export const DEP_STATUS: Record<DepositStatus, string> = { requested: 'Requested', pending: 'Pending', cleared: 'Cleared', failed: 'Failed' }
export const WD_STATUS: Record<WithdrawalStatus, string> = { requested: 'Requested', pending: 'Pending', paid: 'Paid', failed: 'Failed' }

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

type DepositResult = Deposit & { free_cash: number; verified: boolean; agreement?: { status: 'awaiting' | 'active' | 'paused'; max_amount: number } | null }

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
  const large = useAmountCheck()
  useLayoutEffect(() => { if (open) { setKey(newKey()); setErr(''); a.reset(); setDone(null) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const ok = a.n > 0 && a.n < 1e9
  const problem = !a.typed ? '' : !(a.n > 0) ? 'Enter an amount in dollars, like 250 or 99.50.' : a.n >= 1e9 ? 'That is more than one payment can hold. Add it in parts, or contact us from Help.' : ''
  const ask = asksDetails(acct)
  const needBank = method === 'payto' && acct && !acct.demo && ask && !acct.bank
  // Only the documents are needed first, so say it before an amount is typed.
  const needDocs = !!acct && !ask && !acct.complete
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

  const title = done ? (done.status === 'cleared' ? 'Money added' : done.status === 'failed' ? 'Payment didn’t go through' : done.method === 'bank_transfer' ? (LICENSED ? 'Make the transfer' : 'How a transfer works') : LICENSED ? 'Payment on its way' : 'Example payment') : 'Add money'
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <ExampleLine />
      {needDocs && !done ? (
        <div id="money-docs">
          <p style={{ marginTop: 0 }}><b>First, read and accept our documents.</b> They say how the account works, what it costs and how we look after your information. It takes about 5 minutes, once.</p>
          <Link className="b pri wide" to="/parent/open?then=money" onClick={onClose}>Read the documents</Link>
          <button type="button" className="b ghost wide" onClick={onClose}>Not now</button>
        </div>
      ) : done ? (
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
          {!LICENSED && done.status === 'cleared' && <p className="center hint" id="example-payment">Example payment recorded. No money has left your bank.</p>}
          {done.status === 'failed' && <p className="err" role="alert">{done.fail_reason ?? 'The bank declined this payment. Nothing was taken.'}</p>}
          {done.method === 'bank_transfer' && (done.status === 'requested' || done.status === 'pending') && (
            <>
              {LICENSED ? <p className="muted" style={{ marginTop: 0 }}>Transfer {money(done.amount)} from your bank to:</p>
                : <p className="note warn" id="dont-transfer"><span><b>Please don’t send any money.</b> These are example details, to show how it will work.</span></p>}
              <div className="facts card" id="transfer-details">
                <div className="wide"><span>Account name</span><b>{TRANSFER_TO.name}</b></div>
                <div><span>BSB</span><b>{TRANSFER_TO.bsb}</b></div>
                <div><span>Account number</span><b>{TRANSFER_TO.account}</b></div>
                <div className="wide"><span>Reference (so we know it's for {teen.nickname})</span><b>{done.reference}</b></div>
              </div>
              {LICENSED && <p className="hint">It goes into {teen.nickname}'s cash account once it arrives, usually within a business day.</p>}
            </>
          )}
          {done.method === 'payto' && done.status === 'requested' && done.agreement?.status === 'awaiting' && (
            <p className="note info" id="payto-approve"><span><b>{LICENSED ? 'Now approve it in your banking app.' : 'Next, you’d approve it in your banking app.'}</b> The request is for a PayTo agreement of up to {money(Number(done.agreement.max_amount))} each time. {LICENSED ? 'The money moves as soon as you approve, and you only do this once.' : 'This is an example: no request reaches your bank and no money leaves it.'}</span></p>
          )}
          {done.method === 'payto' && done.status === 'pending' && (
            <p className="hint center">{done.verified ? (LICENSED ? 'Your bank is sending it now. It usually clears within a minute.' : 'This is an example payment. No money leaves your bank.') : `This is held until the account is fully open (your identity check and ${teen.nickname}’s details), then it goes into the cash account.`}</p>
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
                <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => { setMethod(m); setErr('') }}>{METHOD[m]}</button>
              ))}
            </div>
          </fieldset>
          <p className="hint" style={{ marginTop: 0 }}>{method === 'payto'
            ? !ask ? 'PayTo takes money straight from a bank account. This one is an example, so nothing leaves your bank and we don’t need its details.' : acct?.bank ? `From ${acct.bank.account_name} · BSB ${bsbText(acct.bank.bsb)} · ending ${acct.bank.account_last3}. The first time, you approve it in your banking app.` : `PayTo ${LICENSED ? 'takes' : 'will take'} the money straight from your bank account. Add your bank account first.`
            : ask ? 'You transfer the money from your bank. We show you the details next.' : 'You’d transfer the money from your bank. We show you how that looks next. Please don’t send any.'}</p>
          {!acct?.own_name && <p className="hint" id="gift-line">Money you add is a gift to {teen.nickname}. It’s theirs, and you look after it.</p>}
          <Keypad a={a} describedBy="addmoney-after addmoney-hint" onEnter={() => { if (ok) large.ask(a.n, () => void add()) }} />
          <p className="center am-after" id="addmoney-after" aria-live="polite">Cash account now {money(free)}</p>
          <p className={problem ? 'err' : 'hint'} id="addmoney-hint" role={problem ? 'alert' : undefined}>{problem || `It goes into ${teen.nickname}'s cash account, ready to invest.`}</p>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="button" className="b pri wide" id="addmoney-go" data-net disabled={busy || (!ok && !needBank)} onClick={() => (needBank ? setBank(true) : large.ask(a.n, () => void add()))}>
            {busy ? 'Sending…' : needBank ? 'Add your bank account' : ok ? `Add ${money(a.n)}` : 'Add'}
          </button>
        </>
      )}
      <BankSheet open={bank} onClose={() => { setBank(false); setErr('') }} />
      {large.sheet}
    </Sheet>
  )
}

/* ------------------------------------------------------------------ Withdraw */

const PURPOSES = ['School or study', 'Health', 'A trip or activity', 'Savings in their own name']

export function WithdrawSheet({ open, onClose, teen, onDone }: { open: boolean; onClose: () => void; teen: TeenLite; onDone?: () => void }) {
  const inv = useInvest()
  const { say } = useUi()
  const { acct } = useAccount()
  const w = inv.wallets[teen.id]
  const free = w?.free_cash ?? 0
  const a = useAmount()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [done, setDone] = useState<Withdrawal | null>(null)
  const [key, setKey] = useState(newKey)
  const [bank, setBank] = useState(false)
  const [why, setWhy] = useState('')
  const [other, setOther] = useState('')
  const large = useAmountCheck()
  useLayoutEffect(() => { if (open) { setKey(newKey()); setErr(''); a.reset(); setDone(null); setWhy(''); setOther('') } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  // The money belongs to the teen, so a parent says what it's for. A young adult's own account isn't asked.
  const trust = !acct?.own_name
  const purpose = why === 'other' ? other.trim() : why
  const ok = a.n > 0 && a.n <= free && (!trust || purpose.length > 1)
  const problem = !a.typed ? '' : !(a.n > 0) ? 'Enter an amount in dollars.' : a.n > free ? `The cash account has ${money(free)} free to withdraw.` : ''
  const ask = asksDetails(acct)
  const canPay = !!acct?.bank || !ask
  const teenOpen = !ask || !!acct?.teens.find((t) => t.teen_id === teen.id)?.tfn_choice
  const { data: safety } = useSafety(open && !!acct && !acct.demo, open ? key : '')
  const blocked = !acct ? '' : safety?.frozen ? 'Money out is frozen, so nothing can be withdrawn. You can unfreeze it in Money in and out.' : safety?.withdraw_from ? `Your bank account changed, so withdrawals start again on ${sydWhen(safety.withdraw_from)}. This keeps your money safe.` : acct.demo ? 'The demo family can’t withdraw money.' : !ask ? (acct.complete ? '' : 'Read and accept our documents first, in Account, Investment account.') : acct.identity !== 'verified' ? 'Withdrawals open once your identity check is complete.'
    : !teenOpen ? `Withdrawals open once ${teen.nickname}’s account details are complete.` : ''
  const go = async () => {
    if (!ok || busy || blocked) return
    if (!canPay) { setBank(true); return }
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('request_withdrawal', { p_teen: teen.id, p_amount: a.n, p_idempotency_key: key, ...(trust ? { p_purpose: purpose } : {}) })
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
      <ExampleLine />
      {done ? (
        <div className="am-done" id="withdraw-result">
          <p className="am-big">{money(done.amount)}</p>
          <p className="center"><span className={`pill st-${done.status}`}>{WD_STATUS[done.status]}</span></p>
          <p className="center muted">{ask ? `To ${done.account_name} · BSB ${bsbText(done.bsb)} · ending ${done.account_last3}. ` : ''}{done.hold ? 'We’re checking this one before it leaves, because it’s large and some of your details changed recently. It usually takes less than a business day.' + (LICENSED ? '' : ' This is an example. No money is sent to your bank.') : LICENSED ? 'It usually arrives within 1–2 business days.' : 'This is an example. No money is sent to your bank.'}</p>
          <button type="button" className="b pri wide" onClick={onClose}>Done</button>
        </div>
      ) : blocked ? (
        <>
          <p id="withdraw-blocked">{blocked}</p>
          <button type="button" className="b pri wide" onClick={onClose}>OK</button>
        </>
      ) : (
        <>
          <p className="hint" style={{ marginTop: 0 }}>{!ask ? 'This shows how taking money out will work. No money is sent to your bank.' : acct?.bank ? `To ${acct.bank.account_name} · BSB ${bsbText(acct.bank.bsb)} · ending ${acct.bank.account_last3}.` : 'Money goes to your nominated bank account. Add it first.'}</p>
          <Keypad a={a} describedBy="withdraw-after withdraw-hint" onEnter={() => { if (ok) large.ask(a.n, () => void go()) }} />
          <p className="center am-after" id="withdraw-after" aria-live="polite">Free to withdraw: {money(free)}</p>
          <p className={problem ? 'err' : 'hint'} id="withdraw-hint" role={problem ? 'alert' : undefined}>{problem || (w?.settling_cash ? `Only free cash can be withdrawn. ${money(w.settling_cash)} from a sale is still settling.` : 'Only cash that isn’t invested can be withdrawn.')}</p>
          {trust && canPay && <>
            <label className="fld" htmlFor="withdraw-why"><span>What is it for?</span></label>
            <select id="withdraw-why" value={why} onChange={(e) => setWhy(e.target.value)}>
              <option value="">Choose one</option>
              {PURPOSES.map((p) => <option key={p} value={p.toLowerCase()}>{p}</option>)}
              <option value="other">Something else for {teen.nickname}</option>
            </select>
            {why === 'other' && <Field label={`What will it pay for?`}>{({ id }) => <input id={id} value={other} maxLength={120} onChange={(e) => setOther(e.target.value)} />}</Field>}
            <p className="hint" id="withdraw-trust">This money belongs to {teen.nickname}, so take it out only for them, not for things you’d pay for anyway, like food and housing. We keep your answer with the record.</p>
          </>}
          {err && <p className="err" role="alert">{err}</p>}
          <button type="button" className="b pri wide" id="withdraw-go" data-net disabled={busy || (!ok && canPay)} onClick={() => (canPay ? large.ask(a.n, () => void go()) : setBank(true))}>{busy ? 'Sending…' : !canPay ? 'Add your bank account' : ok ? `Withdraw ${money(a.n)}` : 'Withdraw'}</button>
        </>
      )}
      <BankSheet open={bank} onClose={() => setBank(false)} />
      {large.sheet}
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
      {acct?.bank && <p className="note info" id="bank-change-note">You’ll need your authenticator code. After a change, withdrawals wait 24 hours, and your PayTo agreements need approving again.</p>}
      <Field label="Account name">{({ id }) => <input id={id} value={name} maxLength={60} autoComplete="cc-name" onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="BSB">{({ id }) => <input id={id} value={bsb} inputMode="numeric" autoComplete="off" maxLength={7} onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 6); setBsb(d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d) }} />}</Field>
      <Field label="Account number">{({ id }) => <input id={id} value={num} inputMode="numeric" autoComplete="off" maxLength={10} onChange={(e) => setNum(e.target.value.replace(/\D/g, '').slice(0, 10))} />}</Field>
      {err && <p className="err" role="alert">{err}</p>}
      <button type="button" className="b pri wide" id="bank-save" data-net disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save bank account'}</button>
    </Sheet>
  )
}


/* ------------------------------------------------------------------ order fee */

/** The fee for an "Invest now" order, by today's fee settings (the same sum the server uses). */
export function useOrderFee() {
  const { data } = useCached<{ now: { flat: unknown; percent: unknown } }>('fees_now', () => rpc('fees_now'))
  const f = data?.now ? { flat: Number(data.now.flat), percent: Number(data.now.percent) } : null
  return (amount: number) => ({ fee: f ? cents(f.flat + (amount * f.percent) / 100) : 0, label: 'Fee', ready: !!f })
}
