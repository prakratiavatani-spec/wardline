// FR2.5: the printable discharge sheet, a paper backup for downtime.
// Black text, words not colours, and a blank column to write changes in by hand.
import { patientForDischarge } from '../lib/handover'
import { STATUS_WORD, useStore } from '../lib/store'
import { bottleneck, elapsedMin, isActive, isComplete, limitFor, targetMin, tatMin } from '../lib/thresholds'
import { clockTime, formatMins } from '../lib/timers'
import type { Discharge, Step } from '../lib/types'

function timeCell(d: Discharge, s: Step, now: number): string {
  if (s.status === 'not_needed' || s.id === 'advised') return ''
  const m = elapsedMin(d, s, now)
  if (m == null) return ''
  if (s.status === 'done') return `took ${formatMins(m)}`
  const over = isActive(d, s) && m > 2 * limitFor(s.id) ? ', overdue' : isActive(d, s) && m > limitFor(s.id) ? ', running over' : ''
  return `${formatMins(m)} so far${over}`
}

export function PrintSheet({ d, now }: { d: Discharge; now: number }) {
  const { settings, ward } = useStore()
  const patient = patientForDischarge(ward, d.id)
  const total = tatMin(d, now)
  const done = isComplete(d)
  // On paper there's no colour, so the step holding the patient up is marked in words and bold.
  const neckId = done ? null : bottleneck(d, now)?.step.id
  return (
    <article className="print-sheet bg-white p-8 text-[13px] text-black">
      <header className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <p className="text-xs">Wardline · {settings.wardName}</p>
          <h2 className="mt-1 text-2xl font-semibold">Bed {d.bed} · Discharge sheet</h2>
          <p className="mt-0.5 tnum">Patient ID {d.patientId}</p>
          {patient?.flags.includes('allergy') && <p className="mt-1 font-bold">ALLERGY: {patient.allergy || 'see patient card'}</p>}
        </div>
        <p className="text-right text-xs tnum">
          Printed {new Date(now).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}, {clockTime(now)}
        </p>
      </header>

      <dl className="mt-3 grid grid-cols-4 gap-4">
        <div><dt className="text-xs">Payer</dt><dd className="font-medium">{d.payerType}{d.insurer !== 'None' ? ` · ${d.insurer}` : ''}</dd></div>
        <div><dt className="text-xs">Advised</dt><dd className="font-medium tnum">{clockTime(d.advisedAt)}{d.steps[0].owner ? ` · ${d.steps[0].owner}` : ''}</dd></div>
        <div><dt className="text-xs">{done ? 'Total time' : 'Time so far'}</dt><dd className="font-medium tnum">{formatMins(total)}</dd></div>
        <div><dt className="text-xs">Target</dt><dd className="font-medium tnum">{formatMins(targetMin())}</dd></div>
      </dl>

      <table className="mt-4 w-full border-collapse text-left tnum">
        <thead>
          <tr className="border-b border-black text-xs">
            <th className="w-[30%] py-1.5 pr-3 font-semibold">Step</th>
            <th className="py-1.5 pr-3 font-semibold">Owner</th>
            <th className="py-1.5 pr-3 font-semibold">Started</th>
            <th className="py-1.5 pr-3 font-semibold">Status</th>
            <th className="w-[26%] py-1.5 font-semibold">Update by hand (initials, time)</th>
          </tr>
        </thead>
        <tbody>
          {d.steps.map((s) => (
            <tr key={s.id} className={`border-b border-[#999] align-top ${s.id === neckId ? 'font-semibold' : ''}`}>
              <td className={`py-3 pr-3 ${s.id === neckId ? 'border-l-4 border-black pl-2' : ''}`}>
                <span className="font-medium">{s.name}</span>
                {s.id === neckId && <span className="mt-0.5 block text-xs font-bold uppercase tracking-wide">Holding up this discharge</span>}
                {s.note && <span className="mt-0.5 block text-xs italic">Note: {s.note}</span>}
              </td>
              <td className="py-3 pr-3">{s.owner ?? s.ownerRole}</td>
              <td className="py-3 pr-3">{s.startedAt ? clockTime(s.startedAt) : ''}</td>
              <td className="py-3 pr-3">
                {STATUS_WORD[s.status]}
                {timeCell(d, s, now) && <span className="block text-xs">{timeCell(d, s, now)}</span>}
              </td>
              <td className="py-3" />
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-4 text-xs">
        For downtime: write any change on this sheet with your initials and the time, then enter it in Wardline once it's back.
        Synthetic data. This prototype shows live status and timings. It makes no predictions.
      </p>
    </article>
  )
}
