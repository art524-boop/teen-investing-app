import { useState } from 'react'
import { fmtDate } from '../../lib/api'

export interface Invite {
  code: string
  expires_at: string
}

/** Shows an invite code with a copy button, its expiry, and how the teen uses it. */
export function InviteCard({ nickname, invite }: { nickname: string; invite: Invite }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(invite.code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setCopied(false)
    }
  }
  // Send it straight from the phone (share sheet), or copy it where sharing isn't available.
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const share = async () => {
    try { await navigator.share({ title: 'Your invite code', text: `Your invite code for our family's practice investing app: ${invite.code} (works once). Open ${window.location.origin} and tap "I'm a teen".` }) } catch { /* cancelled */ }
  }
  return (
    <div className="card calm" data-tour="invite">
      <div className="h3" style={{ margin: '0 0 6px' }}>Send this to your teen</div>
      <div className="lbl">Invite code for {nickname}</div>
      <div className="code" aria-label={`Invite code: ${invite.code.split('').join(' ')}`}>{invite.code}</div>
      <button type="button" className="btn wide" onClick={copy} style={{ marginTop: 4 }}>
        {copied ? 'Copied ✓' : 'Copy code'}
      </button>
      {canShare && <button type="button" className="btn wide" onClick={share} style={{ marginTop: 8 }}>Share…</button>}
      <span className="sr-only" role="status">{copied ? 'Code copied' : ''}</span>
      <p className="fine">Works once. Expires {fmtDate(invite.expires_at)} (Sydney time).</p>
      <p className="fine">
        On {nickname}'s phone: open <b>{window.location.host}</b>, tap <b>I'm a teen</b>, then enter this code.
      </p>
    </div>
  )
}
