import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from '../lib/router'
import { Layout } from '../components/Layout'
import { Field, Spinner } from '../components/ui'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { callFn, errorText } from '../lib/api'

const KEY = 'demoCode'
const VISIT = 'demoVisit'

interface Visit { visit: string; expires_at?: string }
function readVisit(): Visit | null {
  try {
    const v = JSON.parse(localStorage.getItem(VISIT) ?? 'null') as Visit | null
    if (!v?.visit || (v.expires_at && Date.parse(v.expires_at) < Date.now())) return null
    return v
  } catch { return null }
}

/**
 * Demo family: a parent and a teen in their own family, live-synced like any family.
 * Enter the demo code (or open /demo?code=…&as=parent or &as=teen) — no password or
 * authenticator code needed. Stage 11: each visitor gets a private copy of the demo story for
 * 24 hours (remembered on this phone; `&visit=…` opens the same copy on a second phone).
 */
export default function Demo() {
  const [params] = useSearchParams()
  const { refresh, session } = useAuth()
  const navigate = useNavigate()
  const [code, setCode] = useState(() => {
    const q = params.get('code')
    if (q) return q
    try { return localStorage.getItem(KEY) ?? '' } catch { return '' }
  })
  const linkAs = params.get('code') ? params.get('as') : null
  const [busy, setBusy] = useState<'' | 'parent' | 'teen'>(linkAs === 'parent' || linkAs === 'teen' ? linkAs : '')
  const [error, setError] = useState('')
  const auto = useRef(false)
  const [visit, setVisit] = useState<Visit | null>(() => {
    const q = params.get('visit')
    return q && /^[0-9a-f]{48}$/.test(q) ? { visit: q } : readVisit()
  })

  const open = async (as: 'parent' | 'teen') => {
    setError('')
    setBusy(as)
    // Fetch the first screen's code while the demo family is being set up.
    void (as === 'teen' ? import('./t/Garden') : import('./p/Home')).catch(() => {})
    try {
      const r = await callFn<{ session: { access_token: string; refresh_token: string }; visit?: string; expires_at?: string }>('demo-login',
        { code: code.trim(), as, copy: true, ...(visit ? { visit: visit.visit } : {}) })
      try {
        localStorage.setItem(KEY, code.trim())
        if (r.visit) localStorage.setItem(VISIT, JSON.stringify({ visit: r.visit, expires_at: r.expires_at }))
      } catch { /* private mode */ }
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
      await supabase.auth.setSession(r.session)
      await refresh()
      navigate(as === 'teen' ? '/teen' : '/parent', { replace: true })
    } catch (err) {
      setBusy('')
      setError(errorText(err))
    }
  }

  // A link with both the code and who to open signs straight in.
  useEffect(() => {
    const as = params.get('as')
    if (!auto.current && params.get('code') && (as === 'parent' || as === 'teen')) {
      auto.current = true
      void open(as)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = (e: FormEvent) => { e.preventDefault(); void open('parent') }

  if (busy) {
    return (
      <Layout side="neutral" title="Demo family">
        <div className="demo-loading">
          <Spinner label="Setting up the demo family…" />
          <p className="fine">Opening as {busy === 'teen' ? 'Jamie (teen)' : 'Alex (parent)'}. {visit ? 'Opening your copy.' : 'Making your own copy — this takes a few seconds.'}</p>
        </div>
      </Layout>
    )
  }

  return (
    <Layout side="neutral" title="Demo family">
      <p><Link className="backlink" to="/">Back</Link></p>
      <h1>Try the demo family</h1>
      <p className="lead">A parent (Alex) and a teen (Jamie) in their own demo family. You get a private copy for 24 hours, so nothing you try affects anyone else.</p>
      <form onSubmit={submit} noValidate>
        <Field label="Demo code">
          {({ id }) => (
            <input id={id} type="text" autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={32}
              value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          )}
        </Field>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="two">
          <button className="btn pri" type="submit" disabled={!!busy || code.trim().length < 6}>Open as parent</button>
          <button className="btn pri" type="button" disabled={!!busy || code.trim().length < 6} onClick={() => open('teen')}>Open as teen</button>
        </div>
      </form>
      {visit && (
        <div className="card" style={{ marginTop: 16 }}>
          <p style={{ marginTop: 0 }}><b>Your copy</b>{visit.expires_at ? ` · kept until ${new Date(visit.expires_at).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}</p>
          <p className="fine">On a second phone, open this link to see the same copy (parent on one, teen on the other — changes show within seconds):</p>
          <SecondPhone code={code.trim()} visit={visit.visit} />
          <button type="button" className="btn" onClick={() => { try { localStorage.removeItem(VISIT) } catch { /* private mode */ } setVisit(null) }}>Start a fresh copy</button>
        </div>
      )}
      {session && <p className="fine">Opening the demo logs this phone out of any other account first.</p>}
      <p className="fine">The demo family, its money and its numbers are examples. It’s made up, so please don’t type real names, bank details or anything private. The demo code opens only the demo family, never a real one.</p>
    </Layout>
  )
}

function SecondPhone({ code, visit }: { code: string; visit: string }) {
  const [copied, setCopied] = useState(false)
  const url = `${location.origin}/demo?code=${encodeURIComponent(code)}&visit=${visit}&as=teen`
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <input aria-label="Link for a second phone" readOnly value={url} style={{ flex: 1, minWidth: 0 }} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="btn" onClick={() => { void navigator.clipboard?.writeText(url).then(() => setCopied(true), () => {}) }}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  )
}
