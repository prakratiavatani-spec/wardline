// A small Gantt-style view, borrowed from the reference's hour-ruler timeline:
// each step is a bar from when it could start to when it finished (or now),
// with a vertical "now" line. It shows at a glance which steps ran side by side.
import { clockStart, isComplete, leftAt, stepTone } from '../lib/thresholds'
import { STEP_SHORT } from '../lib/meta'
import { clockTime, formatMins } from '../lib/timers'
import type { Discharge } from '../lib/types'
import { TONE } from './tone'

const HOUR = 3_600_000

export function DayView({ d, now }: { d: Discharge; now: number }) {
  // Round to whole hours on the local clock (India is UTC+5:30, so plain maths would give :30)
  const startMs = new Date(d.advisedAt).setMinutes(0, 0, 0)
  const lastMs = isComplete(d) ? leftAt(d)! : now
  const endMs = Math.max(startMs + 3 * HOUR, startMs + Math.ceil((lastMs + 15 * 60_000 - startMs) / HOUR) * HOUR)
  const pct = (ms: number) => ((ms - startMs) / (endMs - startMs)) * 100
  const hours = Array.from({ length: Math.round((endMs - startMs) / HOUR) + 1 }, (_, i) => startMs + i * HOUR)
  const rows = d.steps.filter((s) => s.id !== 'advised' && s.status !== 'not_needed')

  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Timeline of today's steps">
      <div className="min-w-[560px]">
        {/* hour ruler */}
        <div className="relative ml-[120px] h-6 text-[11px] text-ink-3 tnum">
          {hours.map((h, i) => (
            <span key={h} className={`absolute ${i === hours.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`} style={{ left: `${pct(h)}%` }}>{clockTime(h)}</span>
          ))}
        </div>
        <div className="relative">
          {/* grid lines + now line */}
          <div className="pointer-events-none absolute inset-y-0 left-[120px] right-0">
            {hours.map((h) => <span key={h} className="absolute inset-y-0 w-px bg-line/70" style={{ left: `${pct(h)}%` }} />)}
            {!isComplete(d) && (
              <span className="absolute -top-1 bottom-0 w-px bg-ink" style={{ left: `${pct(now)}%` }}>
                <span className="absolute -left-[3px] -top-0.5 size-[7px] rounded-[2px] bg-ink" />
              </span>
            )}
          </div>
          {rows.map((s) => {
            const st = clockStart(d, s)
            const end = s.status === 'done' && s.completedAt ? s.completedAt : now
            const tone = stepTone(d, s, now)
            const shown = tone === 'grey' && st != null ? 'blue' : tone
            return (
              <div key={s.id} className="flex h-9 items-center">
                <span className="w-[120px] shrink-0 truncate pr-3 text-xs text-ink-2">{STEP_SHORT[s.id]}</span>
                <div className="relative h-full flex-1">
                  {st == null ? (
                    <span className="absolute top-1/2 -translate-y-1/2 text-[11px] text-ink-3" style={{ left: 4 }}>Not yet possible</span>
                  ) : (
                    <span
                      className={`absolute top-1/2 flex h-6 -translate-y-1/2 items-center overflow-hidden rounded-lg border-l-[3px] ${TONE[shown].border} ${TONE[shown].soft} px-2 text-[11px] font-medium ${TONE[shown].text} tnum`}
                      style={{ left: `${pct(st)}%`, width: `max(${pct(end) - pct(st)}%, 6px)` }}
                      title={`${STEP_SHORT[s.id]}: ${clockTime(st)} to ${s.status === 'done' ? clockTime(end) : 'now'}`}
                    >
                      <span className="truncate">{formatMins((end - st) / 60_000)}</span>
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
