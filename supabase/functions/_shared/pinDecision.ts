// Stage 13b: what an Edge Function does with the parent PIN check. Kept free of imports so the unit
// tests can run it. Fails closed for a parent who HAS a PIN; parents without one are never blocked.
//
//   state     parent_pin_state() as the caller, or null if that call failed
//   fallback  "does this parent have a PIN (on, or switched off after wrong tries)?" read with the service key, used only when state
//             is null; null if that read failed too (we can't tell, so the request goes ahead — the
//             same rule as the database's own check)
export type PinState = { any_pin?: boolean; unlocked?: boolean; check_failed?: boolean }
export type PinDecision = 'ok' | 'pin_required' | 'pin_check_failed'

export function pinDecision(state: PinState | null, fallback: boolean | null = null): PinDecision {
  if (state) {
    if (!state.any_pin) return 'ok'
    if (state.check_failed) return 'pin_check_failed'
    return state.unlocked ? 'ok' : 'pin_required'
  }
  return fallback === true ? 'pin_check_failed' : 'ok'
}
