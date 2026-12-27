// "Now look at yours": the idea of the lesson, on the account the family is really building. Facts only.
// It never says what to hold, buy or sell, and with nothing invested yet it uses a labelled example.
import { useMemo, useState, type ReactNode } from 'react'
import { useInvest } from '../../lib/investData'
import { cents } from '../../lib/invest'
import { money } from '../../courses/kit.js'
import type { Step } from '../../courses/index'
import { ExampleLine } from '../../components/ExampleLine'
import { useLearner } from './common'

type View = 'mix' | 'growth' | 'fall' | 'fee'
export const LOOK: Record<string, View> = { 'c2-index': 'mix', 'c2-returns': 'growth', 'c4-fall': 'fall', 'c4-bonds': 'mix', 'c6-fees': 'fee' }

interface Held { code: string; name: string; cat: string; title: string; fee: number; value: number; put: number }
const EXAMPLE: Held[] = [
  { code: 'A', name: 'World Shares', cat: 'gl', title: 'Global shares', fee: 0.12, value: 450, put: 430 },
  { code: 'B', name: 'Global Infrastructure', cat: 'se', title: 'Sectors and themes', fee: 0.5, value: 270, put: 280 },
  { code: 'C', name: 'Australian Property', cat: 'pr', title: 'Property', fee: 0.23, value: 190, put: 180 },
  { code: 'D', name: 'Australian Bond', cat: 'bo', title: 'Bonds', fee: 0.15, value: 90, put: 90 },
]
const LENDS = ['bo', 'ca']
interface Ask { q: string; o: string[]; a: number; why: string }

/** The facts and one question about them, made from what is held today. */
function ask(view: View, held: Held[], mix: { title: string; cat: string; share: number }[], value: number, put: number): Ask {
  if (view === 'growth') {
    const d = cents(value - put), up = d >= 0
    return {
      q: up ? 'How much of the value is growth, not money put in?' : 'How much less is it worth than the money put in?',
      o: [money(Math.abs(d), 2), money(value, 2), money(put, 2)], a: 0,
      why: up ? `${money(value, 2)} − ${money(put, 2)} = ${money(d, 2)}. It moves both ways: some days it is smaller, some days it is below zero.` : `${money(put, 2)} − ${money(value, 2)} = ${money(-d, 2)}. Falls are a normal part of investing. Nobody knows when or if a price comes back.`,
    }
  }
  if (view === 'fall') return {
    q: 'If everything here fell 10%, what would it be worth?',
    o: [money(value * 0.9, 2), money(Math.max(0, value - 10), 2), money(value * 1.1, 2)], a: 0,
    why: `${money(value, 2)} × 0.90 = ${money(value * 0.9, 2)}. To get back from there it needs to rise about 11%, not 10%. This is a sum, not a forecast.`,
  }
  if (view === 'fee') {
    const low = [...held].sort((a, b) => a.fee - b.fee)
    if (low.length > 1 && low[0].fee < low[1].fee) return { q: 'Which of these takes the smallest fee from every $100?', o: held.slice(0, 5).some((h) => h.code === low[0].code) ? held.slice(0, 5).map((h) => h.name) : [low[0].name, ...held.slice(0, 4).map((h) => h.name)], a: -1, why: `${low[0].name} takes ${low[0].fee}% a year. That is ${money(low[0].fee, 2)} on every $100. A fee is one fact about a fund. It doesn’t say which fund suits a family.` }
    return { q: `What does ${low[0].fee}% a year come to on $100?`, o: [money(low[0].fee, 2), money(low[0].fee * 10, 2), money(low[0].fee * 100, 2)], a: 0, why: `${low[0].fee} in every 100, so ${money(low[0].fee, 2)}. It comes out of the fund’s price a little each day, so no bill ever arrives.` }
  }
  const lend = mix.filter((m) => LENDS.includes(m.cat))
  if (lend.length && mix.length > lend.length) return { q: 'Which of these lends money, instead of owning companies or buildings?', o: mix.map((m) => m.title), a: mix.indexOf(lend[0]), why: `${lend[0].title}: the fund lends to governments, companies or banks and is paid interest. The others own a share of something.` }
  if (mix.length > 1) return { q: 'If the biggest part fell 10% and nothing else moved, the whole account would fall by…', o: [`About ${(mix[0].share / 10).toFixed(1)}%`, '10%', 'Nothing'], a: 0, why: `${mix[0].title} is ${mix[0].share}% of the account. 10% of ${mix[0].share}% is about ${(mix[0].share / 10).toFixed(1)}%.` }
  return { q: `If ${mix[0].title} fell 10%, what would this account do?`, o: ['Fall about 10%', 'Fall about 5%', 'Stay the same'], a: 0, why: 'There is one kind of fund here, so the account moves with it. Inside that fund there are still many holdings.' }
}

interface FrameProps { kick: ReactNode; h: string; stage: ReactNode; children: ReactNode; off: boolean }
export function LookAtYours({ step, frame }: { step: Step; frame: (p: FrameProps) => ReactNode }) {
  const me = useLearner()
  const inv = useInvest()
  const view = LOOK[step.id]
  // What is held when the step opens: a new price mustn't change the question being answered.
  const [mine] = useState<Held[]>(() => inv.holdings.filter((h) => h.teen_id === me.id && h.value > 0).map((h) => {
    const e = inv.etfs.find((x) => x.code === h.etf_code)
    return { code: h.etf_code, name: e?.short_name ?? h.etf_code, cat: e?.category ?? '', title: inv.cats.find((c) => c.code === e?.category)?.title ?? 'Other', fee: Number(e?.fee ?? 0), value: h.value, put: h.invested }
  }).sort((a, b) => b.value - a.value))
  const example = !mine.length, held = example ? EXAMPLE : mine
  const value = cents(held.reduce((a, h) => a + h.value, 0)), put = cents(held.reduce((a, h) => a + h.put, 0))
  const mix = useMemo(() => {
    const by = new Map<string, { title: string; cat: string; value: number }>()
    for (const h of held) { const m = by.get(h.cat) ?? { title: h.title, cat: h.cat, value: 0 }; m.value += h.value; by.set(h.cat, m) }
    return [...by.values()].sort((a, b) => b.value - a.value).map((m) => ({ ...m, share: Math.round((m.value / value) * 100) }))
  }, [held, value])
  const [{ q, o, a, why }] = useState(() => {
    const x = ask(view, held, mix, value, put), good = x.a < 0 ? [...held].sort((p, r) => p.fee - r.fee)[0].name : x.o[x.a]
    const list = [...new Set(x.o)]
    if (view !== 'mix' || mix.length === 1) list.sort((p, r) => p.length - r.length || p.localeCompare(r))
    return { ...x, o: list, a: list.indexOf(good) }
  })
  const [pick, setPick] = useState<number | null>(null)
  const whose = example ? 'An example account, because nothing is invested yet.' : me.side === 'teen' ? 'This is what your own account holds today.' : `This is what ${me.name}’s account holds today.`
  return frame({
    kick: 'Your account', h: me.side === 'teen' || example ? 'Now look at yours' : `Now look at ${me.name}’s`, off: pick == null,
    stage: <>
      <p className="note" id="look-whose">{whose}</p>
      {(view === 'growth' || view === 'fall') && <div className="figs">{view === 'growth' && <div><b>{money(put, 2)}</b><span>Money put in</span></div>}<div><b>{money(value, 2)}</b><span>Worth today</span></div></div>}
      {view === 'mix' && <ul className="mix">{mix.map((m) => <li key={m.cat}><span>{m.title}</span><b>{m.share}%</b><i style={{ width: `${m.share}%` }} /></li>)}</ul>}
      {view === 'fee' && <ul className="mix">{held.slice(0, 5).map((h) => <li key={h.code}><span>{h.name}</span><b>{h.fee.toFixed(2)}%</b><i style={{ width: `${Math.min(100, h.fee * 150)}%` }} /></li>)}</ul>}
      <ExampleLine />
    </>,
    children: <>
      <p className="ask">{q}</p>
      <div className="opts" role="group" aria-label="Answers">{o.map((t, i) => { const right = pick != null && i === a, wrong = pick === i && i !== a; return <button key={t} type="button" className={`opt ${pick == null ? '' : right ? 'right' : wrong ? 'wrong' : 'dim'}`} disabled={pick != null} onClick={() => setPick(i)}><span>{t}</span>{(right || wrong) && <em>{right ? '✓' : '✕'}<span className="sr-only"> {right ? 'right answer' : 'your answer'}</span></em>}</button> })}</div>
      <div aria-live="polite">{pick != null && <div className={`why ${pick === a ? '' : 'no'}`}><b>{pick === a ? 'Right.' : 'Not quite.'}</b> {why}</div>}</div>
      <p className="src">{example ? 'Made-up holdings, to practise reading an account.' : `This shows what ${me.side === 'teen' ? 'you hold' : `${me.name} holds`}. It isn’t a suggestion to change anything.`} {me.side === 'teen' ? 'Your parent chooses the funds.' : ''} General information only.</p>
    </>,
  })
}
