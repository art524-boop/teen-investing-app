// The notification centre: every alert the server makes is kept here, whether or not a push was sent.
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useAuth } from './auth'

export interface Alert { id: number; kind: string; grp: 'security' | 'money' | 'family'; title: string; body: string; url: string; created_at: string; read_at: string | null }

const state = { user: '', n: 0, at: 0 }
const listeners = new Set<(n: number) => void>()
const tell = (n: number) => { state.n = n; for (const l of listeners) l(n) }

async function count(user: string) {
  if (state.user !== user) { state.user = user; state.at = 0; tell(0) }
  // One small count at most every 45 seconds, however many screens open in between.
  if (Date.now() - state.at < 45_000 || document.hidden || navigator.onLine === false) return
  state.at = Date.now()
  const { count: n, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
  if (!error && state.user === user) tell(n ?? 0)
}

/** How many alerts haven't been read, for the bell. */
export function useUnread(): number {
  const { session } = useAuth()
  const user = session?.user.id ?? ''
  const [n, setN] = useState(state.user === user ? state.n : 0)
  useEffect(() => {
    if (!user) return
    listeners.add(setN)
    const look = () => void count(user)
    look()
    document.addEventListener('visibilitychange', look)
    const t = setInterval(look, 60_000)
    return () => { listeners.delete(setN); document.removeEventListener('visibilitychange', look); clearInterval(t) }
  }, [user])
  return n
}

export async function markRead(ids: number[] | null) {
  const { error } = await supabase.rpc('read_notifications', { p_ids: ids })
  if (error) throw error
  tell(ids ? Math.max(0, state.n - ids.length) : 0)
}
