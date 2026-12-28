// Stage 14: the investment account (details, bank account, identity), money in and out, and
// statements: trade confirmations, monthly statements and the annual tax summary (each one
// viewable here and downloadable as a PDF).
import { Pic } from '../../art/Art'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from '../../lib/router'
import { Flow, Icon, RowsLoading, Sheet, useBack, useMore, Cols } from '../../components/rd'
import { Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useInvest } from '../../lib/investData'
import { KIND, longDate, money, unitPrice, unitsFull, type OrderKind } from '../../lib/invest'
import { IDENTITY_TEXT, NOT_ASKED, asksDetails, bsbText, setAccount, useAccount, type AccountState } from '../../lib/account'
import { makePdf, downloadPdf, type PdfLine } from '../../lib/pdf'
import { BankSheet, DEP_STATUS, METHOD, WD_STATUS } from './cash'
import { PShell, useTeen } from './common'
import { APP_NAME, EXAMPLE_LINE, LICENSED } from '../../lib/app'
import { sydDay } from '../../lib/stats'

/** Filled in when "licensed" is switched on in app.config.json. */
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
          <p className="muted" style={{ margin: '4px 0 8px' }}>{asksDetails(acct) ? 'A few steps are left.' : 'Read and accept the documents. It takes about 5 minutes.'}</p>
          <Link className="b pri wide" to="/parent/open">Continue</Link>
        </div>
      )}
      {!asksDetails(acct) && <>
        <h2>Accounts</h2>
        <ul className="rows card">
          {acct.teens.map((t) => row(t.nickname, t.account_name?.replace(' ATF ', ', in trust for ') ?? t.nickname, undefined, `acct-${t.teen_id}`))}
          {!acct.teens.length && row('Accounts', 'Add a teen to open an account for them.', <Link className="b sm ghost" to="/parent/add-teen">Add</Link>)}
        </ul>
        <p className="hint" id="not-asked">{NOT_ASKED}</p>
      </>}
      {asksDetails(acct) && <><h2>Identity</h2>
      <ul className="rows card">
        {row('Identity check', IDENTITY_TEXT[acct.identity], undefined, 'identity-row')}
        {acct.identity_at && row(acct.identity === 'verified' ? 'Confirmed on' : 'Last update', longDate(acct.identity_at))}
        {acct.identity_reason && row('Note', acct.identity_reason)}
        {!['verified', 'not_started'].includes(acct.identity) && row('What to do', acct.identity === 'pending' || acct.identity === 'review' ? 'Nothing. We’ll tell you when it’s done.' : 'Check your details and send them again', <Link className="b sm" to="/parent/open?step=check" id="identity-next">Open</Link>)}
        {acct.parent && row('Your name', [acct.parent.legal_first_name, acct.parent.legal_middle_names, acct.parent.legal_last_name].filter(Boolean).join(' '),
          <Link className="b sm ghost" to="/parent/open?step=you">Change</Link>)}
      </ul>
      <h2>Accounts</h2>
      <ul className="rows card">
        {acct.teens.map((t) => row(t.nickname, t.account_name ?? 'Details not added yet', <Link className="b sm ghost" to="/parent/open?step=teens" aria-label={`Change ${t.nickname}'s details`}>Change</Link>, `acct-${t.teen_id}`))}
        {acct.teens.map((t) => row(`Tax file number for ${t.nickname}'s account`, t.tfn_choice === 'provided' ? 'Will be provided' : t.tfn_choice === 'not_provided' ? 'Not provided' : 'Not chosen yet',
          <button type="button" className="b sm ghost" onClick={() => setTfnFor(t.teen_id)} aria-label={`Change ${t.nickname}'s TFN choice`}>Change</button>))}
        {!acct.teens.length && row('Accounts', 'Add a teen to open an account for them.', <Link className="b sm ghost" to="/parent/add-teen">Add</Link>)}
      </ul>
      <h2>Bank account</h2>
      <ul className="rows card">
        {row('Nominated account', acct.bank ? `${acct.bank.account_name} · BSB ${bsbText(acct.bank.bsb)} · ending ${acct.bank.account_last3}` : 'Not added yet',
          <button type="button" className="b sm ghost" id="bank-edit" onClick={() => setBank(true)}>{acct.bank ? 'Change' : 'Add'}</button>, 'bank-row')}
      </ul>
      <p className="hint">PayTo takes money from this account and withdrawals go to it. We keep only the name, BSB and last 3 digits.</p></>}
      <h2>Documents you accepted</h2>
      <ul className="rows card">
        {acct.documents.map((d) => row(`${d.title} (version ${d.version})`, d.accepted_at ? `Accepted ${longDate(d.accepted_at)}` : 'Not accepted yet', <Link className="b sm ghost" to={`/legal/${d.kind}`}>Read</Link>))}
      </ul>
      <ul className="rows card">
        <li><Link className="row-link" to="/parent/invest/money"><span className="grow"><b>Money in and out</b></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/parent/statements"><span className="grow"><b>Statements and confirmations</b></span><Icon n="chev" size={18} /></Link></li>
        <li><Link className="row-link" to="/parent/documents"><span className="grow"><b>Your documents and what changed</b></span><Icon n="chev" size={18} /></Link></li>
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
    <Sheet open={!!t} onClose={onClose} title={t ? `Tax file number for ${t.nickname}'s account` : 'Tax file number'}>
      <p className="muted" style={{ marginTop: 0 }}>Whose number it is depends on how the account is held. We'll tell you which one before we ask for it. We don't ask for the number yet. We only save whether you plan to give one.</p>
      {err && <p className="err" role="alert">{err}</p>}
      <button type="button" className="b pri wide" disabled={busy} onClick={() => void pick('provided')}>I’ll provide it</button>
      <button type="button" className="b wide" style={{ marginTop: 8 }} disabled={busy} onClick={() => void pick('not_provided')}>Don’t provide a TFN</button>
    </Sheet>
  )
}

/* ------------------------------------------------------------------ statements */

const monthName = (ym: string) => new Intl.DateTimeFormat('en-AU', { month: 'long', year: 'numeric' }).format(new Date(`${ym}-15T12:00:00`))
const sydYm = (d: Date) => sydDay(d).slice(0, 7)
/** Every month (yyyy-mm) and financial year since the teen was added, newest first, in Sydney time. */
export function monthsOf(since: string): string[] {
  const from = sydYm(new Date(since)), out: string[] = []
  let [y, m] = sydYm(new Date()).split('-').map(Number)
  for (;;) {
    const ym = `${y}-${String(m).padStart(2, '0')}`
    if (ym < from) break
    out.push(ym)
    if (--m === 0) { m = 12; y-- }
  }
  return out
}
const fyOf = (ym: string) => Number(ym.slice(0, 4)) + (Number(ym.slice(5, 7)) >= 7 ? 1 : 0)
export const taxYearsOf = (since: string) => [...new Set(monthsOf(since).map(fyOf))]

export function Statements() {
  const teen = useTeen()
  const inv = useInvest()
  const all = teen ? monthsOf(teen.created_at) : []
  const [months, moreMonths] = useMore(all, 6, 12)
  if (!teen) return <PShell title="Statements"><Spinner /></PShell>
  const fys = taxYearsOf(teen.created_at)
  const filled = inv.orders.filter((o) => o.teen_id === teen.id && o.status === 'filled' && o.filled_at).sort((a, b) => (b.filled_at ?? '').localeCompare(a.filled_at ?? '')).slice(0, 5)
  const link = (to: string, title: string, sub?: string) => (
    <li key={to}><Link className="row-link" to={to}><span className="grow"><b>{title}</b>{sub && <span className="muted one">{sub}</span>}</span><Icon n="chev" size={18} /></Link></li>
  )
  return (
    <PShell title="Statements" sub={teen.nickname}>
      <p><Link className="backlink" to="/parent/invest">Invest</Link></p>
      <div className="helphead"><Pic n="orders" size={56} /><p className="muted">{teen.nickname}’s money, written down. Every month, every order and each tax year, ready to keep or print.</p></div>
      <Cols side={<>
        <h2 className="sec">Tax summaries</h2>
        <ul className="rows card" id="tax-list">{fys.map((y, i) => link(`/parent/statements/tax/${teen.id}/${y}`, `Financial year ${y - 1}–${String(y).slice(2)}`, i === 0 ? 'This year so far' : undefined))}</ul>
        <h2 className="sec">All your records</h2>
        <ul className="rows card">{link('/parent/statements/download', 'Download everything', 'Spreadsheets and PDFs in one file')}</ul>
      </>}>
      <h2 className="sec">Monthly statements</h2>
      <ul className="rows card" id="month-list">{months.map((m, i) => link(`/parent/statements/month/${teen.id}/${m}`, monthName(m), i === 0 ? 'This month so far' : 'Ready to read or download'))}</ul>
      {moreMonths}
      <h2 className="sec">Trade confirmations</h2>
      {inv.loading ? <RowsLoading rows={2} label="Loading confirmations…" /> : !filled.length && <p className="muted">A confirmation appears here for each order once it goes through.</p>}
      {!!filled.length && <ul className="rows card" id="tc-list">{filled.map((o) => link(`/parent/statements/confirmation/${o.id}`, `${o.kind === 'sell' ? 'Sold' : 'Bought'} ${money(o.amount)} · ${o.lines.map((l) => inv.etfs.find((e) => e.code === l.etf_code)?.short_name ?? l.etf_code).join(', ')}`, `${o.kind === 'sell' ? 'Sale' : KIND[o.kind]} · ${longDate(o.filled_at!)}`))}</ul>}
      {filled.length === 5 && <Link className="more-btn" to="/parent/invest/orders">Every order and its confirmation</Link>}
      </Cols>
    </PShell>
  )
}

/* ------------------------------------------------------------------ one document */

interface Holding { etf_code: string; name: string; units: number; cost: number; price: number | null; value: number }
interface Dist { etf_code: string; name: string; paid_on: string; units: number; per_unit: number; amount: number; choice: 'cash' | 'reinvest' }
interface SaleRow { order_id: string; number: string; etf_code: string; name: string; bought_on: string; sold_on: string; units: number; cost: number; proceeds: number; gain: number; long: boolean }
interface Confirmation { number: string; kind: OrderKind; side?: 'buy' | 'sell'; asked_amount?: number | null; refunded?: number | null; account_name: string | null; nickname: string; placed_at: string; filled_at: string; settles_on: string; broker_ref: string | null; amount: number; fee: number; total: number; lines: { etf_code: string; name: string; units: number; price: number; amount: number }[] }
interface MonthStatement { account_name: string | null; nickname: string; reference: string; from: string; to: string; made_on: string; opening_value: number; closing_value: number; put_in_total: number; cash_now: number | null; saved_now?: number | null; deposits: { date: string; method: string; source: string; amount: number; status: string }[]; withdrawals: { date: string; amount: number; status: string; to: string }[]; final?: boolean; number?: string; version?: number; corrected?: boolean; cash_opening?: number; cash_closing?: number; older_money?: number; distributions?: Dist[]; sales?: SaleRow[]; orders: { date: string; kind: OrderKind; number: string; order_id: string; amount: number; fee: number; funds: string }[]; fees: number; holdings: Holding[] }
interface TaxSummary { account_name: string | null; nickname: string; reference: string; fy: number; from: string; to: string; complete: boolean; made_on: string; deposits_total: number; withdrawals_total: number; purchases: { etf_code: string; name: string; amount: number; units: number }[]; fees: number; distributions: Dist[]; distributions_total?: number; sales: SaleRow[]; sales_total?: number; older_money?: number; gains?: { long: number; short: number; losses: number; net: number; long_months: number }; holdings: Holding[] }

export type DocData = { type: 'confirmation'; d: Confirmation } | { type: 'month'; d: MonthStatement } | { type: 'tax'; d: TaxSummary }

const n = (x: unknown) => Number(x ?? 0)

/** Section lines for both the screen and the PDF, so the two always match. */
export function docLines(doc: DocData): { title: string; file: string; lines: PdfLine[] } {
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
    hs.forEach((h) => L.push({ text: `${h.etf_code} · ${h.name} · ${unitsFull(n(h.units))} units${h.price != null ? ` at ${unitPrice(n(h.price))}` : ''}`, right: money(n(h.value)) }))
    kv('Total', money(hs.reduce((a, h) => a + n(h.value), 0)), true)
  }
  const distLines = (ds: Dist[]) => ds.forEach((d) => L.push({ text: `${longDate(d.paid_on)} · ${d.etf_code} · ${d.name} · ${unitsFull(n(d.units))} units at $${n(d.per_unit).toFixed(4)} · ${d.choice === 'reinvest' ? 'reinvested' : 'paid to cash'}`, right: money(n(d.amount)) }))
  if (doc.type === 'confirmation') {
    const c = doc.d
    head('Trade confirmation', [`Confirmation ${c.number}`, `Account: ${c.account_name ?? 'Not opened yet'}`])
    sec('Order')
    kv('Order type', KIND[c.kind])
    kv('Placed', longDate(c.placed_at))
    const sold = c.side === 'sell'
    kv(sold ? 'Sold (trade date)' : 'Bought (trade date)', longDate(c.filled_at))
    kv('Settlement date', longDate(c.settles_on))
    if (c.broker_ref) kv('Broker reference', c.broker_ref)
    sec(sold ? 'What was sold' : 'What was bought')
    c.lines.forEach((l) => L.push({ text: `${l.etf_code} · ${l.name}: ${unitsFull(n(l.units))} units at ${unitPrice(n(l.price))}`, right: money(n(l.amount)) }))
    kv(sold ? 'Amount sold' : 'Amount invested', money(n(c.amount)))
    kv('Fee', money(n(c.fee)))
    kv(sold ? `Paid to the cash account on ${longDate(c.settles_on)}` : 'Total paid from the cash account', money(n(c.total)), true)
    if (!sold && c.asked_amount != null && n(c.asked_amount) - n(c.amount) > 0.005) L.push({ text: `The order was for ${money(n(c.asked_amount))}. ${money(n(c.refunded))} couldn’t be bought and went back to the cash account.`, muted: true })
    return { title: `Trade confirmation ${c.number}`, file: `trade-confirmation-${c.number}.pdf`, lines: L }
  }
  if (doc.type === 'month') {
    const s = doc.d
    const name = monthName(s.from.slice(0, 7))
    // Until the month is over the figures are as at today, not the end of the month.
    const over = s.made_on > s.to
    head(`Monthly statement: ${name}`, [`Account: ${s.account_name ?? 'Not opened yet'}`, `Reference ${s.reference} · ${longDate(s.from)} to ${longDate(s.to)}`, ...(s.number ? [`Statement ${s.number}${n(s.version) > 1 ? ` · version ${s.version}, corrected ${longDate(s.made_on)}` : ''}`] : []), ...(over ? [] : ['This month isn’t over yet, so these figures may change.'])])
    sec('Summary')
    kv('Value at the start of the month', money(n(s.opening_value)))
    kv(over ? 'Value at the end of the month' : `Value on ${longDate(s.made_on)}`, money(n(s.closing_value)), true)
    kv('Cost of the investments held', money(n(s.put_in_total)))
    if (s.cash_opening != null) kv('Cash account at the start of the month', money(n(s.cash_opening)))
    if (s.cash_closing != null) kv(over ? 'Cash account at the end of the month' : 'Cash account today', money(n(s.cash_closing)))
    else if (s.cash_now != null) kv('Cash account today', money(n(s.cash_now)))
    if (n(s.saved_now)) { kv('Free to invest today', money(n(s.cash_now) - n(s.saved_now))); kv('Saved for the steady plan today', money(n(s.saved_now))) }
    kv('Fees this month', money(n(s.fees)))
    sec('Money in')
    if (n(s.older_money)) L.push({ text: 'Money added before payment records were kept', right: money(n(s.older_money)) })
    if (!s.deposits.length && !n(s.older_money)) L.push({ text: 'None this month.', muted: true })
    s.deposits.forEach((d) => L.push({ text: `${longDate(d.date)} · ${d.source === 'steady_plan' ? 'Steady plan' : METHOD[d.method as 'payto' | 'bank_transfer']} · ${DEP_STATUS[d.status as 'cleared']}`, right: money(n(d.amount)) }))
    sec('Money out')
    if (!s.withdrawals.length) L.push({ text: 'None this month.', muted: true })
    s.withdrawals.forEach((w) => L.push({ text: `${longDate(w.date)} · ${w.to} · ${WD_STATUS[w.status as 'paid']}`, right: money(n(w.amount)) }))
    sec('Orders')
    if (!s.orders.length) L.push({ text: 'None this month.', muted: true })
    s.orders.forEach((o) => L.push({ text: `${longDate(o.date)} · ${KIND[o.kind]} · ${o.funds} · ${o.number}${n(o.fee) ? ` · fee ${money(n(o.fee))}` : ''}`, right: `${o.kind === 'sell' ? '−' : ''}${money(n(o.amount))}` }))
    if (s.distributions?.length) { sec('Payments from funds'); distLines(s.distributions) }
    sec(over ? 'Investments held at the end of the month' : `Investments held on ${longDate(s.made_on)}`)
    holdings(s.holdings)
    return { title: `Monthly statement ${name}`, file: `statement-${s.from.slice(0, 7)}.pdf`, lines: L }
  }
  const t = doc.d
  const fy = `${t.fy - 1}–${String(t.fy).slice(2)}`
  head(`Annual tax summary: ${fy}`, [`Account: ${t.account_name ?? 'Not opened yet'}`, `Reference ${t.reference} · ${longDate(t.from)} to ${longDate(t.to)}`, ...(t.complete ? [] : ['This financial year isn’t over yet, so these figures may change.'])])
  sec('Income')
  kv('Payments from funds (distributions)', money(n(t.distributions_total)))
  if (t.distributions.length) distLines(t.distributions)
  else L.push({ text: 'No distributions were paid in this period.', muted: true })
  L.push({ text: 'Listed by the day they were paid. Some may count for the year before. Use the fund’s own tax statement for a tax return.', muted: true })
  sec('Capital gains')
  if (!t.sales.length) {
    kv('Units sold', 'None')
    L.push({ text: 'No units were sold in this account this year. Payments from funds can still include a capital gain. The fund’s own tax statement shows it.', muted: true })
  } else {
    t.sales.forEach((x) => {
      L.push({ text: `${x.etf_code} · ${x.name} · ${unitsFull(n(x.units))} units, bought ${longDate(x.bought_on)}, sold ${longDate(x.sold_on)}`, right: money(n(x.proceeds)) })
      L.push({ text: `Cost ${money(n(x.cost))} · ${n(x.gain) >= 0 ? 'gain' : 'loss'} ${money(Math.abs(n(x.gain)))} · held ${x.long ? 'more than' : 'up to'} ${t.gains?.long_months ?? 12} months · ${x.number}`, muted: true, size: 9 })
    })
    kv('Received from sales', money(n(t.sales_total)))
    if (t.gains) {
      kv(`Gains on units held more than ${t.gains.long_months} months`, money(n(t.gains.long)))
      kv('Gains on units held for less', money(n(t.gains.short)))
      kv('Losses', money(n(t.gains.losses)))
      kv('Gains less losses, before any discount', `${n(t.gains.net) < 0 ? '−' : ''}${money(Math.abs(n(t.gains.net)))}`, true)
    }
    L.push({ text: 'Units bought first are counted as sold first. Buying and selling fees are already counted in each gain or loss. No discount has been taken off.', muted: true })
  }
  sec('Money in and out')
  kv('Money added', money(n(t.deposits_total) + n(t.older_money)))
  kv('Money withdrawn', money(n(t.withdrawals_total)))
  kv('Fees paid', money(n(t.fees)))
  sec('Units bought (before fees)')
  if (!t.purchases.length) L.push({ text: 'None this year.', muted: true })
  t.purchases.forEach((p) => L.push({ text: `${p.etf_code} · ${p.name} · ${unitsFull(n(p.units))} units`, right: money(n(p.amount)) }))
  sec(`Investments held on ${longDate(t.complete ? t.to : t.made_on)}`)
  holdings(t.holdings)
  L.push({ text: 'This summary doesn’t say who should declare this income. That depends on who put the money in, who makes the decisions and who gets the benefit. The ATO’s page on children’s share investments explains it. If you’re not sure, ask a registered tax agent.', size: 9, muted: true, gap: 12 })
  L.push({ text: 'This summary is general information to help with a tax return. It isn’t tax advice. A registered tax agent can help with your situation.', size: 9, muted: true, gap: 12 })
  return { title: `Tax summary ${fy}`, file: `tax-summary-${t.fy}.pdf`, lines: L }
}

export const issuedBy = (doc: DocData) => `${LICENSED ? `Issued by ${ISSUER}.` : EXAMPLE_LINE} Made ${longDate(doc.type === 'confirmation' ? doc.d.filled_at : doc.d.made_on)}. General information, not advice.`

export function StatementView({ type }: { type: DocData['type'] }) {
  const params = useParams()
  const back = useBack('/parent/statements')
  const [doc, setDoc] = useState<DocData | null>(null)
  const [error, setError] = useState('')
  // A mistyped or out-of-date address: say so, instead of asking the server for something that can't exist.
  const thisYear = Number(sydDay().slice(0, 4)), y = Number((params.fy ?? params.ym ?? '2026').slice(0, 4))
  const badAddress = (type === 'month' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(params.ym ?? '')) || (type === 'tax' && !/^\d{4}$/.test(params.fy ?? '')) || y < 2020 || y > thisYear + 1
  useEffect(() => {
    if (badAddress) return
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
  }, [badAddress, type, params.id, params.teen, params.ym, params.fy])
  const out = doc ? docLines(doc) : null
  const footer = doc ? issuedBy(doc) : ''
  return (
    <Flow side="parent" title={out?.title ?? 'Statement'} onBack={back}
      footer={out && <button type="button" className="b pri wide" id="pdf-download" onClick={() => downloadPdf(makePdf(out.lines, footer), out.file)}>Download PDF</button>}>
      {error && <p className="err" role="alert">{error}</p>}
      {badAddress && <p id="no-statement">There’s no statement at this address. <Link to="/parent/statements">See all your statements</Link>.</p>}
      {!doc && !error && !badAddress && <Spinner />}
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

