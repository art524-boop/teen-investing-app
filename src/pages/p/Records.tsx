// Stage 15: "Download everything": every order, movement of money, sale, statement and tax summary,
// as spreadsheet files and PDFs in one ZIP. Asks for the parent PIN first (the server checks).
import { useState } from 'react'
import { Link } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { downloadPdf, makePdf } from '../../lib/pdf'
import { makeZip, toCsv } from '../../lib/zip'
import { APP_NAME } from '../../lib/app'
import { Flow, useBack } from '../../components/rd'
import { docLines, issuedBy, monthsOf, taxYearsOf, type DocData } from './Money'

type Rows = Record<string, unknown>[]
type C = [string, string][]
const T: Record<string, [file: string, cols: C]> = {
  orders: ['orders', [['teen', 'Teen'], ['number', 'Confirmation'], ['side', 'Buy or sell'], ['how', 'How'], ['placed', 'Placed'], ['finished', 'Finished'], ['status', 'Status'], ['fund', 'Fund code'], ['fund_name', 'Fund'], ['units', 'Units'], ['price', 'Price'], ['amount', 'Amount'], ['order_fee', 'Order fee'], ['settles', 'Settles']]],
  deposits: ['money-in', [['teen', 'Teen'], ['asked', 'Asked'], ['cleared', 'Cleared'], ['method', 'Method'], ['for', 'For'], ['amount', 'Amount'], ['status', 'Status'], ['reference', 'Reference']]],
  withdrawals: ['money-out', [['teen', 'Teen'], ['asked', 'Asked'], ['paid', 'Paid'], ['amount', 'Amount'], ['status', 'Status'], ['to', 'To'], ['bsb', 'BSB'], ['account_ending', 'Account ending']]],
  distributions: ['fund-payments', [['teen', 'Teen'], ['paid', 'Paid'], ['fund', 'Fund code'], ['units', 'Units'], ['per_unit', 'Per unit'], ['amount', 'Amount'], ['choice', 'Choice']]],
  sales: ['sales-and-cost', [['teen', 'Teen'], ['number', 'Confirmation'], ['etf_code', 'Fund code'], ['name', 'Fund'], ['bought_on', 'Bought'], ['sold_on', 'Sold'], ['units', 'Units'], ['cost', 'Cost'], ['proceeds', 'Received'], ['gain', 'Gain or loss']]],
  cash: ['cash-account', [['teen', 'Teen'], ['when', 'When'], ['what', 'What'], ['amount', 'Amount']]],
  credits: ['credits', [['teen', 'Teen'], ['when', 'When'], ['change', 'Credits'], ['reason', 'Reason']]],
  activity: ['activity', [['when', 'When'], ['teen', 'Teen'], ['what', 'What'], ['amount', 'Amount']]],
}

export function Records() {
  const fam = useFamily()
  const back = useBack('/parent/statements')
  const [step, setStep] = useState('')
  const [err, setErr] = useState('')
  const [done, setDone] = useState(0)
  const make = async () => {
    setErr(''); setDone(0); setStep('Collecting your records…')
    try {
      const { data, error } = await supabase.rpc('export_records')
      if (error) throw error
      const d = data as Record<string, Rows>
      const files = Object.entries(T).map(([k, [name, cols]]) => ({ name: `spreadsheets/${name}.csv`, data: toCsv(d[k] ?? [], cols) }))
      const jobs = fam.teens.flatMap((t) => [
        ...monthsOf(t.created_at).map((m) => ({ t, type: 'month' as const, call: () => supabase.rpc('monthly_statement', { p_teen: t.id, p_month: `${m}-01` }) })),
        ...taxYearsOf(t.created_at).map((y) => ({ t, type: 'tax' as const, call: () => supabase.rpc('tax_summary', { p_teen: t.id, p_fy: y }) })),
      ])
      for (let i = 0; i < jobs.length; i++) {
        setStep(`Making PDFs: ${i + 1} of ${jobs.length}`)
        const j = jobs[i]
        const { data: x, error: e } = await j.call()
        if (e) throw e
        const doc = { type: j.type, d: x } as DocData
        const out = docLines(doc)
        files.push({ name: `pdfs/${j.t.nickname.replace(/[^\p{L}\p{N}]+/gu, '-')}/${out.file}`, data: new Uint8Array(await makePdf(out.lines, issuedBy(doc)).arrayBuffer()) })
      }
      const day = String((data as { made_on: string }).made_on)
      downloadPdf(makeZip(files), `${APP_NAME.toLowerCase().replace(/\s+/g, '-')}-records-${day}.zip`)
      setDone(files.length)
    } catch (e) { setErr(errorText(e)) }
    setStep('')
  }
  return (
    <Flow side="parent" title="Download your records" onBack={back}
      footer={<button type="button" className="b pri wide" id="records-go" disabled={!!step || !fam.loaded} onClick={() => void make()}>{step || 'Download everything'}</button>}>
      <p>One file with everything this app has recorded about your family’s money:</p>
      <ul>
        <li>every order, sale, deposit, withdrawal and fund payment, as spreadsheet files</li>
        <li>every monthly statement and tax summary, as PDFs</li>
        <li>the activity and credits histories</li>
      </ul>
      <p className="note info">The file has names and amounts, and the last digits of a bank account if you’ve added one. Keep it somewhere only you can open.</p>
      <p className="muted">Need just one? <Link to="/parent/statements">Statements</Link> has each document on its own.</p>
      {step && <p role="status" className="muted">{step}</p>}
      {!!done && <p className="ok-msg" role="status" id="records-done">Done. {done} files are in the download.</p>}
      {err && <p className="err" role="alert">{err}</p>}
    </Flow>
  )
}
