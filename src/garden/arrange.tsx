// Stage 11: the Arrange panel (loaded only when the teen opens Arrange). Pick a decoration and a
// spot, or drag it; choose the fence. Saved on the server (save_garden).
import type { Fence } from './art'
import * as M from './model'

export default function ArrangePanel({ m, fence, picked, count, onFence, onDone }: {
  m: M.GardenModel; fence: Fence; picked: string | null; count: number; onFence: (f: Fence) => void; onDone: () => void
}) {
  return (
    <div className="gl-arrange" role="group" aria-label="Arrange decorations">
      <p>{picked ? <>Moving <b>{M.DECOR.find((x) => x.id === picked)?.name}</b>: tap a <b>+</b> spot, or drag it.</> : count ? 'Tap a decoration, then a spot. Or drag it.' : 'Decorations arrive as you finish courses and reach milestones.'}</p>
      <div className="chips" role="radiogroup" aria-label="Fence">
        {(['rustic', 'picket', 'hedge'] as Fence[]).map((f) => {
          const ok = M.fenceOptions(m).find((o) => o.id === f)
          return <button key={f} type="button" role="radio" aria-checked={fence === f} disabled={!ok} onClick={() => onFence(f)}>{f === 'rustic' ? 'Rustic fence' : f === 'picket' ? 'Picket fence' : 'Hedge'}{!ok && <span className="lk"> · {f === 'picket' ? '6 months' : 'Milestone 5'}</span>}</button>
        })}
      </div>
      <button type="button" className="b pri wide" onClick={onDone}>Done</button>
    </div>
  )
}
