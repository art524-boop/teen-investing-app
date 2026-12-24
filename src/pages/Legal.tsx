// Stage 14: legal documents from the database (newest version of each), and the placeholder
// PDS and TMD page for each fund.
import { Link, Navigate, useNavigate, useParams, useSearchParams } from '../lib/router'
import { Layout } from '../components/Layout'
import { Spinner } from '../components/ui'
import { DocBody, docVersions, isDocKind, useLegalDocs, type DocKind } from '../lib/legal'
import { longDate } from '../lib/invest'

function Back() {
  const nav = useNavigate()
  return <p><button type="button" className="btn ghost sm" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/'))}>← Back</button></p>
}

/** /legal: every document, newest version. */
export default function LegalIndex() {
  const { docs, error } = useLegalDocs()
  return (
    <Layout side="neutral" title="Legal documents">
      <Back />
      <h1>Legal documents</h1>
      <p className="lead">Please read these before you open an account. Each one shows its version and date.</p>
      {error && <p className="err" role="alert">{error}</p>}
      {!docs && !error && <Spinner />}
      {docs && (
        <ul className="rows card">
          {docs.map((d) => (
            <li key={d.kind}><Link className="row-link" to={`/legal/${d.kind}`}><span className="grow"><b>{d.title}</b><span className="muted one">Version {d.version} · {d.summary}</span></span></Link></li>
          ))}
        </ul>
      )}
    </Layout>
  )
}

export function LegalDocPage({ kind: fixed }: { kind?: DocKind }) {
  const params = useParams()
  const kind = fixed ?? params.kind
  const { docs, error } = useLegalDocs()
  const v = Number(useSearchParams()[0].get('v'))
  if (!isDocKind(kind)) return <Navigate to="/legal" replace />
  const latest = docs?.find((x) => x.kind === kind)
  const all = docs ? docVersions(kind) : []
  const d = all.find((x) => x.version === v) ?? latest
  return (
    <Layout side="neutral" title={d?.title ?? 'Legal document'}>
      <Back />
      {error && <p className="err" role="alert">{error}</p>}
      {!docs && !error && <Spinner />}
      {docs && !d && <p>This document isn't available right now.</p>}
      {d && (
        <article>
          <h1>{d.title}</h1>
          <p className="muted">Version {d.version} · published {longDate(d.published_at)}{d.effective_on ? ` · in force from ${longDate(d.effective_on)}` : ''}</p>
          {latest && d.version < latest.version && <p className="tip-card">This is an older version. <Link to={`/legal/${kind}`}>Read the current one</Link>.</p>}
          {latest && d.version > latest.version && <p className="tip-card">This version hasn’t started yet. <Link to={`/legal/${kind}`}>Read the current one</Link>.</p>}
          {d.changes && <section className="card soft" id="doc-changes"><h2 style={{ marginTop: 0 }}>What changed</h2><p style={{ whiteSpace: 'pre-line', margin: 0 }}>{d.changes}</p></section>}
          <DocBody body={d.body} />
          {all.length > 1 && <details className="card" id="doc-versions"><summary><b>Every version</b></summary><ul className="plain-list">{all.map((x) => <li key={x.version}><Link to={`/legal/${kind}?v=${x.version}`}>Version {x.version}</Link> <span className="muted">· {longDate(x.published_at)}</span></li>)}</ul></details>}
          <p className="muted"><Link to="/legal">All legal documents</Link></p>
        </article>
      )}
    </Layout>
  )
}

const FUND_DOC = {
  pds: { title: 'Product Disclosure Statement', short: 'PDS', what: 'The PDS is the fund issuer’s document about the fund: what it invests in, its fees, risks and how it works.' },
  tmd: { title: 'Target Market Determination', short: 'TMD', what: 'The TMD is the fund issuer’s description of the kind of investor the fund is designed for.' },
} as const

/** /legal/fund/:code/:doc: the issuer's PDS or TMD for a fund. */
export function FundDocPage() {
  const { code = '', doc = '' } = useParams()
  if (doc !== 'pds' && doc !== 'tmd') return <Navigate to="/legal" replace />
  const f = FUND_DOC[doc]
  const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
  return (
    <Layout side="neutral" title={`${c} ${f.short}`}>
      <Back />
      <h1>{c}: {f.title}</h1>
      <p>{f.what}</p>
      <div className="card soft" role="note">
        <p style={{ margin: 0 }}><b>[Link to the issuer’s {f.short} for {c}.]</b> The issuer publishes the current version. Read it before you decide to invest in this fund.</p>
      </div>
      <p className="muted">General information, not advice. Past performance is not a reliable indicator of future performance.</p>
    </Layout>
  )
}

/** /accessibility: what works, what doesn't yet, and how to tell us. */
export function Accessibility() {
  return (
    <Layout side="neutral" title="Accessibility">
      <Back />
      <h1>Accessibility</h1>
      <p className="lead">Everyone in a family should be able to use this app.</p>
      <p>We aim for the Web Content Accessibility Guidelines (WCAG) 2.2, level AA. We check every main screen with an automatic tool on each change, and by keyboard and with large text.</p>
      <h2>What you can do</h2>
      <ul>
        <li>Use every screen with a keyboard or a screen reader. The garden and every chart are also described in words, and each chart can be shown as a table.</li>
        <li>Make text up to twice as big without losing anything.</li>
        <li>Turn on “reduce motion” on your phone: things then fade instead of moving.</li>
        <li>Turn garden and game sounds off.</li>
      </ul>
      <h2>What we’re still working on</h2>
      <ul>
        <li>PDF statements are plain text without headings for screen readers. The same numbers are on the statement’s screen in the app.</li>
        <li>In the garden, moving decorations by dragging needs a pointer. The Arrange list does the same job without one.</li>
      </ul>
      <h2>Something in your way?</h2>
      <p>Tell us and we’ll help you get it done another way. <Link to="/help/ask">Ask for help</Link></p>
    </Layout>
  )
}
