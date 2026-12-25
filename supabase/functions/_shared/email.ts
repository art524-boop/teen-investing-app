// What our emails look like, and who sends them. No personal details beyond the message itself:
// amounts, names and account numbers stay in the app.
import { LICENSED } from './licensed.ts'

export interface Mail { to: string; subject: string; body: string; url?: string | null; unsubscribe?: string | null; kind?: string }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function render(m: Mail, app: { name: string; site: string }): { html: string; text: string } {
  const link = m.url && m.url.startsWith('/') ? app.site + m.url : null
  // Someone who asked for an invitation has no account: other words, and a link to delete the address.
  const ask = m.kind === 'invitation' && !!link
  const button = ask ? 'Confirm my email' : 'Open the app'
  const stop = ask ? link!.replace('do=confirm', 'do=remove') : m.unsubscribe ? `${app.site}/unsubscribe?k=${m.unsubscribe}` : null
  const stopWords = ask ? 'Delete my email' : 'Stop these emails'
  const why = ask ? 'Someone typed this address on our invitation page.' : stop ? 'You asked for news by email.' : 'We send this because it is about your account. It can’t be switched off.'
  const example = LICENSED ? '' : 'Example prices. No real money moves yet.'
  const text = [m.subject, '', m.body, link ? `\n${button}: ${link}` : '', '', example, 'We will never ask for your password, PIN or codes.', why, stop ? `${stopWords}: ${stop}` : ''].filter((x, i) => x || i < 3).join('\n')
  const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(m.subject)}</title></head>
<body style="margin:0;background:#f3f7f1;font-family:Lexend,Verdana,Arial,sans-serif;color:#13201b"><div style="max-width:520px;margin:0 auto;padding:24px 16px">
<p style="margin:0 0 16px;font-weight:700;color:#1d4a3b">${esc(app.name)}</p>
<div style="background:#fff;border-radius:16px;padding:24px"><h1 style="font-size:20px;line-height:1.3;margin:0 0 12px">${esc(m.subject)}</h1>
<p style="font-size:16px;line-height:1.5;margin:0;white-space:pre-line">${esc(m.body)}</p>${link ? `
<p style="margin:20px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#1d4a3b;color:#fff;text-decoration:none;border-radius:12px;padding:13px 20px;font-weight:600">${button}</a></p>` : ''}</div>
<p style="font-size:13px;line-height:1.5;color:#4b5d55;margin:16px 4px 0">${example ? `${example} ` : ''}We will never ask for your password, PIN or codes. ${why}${stop ? ` <a href="${esc(stop)}" style="color:#1d4a3b">${stopWords}</a>.` : ''}</p>
</div></body></html>`
  return { html, text }
}

export type Send = (m: Mail & { html: string; text: string; id: string }) => Promise<{ ok: boolean; result: string }>
/** The connected sender, or null when there is none. A real one is added here, and nowhere else, once chosen. */
export function sender(env: (k: string) => string | undefined): Send | null {
  const from = env('EMAIL_FROM') ?? 'hello@example.invalid', name = env('EMAIL_FROM_NAME') ?? 'Teen Invest'
  if (env('EMAIL_PROVIDER') === 'mailpit') { // the local mail catcher: nothing leaves the machine
    return async (m) => {
      const r = await fetch(`${env('EMAIL_URL')}/api/v1/send`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ From: { Email: from, Name: name }, To: [{ Email: m.to }], Subject: m.subject, HTML: m.html, Text: m.text, Headers: { 'X-Message-Id': m.id, ...(m.unsubscribe ? { 'List-Unsubscribe': `<${m.unsubscribe}>` } : {}) } }),
      })
      return { ok: r.ok, result: r.ok ? 'sent' : `refused ${r.status}` }
    }
  }
  return null
}
