import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { firstScreenDone, liveChannel, supabase } from './supabase'
import { useAuth } from './auth'
import { errorText } from './api'
import { clearPhone } from './device'
import { dataArrived, offline } from './net'
import { bumpLive, clearCache } from './cache'
import type { RealtimePostgresChangesPayload } from '@supabase/realtime-js'

export type Proof = 'none' | 'note' | 'check-in'

export interface TeenLite {
  id: string
  nickname: string
  age_band: number
  avatar: string
  username: string | null
  locked_until: string | null
  login_rests_until?: string | null
  unlocked_level: number
  /** The level their milestones had reached when courses began to open by learning (private.learn_level). */
  learn_level?: number
  created_at: string
  /** The teen's own few words on the garden sign. */
  goal?: string | null
  /** 16 and up: a plainer, Money-first home. */
  simple_home?: boolean
}
/** A lesson a parent has passed (the family sees that, not the score). */
export interface ParentLesson { module_id: string; parent_id: string; passed_at: string | null }
/** Something a teen sent their parent to talk about: a lesson in their own words, or a money question. */
export interface Talk { id: string; teen_id: string; kind: 'explain' | 'question'; ref: string; title: string; body: string | null; created_at: string; seen_at: string | null }
/** A parent's line about why they chose a fund, for one teen. */
export interface FundNote { teen_id: string; etf_code: string; parent_id: string | null; body: string; updated_at: string }
export interface Progress {
  teen_id: string
  module_id: string
  attempts: number
  best_score: number
  last_score: number | null
  passed_at: string | null
  credit_status: 'none' | 'pending' | 'given' | 'not_yet'
  credit_reason: string | null
  credit_decided_at: string | null
  /** What the first pass was worth on the day. */
  credits?: number | null
  updated_at: string
}
export interface Task {
  id: string
  teen_id: string
  title: string
  category: string
  credits: number
  repeats: 'none' | 'weekly'
  proof_type: Proof
  due_date: string | null
  status: 'open' | 'submitted' | 'done' | 'archived'
  reopen_at: string | null
  created_at: string
}
export interface Submission {
  id: string
  task_id: string
  teen_id: string
  note: string | null
  submitted_at: string
  decision: 'pending' | 'approved' | 'not_yet'
  reason: string | null
  credits_given: number | null
  decided_at: string | null
}
export interface Idea {
  id: string
  teen_id: string
  title: string
  credits_asked: number
  status: 'pending' | 'approved' | 'declined'
  final_title: string | null
  final_credits: number | null
  created_at: string
  decided_at: string | null
}
export interface Shoutout {
  id: string
  teen_id: string
  text: string
  status: 'pending' | 'approved' | 'not_yet'
  reason: string | null
  credits_given: number | null
  created_at: string
  decided_at: string | null
}
export interface LedgerRow {
  id: number
  teen_id: string
  change: number
  reason: string
  source_type: string
  created_at: string
}

interface FamilyData {
  loading: boolean
  /** The family's data has arrived at least once (so an empty list really is empty). */
  loaded: boolean
  error: string
  familyName: string
  /** The demo family (banner: resets every night). */
  isDemo: boolean
  parentName: string
  teens: TeenLite[]
  tasks: Task[]
  submissions: Submission[]
  ideas: Idea[]
  shoutouts: Shoutout[]
  ledger: LedgerRow[]
  balances: Record<string, number>
  progress: Progress[]
  parentLessons: ParentLesson[]
  talks: Talk[]
  fundNotes: FundNote[]
  /** families.module_auto_credit: module credits given automatically on a first pass. */
  autoModuleCredit: boolean
  /** families.lesson_credits: what a first pass gives from now on. */
  lessonCredits: number
  /** Parent with several teens: totals side by side (off until they choose it). */
  sideBySide: boolean
  /** Parent: when they ticked "general information, not advice" (asked once per account). */
  generalInfoAckAt: string | null
  ackGeneralInfo: () => Promise<string>
  /** Parent: items waiting for a decision. */
  pendingCount: number
  /** Teen: decisions made since they last opened Tasks. */
  newDecisions: number
  markDecisionsSeen: () => void
  reload: () => Promise<void>
}

const Ctx = createContext<FamilyData | null>(null)

/** How long credits may arrive ahead of the approval they pay for before the app catches up. */
const PAID_GRACE_MS = 2000
const TABLES = ['tasks', 'task_submissions', 'task_ideas', 'shoutouts', 'credit_ledger', 'module_progress', 'teens', 'talks'] as const

type Table = typeof TABLES[number]
type Row = Record<string, unknown>
type State = Omit<FamilyData, 'reload' | 'markDecisionsSeen' | 'pendingCount' | 'newDecisions' | 'ackGeneralInfo'>
interface Snapshot {
  family: { family_name: string; parent_name: string } | null
  flags: { exists?: boolean; is_demo?: boolean } | null
  module_auto_credit: boolean | null
  lesson_credits?: number
  show_side_by_side?: boolean
  general_info_ack_at?: string | null
  teens: TeenLite[]; tasks: Task[]; submissions: Submission[]; ideas: Idea[]; shoutouts: Shoutout[]
  ledger: LedgerRow[]; balances: Record<string, number>; progress: Progress[]
  parent_lessons?: ParentLesson[]; talks?: Talk[]; fund_notes?: FundNote[]
}

/** Upsert or remove one row from a Realtime change; null when it can't be applied (then refetch). */
function patch<T extends Row>(list: T[], p: RealtimePostgresChangesPayload<Row>, same: (a: T, b: Row) => boolean, pick: (r: Row) => T, first = false): T[] | null {
  if (p.eventType === 'DELETE') {
    const old = p.old as Row
    if (!old || Object.keys(old).length === 0) return null
    return list.filter((x) => !same(x, old))
  }
  const row = pick(p.new as Row)
  const i = list.findIndex((x) => same(x, row))
  if (i >= 0) return list.map((x, k) => (k === i ? row : x))
  return first ? [row, ...list] : [...list, row]
}
const only = (keys: string[]) => (r: Row): Row => Object.fromEntries(keys.map((k) => [k, r[k] ?? null]))
const byId = (a: Row, b: Row) => a.id === b.id

function applyChange(s: State, table: Table, p: RealtimePostgresChangesPayload<Row>): State | null {
  switch (table) {
    case 'tasks': {
      const v = patch(s.tasks as unknown as Row[], p, byId, only(['id', 'teen_id', 'title', 'category', 'credits', 'repeats', 'proof_type', 'due_date', 'status', 'reopen_at', 'created_at']))
      return v && { ...s, tasks: v as unknown as Task[] }
    }
    case 'task_submissions': {
      const v = patch(s.submissions as unknown as Row[], p, byId, only(['id', 'task_id', 'teen_id', 'note', 'submitted_at', 'decision', 'reason', 'credits_given', 'decided_at']), true)
      return v && { ...s, submissions: v as unknown as Submission[] }
    }
    case 'task_ideas': {
      const v = patch(s.ideas as unknown as Row[], p, byId, only(['id', 'teen_id', 'title', 'credits_asked', 'status', 'final_title', 'final_credits', 'created_at', 'decided_at']), true)
      return v && { ...s, ideas: v as unknown as Idea[] }
    }
    case 'shoutouts': {
      const v = patch(s.shoutouts as unknown as Row[], p, byId, only(['id', 'teen_id', 'text', 'status', 'reason', 'credits_given', 'created_at', 'decided_at']), true)
      return v && { ...s, shoutouts: v as unknown as Shoutout[] }
    }
    case 'module_progress': {
      const same = (a: Row, b: Row) => a.teen_id === b.teen_id && a.module_id === b.module_id
      const v = patch(s.progress as unknown as Row[], p, same, only(['teen_id', 'module_id', 'attempts', 'best_score', 'last_score', 'passed_at', 'credit_status', 'credit_reason', 'credit_decided_at', 'credits', 'updated_at']))
      return v && { ...s, progress: v as unknown as Progress[] }
    }
    case 'talks': return null // rare: load the family again
    case 'teens': {
      if (p.eventType !== 'UPDATE') return null // a teen added or removed: refetch
      const v = patch(s.teens as unknown as Row[], p, byId, only(['id', 'nickname', 'age_band', 'avatar', 'username', 'locked_until', 'login_rests_until', 'unlocked_level', 'created_at', 'goal', 'simple_home']))
      // learn_level isn't a column: keep what the family's data said.
      return v && { ...s, teens: (v as unknown as TeenLite[]).map((t) => ({ ...t, learn_level: t.learn_level ?? s.teens.find((x) => x.id === t.id)?.learn_level })) }
    }
    case 'credit_ledger': {
      if (p.eventType !== 'INSERT') return null // the ledger is append-only; anything else: refetch
      const r = p.new as Row
      if (s.ledger.some((x) => x.id === r.id)) return s
      const row = only(['id', 'teen_id', 'change', 'reason', 'source_type', 'created_at'])(r) as unknown as LedgerRow
      const t = row.teen_id
      return { ...s, ledger: [row, ...s.ledger].slice(0, 200), balances: { ...s.balances, [t]: (s.balances[t] ?? 0) + Number(row.change) } }
    }
  }
  return null
}

/** A credit's reason in today's words (rows written before Stage 16 keep the words they were saved with). */
export const creditWords = (r: string | null | undefined): string => (r ?? '').replace(/^(Module passed|Module): /, 'Lesson: ').replace(/^Level (\d+) milestone approved$/, 'Milestone $1 approved')

export const PROOF_LABEL: Record<Proof, string> = { none: 'No proof', note: 'Note', 'check-in': 'Parent check-in' }

// Stage 13 Part G: a few family basics are kept on this phone (names, demo or not, the teens'
// nicknames and avatars) so the banner, greeting and Account show the right thing at once instead of
// "Hi there", "Add a teen" or the wrong banner while loading. Cleared when anyone signs out.
const BASICS = 'famBasics:'
type Basics = Pick<State, 'familyName' | 'isDemo' | 'parentName' | 'teens'>
function readBasics(userId: string): Partial<Basics> {
  if (!userId) return {}
  try { return JSON.parse(localStorage.getItem(BASICS + userId) ?? '{}') as Partial<Basics> } catch { return {} }
}
function saveBasics(userId: string, b: Basics) {
  try { localStorage.setItem(BASICS + userId, JSON.stringify(b)) } catch { /* storage blocked: fine */ }
}
export function clearFamilyBasics() {
  try { Object.keys(localStorage).filter((k) => k.startsWith(BASICS)).forEach((k) => localStorage.removeItem(k)) } catch { /* */ }
}
supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') clearFamilyBasics() })

/** Loads everything Stage 2 needs for the signed-in family and keeps it live. */
export function FamilyDataProvider({ children }: { children: ReactNode }) {
  const { session, role, familyId } = useAuth()
  const userId = session?.user.id ?? ''
  const [state, setState] = useState<State>(() => {
    const b = readBasics(userId)
    return {
      loading: true, loaded: false, error: '', familyName: b.familyName ?? '', parentName: b.parentName ?? '', teens: Array.isArray(b.teens) ? b.teens : [],
      // Known before the first paint, so the demo banner never pushes the screen down: a demo
      // parent's sign-in address ends in demo.invalid, and a demo teen's sign-in carries
      // app_metadata.demo (set by the demo-login server function).
      isDemo: b.isDemo ?? (!!session?.user.email?.endsWith('@demo.invalid') || session?.user.app_metadata?.demo === true),
      tasks: [], submissions: [],
      ideas: [], shoutouts: [], ledger: [], balances: {}, progress: [], parentLessons: [], talks: [], fundNotes: [], autoModuleCredit: true, lessonCredits: 3, sideBySide: false, generalInfoAckAt: null,
    }
  })
  const seenKey = `seenDecisions:${userId}`
  // First time on this phone: only the past week counts as "new", not every decision ever made.
  const weekAgo = () => new Date(Date.now() - 7 * 864e5).toISOString()
  const [seenAt, setSeenAt] = useState<string>(() => {
    try { return localStorage.getItem(seenKey) ?? weekAgo() } catch { return weekAgo() }
  })

  // Counts live changes. A full load that was in flight while one arrived may have read the
  // database before that change, so its answer is not used (it could undo the change) and the load
  // runs again. After 3 tries in a row the answer is used anyway.
  const liveSeq = useRef(0)
  const latest = useRef(state)
  latest.current = state
  const loading = useRef(0)
  const load = useCallback(async (tries = 0): Promise<void> => {
    loading.current++
    try {
      const started = liveSeq.current
      const snap = await supabase.rpc('family_snapshot') // one call for the whole family
      if (liveSeq.current !== started && tries < 3) return load(tries + 1)
      const flags = (snap.data as Snapshot | null)?.flags
      // The family was deleted (on another phone): sign this one out too.
      if (!snap.error && flags?.exists === false) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
        clearPhone(true)
        window.location.replace('/?deleted=1')
        return
      }
      const err = snap.error
      if (err || !snap.data) {
        // Offline, the line at the top already says how old this is: keep showing it.
        setState((s) => (offline() && s.loaded ? { ...s, loading: false } : { ...s, loading: false, error: errorText(err ?? { message: 'Could not load.' }) }))
        return
      }
      const d = snap.data as Snapshot
      dataArrived()
      saveBasics(userId, { familyName: d.family?.family_name ?? '', isDemo: !!flags?.is_demo, parentName: d.family?.parent_name ?? 'your parent', teens: d.teens })
      setState({
        loading: false,
        loaded: true,
        error: '',
        familyName: d.family?.family_name ?? '',
        isDemo: !!flags?.is_demo,
        parentName: d.family?.parent_name ?? 'your parent',
        teens: d.teens,
        tasks: d.tasks,
        submissions: d.submissions,
        ideas: d.ideas,
        shoutouts: d.shoutouts,
        ledger: d.ledger,
        balances: Object.fromEntries(Object.entries(d.balances).map(([k, v]) => [k, Number(v)])),
        progress: d.progress,
        parentLessons: d.parent_lessons ?? [],
        talks: d.talks ?? [],
        fundNotes: d.fund_notes ?? [],
        autoModuleCredit: d.module_auto_credit ?? true,
        lessonCredits: d.lesson_credits ?? 3,
        sideBySide: !!d.show_side_by_side,
        generalInfoAckAt: d.general_info_ack_at ?? null,
      })
    } finally { loading.current-- }
  }, [])

  // Live sync: Realtime changes are applied straight to the data we hold (no refetch). A full
  // refetch (one call) only happens when the app comes back after a while, or goes back online.
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!familyId || !role || !userId) return
    void load().finally(firstScreenDone)
    const schedule = () => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void load(), 150)
    }
    // Credits that arrive without the approval they pay for (that live update was missed): the
    // Done list and rewards would stay out of date, so catch up once with a full load.
    const checks = new Set<number>()
    const checkPaid = (r: Row) => {
      const kind = r.source_type, id = r.source_id
      if ((kind !== 'task' && kind !== 'shoutout') || typeof id !== 'string') return
      const t = window.setTimeout(() => {
        checks.delete(t)
        const s = latest.current
        const ok = kind === 'task' ? s.submissions.some((x) => x.id === id && x.decision === 'approved') : s.shoutouts.some((x) => x.id === id && x.status === 'approved')
        if (!ok) schedule()
      }, PAID_GRACE_MS)
      checks.add(t)
    }
    const apply = (table: Table, p: RealtimePostgresChangesPayload<Row>) => {
      liveSeq.current++
      setState((s) => applyChange(s, table, p) ?? (schedule(), s))
      if (table === 'credit_ledger' && p.eventType === 'INSERT') checkPaid(p.new as Row)
    }
    // Catch up once each time the live connection is ready, the first time included: the first
    // load and the live connection start together, so a change made after the load read the
    // family but before the connection was listening would otherwise never arrive. If that
    // first load is still on its way, it simply runs again; otherwise one more load is made.
    const stop = liveChannel(`family:${familyId}:${userId}`, (channel) => {
      for (const table of TABLES) {
        channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `family_id=eq.${familyId}` }, (p: RealtimePostgresChangesPayload<Row>) => apply(table, p))
      }
      channel.subscribe((status) => {
        if (status !== 'SUBSCRIBED') return
        if (loading.current) liveSeq.current++
        else schedule()
      })
    })
    // Phones drop sockets when asleep: catch up when the app comes back after 30 s or more.
    let hiddenAt = 0
    const onVisible = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt > 30000) { bumpLive(); schedule() }
    }
    const onOnline = () => { bumpLive(); schedule() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      window.clearTimeout(timer.current)
      checks.forEach((t) => window.clearTimeout(t))
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      stop()
    }
  }, [familyId, role, userId, load])
  // Signed-in user changed (or signed out): forget cached screens.
  useEffect(() => () => clearCache(), [userId])

  const pendingCount = useMemo(() => role !== 'parent' ? 0 :
    state.submissions.filter((s) => s.decision === 'pending').length
    + state.shoutouts.filter((s) => s.status === 'pending').length
    + state.ideas.filter((i) => i.status === 'pending').length
    + state.progress.filter((p) => p.credit_status === 'pending').length,
  [role, state.submissions, state.shoutouts, state.ideas, state.progress])

  const newDecisions = useMemo(() => role !== 'teen' ? 0 :
    [...state.submissions, ...state.shoutouts, ...state.ideas].filter((x) => x.decided_at && x.decided_at > seenAt).length
    + state.progress.filter((p) => p.credit_decided_at && p.credit_decided_at > seenAt).length,
  [role, state.submissions, state.shoutouts, state.ideas, state.progress, seenAt])

  const markDecisionsSeen = useCallback(() => {
    const now = new Date().toISOString()
    setSeenAt(now)
    try { localStorage.setItem(seenKey, now) } catch { /* private mode */ }
  }, [seenKey])

  const ackGeneralInfo = useCallback(async () => {
    const { data, error } = await supabase.rpc('ack_general_info')
    if (error) throw error
    const at = String(data)
    setState((s) => ({ ...s, generalInfoAckAt: at }))
    return at
  }, [])

  const value: FamilyData = { ...state, pendingCount, newDecisions, markDecisionsSeen, ackGeneralInfo, reload: () => load() }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** For screens that may be shown outside a signed-in family (e.g. the banner in Layout). */
export function useFamilyMaybe(): FamilyData | null {
  return useContext(Ctx)
}

export function useFamily(): FamilyData {
  const v = useContext(Ctx)
  if (!v) throw new Error('useFamily must be used inside FamilyDataProvider')
  return v
}

/** The newest submission for a task, if any. */
export function latestSubmission(subs: Submission[], taskId: string): Submission | undefined {
  return subs.find((s) => s.task_id === taskId) // list is newest first
}
