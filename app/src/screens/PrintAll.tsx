// Every discharge still in progress, one sheet per page. Reached from the offline banner.
import { ArrowLeft, Printer } from 'lucide-react'
import { PrintSheet } from '../components/PrintSheet'
import { useStore } from '../lib/store'
import { delayScore, isComplete } from '../lib/thresholds'

export function PrintAll({ now }: { now: number }) {
  const { discharges } = useStore()
  const active = discharges.filter((d) => !isComplete(d)).sort((a, b) => delayScore(b, now) - delayScore(a, now))

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <a href="#/" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
            <ArrowLeft size={16} aria-hidden /> Discharges
          </a>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em]">Discharge sheets</h1>
          <p className="mt-1 text-[15px] text-ink-2">
            {active.length === 0
              ? 'No discharges in progress, so there is nothing to print.'
              : `${active.length} discharge${active.length === 1 ? '' : 's'} in progress, one page each, most delayed first.`}
          </p>
        </div>
        {active.length > 0 && (
          <button className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={16} aria-hidden /> Print {active.length} sheet{active.length === 1 ? '' : 's'}
          </button>
        )}
      </div>
      <div className="space-y-6 print:space-y-0">
        {active.map((d) => (
          <div key={d.id} className="print-page mx-auto max-w-[900px] overflow-hidden rounded-lg shadow-[var(--shadow-card)] print:max-w-none print:rounded-none print:shadow-none">
            <PrintSheet d={d} now={now} />
          </div>
        ))}
      </div>
    </div>
  )
}
