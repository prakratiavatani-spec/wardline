// Screen 2: one discharge in full. Left: the steps. Right: where it stands (facts) and activity log.
import { ArrowLeft, CheckCircle2, Clock, History, Printer, UserX } from 'lucide-react'
import { DayView } from '../components/DayView'
import { AllergyChip } from '../components/HandoverBits'
import { patientForDischarge } from '../lib/handover'
import { PrintSheet } from '../components/PrintSheet'
import { StepRow } from '../components/StepRow'
import { STEP_SHORT } from '../lib/meta'
import { useStore } from '../lib/store'
import { bottleneck, elapsedMin, isComplete, isPastTarget, limitFor, overSteps, targetMin, tatMin, unassignedSteps } from '../lib/thresholds'
import { clockTime, formatMins } from '../lib/timers'
import type { Discharge } from '../lib/types'

export function DischargeDetail({ id, now }: { id: string; now: number }) {
  const { discharges, ward } = useStore()
  const d = discharges.find((x) => x.id === id)
  const patient = d ? patientForDischarge(ward, d.id) : null

  if (!d) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <h1 className="text-lg font-semibold">Discharge not found</h1>
        <p className="mt-1 text-ink-2">We couldn't find that discharge. It may have been reset.</p>
        <a href="#/" className="btn btn-primary mt-4">Back to the board</a>
      </div>
    )
  }

  const done = isComplete(d)
  const total = tatMin(d, now)
  const neck = bottleneck(d, now)

  return (
    <>
    {/* Printing shows the plain paper sheet instead of the screen */}
    <div className="hidden print:block"><PrintSheet d={d} now={now} /></div>
    <div className="space-y-6 print:hidden">
      <a href="#/" className="no-print inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
        <ArrowLeft size={16} aria-hidden /> Discharges
      </a>

      {/* Title block */}
      <section className="card flex flex-wrap items-center gap-x-8 gap-y-4 p-6">
        <div className="flex items-baseline gap-3">
          <span className="numeral text-[64px]">{d.bed}</span>
          <div>
            <span className="tick-label" style={{ ['--tick' as string]: 'var(--color-navy)' }}>Bed</span>
            <h1 className="text-lg font-semibold tracking-[-0.01em]">Discharge · <span className="tnum">{d.patientId}</span></h1>
            {patient && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {patient.flags.includes('allergy') && <AllergyChip allergy={patient.allergy} />}
                <a href={`#/patient/${patient.id}`} className="no-print inline-flex min-h-11 items-center text-sm font-medium text-navy underline-offset-2 hover:underline">Open patient card</a>
              </div>
            )}
          </div>
        </div>
        <Fact label="Payer" value={d.payerType} sub={d.insurer !== 'None' ? d.insurer : undefined} />
        <Fact label="Advised" value={clockTime(d.advisedAt)} sub={d.steps[0].owner ?? undefined} />
        <Fact
          label={done ? 'Total time' : 'Time so far'}
          value={formatMins(total)}
          sub={total > targetMin() ? `Over ${formatMins(targetMin())} target` : `Target ${formatMins(targetMin())}`}
          warn={total > targetMin()}
        />
        <div className="ml-auto flex items-center gap-3">
          <button className="no-print btn btn-ghost" onClick={() => window.print()}>
            <Printer size={16} aria-hidden /> Print discharge sheet
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <section className="card p-6" aria-labelledby="dayview-title">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="dayview-title" className="text-base font-semibold">Today so far</h2>
              {neck && !done && <span className="text-xs text-ink-3">Longest open: <span className="font-medium text-ink-2">{STEP_SHORT[neck.step.id]}</span></span>}
            </div>
            <DayView d={d} now={now} />
          </section>

          <section className="card p-6" aria-labelledby="steps-title">
            <h2 id="steps-title" className="mb-4 text-base font-semibold">Steps</h2>
            <ol>
              {d.steps.map((s, i) => <StepRow key={s.id} d={d} step={s} now={now} last={i === d.steps.length - 1} />)}
            </ol>
          </section>
        </div>

        <aside className="space-y-6">
          {!done && <WhereItStands d={d} now={now} />}
          <ActivityLog d={d} />
        </aside>
      </div>
    </div>
    </>
  )
}

function Fact({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div>
      <span className="tick-label" style={{ ['--tick' as string]: warn ? 'var(--color-st-amber)' : 'var(--color-st-blue)' }}>{label}</span>
      <p className="mt-1 text-[22px] font-light tracking-[-0.02em] tnum">{value}</p>
      {sub && <p className={`text-xs ${warn ? 'font-medium text-st-amber-text' : 'text-ink-3'}`}>{sub}</p>}
    </div>
  )
}

/** Facts only: past target, steps past normal time, steps nobody owns. Replaces the old AI panel (M8). */
function WhereItStands({ d, now }: { d: Discharge; now: number }) {
  const late = isPastTarget(d, now)
  const over = overSteps(d, now)
  const noOwner = unassignedSteps(d)
  const allClear = !late && over.length === 0 && noOwner.length === 0
  return (
    <section className="card p-6" aria-labelledby="stands-title">
      <h2 id="stands-title" className="text-base font-semibold">Where it stands</h2>
      <ul className="mt-4 space-y-3 text-sm">
        {allClear && (
          <li className="flex gap-2.5"><CheckCircle2 size={18} className="shrink-0 text-st-green-text" aria-hidden />Within target, every step on time and owned.</li>
        )}
        {late && (
          <li className="flex gap-2.5">
            <Clock size={18} className="shrink-0 text-st-red-text" aria-hidden />
            <span><span className="font-medium">Running late.</span> Open <span className="tnum">{formatMins(tatMin(d, now))}</span>, past the {formatMins(targetMin())} target.</span>
          </li>
        )}
        {over.map((s) => (
          <li key={s.id} className="flex gap-2.5">
            <Clock size={18} className="shrink-0 text-st-amber-text" aria-hidden />
            <span><span className="font-medium">{STEP_SHORT[s.id]}</span> at <span className="tnum">{formatMins(elapsedMin(d, s, now) ?? 0)}</span>, normal time is {formatMins(limitFor(s.id))}.</span>
          </li>
        ))}
        {noOwner.map((s) => (
          <li key={s.id} className="flex gap-2.5">
            <UserX size={18} className="shrink-0 text-st-amber-text" aria-hidden />
            <span><span className="font-medium">{STEP_SHORT[s.id]}</span> has no owner yet.</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[11px] leading-relaxed text-ink-3">Worked out from the times on the steps and the targets in Settings. No predictions.</p>
    </section>
  )
}

/** FR2.4: every change, with who and when, newest first. */
function ActivityLog({ d }: { d: Discharge }) {
  return (
    <section className="card p-6" aria-labelledby="log-title">
      <h2 id="log-title" className="flex items-center gap-2 text-base font-semibold">
        <History size={16} className="text-ink-3" aria-hidden /> Activity
      </h2>
      <ol className="mt-4 max-h-[420px] space-y-3 overflow-y-auto pr-1" tabIndex={0} aria-label="Activity, newest first">
        {d.log.map((e, i) => (
          <li key={i} className="flex gap-3 text-sm">
            <span className="w-11 shrink-0 text-ink-3 tnum">{clockTime(e.at)}</span>
            <div className="min-w-0">
              <p className="text-ink">{e.text}</p>
              <p className="text-xs text-ink-3">{e.who}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
