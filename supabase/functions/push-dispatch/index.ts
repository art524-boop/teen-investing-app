// Stage 13 Part E: sends waiting web-push notifications (push_outbox).
//   POST {}                          → claims waiting pushes and sends them (called every minute by
//                                      pg_cron + pg_net, and by the app right after an action)
//   POST { action: 'public_key' }    → the VAPID public key (made on first use)
// No sign-in is needed: the function takes no input except the action and only sends what the
// database has queued for people who subscribed. The VAPID key pair is made here and kept in
// Supabase Vault; it is never printed or logged. Never log subscription endpoints or message text.
import webpush from 'npm:web-push@3.6.7'
import { adminClient, json, serve } from '../_shared/common.ts'

const SUBJECT = 'https://teeninvest8.netlify.app'
type Keys = { publicKey: string; privateKey: string }

async function keys(): Promise<Keys> {
  const db = adminClient()
  const { data, error } = await db.rpc('svc_push_keys')
  if (error) throw error
  if (data?.publicKey && data?.privateKey) return data as Keys
  const made = webpush.generateVAPIDKeys() as Keys
  const { error: setErr } = await db.rpc('svc_push_keys_set', { p_keys: made })
  if (setErr) throw setErr
  // Another run may have saved first: always use what is stored.
  const { data: again, error: e2 } = await db.rpc('svc_push_keys')
  if (e2) throw e2
  return again as Keys
}

serve(async (_req, body) => {
  const k = await keys()
  if (body.action === 'public_key') return json(200, { publicKey: k.publicKey })

  webpush.setVapidDetails(SUBJECT, k.publicKey, k.privateKey)
  const db = adminClient()
  let sentTotal = 0
  for (let round = 0; round < 3; round++) {
    const { data: batch, error } = await db.rpc('svc_push_claim', { p_limit: 100 })
    if (error) throw error
    const items = (batch ?? []) as { id: number; kind: string; title: string; body: string; url: string; subs: { id: string; endpoint: string; p256dh: string; auth: string }[] }[]
    if (!items.length) break
    const sent: number[] = [], failed: number[] = [], ok = new Set<string>(), gone = new Set<string>(), bad = new Set<string>()
    await Promise.all(items.map(async (it) => {
      if (!it.subs.length) { sent.push(it.id); return }
      const payload = JSON.stringify({ title: it.title, body: it.body, url: it.url, tag: it.kind })
      let any = false
      await Promise.all(it.subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 12, urgency: 'normal' })
          any = true; ok.add(s.id)
        } catch (e) {
          const code = Number((e as { statusCode?: number }).statusCode ?? 0)
          if (code === 404 || code === 410) gone.add(s.id)
          else bad.add(s.id)
        }
      }))
      ;(any || it.subs.every((s) => gone.has(s.id)) ? sent : failed).push(it.id)
    }))
    sentTotal += sent.length
    const { error: fe } = await db.rpc('svc_push_finish', { p_sent: sent, p_failed: failed, p_ok_subs: [...ok], p_gone_subs: [...gone], p_bad_subs: [...bad] })
    if (fe) throw fe
    if (items.length < 100) break
  }
  return json(200, { ok: true, sent: sentTotal })
})
