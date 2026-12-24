// A small ZIP writer (files stored as they are, no compression) and spreadsheet (CSV) text, so a
// family can take all its records with one download and nothing leaves the phone.

let table: Uint32Array | null = null
function crc32(b: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
  let c = 0xffffffff
  for (const x of b) c = table[(c ^ x) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export function makeZip(files: { name: string; data: Uint8Array }[], now = new Date()): Blob {
  const enc = new TextEncoder()
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  const parts: Uint8Array[] = [], central: Uint8Array[] = []
  let at = 0
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data)
    // The fields both headers share: version, UTF-8 names, stored, time, date, checksum, sizes, name length, no extra.
    const head = (v: DataView, o: number) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, 0, true); v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true)
      v.setUint32(o + 10, crc, true); v.setUint32(o + 14, f.data.length, true); v.setUint32(o + 18, f.data.length, true); v.setUint16(o + 22, name.length, true)
    }
    const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true); head(lv, 4); local.set(name, 30)
    const c = new Uint8Array(46 + name.length), cv = new DataView(c.buffer)
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); head(cv, 6); cv.setUint32(42, at, true); c.set(name, 46)
    parts.push(local, f.data); central.push(c)
    at += local.length + f.data.length
  }
  const size = central.reduce((a, c) => a + c.length, 0)
  const end = new Uint8Array(22), ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, size, true); ev.setUint32(16, at, true)
  return new Blob([...parts, ...central, end] as BlobPart[], { type: 'application/zip' })
}

/** Rows as a CSV file a spreadsheet opens directly. Text that a spreadsheet could run as a formula is kept as text. */
export function toCsv(rows: Record<string, unknown>[], columns: [key: string, title: string][]): Uint8Array {
  const cell = (v: unknown) => {
    if (v == null) return ''
    const s = typeof v === 'number' ? String(v) : /^[=+\-@\t\r]/.test(String(v)) && Number.isNaN(Number(v)) ? `'${v}` : String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const text = [columns.map((c) => cell(c[1])).join(','), ...rows.map((r) => columns.map((c) => cell(r[c[0]])).join(','))].join('\r\n')
  return new TextEncoder().encode(`\ufeff${text}\r\n`)
}
