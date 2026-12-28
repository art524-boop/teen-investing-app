// Stage 15: the private gallery. Every shared part with every state on one page, for building and for
// the picture tests. It exists only in development and preview builds (never on the live site), holds
// no family data and makes no calls.
import { useState, type ReactNode } from 'react'
import { ALL_AVATARS } from '../lib/avatars'
import { PIC_SVG } from '../art/pics'
import { Animal, Logo, Pic, type PicName } from '../art/Art'
import { Avatar, Coin, Empty, Icon, LoadProblem, MixBar, RangeChips, Ring, RowsLoading, Segments, Sheet, Spark, TimeChart, useUi } from '../components/rd'
import type { Range } from '../components/rd'

const DAYS = Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10), value: 400 + Math.round(Math.sin(i / 6) * 22 + i * 1.6), put_in: 400 + Math.floor(i / 20) * 50 }))
const Part = ({ t, children, wide }: { t: string; children: ReactNode; wide?: boolean }) => <section className={`g-part${wide ? ' wide' : ''}`}><h2 className="sec">{t}</h2>{children}</section>

export default function Gallery() {
  const [side, setSide] = useState<'parent' | 'teen'>('parent')
  const [seg, setSeg] = useState<'a' | 'b' | 'c'>('a')
  const [range, setRange] = useState<Range>('1Y')
  const [sheet, setSheet] = useState(false)
  const ui = useUi()
  return (
    <div className={`rd-app index gallery ${side}`}>
      <header className="rd-top"><div className="grow row gap"><Logo size={44} /><h1>Gallery</h1></div></header>
      <main className="rd-main" id="main">
        <Segments label="Side" value={side} onChange={setSide} items={[{ v: 'parent', label: 'Parent colours' }, { v: 'teen', label: 'Teen colours' }]} />
        <div className="g-grid">
          <Part t="Type and money">
            <div className="card"><div className="lbl">Label</div><div className="fig" style={{ fontSize: 38 }}>$12,543<span className="c">.70</span></div><div className="up">+$43.70 (+0.3%)</div><div className="down">−$6.30 (−1.1%)</div><p>Body text, sixteen pixels, plain words.</p><p className="muted small">Small quiet text for details.</p></div>
          </Part>
          <Part t="Buttons">
            <div className="stack"><button type="button" className="b pri wide">Main action</button><button type="button" className="b wide">Other action</button><button type="button" className="b ghost wide">Quiet action</button><button type="button" className="b ok wide"><Icon n="check" size={18} />Approve</button><button type="button" className="b pri wide" disabled>Not ready yet</button><button type="button" className="b pri wide busy" aria-busy="true">Saving…</button><button type="button" className="b wide" onClick={() => ui.say('Saved')}>Show a toast</button></div>
          </Part>
          <Part t="Fields">
            <div className="card">
              <div className="field"><label htmlFor="g1">Label</label><input id="g1" placeholder="Empty" /></div>
              <div className="field"><label htmlFor="g2">Filled</label><input id="g2" defaultValue="Jamie" /></div>
              <div className="field"><label htmlFor="g3">With a problem</label><input id="g3" defaultValue="12" aria-invalid="true" aria-describedby="g3e" /><p className="err" id="g3e">Enter at least $50.</p></div>
              <div className="field"><label htmlFor="g4">Locked</label><input id="g4" defaultValue="Can't change" disabled /></div>
              <label className="switch"><input type="checkbox" defaultChecked /> A tick box</label>
            </div>
          </Part>
          <Part t="Lists">
            <ul className="rows card">
              <li><button type="button" className="row-link"><span className="ri"><Icon n="repeat" size={20} /></span><span className="grow"><b>A row</b><span className="muted one">With a second line</span></span><Icon n="chev" size={18} /></button></li>
              <li><button type="button" className="row-link gold"><span className="ri"><Icon n="star" size={20} /></span><span className="grow"><b>Needs you</b><span className="muted one">Gold means credits and milestones</span></span><Icon n="chev" size={18} /></button></li>
              <li><span className="row-static"><span className="grow"><b>World Shares</b><span className="muted one">0.18% fee · Higher risk</span></span><Spark values={[1, 3, 2, 5, 4, 6]} /><span className="num"><b>$25.34</b><span className="up">+6.0% 1Y</span></span></span></li>
            </ul>
          </Part>
          <Part t="Chips, tabs and labels">
            <Segments label="Tabs" value={seg} onChange={setSeg} items={[{ v: 'a', label: 'One', badge: 2 }, { v: 'b', label: 'Two' }, { v: 'c', label: 'Three' }]} />
            <RangeChips value={range} onChange={setRange} since="2018-01-01" />
            <p className="row gap" style={{ flexWrap: 'wrap', marginTop: 12 }}><span className="st waiting">Waiting</span><span className="st filled">Bought</span><span className="st cancelled">Cancelled</span><span className="st failed">Didn't go through</span><Coin n={10} /></p>
            <Ring value={76} max={100} label="76 of 100"><span className="ringnum" style={{ fontSize: 18 }}>76</span></Ring>
          </Part>
          <Part t="Chart">
            <div className="card"><TimeChart data={DAYS} series={[{ key: 'value', label: 'Value', colour: '#1f6b4f', fill: '#1f6b4f14' }, { key: 'put_in', label: 'Put in', colour: '#8a9a93', dash: true, step: true }]} summary="An example chart." /><MixBar parts={[{ cat: 'gl', title: 'Global shares', value: 60 }, { cat: 'bo', title: 'Bonds', value: 40 }]} /></div>
          </Part>
          <Part t="Messages"><div className="stack"><p className="note info"><Icon n="info" size={18} /><span>Something to know, calmly said.</span></p><p className="note warn"><Icon n="bell" size={18} /><span>Something to do before you go on.</span></p><p className="note bad" role="note"><Icon n="close" size={18} /><span>Something failed. Your money hasn't moved.</span></p><p className="note good"><Icon n="check" size={18} /><span>Done.</span></p></div></Part>
          <Part t="Loading"><RowsLoading rows={2} label="Example loading" /></Part>
          <Part t="Couldn't load"><LoadProblem retry={() => new Promise((r) => setTimeout(r, 800))} /></Part>
          <Part t="Empty"><Empty icon="seed" title="Nothing here yet" text="One sentence on what will appear, and one thing to do." action={<button type="button" className="b pri" onClick={() => setSheet(true)}>Open a sheet</button>} /></Part>
          <Part t="Animals" wide><div className="g-tiles">{ALL_AVATARS.map((a) => <figure key={a.key}><span style={{ background: a.bg }}><Animal k={a.key} size={64} /></span><figcaption>{a.label}</figcaption></figure>)}</div><p className="row gap">{[28, 40, 56].map((s) => <Avatar key={s} avatar="quoll" size={s} />)}</p></Part>
          <Part t="Pictures" wide><div className="g-tiles">{Object.keys(PIC_SVG).map((n) => <figure key={n}><span><Pic n={n as PicName} size={64} /></span><figcaption>{n}</figcaption></figure>)}</div></Part>
        </div>
        <Sheet open={sheet} onClose={() => setSheet(false)} title="A sheet"><p>One question or one explanation at a time.</p><button type="button" className="b pri wide" onClick={() => setSheet(false)}>Done</button></Sheet>
      </main>
    </div>
  )
}
