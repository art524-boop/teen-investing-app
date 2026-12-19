// Stage 14: a small PDF writer for statements, confirmations and tax summaries. Text only
// (Helvetica, A4), so no library is needed and nothing leaves the phone.

export interface PdfLine {
  text?: string
  /** Text at the right margin on the same line (amounts). */
  right?: string
  size?: number
  bold?: boolean
  /** Extra space above the line, in points. */
  gap?: number
  /** A thin line across the page instead of text. */
  rule?: boolean
  muted?: boolean
}

const W = 595.28, H = 841.89, M = 50
// Helvetica widths (per 1000) for the characters we use most; others count as 556.
const NARROW: Record<string, number> = { ' ': 278, ',': 278, '.': 278, ':': 278, ';': 278, i: 222, l: 222, j: 222, I: 278, f: 278, t: 278, r: 333, '(': 333, ')': 333, '-': 333, '/': 278, '|': 260, "'": 191 }
const WIDE: Record<string, number> = { m: 833, w: 722, M: 833, W: 944, '%': 889, '@': 1015 }
const charW = (c: string, bold: boolean) => {
  if (NARROW[c] != null) return NARROW[c] + (bold ? 30 : 0)
  if (WIDE[c] != null) return WIDE[c]
  if (c >= 'A' && c <= 'Z') return 667 + (bold ? 30 : 0)
  return 556
}
const textW = (s: string, size: number, bold: boolean) => [...s].reduce((a, c) => a + charW(c, bold), 0) * size / 1000

const WIN: Record<string, number> = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99, '−': 0x2d, '▲': 0x2b, '▼': 0x2d }
/** A PDF string in WinAnsi encoding (one byte per character). */
function pdfStr(s: string) {
  let out = ''
  for (const c of s) {
    const code = c.codePointAt(0)!
    let b = code < 0x80 || (code >= 0xa0 && code <= 0xff) ? code : WIN[c] ?? 0x3f
    if (code === 0x09 || code === 0x0a) b = 0x20
    const ch = String.fromCharCode(b)
    out += ch === '(' || ch === ')' || ch === '\\' ? `\\${ch}` : ch
  }
  return `(${out})`
}

function wrap(s: string, size: number, bold: boolean, width: number): string[] {
  const words = s.split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (textW(next, size, bold) > width && cur) { lines.push(cur); cur = w } else cur = next
  }
  if (cur || !lines.length) lines.push(cur)
  return lines
}

/** Lay out the lines on A4 pages and return the PDF file. `footer` goes at the bottom of every page. */
export function makePdf(lines: PdfLine[], footer: string): Blob {
  const pages: string[] = []
  let ops: string[] = []
  let y = H - M
  const newPage = () => { if (ops.length) pages.push(ops.join('\n')); ops = []; y = H - M }
  const put = (x: number, yy: number, s: string, size: number, bold: boolean, grey: boolean) => {
    ops.push(`BT ${grey ? '0.4 0.4 0.4 rg' : '0 0 0 rg'} /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${yy.toFixed(2)} Td ${pdfStr(s)} Tj ET`)
  }
  for (const l of lines) {
    const size = l.size ?? 10
    const lead = size * 1.35
    y -= l.gap ?? 0
    if (l.rule) {
      if (y - 6 < M + 30) newPage()
      ops.push(`0.8 0.8 0.8 RG 0.5 w ${M} ${(y - 4).toFixed(2)} m ${W - M} ${(y - 4).toFixed(2)} l S`)
      y -= 10
      continue
    }
    const rightW = l.right ? textW(l.right, size, !!l.bold) + 16 : 0
    const parts = wrap(l.text ?? '', size, !!l.bold, W - 2 * M - rightW)
    parts.forEach((part, i) => {
      if (y - lead < M + 30) newPage()
      y -= lead
      put(M, y, part, size, !!l.bold, !!l.muted)
      if (i === 0 && l.right) put(W - M - textW(l.right, size, !!l.bold), y, l.right, size, !!l.bold, !!l.muted)
    })
  }
  newPage()

  const objs: string[] = []
  const add = (s: string) => { objs.push(s); return objs.length }
  const catalog = add('') // filled below
  const pagesObj = add('')
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
  const kids: number[] = []
  pages.forEach((body, i) => {
    const foot = `BT 0.4 0.4 0.4 rg /F1 8 Tf ${M} 30 Td ${pdfStr(`${footer}   Page ${i + 1} of ${pages.length}`)} Tj ET`
    const stream = `${body}\n${foot}`
    const c = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`))
  })
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`

  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const offsets: number[] = []
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = out.length
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  // Every character is one byte (WinAnsi), so string length = byte offset.
  const bytes = new Uint8Array(out.length)
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff
  return new Blob([bytes], { type: 'application/pdf' })
}

export function downloadPdf(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
