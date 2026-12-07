// Shared chart pieces for Insights and Overview: one navy hue, a takeaway sentence, a table behind every chart.
import type { ReactNode } from 'react'
import { formatMins } from '../lib/timers'

// Chart colours: one brand hue. The bar the takeaway is about is full navy, the rest a lighter step.
export const C = { main: '#22396a', soft: '#8b9cc2', grid: '#e3e7ee', axis: '#5d6878', target: '#a15c00' }
// Value label at the end of a bar, on a small card-coloured box so a target line passing behind never cuts through the number.
type LabelProps = { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown }
export const BarMins = (p: LabelProps) => <BarValue {...p} format={(v) => formatMins(v)} />
export const BarCount = (p: LabelProps) => <BarValue {...p} format={(v) => String(v)} />
function BarValue(props: LabelProps & { format: (v: number) => string }) {
  const x = Number(props.x) + Number(props.width) + 6
  const y = Number(props.y) + Number(props.height) / 2
  const text = props.format(Number(props.value))
  const w = text.length * 7 + 6
  return (
    <g>
      <rect x={x - 3} y={y - 9} width={w} height={18} rx={4} fill="#fcfcfd" />
      <text x={x} y={y} dy="0.35em" fill={C.axis} fontSize={12}>{text}</text>
    </g>
  )
}
export const hoursTick = (m: number) => (m === 0 ? '0' : `${m / 60}h`)
export const axisProps = { tick: { fill: C.axis, fontSize: 12 }, tickLine: false, axisLine: false } as const


export function ChartCard({ title, takeaway, children, table, extra }: { title: string; takeaway: string; children: ReactNode; table: ReactNode; extra?: ReactNode }) {
  return (
    <section className="card p-6" aria-label={title}>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-ink-2">{takeaway}</p>
      <div className="mt-4" aria-hidden>{children}</div>
      {extra}
      {/* Table alternative (PRD §9): the same numbers for screen readers and anyone who prefers rows */}
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-ink-3 hover:text-ink">View as table</summary>
        <div className="mt-2 max-h-64 overflow-auto" tabIndex={0} role="region" aria-label={`${title}, table`}>{table}</div>
      </details>
    </section>
  )
}

export function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-left text-sm tnum">
      <thead className="sticky top-0 bg-white text-xs text-ink-3">
        <tr>{head.map((h) => <th key={h} className="py-1.5 pr-3 font-medium">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="py-1.5 pr-3">{c}</td>)}</tr>)}
      </tbody>
    </table>
  )
}

/** Tooltip: one plain sentence for the hovered point. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function Tip({ active, payload, render }: { active?: boolean; payload?: any[]; render: (p: any) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl bg-ink px-3 py-2 text-xs text-white shadow-[var(--shadow-lift)]">
      {render(payload[0].payload)}
    </div>
  )
}
