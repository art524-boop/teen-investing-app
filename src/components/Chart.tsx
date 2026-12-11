import { useEffect, useRef, useState } from 'react'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const ax = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : String(Math.round(v)))

export interface Series { key: string; colour: string; fill?: string; dash?: boolean; step?: boolean; width?: number }

/**
 * v6 chart(): gridlines at 0, half and top, date labels, an area line and optional dashed or
 * stepped lines. Points are by date (yyyy-mm-dd). Accessible via a text summary.
 */
export function Chart({ data, series, unit = '', summary, height = 170 }: {
  data: ({ date: string } & Record<string, number | string>)[]; series: Series[]; unit?: string; summary: string; height?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(320)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 320))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = height, L = 46, R = 12, T = 12, B = 24
  const n = data.length
  if (n === 0) return <div className="fig" ref={ref} style={{ height: H }} />
  const vals = data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0))
  const raw = Math.max(...vals, 1) * 1.08
  const stepTo = raw > 500 ? 100 : raw > 50 ? 10 : 5
  const top = Math.ceil(raw / stepTo) * stepTo
  const x = (i: number) => L + (n < 2 ? (w - L - R) / 2 : (i * (w - L - R)) / (n - 1))
  const y = (v: number) => T + (1 - v / top) * (H - T - B)
  const marks: { i: number; t: string }[] = []
  data.forEach((d, i) => {
    if (i === 0 || d.date.slice(0, 7) !== data[i - 1].date.slice(0, 7)) {
      const mo = Number(d.date.slice(5, 7)) - 1
      marks.push({ i, t: n <= 31 ? `${Number(d.date.slice(8, 10))} ${MON[mo]}` : mo === 0 ? `${MON[mo]} ’${d.date.slice(2, 4)}` : MON[mo] })
    }
  })
  if (n <= 31) { marks.length = 0; [0, Math.floor((n - 1) / 2), n - 1].forEach((i) => marks.push({ i, t: `${Number(data[i].date.slice(8, 10))} ${MON[Number(data[i].date.slice(5, 7)) - 1]}` })) }
  // Thin the date labels so none touch ("SepOct"): walk back from the newest and keep a label only
  // when it has room next to the last one kept (about 7.5 px per character at 13 px, plus a gap).
  const px = (m: { i: number; t: string }) => Math.min(Math.max(x(m.i), L + 16), w - R - 16)
  const half = (t: string) => (t.length * 7.5) / 2
  const shown: { i: number; t: string }[] = []
  for (let k = marks.length - 1; k >= 0; k--) {
    const m = marks[k], prev = shown[shown.length - 1]
    if (!prev || px(prev) - px(m) >= half(prev.t) + half(m.t) + 10) shown.push(m)
  }
  return (
    <div className="fig" ref={ref} style={{ height: H }}>
      <svg viewBox={`0 0 ${w} ${H}`} role="img" aria-label={summary}>
        <g fontSize="13" fill="#5b6b64">
          {[0, top / 2, top].map((v, k) => (
            <g key={k}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke="#e3e9e5" /><text x={L - 6} y={y(v) + 4} textAnchor="end">{unit}{ax(v)}</text></g>
          ))}
          {shown.map((m) => (
            <text key={m.i} x={px(m)} y={H - 5} textAnchor="middle">{m.t}</text>
          ))}
        </g>
        {series.map((s) => {
          let p = ''
          if (s.step) {
            p = `M${x(0)} ${y(Number(data[0][s.key]) || 0)}`
            data.forEach((d, i) => { if (i) p += `H${x(i).toFixed(1)}V${y(Number(d[s.key]) || 0).toFixed(1)}` })
          } else {
            p = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(Number(d[s.key]) || 0).toFixed(1)}`).join('')
          }
          if (n === 1) p = `M${x(0) - 4} ${y(Number(data[0][s.key]) || 0)}H${x(0) + 4}`
          return (
            <g key={s.key}>
              {s.fill && <path d={`${p}L${x(n - 1)} ${y(0)}L${x(0)} ${y(0)}Z`} fill={s.fill} />}
              <path d={p} fill="none" stroke={s.colour} strokeWidth={s.width ?? 2.5} strokeDasharray={s.dash ? '4 3' : undefined} strokeLinejoin="round" />
              {!s.dash && <circle cx={x(n - 1)} cy={y(Number(data[n - 1][s.key]) || 0)} r="4" fill={s.colour} />}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
