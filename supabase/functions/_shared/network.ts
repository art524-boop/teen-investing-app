// Who is calling, and from which website. Pure functions, so the unit tests can check them.

/**
 * The caller's network address. Cloudflare sets cf-connecting-ip itself and replaces anything a
 * client sends under that name. Without it, use the last x-forwarded-for entry: each proxy adds
 * to the end, so the first entries can be made up by the caller.
 */
export function networkAddress(get: (name: string) => string | null): string {
  const cf = get('cf-connecting-ip')?.trim()
  if (cf) return cf
  const hops = (get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  return hops[hops.length - 1] || get('x-real-ip')?.trim() || 'unknown'
}

export interface OriginRules {
  /** The live site, e.g. https://teeninvest8.netlify.app */
  site: string
  /** More addresses (a custom domain), comma separated. */
  extra?: string | null
  /** Pages served from this computer: only for a local copy of the back end. */
  local?: boolean
}
const LOCALHOST = /^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/
const clean = (s: string) => s.trim().replace(/\/+$/, '')

/** May a page at this address call the server functions? No origin: not a browser page. */
export function originAllowed(origin: string | null, r: OriginRules): boolean {
  if (!origin) return true
  const site = clean(r.site)
  if (origin === site || (r.extra ?? '').split(',').map(clean).filter(Boolean).includes(origin)) return true
  if (r.local && LOCALHOST.test(origin)) return true
  // Netlify previews of this site only.
  const host = /^https:\/\/([a-z0-9-]+)\.netlify\.app$/.exec(site)?.[1]
  return !!host && new RegExp(`^https://deploy-preview-\\d+--${host}\\.netlify\\.app$`).test(origin)
}

/** Where a reset link may lead: the page that asked for it, or the live site. */
export function resetRedirect(wanted: unknown, origin: string | null, r: OriginRules): string {
  const live = `${clean(r.site)}/parent/reset`
  if (typeof wanted !== 'string' || !origin) return live
  return wanted === `${origin}/parent/reset` && originAllowed(origin, r) ? wanted : live
}
