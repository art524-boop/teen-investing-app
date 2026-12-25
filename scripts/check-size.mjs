// The size of what a phone downloads (Q4). Fails when it grows past the limit, so a slow first open is
// noticed on the pull request that causes it.   node scripts/check-size.mjs   (after "npm run build")
import fs from 'node:fs'
import zlib from 'node:zlib'
const KB = (f) => zlib.gzipSync(fs.readFileSync(f)).length / 1024
const files = fs.readdirSync('dist/assets')
const html = fs.readFileSync('dist/index.html', 'utf8')
const first = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(?:js|css))"/g)].map((m) => `dist/${m[1]}`)
const sum = (l) => l.reduce((a, f) => a + KB(f), 0)
const js = files.filter((f) => f.endsWith('.js')).map((f) => `dist/assets/${f}`)
const biggest = js.filter((f) => !first.includes(f)).sort((a, b) => KB(b) - KB(a))[0]
const rows = [['First open (page, scripts and styles)', sum(first) + KB('dist/index.html'), 120], ['Largest later screen', KB(biggest), 45], ['Everything the app keeps', sum(files.filter((f) => /\.(js|css)$/.test(f)).map((f) => `dist/assets/${f}`)), 440]]
let bad = 0
for (const [what, size, max] of rows) { const ok = size <= max; bad += !ok; console.log(`${ok ? 'OK  ' : 'OVER'} ${what}: ${size.toFixed(0)} KB zipped, limit ${max}`) }
process.exit(bad ? 1 : 0)
