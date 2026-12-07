// Screen 1: the discharge board (charge nurse's home screen).
import { useState } from 'react'
import { ClipboardList, Plus } from 'lucide-react'
import { DischargeCard } from '../components/DischargeCard'
import { FirstTimeGuide } from '../components/FirstTimeGuide'
import { StartDischargeDialog } from '../components/StartDischargeDialog'
import { StatTile } from '../components/StatTile'
import { isNurse, stepWord } from '../lib/meta'
import { useStore } from '../lib/store'
import { bottleneck, delayScore, isComplete, isPastTarget, leftAt, overSteps, targetMin, tatMin, unassignedSteps } from '../lib/thresholds'
import { formatMins } from '../lib/timers'
import type { Discharge } from '../lib/types'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'late', label: 'Running late' },
  { id: 'unassigned', label: 'No owner' },
  { id: 'billing', label: 'Waiting on billing' },
  { id: 'tpa', label: 'Waiting on TPA' },
  { id: 'done', label: 'Completed' },
] as const
type FilterId = (typeof FILTERS)[number]['id']

function matches(f: FilterId, d: Discharge, now: number): boolean {
  const done = isComplete(d)
  const neck = bottleneck(d, now)?.step.id
  switch (f) {
    case 'all': return true
    case 'done': return done
    case 'late': return isPastTarget(d, now)
    case 'unassigned': return unassignedSteps(d).length > 0
    case 'billing': return !done && (neck === 'bill' || neck === 'settle')
    case 'tpa': return !done && neck === 'tpa'
  }
}

/** Most delayed first (worst of step overrun and total time vs target); completed last. */
function sortByDelay(list: Discharge[], now: number): Discharge[] {
  return [...list].sort((a, b) => {
    const ca = isComplete(a), cb = isComplete(b)
    if (ca !== cb) return ca ? 1 : -1
    if (ca) return (leftAt(b) ?? 0) - (leftAt(a) ?? 0)
    return delayScore(b, now) - delayScore(a, now)
  })
}

function joinWords(xs: string[]): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
}

export function Board({ now }: { now: number }) {
  const { discharges, role } = useStore()
  // Only nurses start discharges (the database enforces this too).
  const canStart = isNurse(role)
  const [filter, setFilter] = useState<FilterId>('all')
  const [starting, setStarting] = useState(false)

  const active = discharges.filter((d) => !isComplete(d))
  const completed = discharges.filter(isComplete)
  // Rule-based only: past the total target, or a step past its normal time, or a step nobody owns.
  const late = sortByDelay(active.filter((d) => isPastTarget(d, now)), now)
  const slow = sortByDelay(active.filter((d) => !isPastTarget(d, now) && overSteps(d, now).length > 0), now)
  const noOwner = active.filter((d) => unassignedSteps(d).length > 0)
  const avgTat = completed.length ? completed.reduce((s, d) => s + tatMin(d, now), 0) / completed.length : null

  // FR1.2: one plain sentence (facts only)
  const bedWord = (d: Discharge) => `Bed ${d.bed} (${stepWord(bottleneck(d, now)?.step.id ?? 'gatepass')})`
  const summary = active.length === 0
    ? 'No discharges in progress.'
    : `${active.length} discharge${active.length === 1 ? '' : 's'} in progress. ` +
      (late.length === 0
        ? `None past the ${formatMins(targetMin())} target. `
        : `${late.length} running late, past the ${formatMins(targetMin())} target: ${joinWords(late.map(bedWord))}. `) +
      (slow.length === 0 ? '' : `${slow.length} more ${slow.length === 1 ? 'has a step' : 'have steps'} past normal time: ${joinWords(slow.map(bedWord))}.`)

  const shown = sortByDelay(discharges.filter((d) => matches(filter, d, now)), now)

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em]">Today's discharges</h1>
          <p className="mt-1 max-w-3xl text-[15px] text-ink-2" aria-live="polite">{summary}</p>
        </div>
        {canStart && (
          <button className="btn btn-primary" onClick={() => setStarting(true)}>
            <Plus size={16} aria-hidden /> Start discharge
          </button>
        )}
      </section>

      <FirstTimeGuide />

      <section aria-label="Summary" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="In progress" value={active.length} tick="var(--color-st-blue)" hint={noOwner.length ? `${noOwner.length} with a step nobody owns` : 'Every active step has an owner'} />
        <StatTile label="Running late (past target)" value={late.length} tick="var(--color-st-red)" hint={`Open for more than ${formatMins(targetMin())} since advice`} />
        <StatTile label="Completed today" value={completed.length} tick="var(--color-st-green)" />
        <StatTile
          label="Average time today"
          value={avgTat == null ? '–' : formatMins(avgTat)}
          tick="var(--color-navy)"
          hint={`Advice to leaving, completed only. Target ${formatMins(targetMin())}.`}
        />
      </section>

      <div role="group" aria-label="Filter discharges" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const count = discharges.filter((d) => matches(f.id, d, now)).length
          const on = filter === f.id
          return (
            <button
              key={f.id}
              aria-pressed={on}
              onClick={() => setFilter(f.id)}
              className={`btn min-h-11 ${on ? 'btn-primary' : 'btn-ghost'}`}
            >
              {f.label}
              <span className={`tnum rounded-full px-1.5 text-xs ${on ? 'bg-white/20' : 'bg-inset text-ink-3'}`}>{count}</span>
            </button>
          )
        })}
      </div>

      {shown.length === 0 ? (
        filter === 'all' ? (
          <div className="card flex flex-col items-center gap-3 p-10 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-navy-soft text-navy"><ClipboardList size={22} aria-hidden /></span>
            <p className="text-[15px] font-medium">No discharges in progress.</p>
            <p className="text-sm text-ink-3">When a doctor advises a discharge, start it here and every team sees it at once.</p>
            {canStart && <button className="btn btn-primary mt-1" onClick={() => setStarting(true)}>
              <Plus size={16} aria-hidden /> Start discharge
            </button>}
          </div>
        ) : (
          <div className="card p-10 text-center text-ink-3">Nothing matches this filter right now.</div>
        )
      ) : (
        <section aria-label="Discharges" className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          {shown.map((d) => <DischargeCard key={d.id} d={d} now={now} />)}
        </section>
      )}

      {starting && <StartDischargeDialog onClose={() => setStarting(false)} />}
    </div>
  )
}
