// "Explain it back": a passed lesson in the teen's own words, sent to their parent. Always optional.
import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useFamily } from '../../lib/familyData'
import { soundsUnsafe } from '../../lib/care'
import { Helplines, StaysHere } from '../../components/Care'
import type { Step } from '../../courses/index'

export function ExplainBack({ step, parentName, teenId }: { step: Step; parentName: string; teenId: string }) {
  const { talks, reload } = useFamily()
  const before = talks.find((t) => t.teen_id === teenId && t.kind === 'explain' && t.ref === step.id)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState('')
  const [error, setError] = useState('')
  const send = async () => {
    if (busy || !text.trim()) return
    setBusy(true); setError('')
    const { error: e } = await supabase.rpc('send_talk', { p_kind: 'explain', p_ref: step.id, p_title: null, p_body: text.trim() })
    setBusy(false)
    if (e) { setError(errorText(e)); return }
    setSent(text.trim()); void reload()
  }
  const said = sent || before?.body
  if (said) return <section className="card" id="explain-sent"><h2>Explain it back</h2><p>You told {parentName}: “{said}”</p></section>
  return (
    <section className="card" id="explain">
      <h2>Explain it back</h2>
      <label htmlFor="explain-text">If you can say it in one sentence, you’ve got it. What would you tell {parentName}?</label>
      <textarea id="explain-text" rows={3} maxLength={300} value={text} onChange={(e) => setText(e.currentTarget.value)} />
      {soundsUnsafe(text) ? <><Helplines now /><StaysHere parentName={parentName} /></>
        : <button type="button" className="sec2" disabled={busy || !text.trim()} onClick={() => void send()}>{busy ? 'Sending…' : `Send to ${parentName}`}</button>}
      {error && <p className="err" role="alert">{error}</p>}
    </section>
  )
}
