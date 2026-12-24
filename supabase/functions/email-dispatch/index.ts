// email-dispatch: sends the emails waiting in the queue. Called by the minute job once a sender is
// connected. Takes no input. With no sender connected it does nothing, so nothing is lost or
// pretended. Never logs an address or the message.
import { ORIGINS, adminClient, json, serve } from '../_shared/common.ts'
import { render, sender } from '../_shared/email.ts'

serve(async () => {
  const send = sender((k) => Deno.env.get(k))
  if (!send) return json(200, { ok: true, sent: 0, sender: false })
  const db = adminClient(), app = { name: Deno.env.get('EMAIL_FROM_NAME') ?? 'Teen Invest', site: ORIGINS.site }
  const { data, error } = await db.rpc('svc_email_claim', { p_limit: 50 })
  if (error) throw error
  let sent = 0
  for (const m of (data ?? []) as { id: number; kind: string; subject: string; body: string; url: string | null; to: string | null; blocked: boolean; unsubscribe: string | null }[]) {
    let ok = false, result = 'blocked'
    if (m.to && !m.blocked && !/\.invalid$/i.test(m.to)) {
      try {
        const mail = { kind: m.kind, to: m.to, subject: m.subject, body: m.body, url: m.url, unsubscribe: m.unsubscribe }
        ;({ ok, result } = await send({ ...mail, ...render(mail, app), id: String(m.id) }))
      } catch { result = 'no answer' }
    }
    if (ok) sent++
    const { error: e } = await db.rpc('svc_email_done', { p_id: m.id, p_ok: ok, p_result: result })
    if (e) throw e
  }
  return json(200, { ok: true, sent })
})
