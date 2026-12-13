// Onboarding funnel counts (Stage 12 Part F). Counts only: no ids, names or emails. Never throws.
// Automated test browsers (navigator.webdriver) don't count, unless a test turns counting on to
// check it (localStorage 'track-in-tests'). Signed-in test families and demo copies are left out
// on the server (private.is_test_family).
import { supabase } from './supabase'
export type FunnelRole = 'parent' | 'teen' | 'visitor'
function automated(): boolean {
  try { return !!navigator.webdriver && localStorage.getItem('track-in-tests') !== '1' } catch { return !!navigator.webdriver }
}
export function track(event: string, role: FunnelRole = 'visitor', step?: string) {
  if (automated()) return
  try { void supabase.rpc('track_onboarding', { p_event: event, p_role: role, p_step: step ?? null }).then(() => {}, () => {}) } catch { /* never block the screen */ }
}
