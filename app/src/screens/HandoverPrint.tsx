// One-page ward sheet for handover: every patient on one landscape page, in handover order.
// For the paper backup when the network is down, or for the nurse who likes it on a clipboard.
import { ArrowLeft, Printer } from 'lucide-react'
import { activeHandover, CONDITION_WORD, dosesBetween, isOverdue, openTasks, shiftAt, sortForHandover } from '../lib/handover'
import { useStore } from '../lib/store'
import { clockTime, todayLabel } from '../lib/timers'

export function HandoverPrint({ now }: { now: number }) {
  const { ward, settings } = useStore()
  const h = activeHandover(ward, now)
  const shift = shiftAt(now)
  const nextEnd = shift.end + (shift.end - shift.start)
  const patients = sortForHandover(ward, now)
  const medName = (id: string) => ward.medicines.find((m) => m.id === id)?.name ?? 'Medicine'

  if (patients.length === 0) {
    return (
      <div className="space-y-6">
        <a href="#/handover" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink"><ArrowLeft size={16} aria-hidden /> Handover</a>
        <div className="card mx-auto max-w-md p-10 text-center">
          <h1 className="text-lg font-semibold">Nothing to print</h1>
          <p className="mt-1 text-sm text-ink-3">There are no patients on the ward, so there is no handover sheet.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <a href="#/handover" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
            <ArrowLeft size={16} aria-hidden /> Handover
          </a>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em]">Handover sheet</h1>
          <p className="mt-1 text-[15px] text-ink-2">All {patients.length} patients on one page, sickest first. Print it landscape.</p>
        </div>
        <button className="btn btn-primary" onClick={() => window.print()}><Printer size={16} aria-hidden /> Print sheet</button>
      </div>

      <div tabIndex={0} aria-label="Handover sheet preview, scrolls sideways on small screens" className="print-page print-landscape mx-auto overflow-x-auto rounded-lg bg-white p-5 shadow-[var(--shadow-card)] print:overflow-visible print:rounded-none print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-ink pb-2">
          <p className="text-base font-semibold">{settings.wardName} · Handover sheet</p>
          <p className="text-xs text-ink-2">
            {todayLabel(now)} · {shift.label} shift{h ? ` · ${h.outgoing} → ${h.incoming}` : ''} · printed {clockTime(now)} · synthetic data
          </p>
        </header>
        <table className="mt-2 w-full min-w-[980px] border-collapse text-left text-[11px] leading-snug print:min-w-0">
          <thead>
            <tr className="border-b border-ink text-[10px] uppercase tracking-wide text-ink-2">
              <th scope="col" className="w-10 py-1 pr-2">Bed</th>
              <th scope="col" className="w-[22%] py-1 pr-2">Patient</th>
              <th scope="col" className="w-16 py-1 pr-2">Condition</th>
              <th scope="col" className="w-[20%] py-1 pr-2">Concern · if-then</th>
              <th scope="col" className="w-[22%] py-1 pr-2">Open tasks</th>
              <th scope="col" className="py-1 pr-2">Medicines next shift</th>
              <th scope="col" className="w-12 py-1">Ack</th>
            </tr>
          </thead>
          <tbody>
            {patients.map((p) => {
              const tasks = openTasks(ward, p)
              const doses = dosesBetween(ward, p, shift.end, nextEnd)
              return (
                <tr key={p.id} className="break-inside-avoid border-b border-line align-top">
                  <td className="py-1.5 pr-2 text-sm font-semibold tnum">{p.bed}</td>
                  <td className="py-1.5 pr-2">
                    <p className="font-medium">{p.story}</p>
                    {p.flags.includes('allergy') && <p className="font-semibold text-st-red-text">ALLERGY: {p.allergy || 'see card'}</p>}
                    {p.flags.filter((f) => f !== 'allergy').length > 0 && <p className="text-ink-2">{p.flags.filter((f) => f !== 'allergy').map((f) => f.replace('_', ' ')).join(', ')}</p>}
                  </td>
                  <td className={`py-1.5 pr-2 font-semibold ${p.condition === 'critical' ? 'text-st-red-text' : p.condition === 'watch' ? 'text-st-amber-text' : ''}`}>
                    {CONDITION_WORD[p.condition]}
                  </td>
                  <td className="py-1.5 pr-2">
                    {p.concern && <p>{p.concern}</p>}
                    {p.ifThen.map((l) => <p key={l} className="text-ink-2">▸ {l}</p>)}
                  </td>
                  <td className="py-1.5 pr-2">
                    {tasks.length === 0 ? <span className="text-ink-3">None</span> : tasks.map((t) => (
                      <p key={t.id} className={isOverdue(t, now) ? 'font-semibold text-st-red-text' : ''}>
                        ☐ {t.text}{t.dueAt ? ` · ${isOverdue(t, now) ? 'OVERDUE ' : ''}${clockTime(t.dueAt)}` : ''}
                      </p>
                    ))}
                  </td>
                  <td className="py-1.5 pr-2 text-ink-2">
                    {doses.length === 0 ? <span className="text-ink-3">None</span> : doses.map((d) => `${clockTime(d.dueAt)} ${medName(d.medicineId)}`).join(' · ')}
                  </td>
                  <td className="py-1.5"><span className="inline-block size-4 border border-ink" aria-hidden /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="mt-2 text-[10px] text-ink-3">Condition is set by the nurse. Medicine times are a reminder, not a medication record. Check the live app before acting.</p>
      </div>
    </div>
  )
}
