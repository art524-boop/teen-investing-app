// Stage 13 (Parts A and C): ordering feels like planting, and the three ways to invest are
// explained where they are used. Pieces shared by the parent's Invest screens and the teen's Money tab:
//   FundPlant      a fund's plant (the same artwork the garden draws for that kind of fund)
//   WhatsInside    "What's inside" a made-up fund, as a simple picture in plain words
//   SeedPreview    the seed that grows (by fixed thresholds) as an amount is typed
//   PlantingScene  the short planting animation after an order (tap to skip; still with reduced motion)
//   HowItWorks     one plain sentence plus a "How this works" sheet with 3 steps
// Animations move only transform and opacity; html.rm (reduced motion) shows the last frame.
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { plantBox, plantSVG, SEED_SVG, SPECIES, type Cat } from '../garden/art'
import { INSIDE, KIND_COLOURS, aboutCount, seedStage, waffle } from '../lib/fundInside'
import { reducedMotion, Sheet, WordsToKnow } from './rd'
import type { TermId } from '../lib/glossary'
import './plant13.css'

const isCat = (c: string): c is Cat => c in SPECIES
/** The plant's species name for a fund category ("Gum tree"). */
export const plantName = (cat: string) => (isCat(cat) ? SPECIES[cat].name : 'Plant')

/** A fund's plant at a garden stage (0 seedling … 4 flourishing), in a square box. */
export function FundPlant({ cat, vs = 3, size = 40, className = '' }: { cat: string; vs?: number; size?: number; className?: string }) {
  const svg = useMemo(() => (isCat(cat) ? plantSVG(cat, vs) : ''), [cat, vs])
  if (!isCat(cat)) return <span className={`fplant ${className}`} style={{ width: size, height: size }} aria-hidden="true" />
  const b = plantBox(cat, vs)
  const s = Math.max(b.w, b.h)
  return (
    <svg className={`fplant ${className}`} width={size} height={size} viewBox={`${-s / 2} ${-s + 6} ${s} ${s}`} aria-hidden="true" focusable="false"
      dangerouslySetInnerHTML={{ __html: `<ellipse cx="0" cy="2" rx="${Math.round(s * 0.32)}" ry="${Math.round(s * 0.05) + 2}" fill="#7b5737" opacity=".22"/>${svg}` }} />
  )
}

/* ------------------------------------------------------------------ what's inside */

export function WhatsInside({ code }: { code: string }) {
  const x = INSIDE[code]
  if (!x) return null
  return (
    <section className="card inside" aria-labelledby={`inside-${code}`}>
      <h2 className="h3" id={`inside-${code}`} style={{ margin: 0 }}>What's inside</h2>
      <b className="inside-n">{aboutCount(x)}</b>
      <span className="muted small one">{x.where}</span>
      <div className="lbl" style={{ marginTop: 12 }}>What kind <span aria-hidden="true">· each square is 2% of the fund</span></div>
      <div className="waffle" role="img" aria-label={`What kind: ${x.kinds.map(([k, p]) => `${k} ${p}%`).join(', ')}`}>
        {waffle(x.kinds).flatMap((n, i) => Array.from({ length: n }, (_, j) => <i key={`${i}.${j}`} style={{ background: KIND_COLOURS[i % KIND_COLOURS.length] }} />))}
      </div>
      <ul className="kindkey" aria-hidden="true">
        {x.kinds.map(([k, p], i) => <li key={k}><i style={{ background: KIND_COLOURS[i % KIND_COLOURS.length] }} />{k} <b>{p}%</b></li>)}
      </ul>
      {x.top && <>
        <div className="lbl" style={{ marginTop: 12 }}>Biggest single parts <span aria-hidden="true">· bar = share of the fund</span></div>
        <ol className="toplist">
          {x.top.map(([k, p]) => (
            <li key={k}><span className="grow">{k}</span><span className="topbar" aria-hidden="true"><span style={{ transform: `scaleX(${Math.min(1, p / 100)})` }} /></span><b>about {p}%</b></li>
          ))}
        </ol>
      </>}
      {x.out && <p className="small" style={{ margin: '12px 0 0' }}><b>Left out:</b> {x.out}</p>}
      <p className="hint" style={{ marginBottom: 0 }}>A made-up fund: this is a general example for practice, not a real fund's holdings. General information only, not advice.</p>
    </section>
  )
}

/* ------------------------------------------------------------------ the seed preview while typing an amount */

/** Seed → seedling → sprout as the amount passes fixed thresholds (never tied to prices). */
export function SeedPreview({ amount, min, cat }: { amount: number; min: number; cat: string }) {
  const { stage, words } = seedStage(amount, min)
  const c: Cat = isCat(cat) ? cat : 'gl'
  const art = stage <= 0 ? '' : plantSVG(c, stage - 1)
  return (
    <div className={`seedprev s${stage}`} data-stage={stage}>
      <svg viewBox="-48 -84 96 92" width="88" height="84" aria-hidden="true" focusable="false">
        <ellipse cx="0" cy="3" rx="40" ry="7" fill="#82c674" />
        <path d="M-22 4Q0 -10 22 4Z" fill="#7b5737" />
        {stage < 1
          ? <g key={`seed${stage}`} className="sp-art"><g transform={`translate(0 ${stage < 0 ? -34 : -5}) scale(4)`} dangerouslySetInnerHTML={{ __html: SEED_SVG }} />
            {stage === 0 && <path d="M1-9q-2-10 3-16" stroke="#4f8f3a" strokeWidth="3" fill="none" strokeLinecap="round" />}</g>
          : <g key={`p${stage}`} className="sp-art" transform={stage === 1 ? 'scale(1.6)' : 'scale(.82)'} dangerouslySetInnerHTML={{ __html: art }} />}
      </svg>
      <span className="sp-words" aria-hidden="true">{words}</span>
    </div>
  )
}

/* ------------------------------------------------------------------ the planting animation */

/** ~1.3 s: a seed drops into the soil and (when it bought) the fund's plant comes up. When the
 *  market is closed the seed rests in the soil with a small clock: ready to plant. Tap to skip.
 *  With reduced motion it is a still picture of the last frame. */
export function PlantingScene({ cat, planted }: { cat: string; planted: boolean }) {
  const [still, setStill] = useState(() => reducedMotion())
  useEffect(() => { if (still) return; const t = window.setTimeout(() => setStill(true), 1400); return () => clearTimeout(t) }, [still])
  const c: Cat = isCat(cat) ? cat : 'gl'
  const art = useMemo(() => plantSVG(c, 1), [c])
  const scene = (
    <svg viewBox="-80 -122 160 134" width="220" height="184" aria-hidden="true" focusable="false">
      <ellipse cx="0" cy="4" rx="74" ry="11" fill="#82c674" />
      <path d="M-30 6Q0 -14 30 6Z" fill="#7b5737" />
      <g className="ps-seed"><g transform="translate(0 -6) scale(3.2)" dangerouslySetInnerHTML={{ __html: SEED_SVG }} /></g>
      {planted
        ? <g className="ps-plant"><g transform="scale(.95)" dangerouslySetInnerHTML={{ __html: art }} /></g>
        : <g className="ps-clock" transform="translate(34 -40)"><circle r="15" fill="#fff" stroke="#195a42" strokeWidth="3" /><path d="M0-8V0l6 4" stroke="#195a42" strokeWidth="3" fill="none" strokeLinecap="round" /></g>}
    </svg>
  )
  const cls = `plantscene ${planted ? 'planted' : 'ready'} ${still ? 'still' : ''}`
  // While it moves, the whole picture is a button that skips to the end.
  return still
    ? <div className={cls} data-still="1">{scene}</div>
    : <button type="button" className={cls} onClick={() => setStill(true)} aria-label="Skip the planting animation">{scene}</button>
}

/* ------------------------------------------------------------------ explain in place */

export function HowItWorks({ id, sentence, title, steps, terms = [], children }: { id: string; sentence: string; title: string; steps: string[]; terms?: TermId[]; children?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const hid = useId()
  return (
    <div className="explain" id={`how-${id}`}>
      <p id={hid}>{sentence}</p>
      <button type="button" className="linkbtn" onClick={() => setOpen(true)} aria-describedby={hid}>How this works</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <ol className="steps3">
          {steps.map((s, i) => <li key={i}><span className="n" aria-hidden="true">{i + 1}</span><span>{s}</span></li>)}
        </ol>
        {children}
        <p className="hint">Practice money only. General information, not advice.</p>
        <button type="button" className="b pri wide" onClick={() => setOpen(false)}>Got it</button>
        <WordsToKnow terms={terms} />
      </Sheet>
    </div>
  )
}
