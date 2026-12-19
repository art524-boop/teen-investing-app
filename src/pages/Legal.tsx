// Stage 14: legal documents from the database (newest version of each), and the placeholder
// PDS and TMD page for each fund.
import { Link, Navigate, useNavigate, useParams } from '../lib/router'
import { Layout } from '../components/Layout'
import { Spinner } from '../components/ui'
import { DocBody, isDocKind, useLegalDocs, type DocKind } from '../lib/legal'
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
  if (!isDocKind(kind)) return <Navigate to="/legal" replace />
  const d = docs?.find((x) => x.kind === kind)
  return (
    <Layout side="neutral" title={d?.title ?? 'Legal document'}>
      <Back />
      {error && <p className="err" role="alert">{error}</p>}
      {!docs && !error && <Spinner />}
      {docs && !d && <p>This document isn't available right now.</p>}
      {d && (
        <article>
          <h1>{d.title}</h1>
          <p className="muted">Version {d.version} · published {longDate(d.published_at)}</p>
          <DocBody body={d.body} />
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
