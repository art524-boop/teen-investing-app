// Plain-http mirror of the npm registry on this machine only. The Edge Functions container can't
// check the session proxy's certificate, so it asks this mirror and curl (which can) fetches.
import http from 'node:http'
import { execFile } from 'node:child_process'
const HOST = process.env.MIRROR_HOST
http.createServer((q, r) => {
  if (!/^\/[@\w%.\-\/]+$/.test(q.url)) { r.writeHead(400); return r.end() }
  const meta = !q.url.includes('/-/')
  execFile('curl', ['-fsSL', 'https://registry.npmjs.org' + q.url], { encoding: 'buffer', maxBuffer: 2e8 }, (e, out) => {
    if (e) { r.writeHead(502); return r.end() }
    r.writeHead(200, { 'content-type': meta ? 'application/json' : 'application/octet-stream' })
    r.end(meta ? out.toString().replaceAll('https://registry.npmjs.org/', HOST + '/') : out)
  })
}).listen(4873, '0.0.0.0')
