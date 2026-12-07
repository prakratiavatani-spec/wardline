// One discharge on the board. The whole card is a link to the detail screen.
// Reading order: which bed → is it late or unowned → how far along → what's holding it up.
import { CheckCircle2, ChevronRight, Clock, UserX } from 'lucide-react'
import { bottleneck, limitFor, isComplete, isPastTarget, leftAt, stepTone, targetMin, tatMin, unassignedSteps } from '../lib/thresholds'
import { STEP_ICON, STEP_SHORT } from '../lib/meta'
import { clockTime, formatMins } from '../lib/timers'
import type { Discharge } from '../lib/types'
import { StepTracker } from './StepTracker'
import { AllergyChip } from './HandoverBits'
import { patientForDischarge } from '../lib/handover'
import { useStore } from '../lib/store'
import { activeWord, TONE } from './tone'

export function DischargeCard({ d, now }: { d: Discharge; now: number }) {
  const { ward } = useStore()
  const patient = patientForDischarge(ward, d.id)
  const done = isComplete(d)
  const neck = bottleneck(d, now)
  const noOwner = unassignedSteps(d).length
  const doneCount = d.steps.filter((s) => s.status === 'done').length
  const needed = d.steps.filter((s) => s.status !== 'not_needed').length
  const total = tatMin(d, now)

  return (
    <a
      href={`#/discharge/${d.id}`}
      className="card group block p-5 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] active:scale-[0.99]"
    >
      {/* No aria-label: screen readers read the whole card (bed, hold-up, times), not just the bed number. */}
      <span className="sr-only">Bed {d.bed}. </span>
      {/* Top row: bed + identity, factual signal */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <span className="numeral text-[40px]" aria-hidden>{d.bed}</span>
          <div>
            <span className="tick-label" style={{ ['--tick' as string]: 'var(--color-navy)' }} aria-hidden>Bed</span>
            <p className="mt-0.5 text-sm text-ink-2">
              <span className="tnum">{d.patientId}</span> · {d.payerType}
              {d.payerType === 'TPA' && <span className="text-ink-3"> · {d.insurer}</span>}
            </p>
          </div>
        </div>
        {/* Rule-based signals only: past the Settings target, or a step nobody owns. */}
        <div className="flex flex-col items-end gap-1.5">
          {patient?.flags.includes('allergy') && <AllergyChip allergy={patient.allergy} />}
          {isPastTarget(d, now) && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-st-red-soft px-2.5 py-1 text-xs font-medium text-st-red-text">
              <Clock size={13} aria-hidden /> Past {formatMins(targetMin())} target
            </span>
          )}
          {noOwner > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-st-amber-soft px-2.5 py-1 text-xs font-medium text-st-amber-text">
              <UserX size={13} aria-hidden /> {noOwner === 1 ? 'Step unassigned' : `${noOwner} steps unassigned`}
            </span>
          )}
        </div>
      </div>

      {/* Tracker */}
      <div className="mt-5">
        <div className="mb-2 flex justify-between text-xs text-ink-3">
          <span className="tnum">{doneCount} of {needed} steps done</span>
          <span className="tnum">Advised {clockTime(d.advisedAt)} · {formatMins(total)}{done ? ' total' : ' ago'}</span>
        </div>
        <StepTracker d={d} now={now} />
      </div>

      {/* Bottleneck, in words */}
      <div className="inset mt-4 flex items-center gap-3 p-3">
        {done ? (
          <>
            <CheckCircle2 className="shrink-0 text-st-green-text" size={20} aria-hidden />
            <p className="text-sm">
              <span className="font-medium">Left at {clockTime(leftAt(d)!)}</span>
              <span className={total > targetMin() ? 'text-st-amber-text' : 'text-ink-3'}>
                {' '}· {formatMins(total)} {total > targetMin() ? `(over ${formatMins(targetMin())} target)` : '(within target)'}
              </span>
            </p>
          </>
        ) : neck ? (
          <BottleneckLine d={d} now={now} />
        ) : (
          <p className="text-sm text-ink-3">Nothing active right now.</p>
        )}
        <ChevronRight className="ml-auto shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" size={18} aria-hidden />
      </div>
    </a>
  )
}

function BottleneckLine({ d, now }: { d: Discharge; now: number }) {
  const neck = bottleneck(d, now)!
  const tone = stepTone(d, neck.step, now)
  const shown = tone === 'grey' ? 'blue' : tone
  const Icon = STEP_ICON[neck.step.id]
  const verb = neck.step.status === 'not_started' ? 'not picked up' : neck.step.status === 'waiting' ? 'waiting' : 'in progress'
  return (
    <>
      <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${TONE[shown].soft} ${TONE[shown].text}`}>
        <Icon size={18} aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-[15px] font-medium">
          {STEP_SHORT[neck.step.id]} · {verb} <span className="tnum">{formatMins(neck.mins)}</span>
        </p>
        <p className="flex items-center gap-1.5 text-xs">
          <span className={`font-medium ${TONE[shown].text}`}>{activeWord(tone, neck.mins, limitFor(neck.step.id))}</span>
          <span className="text-ink-3">·</span>
          {neck.step.owner ? (
            <span className="truncate text-ink-3">{neck.step.owner}</span>
          ) : (
            <span className="inline-flex items-center gap-1 font-medium text-st-amber-text"><UserX size={12} aria-hidden />No owner</span>
          )}
        </p>
      </div>
    </>
  )
}
