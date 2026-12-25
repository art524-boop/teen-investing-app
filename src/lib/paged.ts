// Long lists, 30 at a time, from the server's *_page functions (newest first).
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { errorText } from './api'

/** `key` changes when the filters or the family's data change: the list then starts again. */
export function usePaged<T extends { id: string | number }>(fn: string, args: Record<string, unknown>, at: (r: T) => string, key: string | null) {
  const [s, setS] = useState<{ rows: T[] | null; more: boolean; error: string }>({ rows: null, more: false, error: '' })
  const [busy, setBusy] = useState(false)
  const run = useRef(0)
  const load = useCallback(async (from?: T) => {
    const mine = ++run.current
    setBusy(true)
    const { data, error } = await supabase.rpc(fn, { ...args, p_before: from ? at(from) : null, p_before_id: from ? String(from.id) : null })
    if (mine !== run.current) return
    setBusy(false)
    if (error) { setS((x) => ({ ...x, error: errorText(error) })); return }
    const d = data as { rows: T[]; more: boolean }
    setS((x) => ({ rows: from && x.rows ? [...x.rows, ...d.rows] : d.rows, more: d.more, error: '' }))
  }, [fn, key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (key != null) void load() }, [key, load])
  return { ...s, busy, more: s.more, next: () => { const l = s.rows; if (l?.length) void load(l[l.length - 1]) }, retry: () => load() }
}
