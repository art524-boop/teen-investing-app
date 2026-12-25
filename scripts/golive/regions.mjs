// Which region does each server function run in? Every one must say Sydney (ap-southeast-2).
//   node scripts/golive/regions.mjs https://<project>.supabase.co/functions/v1
// Asks each function the way the app, the jobs and the providers do: with the region in the address. It only sends the
// browser's harmless "may I call you?" question, so nothing is logged in, sent or changed.
import fs from 'node:fs'

const WANT = 'ap-southeast-2'
const base = (process.argv[2] ?? '').replace(/\/$/, '')
if (!/^https?:\/\/.+\/functions\/v1$/.test(base)) { console.error('Give the address of the functions, ending in /functions/v1'); process.exit(2) }
const names = fs.readdirSync(new URL('../../supabase/functions', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_')).map((d) => d.name)
let bad = 0
for (const name of names) {
  let own = 'no answer', platform = '-'
  try {
    const r = await fetch(`${base}/${name}?forceFunctionRegion=${WANT}`, { method: 'OPTIONS', signal: AbortSignal.timeout(20000) })
    own = r.headers.get('x-fn-region') ?? 'not said'; platform = r.headers.get('x-sb-edge-region') ?? '-'
  } catch { /* no answer */ }
  const ok = own === WANT && (platform === '-' || platform === WANT)
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'BAD '} ${name.padEnd(18)} says ${own}, Supabase says ${platform}`)
}
console.log(bad ? `${bad} of ${names.length} did not run in Sydney.` : `All ${names.length} ran in Sydney.`)
process.exit(bad ? 1 : 0)
