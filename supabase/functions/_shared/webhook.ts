// The signature on a provider's message: "t=<seconds>,v1=<hex HMAC-SHA256 of `${t}.${body}`>".
// No Deno or npm here, so the unit tests can run it. Never log the secret, the header or the body.

export const MAX_AGE_SECONDS = 300
export const KINDS = ['payments', 'identity', 'broker', 'prices', 'email', 'documents'] as const
export type Kind = (typeof KINDS)[number]

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')

export async function sign(secret: string, t: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)))
}

/** Compares every character, so the time taken says nothing about where two texts differ. */
export function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}

/** `secrets`: the current one, and the one before it while a provider changes over. */
export async function signatureOk(header: string | null, body: string, secrets: string[], now = Date.now()): Promise<boolean> {
  const parts = (header ?? '').split(',').map((x) => x.trim())
  const t = Number(parts.find((x) => x.startsWith('t='))?.slice(2))
  const given = parts.filter((x) => x.startsWith('v1=')).map((x) => x.slice(3).toLowerCase())
  if (!Number.isInteger(t) || !given.length || Math.abs(now / 1000 - t) > MAX_AGE_SECONDS) return false
  let ok = false
  for (const s of secrets.filter((x) => x.length >= 32)) {
    const want = await sign(s, t, body)
    for (const g of given) if (same(g, want)) ok = true
  }
  return ok
}

export interface ProviderEvent { id: string; type: string; subject: string; data: Record<string, unknown> }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The one shape every adapter must send (docs/architecture.md, "Provider contracts"). */
export function readEvent(body: string): ProviderEvent | null {
  try {
    const e = JSON.parse(body) as ProviderEvent
    const ok = typeof e.id === 'string' && e.id.length >= 4 && e.id.length <= 200 && typeof e.type === 'string' && /^[a-z]+(\.[a-z_]+)?$/.test(e.type)
      && (e.subject == null || (typeof e.subject === 'string' && UUID.test(e.subject))) && (e.data == null || (typeof e.data === 'object' && !Array.isArray(e.data)))
    return ok ? { ...e, data: e.data ?? {} } : null
  } catch { return null }
}
