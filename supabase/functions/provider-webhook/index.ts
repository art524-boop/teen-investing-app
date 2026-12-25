// Where a payments, identity, broker or price provider reports back: /provider-webhook?kind=payments&forceFunctionRegion=ap-southeast-2
// The last part keeps it in Sydney: without it, it runs on the server nearest the provider. Give every provider the whole address.
//
// Nothing here trusts the caller: each message must carry a signature made with that provider's
// secret in the last five minutes, and the database refuses events for any kind that isn't switched
// on. A message sent twice is applied once (its id). With no provider connected there are no
// secrets, so every message is refused.
// Never log the body, the signature or a secret.
import { REGION, adminClient } from '../_shared/common.ts'
import { KINDS, readEvent, signatureOk, type Kind } from '../_shared/webhook.ts'

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...REGION } })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: 'method' })
  const kind = new URL(req.url).searchParams.get('kind') as Kind
  const body = await req.text()
  if (body.length > 100_000) return reply(413, { error: 'too_big' })
  const name = KINDS.includes(kind) ? `PROVIDER_${kind.toUpperCase()}_WEBHOOK_SECRET` : ''
  const secrets = name ? [Deno.env.get(name) ?? '', Deno.env.get(`${name}_OLD`) ?? ''] : []
  // The same answer for an unknown kind, no secret, a wrong signature and an old one.
  if (!(await signatureOk(req.headers.get('x-webhook-signature'), body, secrets))) return reply(401, { error: 'signature' })
  const e = readEvent(body)
  if (!e) return reply(400, { error: 'event' })
  const { data, error } = await adminClient().rpc('svc_provider_event', { p_kind: kind, p_event_id: e.id, p_type: e.type, p_subject: e.subject ?? null, p_payload: e.data })
  if (error) {
    console.error('provider-webhook:', kind, e.type, error.code ?? 'failed')
    // 409: not switched on, so the provider can stop. 500: ours to fix, so it tries again.
    return /No provider is switched on/.test(error.message) ? reply(409, { error: 'off' }) : reply(500, { error: 'failed' })
  }
  return reply(200, { ok: true, result: data })
})
