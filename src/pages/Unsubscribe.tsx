// Stage 15 (C4): the "stop these emails" link. Works without logging in, with one tap.
import { useState } from 'react'
import { Link, useSearchParams } from '../lib/router'
import { Layout } from '../components/Layout'
import { supabase } from '../lib/supabase'
import { errorText } from '../lib/api'

export default function Unsubscribe() {
  const [params] = useSearchParams()
  const key = params.get('k') ?? ''
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'bad'>(/^[0-9a-f-]{36}$/i.test(key) ? 'ask' : 'bad')
  const [error, setError] = useState('')
  const stop = async () => {
    setState('busy'); setError('')
    const { data, error: e } = await supabase.rpc('unsubscribe', { p_key: key })
    if (e) { setState('ask'); setError(errorText(e)) } else setState(data ? 'done' : 'bad')
  }
  return (
    <Layout side="neutral" title="Emails">
      <h1>{state === 'done' ? 'Done' : 'Stop news emails?'}</h1>
      {state === 'done' ? <p className="ok" role="status" id="unsub-done">You won’t get news emails from us. You’ll still get emails about your money and your account’s safety.</p>
        : state === 'bad' ? <p>This link is old or incomplete. Log in and choose your emails under Account, Notifications.</p>
          : <><p>You’ll still get emails about your money and your account’s safety.</p>{error && <p className="err" role="alert">{error}</p>}<button type="button" className="btn pri wide" id="unsub" disabled={state === 'busy'} onClick={() => void stop()}>{state === 'busy' ? 'One moment…' : 'Stop news emails'}</button></>}
      <p className="center"><Link className="tap-link" to="/">Go to the app</Link></p>
    </Layout>
  )
}
