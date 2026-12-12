// Stage 10: the 3-card intro shows once per role on this phone (skippable; Help shows it again).
const key = (role: 'parent' | 'teen') => `intro-seen:${role}`
export function introSeen(role: 'parent' | 'teen') {
  try { return localStorage.getItem(key(role)) === '1' } catch { return true }
}
export function markIntroSeen(role: 'parent' | 'teen') {
  try { localStorage.setItem(key(role), '1') } catch { /* private mode */ }
}
