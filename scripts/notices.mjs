// The notices that must travel with the open-source code the app ships.
//   node scripts/notices.mjs          writes public/open-source.txt
//   node scripts/notices.mjs --check  fails if a shipped package is missing from it
// Shipped = the runtime dependencies in package-lock.json, plus the service worker's workbox parts.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
const OUT = 'public/open-source.txt'
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const list = Object.entries(lock).filter(([k, v]) => k.startsWith('node_modules/') && !v.optional && (!v.dev || /workbox-(core|precaching|routing|strategies|expiration|cacheable-response)$/.test(k)))
  .map(([k, v]) => ({ dir: k, name: k.replace(/^.*node_modules\//, ''), version: v.version, license: v.license }))
if (process.argv[2] === '--check') {
  const text = existsSync(OUT) ? readFileSync(OUT, 'utf8') : ''
  const missing = list.filter((p) => !text.includes(`${p.name} ${p.version} (`))
  if (missing.length) { console.error(`Run "node scripts/notices.mjs": ${missing.map((p) => `${p.name} ${p.version}`).join(', ')} missing from ${OUT}`); process.exit(1) }
  process.exit(0)
}
// Packages that share one licence text are listed together.
const byText = new Map()
for (const p of list) {
  const file = readdirSync(p.dir).find((f) => /^licen[cs]e(\.|$)/i.test(f))
  if (!file) throw new Error(`${p.name} has no licence file`)
  const text = readFileSync(`${p.dir}/${file}`, 'utf8').trim()
  byText.set(text, [...(byText.get(text) ?? []), `${p.name} ${p.version} (${p.license})`])
}
writeFileSync(OUT, `This app is built with these open-source packages. Thank you to the people who made them.\n\n${[...byText].map(([t, ps]) => `${'='.repeat(72)}\n${ps.join('\n')}\n${'='.repeat(72)}\n\n${t}\n`).join('\n')}`)
console.log(`${OUT}: ${list.length} packages`)
