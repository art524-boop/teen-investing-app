// Stage 14: open the investment account. The parent holds each teen's account as trustee
// ("Alex Smith ATF Jamie Smith"). Steps: you, your address, tax, your teen(s), tax file number,
// documents, then check and submit (the identity check runs on submit).
import { Pic } from '../../art/Art'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from '../../lib/router'
import { Flow, Icon, Sheet, useBack } from '../../components/rd'
import { Field, Spinner } from '../../components/ui'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { LICENSED, withAppName } from '../../lib/app'
import { useFamily } from '../../lib/familyData'
import { IDENTITY_TEXT, NOT_ASKED, STATES, asksDetails, setAccount, useAccount, type AccountState, type ParentLegal } from '../../lib/account'
import { DocBody, docById, useLegalDocs } from '../../lib/legal'
import { longDate } from '../../lib/invest'

type Step = 'you' | 'address' | 'tax' | 'teens' | 'tfn' | 'documents' | 'check'
const STEP_TITLE: Record<Step, string> = {
  you: 'About you', address: 'Your home address', tax: 'A few questions we have to ask', teens: 'Your teen', tfn: 'Tax file number',
  documents: 'Read and accept', check: 'Check and submit',
}

const EMPTY: ParentLegal = {
  legal_first_name: '', legal_middle_names: '', legal_last_name: '', date_of_birth: '', address_line1: '', address_line2: '',
  suburb: '', state: '', postcode: '', mobile: '', tax_resident_au: true, other_tax_countries: '', other_names: '', public_role: null, account_purpose: '', money_from: '',
}
const PURPOSES: Record<string, string> = { savings: 'Long-term savings', education: 'Study costs', first_home: 'A first home', learning: 'Learning how investing works', other: 'Something else' }
const SOURCES: Record<string, string> = { salary: 'Pay from a job', savings: 'Savings', business: 'A business', gift: 'A gift or inheritance', other: 'Somewhere else' }
interface TeenForm { first: string; last: string; dob: string; rel: 'parent' | 'legal_guardian' | '' }

const yearsOn = (dob: string) => {
  const d = new Date(`${dob}T12:00:00`); const n = new Date()
  if (Number.isNaN(d.getTime())) return NaN
  return n.getFullYear() - d.getFullYear() - (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate()) ? 1 : 0)
}
const fullName = (first: string, last: string) => [first.trim(), last.trim()].filter(Boolean).join(' ')

async function rpc(name: string, args: Record<string, unknown>): Promise<AccountState> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  setAccount(data as AccountState)
  return data as AccountState
}

export default function OpenAccount() {
  const fam = useFamily()
  const { acct, error: loadErr } = useAccount()
  const back = useBack('/parent')
  const navigate = useNavigate()
  const [params] = useSearchParams()
  // Someone 18 or over looks after their own details, so only the under-18s have a step here.
  // We asked for a correction: a teen who is already 18 can be put right too.
  const fixing = acct?.identity_needs === 'details'
  const kids = useMemo(() => (acct?.own_name ? [] : fam.teens.filter((t) => t.age_band < 18 || fixing)), [fam.teens, acct?.own_name, fixing])
  const answered = (x: ParentLegal) => !!x.account_purpose && !!x.money_from
  const [resident, setResident] = useState(false) // has the tax question been answered, now or before?
  const ask = asksDetails(acct)
  const steps = useMemo<Step[]>(() => (!ask ? ['documents'] : kids.length ? ['you', 'address', 'tax', 'teens', 'tfn', 'documents', 'check'] : ['you', 'address', 'tax', 'documents', 'check']), [kids.length, ask])
  const [step, setStep] = useState<Step | null>(null)
  const [p, setP] = useState<ParentLegal>(EMPTY)
  const [teens, setTeens] = useState<Record<string, TeenForm>>({})
  const [tfn, setTfn] = useState<Record<string, 'provided' | 'not_provided' | ''>>({})
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [submitted, setSubmitted] = useState(false)

  // Fill the forms from what's saved, once, and start at the first unfinished step.
  useEffect(() => {
    if (!acct || step) return
    if (acct.parent) setResident(acct.parent.public_role != null)
    if (acct.parent) setP({ ...EMPTY, ...acct.parent, legal_middle_names: acct.parent.legal_middle_names ?? '', address_line2: acct.parent.address_line2 ?? '', other_tax_countries: acct.parent.other_tax_countries ?? '', other_names: acct.parent.other_names ?? '', public_role: acct.parent.public_role ?? null, account_purpose: acct.parent.account_purpose ?? '', money_from: acct.parent.money_from ?? '' })
    setTeens(Object.fromEntries(acct.teens.map((t) => [t.teen_id, { first: t.legal_first_name ?? '', last: t.legal_last_name ?? '', dob: t.date_of_birth ?? '', rel: t.relationship ?? '' }])))
    setTfn(Object.fromEntries(acct.teens.map((t) => [t.teen_id, t.tfn_choice ?? ''])))
    setTicks(Object.fromEntries(acct.documents.map((d) => [d.id, !!d.accepted_at])))
    const want = params.get('step') as Step | null
    const first: Step = want && steps.includes(want) ? want
      : acct.missing.includes('you') ? 'you' : acct.missing.includes('teen') ? 'teens' : acct.missing.includes('tfn') ? 'tfn'
      : acct.missing.includes('documents') ? 'documents' : 'check'
    setStep(steps.includes(first) ? first : steps[steps.length - 1])
  }, [acct, step, steps, params])

  if (!acct || !step) {
    return <Flow side="parent" title="Open your account" onBack={back}>{loadErr ? <p className="err" role="alert">{loadErr}</p> : <Spinner />}</Flow>
  }
  if (acct.demo) {
    return (
      <Flow side="parent" title="Open your account" onBack={back}>
        <p>The demo family's account is already set up, so there's nothing to fill in here.</p>
        <Link className="b pri wide" to="/parent">Back to Home</Link>
      </Flow>
    )
  }
  if (!ask && (submitted || !acct.missing.length)) return <Ready next={params.get('then')} />
  if (submitted || (step === 'check' && !acct.missing.length && ['pending', 'review', 'needs_more_info', 'failed', 'expired'].includes(acct.identity))) return <Result acct={acct} onDetails={() => { setSubmitted(false); go('you') }} />

  const i = steps.indexOf(step)
  const go = (s: Step) => { setErr(''); setStep(s); window.scrollTo(0, 0) }
  const prev = () => (i > 0 ? go(steps[i - 1]) : back())
  const next = () => go(steps[i + 1])
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true); setErr('')
    try { await f(); return true } catch (e) { setErr(errorText(e)); return false } finally { setBusy(false) }
  }
  const set = <K extends keyof ParentLegal>(k: K, v: ParentLegal[K]) => setP((x) => ({ ...x, [k]: v }))

  // ---- each step: its check, its save, and its fields
  const check = (): string => {
    if (step === 'you') {
      if (!p.legal_first_name.trim() || !p.legal_last_name.trim()) return 'Enter your first and last name as they appear on your ID.'
      if (!p.date_of_birth) return 'Enter your date of birth.'
      if (!(yearsOn(p.date_of_birth) >= 18)) return 'You need to be 18 or older to open the account.'
      if (!/^(\+?61|0)4\d{8}$/.test(p.mobile.replace(/[\s()-]/g, ''))) return 'Enter an Australian mobile number, like 0412 345 678.'
    }
    if (step === 'address') {
      if (!p.address_line1.trim() || !p.suburb.trim()) return 'Enter your street address and suburb.'
      if (!p.state) return 'Choose your state or territory.'
      if (!/^\d{4}$/.test(p.postcode.trim())) return 'Enter a 4-digit postcode.'
    }
    if (step === 'tax' && !resident) return 'Answer the question about tax.'
    if (step === 'tax' && p.public_role == null) return 'Answer the question about public roles.'
    if (step === 'tax' && !p.tax_resident_au && !(p.other_tax_countries ?? '').trim()) return 'Tell us which country you are a tax resident of.'
    if (step === 'tax' && !p.account_purpose) return 'Choose what the account is mostly for.'
    if (step === 'tax' && !p.money_from) return 'Choose where the money will mostly come from.'
    if (step === 'teens') {
      for (const t of kids) {
        const f = teens[t.id]
        if (!f?.first.trim() || !f.last.trim()) return `Enter ${t.nickname}'s first and last name as they appear on their ID.`
        if (!f.dob) return `Enter ${t.nickname}'s date of birth.`
        const age = yearsOn(f.dob)
        if (acct.teens.some((x) => x.teen_id === t.id && x.date_of_birth === f.dob) || fixing) { if (!f.rel) return `Choose how you are related to ${t.nickname}.`; continue }
        if (!(age >= 13 && age <= 17)) return `${t.nickname} needs to be 13 to 17 for this account.`
        if (!f.rel) return `Choose how you are related to ${t.nickname}.`
      }
    }
    if (step === 'tfn') for (const t of kids) if (!tfn[t.id]) return `Choose an option for ${t.nickname}.`
    if (step === 'check' && !answered(p)) return 'Two questions are still open: what the account is for, and where the money comes from.'
    if (step === 'documents' && acct.documents.some((d) => !ticks[d.id])) return 'Tick each document to accept it.'
    return ''
  }
  const save = async (): Promise<boolean> => {
    if (step === 'tax') {
      return run(async () => {
        await rpc('save_parent_details', { p: { ...p, mobile: p.mobile.replace(/[\s()-]/g, '') } })
        const { error } = await supabase.rpc('save_account_purpose', { p_purpose: p.account_purpose, p_from: p.money_from })
        if (error) throw error
      })
    }
    if (step === 'teens') {
      return run(async () => { for (const t of kids) { const f = teens[t.id]; await rpc('save_teen_legal', { p_teen: t.id, p: { legal_first_name: f.first, legal_last_name: f.last, date_of_birth: f.dob, relationship: f.rel } }) } })
    }
    if (step === 'tfn') {
      return run(async () => { for (const t of kids) await rpc('save_tfn_choice', { p_teen: t.id, p_choice: tfn[t.id] }) })
    }
    if (step === 'documents') {
      const ids = acct.documents.filter((d) => !d.accepted_at).map((d) => d.id)
      return ids.length ? run(() => rpc('accept_documents', { p_ids: ids })) : true
    }
    return true
  }
  const onNext = async () => {
    const problem = check()
    if (problem) { setErr(problem); return }
    if (step === 'check') {
      if (await run(() => rpc('submit_account_opening', {}))) setSubmitted(true)
      return
    }
    if (await save()) { if (i === steps.length - 1) setSubmitted(true); else next() }
  }

  const footer = (
    <>
      {err && <p className="err" role="alert" id="open-err">{err}</p>}
      {step === 'check' && <p className="hint" id="open-declare">When you submit, we check your identity with these details, and tell you here when it’s done.</p>}
      <button type="button" className="b pri wide" id="open-next" disabled={busy} onClick={() => void onNext()}>
        {busy ? 'Saving…' : step === 'check' ? 'Submit' : ask ? 'Continue' : 'Accept'}
      </button>
    </>
  )

  return (
    <Flow side="parent" title={STEP_TITLE[step]} step={ask ? i + 1 : undefined} of={ask ? steps.length : undefined} onBack={prev} onClose={() => navigate('/parent')} footer={footer}>
      {step === 'you' && (
        <>
          <p className="muted">{acct.own_name ? 'This account will be in your own name. ' : <>You'll hold {fam.teens.length === 1 ? `${fam.teens[0].nickname}'s account` : 'your teens’ accounts'} for them as trustee. </>}Enter your details exactly as they appear on your driver licence or passport.</p>
          <Text label="First name" value={p.legal_first_name} onChange={(v) => set('legal_first_name', v)} auto="given-name" />
          <Text label="Middle names (if any)" value={p.legal_middle_names ?? ''} onChange={(v) => set('legal_middle_names', v)} auto="additional-name" />
          <Text label="Last name" value={p.legal_last_name} onChange={(v) => set('legal_last_name', v)} auto="family-name" />
          <Text label="Other names you’ve used (if any)" value={p.other_names ?? ''} onChange={(v) => set('other_names', v)} hint="Such as a name before you married." />
          <Text label="Date of birth" type="date" value={p.date_of_birth} onChange={(v) => set('date_of_birth', v)} auto="bday" />
          <Text label="Mobile number" type="tel" value={p.mobile} onChange={(v) => set('mobile', v)} auto="tel-national" hint="An Australian mobile, like 0412 345 678." />
        </>
      )}
      {step === 'address' && (
        <>
          <p className="muted">Your home address, not a PO box.</p>
          <Text label="Street address" value={p.address_line1} onChange={(v) => set('address_line1', v)} auto="address-line1" />
          <Text label="Unit, building (optional)" value={p.address_line2 ?? ''} onChange={(v) => set('address_line2', v)} auto="address-line2" />
          <Text label="Suburb" value={p.suburb} onChange={(v) => set('suburb', v)} auto="address-level2" />
          <Field label="State or territory">
            {({ id }) => (
              <select id={id} className="sel" value={p.state} autoComplete="address-level1" onChange={(e) => set('state', e.target.value)}>
                <option value="">Choose…</option>
                {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            )}
          </Field>
          <Text label="Postcode" value={p.postcode} onChange={(v) => set('postcode', v.replace(/\D/g, '').slice(0, 4))} auto="postal-code" inputMode="numeric" />
        </>
      )}
      {step === 'tax' && (
        <>
          <Choice legend="Are you an Australian resident for tax purposes?" value={!resident ? '' : p.tax_resident_au ? 'yes' : 'no'} onChange={(v) => { setResident(true); set('tax_resident_au', v === 'yes') }}
            items={[{ v: 'yes', label: 'Yes' }, { v: 'no', label: 'No' }]} />
          {resident && !p.tax_resident_au && <Text label="Which country are you a tax resident of?" value={p.other_tax_countries ?? ''} onChange={(v) => set('other_tax_countries', v)} auto="country-name" />}
          {resident && p.tax_resident_au && <Text label="Other countries you're a tax resident of (if any)" value={p.other_tax_countries ?? ''} onChange={(v) => set('other_tax_countries', v)} hint="Leave blank if only Australia." />}
          <p className="hint">Accounts held by tax residents of other countries may have to be reported, so we’ll need this to open an investment account.</p>
          <Choice legend="Have you, or has someone close to you, held an important public role?" value={p.public_role == null ? '' : p.public_role ? 'yes' : 'no'} onChange={(v) => set('public_role', v === 'yes')}
            items={[{ v: 'no', label: 'No' }, { v: 'yes', label: 'Yes', hint: 'That’s fine. We may ask a few more questions.' }]} />
          <p className="hint">For example a politician, senior judge, ambassador, or military leader, here or overseas. We ask everyone.</p>
          <Pick label="What is the account mostly for?" value={p.account_purpose ?? ''} onChange={(v) => set('account_purpose', v)} options={PURPOSES} />
          <Pick label="Where will the money mostly come from?" value={p.money_from ?? ''} onChange={(v) => set('money_from', v)} options={SOURCES} />
          <p className="hint">We’ll need this to open an investment account. It helps stop money laundering. It doesn't change what you can do.</p>
        </>
      )}
      {step === 'teens' && kids.map((t) => {
        const f = teens[t.id] ?? { first: '', last: '', dob: '', rel: '' }
        const setT = (patch: Partial<TeenForm>) => setTeens((x) => ({ ...x, [t.id]: { ...f, ...patch } }))
        const locked = !!acct.teens.find((x) => x.teen_id === t.id)?.locked
        const preview = fullName(p.legal_first_name, p.legal_last_name) && fullName(f.first, f.last)
          ? `${fullName(p.legal_first_name, p.legal_last_name)} ATF ${fullName(f.first, f.last)}` : ''
        return (
          <section key={t.id} className="card" aria-labelledby={`teen-${t.id}`}>
            <h2 id={`teen-${t.id}`} style={{ marginTop: 0 }}>{t.nickname}</h2>
            <p className="muted" style={{ marginTop: 0 }}>{t.nickname} keeps logging in with their username and PIN. They never see these details.</p>
            <Text label="Legal first name" value={f.first} onChange={(v) => setT({ first: v })} locked={locked} />
            <Text label="Legal last name" value={f.last} onChange={(v) => setT({ last: v })} locked={locked} />
            <Text label="Date of birth" type="date" value={f.dob} onChange={(v) => setT({ dob: v })} locked={locked} />
            {locked && <p className="hint" id={`locked-${t.id}`}>The name and birth date are locked, because they decide when {t.nickname} can take over the account. Something wrong? <Link to="/help/ask?kind=privacy&about=correct">Ask us to fix it</Link></p>}
            <Choice legend={`You are ${t.nickname}'s`} value={f.rel} onChange={(v) => setT({ rel: v as TeenForm['rel'] })}
              items={[{ v: 'parent', label: 'Parent' }, { v: 'legal_guardian', label: 'Legal guardian' }]} />
            {preview && <p className="okbox" id={`acctname-${t.id}`}>Account name: <b>{preview}</b><br /><span className="muted">“ATF” means “as trustee for”: you hold the account for {t.nickname}.</span></p>}
          </section>
        )
      })}
      {step === 'tfn' && (
        <>
          <p className="muted">A tax file number (TFN) isn't required. Without a TFN or an exemption, tax may be taken at the highest rate from some income, such as fund distributions. Whose number it is depends on how the account is held. We'll tell you which one before we ask for it. We don't ask for the number yet. We only save whether you plan to give one.</p>
          {kids.map((t) => (
            <Choice key={t.id} legend={`Tax file number for ${t.nickname}'s account`} value={tfn[t.id] ?? ''} onChange={(v) => setTfn((x) => ({ ...x, [t.id]: v as 'provided' | 'not_provided' }))}
              items={[
                { v: 'provided', label: 'I’ll provide it', hint: 'We record that a TFN will be provided for this account.' },
                { v: 'not_provided', label: 'Don’t provide a TFN', hint: 'You can change this later in Account details.' },
              ]} />
          ))}
        </>
      )}
      {step === 'documents' && <Documents acct={acct} ticks={ticks} setTicks={setTicks} />}
      {step === 'check' && <CheckStep acct={acct} p={p} go={go} hasTeens={!!fam.teens.length} />}
    </Flow>
  )
}

/* ------------------------------------------------------------------ parts */

function Text({ label, value, onChange, type = 'text', auto = 'off', hint, inputMode, locked }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; auto?: string; hint?: string; inputMode?: 'numeric' | 'text' | 'tel'; locked?: boolean
}) {
  return (
    <Field label={label} hint={hint}>
      {({ id, describedBy }) => (
        <input id={id} type={type} value={value} autoComplete={auto} inputMode={inputMode} maxLength={type === 'date' ? undefined : 100}
          aria-describedby={describedBy} readOnly={locked} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  )
}

function Pick({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Record<string, string> }) {
  return (
    <Field label={label}>
      {({ id }) => (
        <select id={id} className="sel" value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {Object.entries(options).map(([v, words]) => <option key={v} value={v}>{words}</option>)}
        </select>
      )}
    </Field>
  )
}

function Choice({ legend, value, onChange, items }: { legend: string; value: string; onChange: (v: string) => void; items: { v: string; label: string; hint?: ReactNode }[] }) {
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: '12px 0' }}>
      <legend className="lbl">{legend}</legend>
      <div className="options">
        {items.map((it) => (
          <label key={it.v} className={`opt ${value === it.v ? 'on' : ''}`}>
            <input type="radio" name={legend} value={it.v} checked={value === it.v} onChange={() => onChange(it.v)} />
            <span className="grow"><b>{it.label}</b>{it.hint && <span className="muted" style={{ display: 'block', fontSize: 14 }}>{it.hint}</span>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Documents({ acct, ticks, setTicks }: { acct: AccountState; ticks: Record<string, boolean>; setTicks: (f: (x: Record<string, boolean>) => Record<string, boolean>) => void }) {
  const { docs } = useLegalDocs()
  const [open, setOpen] = useState<string | null>(null)
  const doc = docs ? docById(open) : undefined
  return (
    <>
      <p className="muted">Open each document to read it, then tick it.{asksDetails(acct) ? '' : ' That’s all there is to do.'}</p>
      {acct.documents.map((d) => (
        <div key={d.id} className="card">
          <div className="row"><b>{withAppName(d.title)}</b><span className="muted">Version {d.version}</span></div>
          <p className="muted" style={{ margin: '4px 0 8px' }}>{withAppName(d.summary)}</p>
          <button type="button" className="b sm" onClick={() => setOpen(d.id)}>Read {withAppName(d.title)}</button>
          <label className="ack">
            <input type="checkbox" checked={!!ticks[d.id]} disabled={!!d.accepted_at} onChange={(e) => setTicks((x) => ({ ...x, [d.id]: e.target.checked }))} />
            <span>{d.accepted_at ? `Accepted on ${longDate(d.accepted_at)}.` : `I have read the ${withAppName(d.title)} and accept it.`}</span>
          </label>
        </div>
      ))}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={doc?.title ?? 'Document'}>
        {doc ? <><p className="muted" style={{ marginTop: 0 }}>Version {doc.version}</p><DocBody body={doc.body} level={3} /></> : <Spinner />}
        <button type="button" className="b pri wide" onClick={() => setOpen(null)}>Close</button>
      </Sheet>
    </>
  )
}

function CheckStep({ acct, p, go, hasTeens }: { acct: AccountState; p: ParentLegal; go: (s: Step) => void; hasTeens: boolean }) {
  const row = (label: string, value: ReactNode, s: Step) => (
    <li className="row-static"><span className="grow"><span className="muted" style={{ display: 'block', fontSize: 13 }}>{label}</span><b>{value}</b></span>
      <button type="button" className="b sm ghost" onClick={() => go(s)} aria-label={`Change ${label.toLowerCase()}`}>Change</button></li>
  )
  return (
    <>
      <div className="helphead"><Pic n="sprig" size={56} /><p>Nearly there. Check each line, and tap Change to fix one.</p></div>
      <ul className="rows card">
        {row('Your name', [p.legal_first_name, p.legal_middle_names, p.legal_last_name].filter(Boolean).join(' '), 'you')}
        {row('Date of birth', p.date_of_birth ? longDate(p.date_of_birth) : '', 'you')}
        {row('Mobile', p.mobile.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3'), 'you')}
        {row('Address', [p.address_line1, p.address_line2, `${p.suburb} ${p.state} ${p.postcode}`].filter(Boolean).join(', '), 'address')}
        {row('Tax residency', p.tax_resident_au ? `Australia${p.other_tax_countries ? `, ${p.other_tax_countries}` : ''}` : p.other_tax_countries ?? '', 'tax')}
        {row('What the account is for', PURPOSES[p.account_purpose ?? ''] ?? 'Not chosen yet', 'tax')}
        {row('Where the money comes from', SOURCES[p.money_from ?? ''] ?? 'Not chosen yet', 'tax')}
        {acct.teens.map((t) => row(`Account for ${t.nickname}`, t.account_name?.replace(' ATF ', ', in trust for ') ?? 'Not added yet', 'teens'))}
        {acct.teens.map((t) => row(`Tax file number for ${t.nickname}'s account`, t.tfn_choice === 'provided' ? 'Will be provided' : t.tfn_choice === 'not_provided' ? 'Not provided (it’s optional)' : 'Not chosen yet', 'tfn'))}
        {row('Documents', acct.documents.every((d) => d.accepted_at) ? 'All accepted' : 'Not all accepted yet', 'documents')}
      </ul>
      {acct.teens.some((t) => t.account_name) && <p className="hint">You hold the account in trust: it’s in your name, and what’s in it belongs to your teen. Money you add is a gift to them, and they can take the account over from 18. Papers write this as “ATF”.</p>}
      {!hasTeens && !acct.own_name && <p className="hint">Add a teen to open an account for them. You can do it after this.</p>}
    </>
  )
}

/** Nothing but the documents was needed. */
function Ready({ next }: { next: string | null }) {
  return (
    <Flow side="parent" title="You’re set up" onBack={() => history.back()} noBack
      footer={<Link className="b pri wide" to={next === 'money' ? '/parent/invest?add=1' : '/parent'} id="open-done">{next === 'money' ? 'Add money' : 'Done'}</Link>}>
      <div className="center" style={{ margin: '12px 0' }}><Icon n="check" size={48} /></div>
      <p id="open-result">You’ve accepted the documents, so everything is open: adding money, steady plans, milestones and Invest now.</p>
      <p>Payments and prices are examples. No money leaves your bank.</p>
      <p className="hint">{NOT_ASKED}</p>
    </Flow>
  )
}

/** Every way the identity check can end, and what to do next. */
function Result({ acct, onDetails }: { acct: AccountState; onDetails: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const st = acct.identity
  const verified = st === 'verified', fix = st === 'needs_more_info' || st === 'failed' || st === 'expired'
  const retry = async () => {
    setBusy(true); setErr('')
    try { await rpc('retry_identity', {}) } catch (e) { setErr(errorText(e)) } finally { setBusy(false) }
  }
  const title = verified ? LICENSED ? 'Your account is open' : 'Your account is set up' : st === 'expired' ? 'Please check your details again' : st === 'needs_more_info' ? 'We need one more thing' : st === 'failed' ? 'We couldn’t confirm who you are' : 'Thanks, we’re checking your details'
  const document = st === 'needs_more_info' && acct.identity_needs === 'document'
  return (
    <Flow side="parent" title={title} onBack={() => history.back()} noBack
      footer={<Link className={`b wide ${fix ? '' : 'pri'}`} to="/parent" id="open-done">{fix ? 'Later' : 'Done'}</Link>}>
      <div className="center" style={{ margin: '12px 0' }}><Icon n={verified ? 'check' : 'clock'} size={48} /></div>
      <p id="open-result">Identity check: <b>{IDENTITY_TEXT[st]}</b>.</p>
      {verified && <p>{LICENSED ? 'You can now add money by PayTo or bank transfer, and withdraw to your bank account.' : 'This shows how a real account is planned to work. It would need a licence first. For now, payments and prices are examples and no money leaves your bank.'}</p>}
      {st === 'pending' && <p>Most checks finish within a day. You can add money now; it's held as pending and goes into the cash account once your identity is confirmed.</p>}
      {st === 'review' && <p>A person is looking at your details. This can take a few days. There’s nothing you need to do, and we’ll tell you as soon as it’s done.</p>}
      {fix && <p className="okbox warnbox" id="open-reason">{acct.identity_reason ?? (st === 'expired' ? 'We check identities again from time to time. Make sure your name and address are still right.' : 'Some details didn’t match. Check they are exactly as on your ID.')}</p>}
      {document && <p>You show the document on our identity checker’s own secure page. We never keep a copy.</p>}
      {err && <p className="err" role="alert">{err}</p>}
      {document && <Link className="b pri wide" to="/help/ask?about=account" id="open-document">Arrange it with us</Link>}
      {fix && !document && <button type="button" className="b pri wide" id="open-details" onClick={onDetails}>Check my details</button>}
      {fix && !document && <button type="button" className="b wide" id="open-retry" style={{ marginTop: 8 }} disabled={busy} onClick={() => void retry()}>{busy ? 'Sending…' : 'They’re right. Send them again'}</button>}
      {fix && <p className="hint center"><Link to="/help/ask?about=account">Get help from a person</Link></p>}
      {acct.teens.map((t) => t.account_name && <p key={t.teen_id} className="okbox">Account name: <b>{t.account_name}</b></p>)}
    </Flow>
  )
}
