// Stage 15: the full history of tasks, ideas, shout-outs and credits, 30 at a time, however long it gets.
import { useState } from 'react'
import { useAuth } from '../lib/auth'
import { creditWords, useFamily } from '../lib/familyData'
import { auDate, sydDay } from '../lib/stats'
import { usePaged } from '../lib/paged'
import { Flow, LoadProblem, RowsLoading, useBack } from '../components/rd'

export interface CreditRow { id: number; teen_id: string; change: number; reason: string; created_at: string }
interface Row { id: string; teen_id: string; created_at: string; title?: string; text?: string; final_title?: string | null; final_credits?: number | null; change?: number; reason?: string | null; decision?: string; status?: string; credits_given?: number | null }
const KINDS = [['submissions', 'Tasks'], ['ideas', 'Ideas'], ['shoutouts', 'Shout-outs'], ['credits', 'Credits']] as const
const WORD: Record<string, string> = { pending: 'Waiting', approved: 'Approved', not_yet: 'Not yet', declined: 'Not this time', rejected: 'Not this time' }

export default function History() {
  const side = useAuth().role === 'teen' ? 'teen' : 'parent'
  const fam = useFamily()
  const back = useBack(side === 'teen' ? '/teen/tasks' : '/parent/tasks')
  const [kind, setKind] = useState<string>('submissions')
  const [teen, setTeen] = useState('')
  const list = usePaged<Row>('history_page', { p_kind: kind, p_teen: teen || null }, (r) => r.created_at, fam.loaded ? `${kind}:${teen}:${fam.pendingCount}` : null)
  return (
    <Flow side={side} title="History" onBack={back}>
      <div className="chipsx" role="group" aria-label="What to show">{KINDS.map(([v, l]) => <button key={v} type="button" aria-pressed={kind === v} onClick={() => setKind(v)}>{l}</button>)}</div>
      {side === 'parent' && fam.teens.length > 1 && <div className="row sortrow"><span /><label className="sortsel"><span>Teen</span><select value={teen} onChange={(e) => setTeen(e.target.value)}><option value="">Everyone</option>{fam.teens.map((t) => <option key={t.id} value={t.id}>{t.nickname}</option>)}</select></label></div>}
      {list.error ? <LoadProblem retry={list.retry} /> : !list.rows ? <RowsLoading label="Loading history…" /> : !list.rows.length ? <p className="muted" id="history-none">Nothing here yet.</p> : (
        <ul className="rows card" id="history">
          {list.rows.map((r) => {
            const c = r.change ?? (r.status === 'approved' && kind === 'ideas' ? 0 : r.credits_given ?? 0), st = r.decision ?? r.status
            return <li key={r.id} className="row-static"><span className="grow"><b className="clamp2">{kind === 'credits' ? creditWords(r.reason) : r.final_title ?? r.title ?? r.text}</b>
              <span className="muted" style={{ display: 'block', fontSize: 14 }}>{[fam.teens.length > 1 && fam.teens.find((t) => t.id === r.teen_id)?.nickname, auDate(sydDay(r.created_at)), st && (WORD[st] ?? st), kind !== 'credits' && r.reason].filter(Boolean).join(' · ')}</span></span>
              {!!c && <b className={c > 0 ? 'up' : ''}>{c > 0 ? '+' : ''}{c}</b>}</li>
          })}
        </ul>
      )}
      {list.more && <button type="button" className="more-btn" disabled={list.busy} onClick={list.next}>{list.busy ? 'Loading…' : 'Show more'}</button>}
    </Flow>
  )
}
