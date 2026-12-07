// Screen H3: past handovers. When each one started and finished, how late it ran, how many
// gaps the outgoing nurse handed over with, and any critical item nobody acknowledged.
import { useState } from 'react'
import { AlertTriangle, ArrowLeft, Clock } from 'lucide-react'
import { changeTimeOf, fmtDuration, isLateHandover, LATE_AFTER_MIN, SHIFT_LABEL } from '../lib/handover'
import { useStore } from '../lib/store'
import { clockTime } from '../lib/timers'

// The shift's own date (from its id, "2026-12-06-night"), so a night shift that hands over at 07:30 shows the day it began.
const dateLabel = (id: string) => new Date(`${id.slice(0, 10)}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })

export function HandoverHistory() {
  const { ward } = useStore()
  const [onlyProblems, setOnlyProblems] = useState(false)
  const past = ward.handovers.filter((h) => h.completedAt != null && h.startedAt != null)
    .sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))
  const late = past.filter(isLateHandover)
  const unacked = past.reduce((n, h) => n + h.unackedCritical, 0)
  const avgAfter = past.length ? past.reduce((n, h) => n + (h.completedAt! - changeTimeOf(h)), 0) / past.length : 0
  const rows = onlyProblems ? past.filter((h) => isLateHandover(h) || h.unackedCritical > 0) : past

  if (past.length === 0) {
    return (
      <div className="space-y-6">
        <a href="#/handover" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink"><ArrowLeft size={16} aria-hidden /> Handover</a>
        <div className="card mx-auto flex max-w-lg flex-col items-center gap-2 p-10 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-navy-soft text-navy"><Clock size={22} aria-hidden /></span>
          <h1 className="text-lg font-semibold">No handovers recorded yet</h1>
          <p className="text-sm text-ink-3">Each handover appears here once the incoming nurse has acknowledged every patient.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <a href="#/handover" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
          <ArrowLeft size={16} aria-hidden /> Handover
        </a>
        <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em]">Handover history</h1>
        <p className="mt-1 text-[15px] text-ink-2">
          {past.length} handovers in the last 30 days. {late.length} finished more than {LATE_AFTER_MIN} min after the shift change
          {unacked > 0 ? `, and ${unacked} critical item${unacked === 1 ? ' was' : 's were'} never acknowledged.` : '.'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Handovers" value={String(past.length)} />
        <Tile label={`Late (over ${LATE_AFTER_MIN} min)`} value={String(late.length)} tone={late.length ? 'amber' : undefined} />
        <Tile label="Finished after the change, on average" value={fmtDuration(avgAfter)} />
        <Tile label="Critical items never acknowledged" value={String(unacked)} tone={unacked ? 'red' : undefined} />
      </div>

      <section className="card overflow-hidden" aria-labelledby="hist-title">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-6">
          <h2 id="hist-title" className="text-base font-semibold">Every handover</h2>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink-2">
            <input type="checkbox" className="size-5 accent-[var(--color-navy)]" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
            Only late or unacknowledged
          </label>
        </div>
        <div className="mt-3 overflow-x-auto" tabIndex={0} aria-label="Handover table, scrolls sideways on small screens">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="text-xs text-ink-3">
              <tr className="border-b border-line">
                <th scope="col" className="px-5 py-2.5 font-medium sm:px-6">Shift</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Nurses</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Started</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Finished</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Gaps handed over</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Critical items</th>
                <th scope="col" className="px-5 py-2.5 font-medium sm:px-6">Not acknowledged</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => {
                const lateBy = h.completedAt! - changeTimeOf(h)
                const isLate = isLateHandover(h)
                return (
                  <tr key={h.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-3 sm:px-6"><span className="font-medium">{SHIFT_LABEL[h.shift]}</span> <span className="text-ink-3">· {dateLabel(h.id)}</span></td>
                    <td className="px-3 py-3 text-ink-2">{h.outgoing} → {h.incoming}</td>
                    <td className="px-3 py-3 tnum">{clockTime(h.startedAt!)}</td>
                    <td className="px-3 py-3">
                      <span className="tnum">{clockTime(h.completedAt!)}</span>
                      {isLate && (
                        <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-st-amber-soft px-2 py-0.5 text-xs font-medium text-st-amber-text">
                          <Clock size={12} aria-hidden /> Late · {fmtDuration(lateBy)} after change
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tnum">{h.warnings || <span className="text-ink-3">0</span>}</td>
                    <td className="px-3 py-3 text-right tnum">{h.criticalItems}</td>
                    <td className="px-5 py-3 sm:px-6">
                      {h.unackedCritical > 0
                        ? <span className="inline-flex items-center gap-1 rounded-full bg-st-red-soft px-2 py-0.5 text-xs font-medium text-st-red-text"><AlertTriangle size={12} aria-hidden /> {h.unackedCritical} item</span>
                        : <span className="text-ink-3">None</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="px-6 py-8 text-center text-sm text-ink-3">No late or unacknowledged handovers in the last 30 days.</p>}
        </div>
      </section>
    </div>
  )
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: 'amber' | 'red' }) {
  const cls = tone === 'red' ? 'text-st-red-text' : tone === 'amber' ? 'text-st-amber-text' : ''
  return (
    <div className="card p-4">
      <p className={`numeral text-[32px] ${cls}`}>{value}</p>
      <p className="mt-1 text-xs text-ink-3">{label}</p>
    </div>
  )
}
