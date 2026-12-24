// Stage 14: the legal documents (FSG, terms, privacy policy, general advice warning, teen guide).
// They live in the database with a version number, so an accepted version is always on record.
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { supabase } from './supabase'
import { errorText } from './api'
import { withAppName } from './app'

export type DocKind = 'fsg' | 'terms' | 'privacy' | 'advice_warning' | 'teen_guide'
export interface LegalDoc { id: string; kind: DocKind; version: number; title: string; summary: string; body: string; published_at: string; needs_acceptance: boolean; changes?: string | null; effective_on?: string | null }

export const DOC_ORDER: DocKind[] = ['fsg', 'advice_warning', 'terms', 'privacy', 'teen_guide']
export const isDocKind = (k: string | undefined): k is DocKind => !!k && (DOC_ORDER as string[]).includes(k)

let all: Promise<LegalDoc[]> | null = null
let versions: LegalDoc[] = []
/** Every version of one document, newest first (after latestDocs has loaded). */
export const docVersions = (kind: DocKind) => versions.filter((d) => d.kind === kind)
export const docById = (id: string | null) => versions.find((d) => d.id === id)
const started = (d: LegalDoc) => !d.effective_on || d.effective_on <= new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(new Date())
/** The newest version of every document (cached for the session). */
export function latestDocs(): Promise<LegalDoc[]> {
  all ??= (async () => {
    const { data, error } = await supabase.from('legal_documents')
      .select('id, kind, version, title, summary, body, published_at, needs_acceptance, changes, effective_on').order('version', { ascending: false })
    if (error) { all = null; throw error }
    const seen = new Map<string, LegalDoc>()
    // The text holds {{app_name}} where the app's name goes (app.config.json).
    versions = ((data ?? []) as LegalDoc[]).map((d) => ({ ...d, title: withAppName(d.title), summary: withAppName(d.summary), body: withAppName(d.body), changes: d.changes ? withAppName(d.changes) : null }))
    // The version in force today; one published for a later day is listed as coming.
    for (const d of versions) if (!seen.has(d.kind) && started(d)) seen.set(d.kind, d)
    return DOC_ORDER.map((k) => seen.get(k)).filter((d): d is LegalDoc => !!d)
  })()
  return all
}

export function useLegalDocs() {
  const [docs, setDocs] = useState<LegalDoc[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    latestDocs().then((d) => { if (live) setDocs(d) }).catch((e) => { if (live) setError(errorText(e)) })
    return () => { live = false }
  }, [])
  return { docs, error }
}

/** **bold** inside a line. */
function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : <Fragment key={i}>{p}</Fragment>))
}

/** The document text: "## " headings, "- " bullets, blank lines between paragraphs, **bold**. */
export function DocBody({ body, level = 2 }: { body: string; level?: 2 | 3 }) {
  const out: ReactNode[] = []
  let bullets: string[] = []
  let para: string[] = []
  const H = level === 2 ? 'h2' : 'h3'
  const flush = () => {
    if (para.length) { out.push(<p key={`p${out.length}`}>{inline(para.join(' '))}</p>); para = [] }
    if (bullets.length) { out.push(<ul key={`u${out.length}`}>{bullets.map((b, i) => <li key={i}>{inline(b)}</li>)}</ul>); bullets = [] }
  }
  for (const raw of withAppName(body).split('\n')) {
    const line = raw.trimEnd()
    if (!line.trim()) { flush(); continue }
    if (line.startsWith('## ')) { flush(); out.push(<H key={`h${out.length}`}>{inline(line.slice(3))}</H>); continue }
    if (line.startsWith('- ')) { if (para.length) { const b = bullets; bullets = []; flush(); bullets = b } bullets.push(line.slice(2)); continue }
    if (bullets.length) flush()
    para.push(line.trim())
  }
  flush()
  return <div className="docbody">{out}</div>
}

/** Plain text of a document (for the PDF copy). */
export const docPlain = (body: string) => body.replace(/\*\*/g, '')
