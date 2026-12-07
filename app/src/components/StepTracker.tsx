// The compact horizontal tracker on each card: one segment per step.
// Colour AND fill style carry meaning, so it still reads without colour:
//   solid = done or in progress · striped = waiting on someone
//   outlined = ready but nobody has picked it up · faint = not yet possible · dashed = not needed
import { bottleneck, isActive, stepTone } from '../lib/thresholds'
import { STEP_SHORT } from '../lib/meta'
import { STATUS_WORD } from '../lib/store'
import type { Discharge } from '../lib/types'
import { TONE } from './tone'

const STRIPES = 'repeating-linear-gradient(-45deg, rgb(255 255 255 / 0.55) 0 3px, transparent 3px 6px)'

export function StepTracker({ d, now }: { d: Discharge; now: number }) {
  const neck = bottleneck(d, now)
  const description = d.steps
    .map((s) => `${STEP_SHORT[s.id]}: ${STATUS_WORD[s.status].toLowerCase()}`)
    .join(', ')

  return (
    <div role="img" aria-label={`Steps. ${description}`} className="flex items-center gap-1">
      {d.steps.map((s) => {
        const tone = stepTone(d, s, now)
        const active = isActive(d, s)
        const isNeck = neck?.step.id === s.id
        let cls = ''
        let style: React.CSSProperties = {}
        if (s.status === 'not_needed') cls = 'border border-dashed border-st-grey bg-transparent'
        else if (s.status === 'done' || s.status === 'in_progress') cls = TONE[tone].fill
        else if (s.status === 'waiting') { cls = TONE[tone].fill; style = { backgroundImage: STRIPES } }
        else if (active) cls = `border-2 ${TONE[tone === 'grey' ? 'blue' : tone].border} bg-white`
        else cls = 'bg-[#dfe4eb]'
        return (
          <span
            key={s.id}
            title={`${STEP_SHORT[s.id]} · ${STATUS_WORD[s.status]}`}
            className={`block flex-1 rounded-full transition-[height] ${isNeck ? 'h-3' : 'h-2'} ${cls}`}
            style={style}
          />
        )
      })}
    </div>
  )
}
