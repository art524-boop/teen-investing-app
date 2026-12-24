// The small one-colour picture Android shows in the status bar for a notification: the sprout from the
// logo in white on clear.   node scripts/badge-icon.mjs
import { chromium } from 'playwright'
const b = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const p = await b.newPage({ viewport: { width: 96, height: 96 } })
await p.setContent('<style>body{margin:0;background:transparent}</style><svg width="96" height="96" viewBox="130 130 252 266"><g fill="#fff"><path d="M256 300C200 278 168 232 174 186 C230 196 262 240 256 300Z"/><path d="M256 268 C312 246 346 200 340 150 C284 162 250 208 256 268Z"/><path d="M140 384Q256 340 372 384V394H140Z"/></g><path d="M256 384V250" stroke="#fff" stroke-width="22" stroke-linecap="round"/></svg>')
await p.screenshot({ path: 'public/icons/badge-96.png', omitBackground: true })
await b.close()
