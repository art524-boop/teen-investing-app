// Stage 15 (A8, L6): new versions of the legal documents: what changed, then accept. Until then
// new investing waits. Taking money out never does.
import { useCallback, useEffect, useState } from 'react'
import { Link } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { errorText } from '../../lib/api'
import { useCached, rpc } from '../../lib/cache'
import { longDate } from '../../lib/invest'
import { setAccount, type AccountState } from '../../lib/account'
import { withAppName } from '../../lib/app'
import { Flow, Icon, LoadProblem, RowsLoading, useBack, useUi } from '../../components/rd'

interface Doc { id: string; kind: string; version: number; title: string; changes: string | null; from: string | null }
export interface DocsState { due: Doc[]; coming: Doc[]; accepted: { kind: string; version: number; title: string; at: string }[] }

export default function Documents() {
  const back = useBack('/parent')
  const ui = useUi()
  const [d, setD] = useState<DocsState | null>(null)
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('docs_state')
    if (e) setError(errorText(e)); else { setError(''); setD(data as DocsState) }
  }, [])
  useEffect(() => { void load() }, [load])
  const accept = async () => {
    setBusy(true); setError('')
    const { data, error: e } = await supabase.rpc('accept_documents', { p_ids: Object.keys(ticks).filter((k) => ticks[k]) })
    setBusy(false)
    if (e) return setError(errorText(e))
    setAccount(data as AccountState); setTicks({}); ui.say('Thanks. Your answer is saved.')
    await load()
  }
  const card = (x: Doc, due: boolean) => (
    <section className="card" key={x.id} aria-labelledby={`doc-${x.id}`}>
      <h2 id={`doc-${x.id}`} style={{ marginTop: 0 }}>{withAppName(x.title)}</h2>
      <p className="muted" style={{ marginTop: 0 }}>Version {x.version}{x.from ? ` · ${due ? 'since' : 'starts'} ${longDate(x.from)}` : ''}</p>
      <h3 className="lbl">What changed</h3>
      <p style={{ whiteSpace: 'pre-line' }}>{x.changes ? withAppName(x.changes) : 'Read the new version for the details.'}</p>
      <Link className="b sm" to={`/legal/${x.kind}?v=${x.version}`}>Read it all</Link>
      <label className="ack"><input type="checkbox" checked={!!ticks[x.id]} onChange={(e) => setTicks((t) => ({ ...t, [x.id]: e.target.checked }))} /><span>I have read it and accept it.</span></label>
    </section>
  )
  const any = d && (d.due.length || d.coming.length)
  return (
    <Flow side="parent" title="Your documents" onBack={back}
      footer={any ? <><button type="button" className="b pri wide" id="docs-accept" disabled={busy || !Object.values(ticks).some(Boolean)} onClick={() => void accept()}>{busy ? 'Saving…' : 'Accept'}</button></> : undefined}>
      {error && <p className="err" role="alert">{error}</p>}
      {!d ? (error ? <LoadProblem retry={() => { void load() }} /> : <RowsLoading label="Loading your documents…" />) : <>
        {d.due.length > 0 && <div className="note warn" id="docs-due"><Icon n="bell" size={20} /><span><b>Please read what changed.</b> New investments wait until you accept. You can take money out at any time.</span></div>}
        {d.due.map((x) => card(x, true))}
        {d.coming.length > 0 && <h2>Coming up</h2>}
        {d.coming.map((x) => card(x, false))}
        {!any && <div className="card soft" id="docs-fine"><b>You’re up to date</b><p className="muted" style={{ margin: '4px 0 0' }}>We’ll tell you here before a document changes.</p></div>}
        {d.accepted.length > 0 && <><h2>What you accepted</h2><ul className="rows card" id="docs-accepted">{d.accepted.map((a) => (
          <li key={a.kind + a.version}><Link className="row-link" to={`/legal/${a.kind}?v=${a.version}`}><span className="grow"><b>{withAppName(a.title)}</b><span className="muted" style={{ display: 'block' }}>Version {a.version} · accepted {longDate(a.at)}</span></span><Icon n="chev" size={18} /></Link></li>
        ))}</ul></>}
      </>}
    </Flow>
  )
}

/** On Home: a new version is waiting. */
export function DocsNote() {
  const { data } = useCached('docs-state', () => rpc<DocsState>('docs_state'))
  if (!data?.due.length) return null
  return <Link className="note warn" id="docs-note" to="/parent/documents"><Icon n="bell" size={20} /><span className="grow"><b>We’ve updated {data.due.length === 1 ? withAppName(data.due[0].title) : 'some documents'}.</b> See what changed before you invest again.</span><Icon n="chev" size={18} /></Link>
}
