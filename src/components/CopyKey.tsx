import { useState } from 'react'

/** The authenticator's set-up key, with a button to copy it: on one phone there is nothing to scan with. */
export function CopyKey({ secret, className = 'btn sm' }: { secret: string; className?: string }) {
  const [say, setSay] = useState('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(secret); setSay('Copied. Paste it into your authenticator app.') } catch { setSay('Couldn’t copy it. Press and hold the key instead.') }
  }
  return (
    <>
      <p className="secret" aria-label="Setup key">{secret}</p>
      <button type="button" className={className} id="copy-key" onClick={() => void copy()}>Copy the key</button>
      <p className="fine" role="status" style={{ margin: '4px 0 0' }}>{say}</p>
    </>
  )
}
