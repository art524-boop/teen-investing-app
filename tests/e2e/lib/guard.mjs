// LOCAL_ONLY=1: refuse to run against anything but this machine. Every suite imports this first.
// It is opt-in, because the nightly checks still run their suites on the live app.
import fs from 'node:fs'

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])

export function notLocal(vars) {
  return Object.entries(vars).filter(([, v]) => v).filter(([, v]) => { try { return !LOCAL.has(new URL(v).hostname) } catch { return true } }).map(([k]) => k)
}

if (process.env.LOCAL_ONLY === '1') {
  const file = fs.existsSync('.env') ? Object.fromEntries(fs.readFileSync('.env', 'utf8').split('\n').filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()])) : {}
  const db = process.env.VITE_SUPABASE_URL ?? file.VITE_SUPABASE_URL
  const bad = notLocal({ VITE_SUPABASE_URL: db ?? 'missing', APP: process.env.APP, APP_URL: process.env.APP_URL, DB: process.env.DB?.replace(/^postgres(ql)?:/, 'http:') })
  if (bad.length) {
    console.error(`LOCAL_ONLY=1: refusing to run, not a local address: ${bad.join(', ')}`)
    process.exit(2)
  }
}
