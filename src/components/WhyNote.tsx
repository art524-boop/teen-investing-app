// "Why I chose this": a parent's one line about a fund, for their teen. Written after buying or on the
// fund's page, and shown to the teen beside the plant. Never asked for before an order goes in.
import { useId, useState } from 'react'
import { supabase } from '../lib/supabase'
import { errorText } from '../lib/api'
import { useFamily, type TeenLite } from '../lib/familyData'
import { Icon } from './rd'

const MAX = 140

/** The parent's side: the note with "Change", or a line to write one. */
export function WhyForm({ teen, code, fund }: { teen: TeenLite; code: string; fund?: string }) {
  const fam = useFamily()
  const id = useId()
  const note = fam.fundNotes.find((n) => n.teen_id === teen.id && n.etf_code === code)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const editing = open || !note
  const save = async () => {
    if (busy) return
    if (text.trim().length === 1) { setErr('Write a few words.'); return }
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('save_fund_note', { p_teen: teen.id, p_code: code, p_body: text })
    setBusy(false)
    if (error) { setErr(errorText(error)); return }
    setOpen(false); setText('')
    await fam.reload()
  }
  return (
    <section className="card whycard" aria-labelledby={`${id}h`}>
      <h2 className="h3" id={`${id}h`}>{note && !editing ? `What ${teen.nickname} reads about ${fund ?? 'it'}` : `Tell ${teen.nickname} why you chose ${fund ?? 'it'}`}</h2>
      {note && !editing
        ? <div className="row"><p className="whytext">“{note.body}”</p><button type="button" className="b sm" onClick={() => { setText(note.body); setOpen(true) }}>Change</button></div>
        : <form onSubmit={(e) => { e.preventDefault(); void save() }}>
            <div className="fld"><label className="sr-only" htmlFor={id}>Why you chose {fund ?? 'this fund'}, in one line</label>
            <input id={id} value={text} maxLength={MAX} autoComplete="off" aria-describedby={`${id}t`} onChange={(e) => { setText(e.target.value); setErr('') }} /></div>
            <p className="hint" id={`${id}t`}>One line in your own words. {teen.nickname} sees it beside the plant.</p>
            {err && <p className="err" role="alert">{err}</p>}
            <div className="row gap"><button type="submit" className="b" disabled={busy || (!note && !text.trim())} data-net>{note && !text.trim() ? 'Remove it' : 'Save'}</button>{note && <button type="button" className="b ghost" onClick={() => setOpen(false)}>Cancel</button>}</div>
          </form>}
    </section>
  )
}

/** The teen's side: nothing at all until there is a note. */
export function WhyLine({ teenId, codes, name }: { teenId: string; codes: string[]; name?: (code: string) => string }) {
  const fam = useFamily()
  const notes = fam.fundNotes.filter((n) => n.teen_id === teenId && codes.includes(n.etf_code))
  if (!notes.length) return null
  return <>{notes.map((n) => (
    <figure key={n.etf_code} className="whyline"><Icon n="info" size={20} /><div><figcaption>Why {fam.parentName || 'your parent'} chose {notes.length > 1 && name ? name(n.etf_code) : 'this'}</figcaption><blockquote>“{n.body}”</blockquote></div></figure>
  ))}</>
}
