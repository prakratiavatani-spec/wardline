// First-time: a short, dismissible key to the colours and signals (PRD §8). No predictions (M8).
// Stays out of the way once someone presses "Got it"; Reset demo data brings it back.
import { useState } from 'react'
import { Clock, UserX } from 'lucide-react'
import { introDone, setIntroDone } from '../lib/demoState'
import { targetMin } from '../lib/thresholds'
import { formatMins } from '../lib/timers'
import { TONE, TONE_WORD } from './tone'
import type { Tone } from '../lib/thresholds'

const COLOURS: { tone: Tone; meaning: string }[] = [
  { tone: 'grey', meaning: 'not picked up' },
  { tone: 'blue', meaning: 'within normal time' },
  { tone: 'amber', meaning: 'past normal time, or waiting' },
  { tone: 'red', meaning: 'past double' },
  { tone: 'green', meaning: '' },
]

export function FirstTimeGuide() {
  const [open, setOpen] = useState(() => !introDone())
  if (!open) return null

  // Kept to a short strip so the board itself still starts on the first screen.
  return (
    <section className="card px-5 py-4" aria-labelledby="guide-title">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <h2 id="guide-title" className="text-sm font-semibold">
            How to read the board <span className="font-normal text-ink-2">· each card is one discharge; the step named on it is the one holding it up</span>
          </h2>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            {COLOURS.map(({ tone, meaning }) => (
              <li key={tone} className="flex items-center gap-1.5 text-xs">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${TONE[tone].soft} ${TONE[tone].text}`}>
                  <span className={`size-2 rounded-full ${TONE[tone].fill}`} aria-hidden />
                  {TONE_WORD[tone]}
                </span>
                {meaning && <span className="text-ink-2">{meaning}</span>}
              </li>
            ))}
          </ul>
        </div>
        <button className="btn btn-ghost" onClick={() => { setIntroDone(true); setOpen(false) }}>Got it</button>
      </div>

      <details className="mt-2 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-ink-2 hover:text-ink">What do the labels on a card mean?</summary>
        <div className="pb-2">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-st-red-soft px-2.5 py-1 text-xs font-medium text-st-red-text">
              <Clock size={13} aria-hidden /> Past {formatMins(targetMin())} target
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-st-amber-soft px-2.5 py-1 text-xs font-medium text-st-amber-text">
              <UserX size={13} aria-hidden /> Step unassigned
            </span>
          </div>
          <p className="mt-2 max-w-3xl text-ink-2">
            Past target: more than {formatMins(targetMin())} since the doctor advised discharge. Step unassigned: a step is ready or under way but nobody owns it.
            Both come straight from the times and names on the steps. The target and normal times can be changed in Settings.
          </p>
        </div>
      </details>
    </section>
  )
}
