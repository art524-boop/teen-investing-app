// The picture messaging apps show beside a shared link (public/share.png, 1200 by 630), and nothing else.
//   npm run build && npx vite preview --port 4199 &   then   node scripts/share-picture.mjs
import { chromium } from 'playwright'
const b = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, serviceWorkers: 'block' })
await p.goto(`${process.env.APP ?? 'http://localhost:4199'}/how-it-works`)
await p.locator('.pub-pic').waitFor()
const { svg, name, css } = await p.evaluate(() => ({ svg: document.querySelector('.pub-pic').innerHTML, name: document.querySelector('.pub-top .brand').textContent, css: [...document.styleSheets].flatMap((x) => [...x.cssRules]).filter((r) => r instanceof CSSFontFaceRule).map((r) => r.cssText).join('') }))
await p.route('**/share-picture', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><style>${css}</style><body style="margin:0;font-family:Lexend,system-ui,sans-serif"><div style="position:relative;width:1200px;height:630px;overflow:hidden">
    <svg viewBox="45 98 330 173" width="1200" height="630" preserveAspectRatio="xMidYMid slice">${svg}</svg>
    <div style="position:absolute;left:0;right:0;bottom:0;padding:30px 48px 34px;background:#12382c;color:#fff"><div style="font-size:60px;line-height:1.2;font-weight:700;letter-spacing:-.02em">${name}</div><div style="font-size:31px;margin-top:6px;color:#d8f0de">Earn. Learn. Invest. Grow. For Australian teens and their parents.</div></div></div>` }))
await p.goto(new URL('/share-picture', p.url()).href)
await p.waitForTimeout(400)
await p.screenshot({ path: 'public/share.png' })
await b.close()
