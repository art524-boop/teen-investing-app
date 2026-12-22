// Stage 14: the investment account (details, bank account, identity), money in and out, and
// statements: trade confirmations, monthly statements and the annual tax summary (each one
// viewable here and downloadable as a PDF).
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams } from '../../lib/router'
import { Flow, Icon, Sheet, useBack } from '../../components/rd'
import { Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useInvest } from '../../lib/investData'
import { KIND, longDate, money, unitsFull } from '../../lib/invest'
import { IDENTITY_TEXT, bsbText, setAccount, useAccount, type AccountState } from '../../lib/account'
import { makePdf, downloadPdf, type PdfLine } from '../../lib/pdf'
import { AddMoneySheet, BankSheet, DEP_STATUS, METHOD, WD_STATUS, WithdrawSheet, useMoneyMoves } from './cash'
import { PShell, useTeen } from './common'
import { APP_NAME } from '../../lib/app'

const ISSUER = '[Licensee name] (AFSL [number])'

/* ------------------------------------------------------------------ investment account */

export function InvestingAccount() {
  const back = useBack('/parent')
  const { acct, error } = useAccount()
  const [bank, setBank] = useState(false)
  const [tfnFor, setTfnFor] = useState<string | null>(null)
  if (!acct) return <Flow side="parent" title="Investment account" onBack={back}>{error ? <p className="err" role="alert">{error}</p> : <Spinner />}</Flow>
  const row = (label: string, value: ReactNode, action?: ReactNode, id?: string) => (
    <li className="row-static" id={id}><span className="grow"><span className="muted" style={{ display: 'block', fontSize: 13 }}>{label}</span><b>{value}</b></span>{action}</li>
  )
  return (
    <Flow side="parent" title="Investment account" onBack={back}>
      {!acct.complete && (
        <div className="card gold" id="finish-card-account">
          <b>Finish setting up your account</b>
          <p className="muted" style={{ margin: '4px 0 8px' }}>A few steps are left.</p>
          <Link className="b pri wide" to="/parent/open">Continue</Link>
        </div>
      )}
      <h2>Identity</h2>
      <ul className="rows card">
        {row('Identity check', IDENTITY_TEXT[acct.identity], undefined, 'identity-row')}
        {acct.identity_at && row(acct.identity === 'verified' ? 'Confirmed on' : 'Last update', longDate(acct.identity_at))}
        {acct.identity_reason && row('Note', acct.identity_reason)}
        {acct.parent && row('Your name', [acct.parent.legal_first_name, acct.parent.legal_middle_names, acct.parent.legal_last_name].filter(Boolean).join(' '),
          <Link className="b sm ghost" to="/parent/open?step=you">Change</Link>)}
      </ul>
      <h2>Accounts</h2>
      <ul className="rows card">
        {acct.teens.map((t) => row(t.nickname, t.account_name ?? 'Details not added yet', <Link className="b sm ghost" to="/parent/open?step=teens" aria-label={`Change ${t.nickname}'s details`}>Change</Link>, `acct-${t.teen_id}`))}
        {acct.teens.map((t) => row(`${t.nickname}'s tax file number`, t.tfn_choice === 'provided' ? 'Will be provided' : t.tfn_choice === 'not_provided' ? 'Not provided' : 'Not chosen yet',
          <button type="button" className="b sm ghost" onClick={() => setTfnFor(t.teen_id)} aria-label={`Change ${t.nickname}'s TFN choice`}>Change</button>))}
        {!acct.teens.length && row('Accounts', 'Add a teen to open an account for them.', <Link className="b sm ghost" to="/parent/add-teen">Add</Link>)}
      </ul>
      <h2>Bank account</h2>
      <ul className="rows card">
        {row('Nominated account', acct.bank ? `${acct.bank.account_name} · BSB ${bsbText(acct.bank.bsb)} · ending ${acct.bank.account_last3}` : 'Not added yet',
          <button type="button" className="b sm ghost" id="bank-edit" onClick={() => setBank(true)}>{acct.bank ? 'Change' : 'Add'}</button>, 'bank-row')}
      </ul>
      <p className="hint">PayTo takes money from this account and withdrawals go to it. We keep only the name, BSB and last 3 digits.</p>
      <h2>Documents you accepted</h2>
      <ul className="rows card">
        {acct.documents.map((d) => row(`${d.title} (version ${d.version})`, d.accepted_at ? `Accepted ${longDate(d.accepted_at)}` : 'Not accepted yet', <Link className="b sm ghost" to={`/legal/${d.kind}`}>Read</Link>))}
      </ul>
      <ul className="rows card">
        <li><Link className="row-link" to="/parent/invest/money"><span className="grow"><b>Money in and out</b></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/parent/statements"><span className="grow"><b>Statements and confirmations</b></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/parent/account/own-name"><span className="grow"><b>When your teen turns 18</b></span><Icon n="chev" size={18} /></Link></li>
      </ul>
      <BankSheet open={bank} onClose={() => setBank(false)} />
      <TfnSheet acct={acct} teenId={tfnFor} onClose={() => setTfnFor(null)} />
    </Flow>
  )
}

function TfnSheet({ acct, teenId, onClose }: { acct: AccountState; teenId: string | null; onClose: () => void }) {
  const t = acct.teens.find((x) => x.teen_id === teenId)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const pick = async (choice: 'provided' | 'not_provided') => {
    if (!t) return
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('save_tfn_choice', { p_teen: t.teen_id, p_choice: choice })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    setAccount(data as AccountState); onClose()
  }
  return (
    <Sheet open={!!t} onClose={onClose} title={t ? `${t.nickname}'s tax file number` : 'Tax file number'}>
      <p className="muted" style={{ marginTop: 0 }}>We don't store the number, only whether one has been provided.</p>
      {err && <p className="err" role="alert">{err}</p>}
      <button type="button" className="b pri wide" disabled={busy} onClick={() => void pick('provided')}>I’ll provide it</button>
      <button type="button" className="b wide" style={{ marginTop: 8 }} disabled={busy} onClick={() => void pick('not_provided')}>Don’t provide a TFN</button>
    </Sheet>
  )
}

/** "When your teen turns 18": the parent's side of moving the account into the teen's name. */
export function OwnNameParent() {
  const back = useBack('/parent/account/investing')
  return (
    <Flow side="parent" title="When your teen turns 18" onBack={back}>
      <p>You hold each account for your teen as trustee. When your teen turns 18, the account can move into their own name.</p>
      <ol>
        <li>Your teen confirms their identity and their own contact details.</li>
        <li>They accept the account documents themselves.</li>
        <li>The investments move into their name. Moving them isn't a sale.</li>
      </ol>
      <p className="hint">We'll remind you both before your teen's 18th birthday. Moving an account may have tax effects; a registered tax agent can explain them for your situation.</p>
    </Flow>
  )
}

/* ------------------------------------------------------------------ money in and out */

export function MoneyPage() {
  const teen = useTeen()
  const inv = useInvest()
  const moves = useMoneyMoves(teen?.id)
  const [add, setAdd] = useState(false)
  const [out, setOut] = useState(false)
  const { reload } = moves
  const rows = useMemo(() => {
    type R = { id: string; at: string; title: string; sub: string; amount: string; status: string; st: string }
    const r: R[] = []
    for (const d of moves.deposits ?? []) r.push({ id: d.id, at: d.requested_at, title: d.source === 'steady_plan' ? 'Steady plan money' : `Added by ${METHOD[d.method]}`, sub: d.status === 'failed' && d.fail_reason ? d.fail_reason : `Reference ${d.reference}`, amount: `+${money(d.amount)}`, status: DEP_STATUS[d.status], st: d.status })
    for (const w of moves.withdrawals ?? []) r.push({ id: w.id, at: w.requested_at, title: 'Withdrawal', sub: w.status === 'failed' && w.fail_reason ? w.fail_reason : `To ${w.account_name} · ending ${w.account_last3}`, amount: `−${money(w.amount)}`, status: WD_STATUS[w.status], st: w.status })
    return r.sort((a, b) => b.at.localeCompare(a.at))
  }, [moves.deposits, moves.withdrawals])
  if (!teen) return <PShell title="Money in and out"><Spinner /></PShell>
  const w = inv.wallets[teen.id]
  return (
    <PShell title="Money in and out" sub={teen.nickname}>
      <p><Link to="/parent/invest">← Invest</Link></p>
      <div className="card" id="cash-card">
        <div className="facts">
          <div><span>Cash account (free to invest)</span><b>{money(w?.free_cash ?? 0)}</b></div>
          <div><span>Saved for the steady plan</span><b>{money(w?.steady_cash ?? 0)}</b></div>
        </div>
        <div className="row gap" style={{ marginTop: 12 }}>
          <button type="button" className="b pri" id="money-add" onClick={() => setAdd(true)}>Add money</button>
          <button type="button" className="b" id="money-withdraw" onClick={() => setOut(true)}>Withdraw</button>
        </div>
      </div>
      {moves.error && <p className="err" role="alert">{moves.error}</p>}
      {!moves.deposits && !moves.error && <Spinner />}
      {moves.deposits && !rows.length && <p className="muted">No money in or out yet.</p>}
      {!!rows.length && (
        <ul className="rows card" id="money-moves">
          {rows.map((r) => (
            <li key={r.id} className="row-static">
              <span className="grow"><b>{r.title}</b><span className="muted" style={{ display: 'block', fontSize: 13 }}>{longDate(r.at)} · {r.sub}</span></span>
              <span style={{ textAlign: 'right' }}><b>{r.amount}</b><br /><span className={`pill st-${r.st}`}>{r.status}</span></span>
            </li>
          ))}
        </ul>
      )}
      <AddMoneySheet open={add} onClose={() => { setAdd(false); void reload() }} teen={teen} />
      <WithdrawSheet open={out} onClose={() => { setOut(false); void reload() }} teen={teen} onDone={() => void reload()} />
    </PShell>
  )
}

/* ------------------------------------------------------------------ statements */

const ymOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const monthName = (ym: string) => new Intl.DateTimeFormat('en-AU', { month: 'long', year: 'numeric' }).format(new Date(`${ym}-15T12:00:00`))
const fyOf = (d: Date) => (d.getMonth() >= 6 ? d.getFullYear() + 1 : d.getFullYear())

export function Statements() {
  const teen = useTeen()
  const inv = useInvest()
  const [more, setMore] = useState(false)
  if (!teen) return <PShell title="Statements"><Spinner /></PShell>
  const start = new Date(teen.created_at)
  const now = new Date()
  const months: string[] = []
  for (let d = new Date(now.getFullYear(), now.getMonth(), 1); d >= new Date(start.getFullYear(), start.getMonth(), 1); d.setMonth(d.getMonth() - 1)) months.push(ymOf(d))
  const fys: number[] = []
  for (let y = fyOf(now); y >= fyOf(start); y--) fys.push(y)
  const filled = inv.orders.filter((o) => o.teen_id === teen.id && o.status === 'filled' && o.filled_at).sort((a, b) => (b.filled_at ?? '').localeCompare(a.filled_at ?? ''))
  const shown = more ? filled : filled.slice(0, 5)
  const link = (to: string, title: string, sub?: string) => (
    <li key={to}><Link className="row-link" to={to}><span className="grow"><b>{title}</b>{sub && <span className="muted one">{sub}</span>}</span><Icon n="chev" size={18} /></Link></li>
  )
  return (
    <PShell title="Statements" sub={teen.nickname}>
      <p><Link to="/parent/invest">← Invest</Link></p>
      <h2>Monthly statements</h2>
      <ul className="rows card" id="month-list">{months.map((m, i) => link(`/parent/statements/month/${teen.id}/${m}`, monthName(m), i === 0 ? 'This month so far' : undefined))}</ul>
      <h2>Tax summaries</h2>
      <ul className="rows card" id="tax-list">{fys.map((y, i) => link(`/parent/statements/tax/${teen.id}/${y}`, `Financial year ${y - 1}–${String(y).slice(2)}`, i === 0 ? 'This year so far' : undefined))}</ul>
      <h2>Trade confirmations</h2>
      {!filled.length && <p className="muted">A confirmation appears here for each order once it buys.</p>}
      {!!filled.length && <ul className="rows card" id="tc-list">{shown.map((o) => link(`/parent/statements/confirmation/${o.id}`, `${KIND[o.kind]} · ${money(o.amount)}`, longDate(o.filled_at!)))}</ul>}
      {filled.length > 5 && !more && <button type="button" className="b ghost wide" onClick={() => setMore(true)}>Show all {filled.length}</button>}
    </PShell>
  )
}

/* ------------------------------------------------------------------ one document */

interface Holding { etf_code: string; name: string; units: number; cost: number; price: number | null; value: number }
interface Confirmation { number: string; kind: 'now' | 'steady' | 'milestone'; account_name: string | null; nickname: string; placed_at: string; filled_at: string; settles_on: string; broker_ref: string; amount: number; fee: number; total: number; lines: { etf_code: string; name: string; units: number; price: number; amount: number }[] }
interface MonthStatement { account_name: string | null; nickname: string; reference: string; from: string; to: string; made_on: string; opening_value: number; closing_value: number; put_in_total: number; cash_now: number | null; deposits: { date: string; method: string; source: string; amount: number; status: string }[]; withdrawals: { date: string; amount: number; status: string; to: string }[]; orders: { date: string; kind: 'now' | 'steady' | 'milestone'; number: string; order_id: string; amount: number; fee: number; funds: string }[]; fees: number; holdings: Holding[] }
interface TaxSummary { account_name: string | null; nickname: string; reference: string; fy: number; from: string; to: string; complete: boolean; made_on: string; deposits_total: number; withdrawals_total: number; purchases: { etf_code: string; name: string; amount: number; units: number }[]; fees: number; distributions: unknown[]; sales: unknown[]; holdings: Holding[] }

type DocData = { type: 'confirmation'; d: Confirmation } | { type: 'month'; d: MonthStatement } | { type: 'tax'; d: TaxSummary }

const n = (x: unknown) => Number(x ?? 0)

/** Section lines for both the screen and the PDF, so the two always match. */
function docLines(doc: DocData): { title: string; file: string; lines: PdfLine[] } {
  const L: PdfLine[] = []
  const head = (title: string, sub: string[]) => {
    L.push({ text: APP_NAME, size: 9, muted: true }, { text: title, size: 18, bold: true, gap: 2 })
    sub.forEach((s) => L.push({ text: s, size: 10 }))
    L.push({ rule: true, gap: 6 })
  }
  const sec = (t: string) => L.push({ text: t, size: 12, bold: true, gap: 10 })
  const kv = (k: string, v: string, bold = false) => L.push({ text: k, right: v, bold })
  const holdings = (hs: Holding[]) => {
    if (!hs.length) { L.push({ text: 'No investments held.', muted: true }); return }
    hs.forEach((h) => L.push({ text: `${h.etf_code} · ${h.name} · ${unitsFull(n(h.units))} units${h.price != null ? ` at ${money(n(h.price))}` : ''}`, right: money(n(h.value)) }))
    kv('Total', money(hs.reduce((a, h) => a + n(h.value), 0)), true)
  }
  if (doc.type === 'confirmation') {
    const c = doc.d
    head('Trade confirmation', [`Confirmation ${c.number}`, `Account: ${c.account_name ?? 'Not opened yet'}`])
    sec('Order')
    kv('Order type', KIND[c.kind])
    kv('Placed', longDate(c.placed_at))
    kv('Bought (trade date)', longDate(c.filled_at))
    kv('Settlement date', longDate(c.settles_on))
    kv('Broker reference', c.broker_ref)
    sec('What was bought')
    c.lines.forEach((l) => L.push({ text: `${l.etf_code} · ${l.name}: ${unitsFull(n(l.units))} units at ${money(n(l.price))}`, right: money(n(l.amount)) }))
    kv('Amount invested', money(n(c.amount)))
    kv('Brokerage fee', money(n(c.fee)))
    kv('Total paid from the cash account', money(n(c.total)), true)
    return { title: `Trade confirmation ${c.number}`, file: `trade-confirmation-${c.number}.pdf`, lines: L }
  }
  if (doc.type === 'month') {
    const s = doc.d
    const name = monthName(s.from.slice(0, 7))
    // Until the month is over the figures are as at today, not the end of the month.
    const over = s.made_on > s.to
    head(`Monthly statement: ${name}`, [`Account: ${s.account_name ?? 'Not opened yet'}`, `Reference ${s.reference} · ${longDate(s.from)} to ${longDate(s.to)}`, ...(over ? [] : ['This month isn’t over yet, so these figures may change.'])])
    sec('Summary')
    kv('Value at the start of the month', money(n(s.opening_value)))
    kv(over ? 'Value at the end of the month' : `Value on ${longDate(s.made_on)}`, money(n(s.closing_value)), true)
    kv('Money put in since the account opened', money(n(s.put_in_total)))
    if (s.cash_now != null) kv('Cash account today', money(n(s.cash_now)))
    kv('Fees this month', money(n(s.fees)))
    sec('Money in')
    if (!s.deposits.length) L.push({ text: 'None this month.', muted: true })
    s.deposits.forEach((d) => L.push({ text: `${longDate(d.date)} · ${d.source === 'steady_plan' ? 'Steady plan' : METHOD[d.method as 'payto' | 'bank_transfer']} · ${DEP_STATUS[d.status as 'cleared']}`, right: money(n(d.amount)) }))
    sec('Money out')
    if (!s.withdrawals.length) L.push({ text: 'None this month.', muted: true })
    s.withdrawals.forEach((w) => L.push({ text: `${longDate(w.date)} · ${w.to} · ${WD_STATUS[w.status as 'paid']}`, right: money(n(w.amount)) }))
    sec('Orders')
    if (!s.orders.length) L.push({ text: 'None this month.', muted: true })
    s.orders.forEach((o) => L.push({ text: `${longDate(o.date)} · ${KIND[o.kind]} · ${o.funds} · ${o.number}${n(o.fee) ? ` · fee ${money(n(o.fee))}` : ''}`, right: money(n(o.amount)) }))
    sec(over ? 'Investments held at the end of the month' : `Investments held on ${longDate(s.made_on)}`)
    holdings(s.holdings)
    return { title: `Monthly statement ${name}`, file: `statement-${s.from.slice(0, 7)}.pdf`, lines: L }
  }
  const t = doc.d
  const fy = `${t.fy - 1}–${String(t.fy).slice(2)}`
  head(`Annual tax summary: ${fy}`, [`Account: ${t.account_name ?? 'Not opened yet'}`, `Reference ${t.reference} · ${longDate(t.from)} to ${longDate(t.to)}`, ...(t.complete ? [] : ['This financial year isn’t over yet, so these figures may change.'])])
  sec('Income')
  kv('Fund distributions', money(0))
  L.push({ text: 'No distributions were paid in this period.', muted: true })
  sec('Capital gains')
  kv('Units sold', 'None')
  L.push({ text: 'No units were sold, so there are no capital gains or losses to report.', muted: true })
  sec('Money in and out')
  kv('Money added', money(n(t.deposits_total)))
  kv('Money withdrawn', money(n(t.withdrawals_total)))
  kv('Fees paid', money(n(t.fees)))
  sec('Units bought (your cost base)')
  if (!t.purchases.length) L.push({ text: 'None this year.', muted: true })
  t.purchases.forEach((p) => L.push({ text: `${p.etf_code} · ${p.name} · ${unitsFull(n(p.units))} units`, right: money(n(p.amount)) }))
  sec(`Investments held on ${longDate(t.complete ? t.to : t.made_on)}`)
  holdings(t.holdings)
  L.push({ text: 'This summary is general information to help with a tax return. It isn’t tax advice. A registered tax agent can help with your situation.', size: 9, muted: true, gap: 12 })
  return { title: `Tax summary ${fy}`, file: `tax-summary-${t.fy}.pdf`, lines: L }
}

export function StatementView({ type }: { type: DocData['type'] }) {
  const params = useParams()
  const back = useBack('/parent/statements')
  const [doc, setDoc] = useState<DocData | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    const call = type === 'confirmation' ? supabase.rpc('trade_confirmation', { p_order: params.id })
      : type === 'month' ? supabase.rpc('monthly_statement', { p_teen: params.teen, p_month: `${params.ym}-01` })
        : supabase.rpc('tax_summary', { p_teen: params.teen, p_fy: Number(params.fy) })
    call.then(({ data, error: e }) => {
      if (!live) return
      if (e) setError(errorText(e))
      else setDoc({ type, d: data } as DocData)
    })
    return () => { live = false }
  }, [type, params.id, params.teen, params.ym, params.fy])
  const out = doc ? docLines(doc) : null
  const made = doc ? (doc.type === 'confirmation' ? doc.d.filled_at : doc.d.made_on) : ''
  const footer = `Issued by ${ISSUER}. Made ${made ? longDate(made) : ''}. General information, not advice.`
  return (
    <Flow side="parent" title={out?.title ?? 'Statement'} onBack={back}
      footer={out && <button type="button" className="b pri wide" id="pdf-download" onClick={() => downloadPdf(makePdf(out.lines, footer), out.file)}>Download PDF</button>}>
      {error && <p className="err" role="alert">{error}</p>}
      {!doc && !error && <Spinner />}
      {out && (
        <div className="card statement" id="statement">
          {out.lines.map((l, i) => l.rule ? <hr key={i} /> : (
            <div key={i} className={`st-line ${l.bold ? 'st-bold' : ''} ${l.muted ? 'muted' : ''}`} style={{ fontSize: l.size && l.size > 11 ? (l.size >= 18 ? 20 : 16) : undefined, marginTop: l.gap ? l.gap : undefined }}>
              <span>{l.text}</span>{l.right && <span className="num">{l.right}</span>}
            </div>
          ))}
          <p className="hint" style={{ marginTop: 16 }}>{footer}</p>
        </div>
      )}
    </Flow>
  )
}

export function MonthStatement() { return <StatementView type="month" /> }
export function TaxSummaryView() { return <StatementView type="tax" /> }
export function ConfirmationView() { return <StatementView type="confirmation" /> }

