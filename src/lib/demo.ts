/** Demo banner tail: a visitor's private copy (Stage 11) lasts 24 hours; the shared demo resets nightly. */
export function demoTail(): string {
  try { return localStorage.getItem('demoVisit') ? 'your own copy for 24 hours' : 'resets nightly' } catch { return 'resets nightly' }
}

