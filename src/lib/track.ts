// Onboarding funnel counts (Stage 12 Part F). Counts only: no ids, names or emails. Never throws.
import { supabase } from './supabase'
export type FunnelRole = 'parent' | 'teen' | 'visitor'
export function track(event: string, role: FunnelRole = 'visitor', step?: string) {
  try { void supabase.rpc('track_onboarding', { p_event: event, p_role: role, p_step: step ?? null }).then(() => {}, () => {}) } catch { /* never block the screen */ }
}
