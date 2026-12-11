import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from '../lib/router'
import { Layout } from '../components/Layout'
import { Field, Spinner } from '../components/ui'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { callFn, errorText } from '../lib/api'

const KEY = 'demoCode'

/**
 * Demo family: a parent and a teen in their own family, live-synced like any family.
 * Enter the demo code (or open /demo?code=…&as=parent or &as=teen) — no password or
 * authenticator code needed. The code only opens the demo family.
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

  const open = async (as: 'parent' | 'teen') => {
    setError('')
    setBusy(as)
    // Fetch the first screen's code while the demo family is being set up.
    void (as === 'teen' ? import('./teen/Garden') : import('./parent/Home')).catch(() => {})
    try {
      const r = await callFn<{ session: { access_token: string; refresh_token: string } }>('demo-login', { code: code.trim(), as })
      try { localStorage.setItem(KEY, code.trim()) } catch { /* private mode */ }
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
          <p className="fine">Opening as {busy === 'teen' ? 'Jamie (teen)' : 'Alex (parent)'}. This takes a few seconds.</p>
        </div>
      </Layout>
    )
  }

  return (
    <Layout side="neutral" title="Demo family">
      <p><Link to="/">← Back</Link></p>
      <h1>Try the demo family</h1>
      <p className="lead">A parent (Alex) and a teen (Jamie) in their own practice family. Open one on each phone: changes show on the other within seconds.</p>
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
      {session && <p className="fine">Opening the demo logs this phone out of any other account first.</p>}
      <p className="fine">Practice money only. The demo code opens only the demo family, never a real one.</p>
    </Layout>
  )
}
