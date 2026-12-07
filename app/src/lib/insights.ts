// The numbers behind the Insights screen, all worked out from 60 days of synthetic history.
import historyData from '../data/history.json'
import { STEP_SHORT } from './meta'
import { DEPENDS_ON } from './thresholds'
import type { StepId } from './types'

export interface PastDischarge {
  id: string
  date: string        // "2026-10-07"
  payer: string
  insurer: string
  advisedAt: string
  leftAt: string
  tat: number         // minutes from advice to leaving
  bottleneck: string
  steps: Partial<Record<StepId, number>> // minutes each step took
}

export const HISTORY = historyData.discharges as PastDischarge[]

export const WORK_STEPS: StepId[] = ['orders', 'summary', 'bill', 'tpa', 'pharmacy', 'settle', 'gatepass']

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

/** FR4.1: average time per day, and the share that left within the target. */
export function dailyTrend(target: number) {
  const byDate = new Map<string, PastDischarge[]>()
  for (const d of HISTORY) byDate.set(d.date, [...(byDate.get(d.date) ?? []), d])
  return [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, ds]) => ({
    date,
    label: new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    avg: Math.round(avg(ds.map((d) => d.tat))),
    count: ds.length,
    within: Math.round((ds.filter((d) => d.tat <= target).length / ds.length) * 100),
  }))
}

/** FR4.2: average time each step took, longest first. TPA only counts cases that needed it. */
export function waitByStep() {
  return WORK_STEPS.map((id) => {
    const xs = HISTORY.map((d) => d.steps[id]).filter((x): x is number => x != null)
    return { id, avg: Math.round(avg(xs)), cases: xs.length }
  }).sort((a, b) => b.avg - a.avg)
}

/**
 * FR4.2: which step causes most delay. For each past discharge, the bottleneck is the
 * step on the longest path to the gate pass, the one that actually held the patient up.
 * A step that runs alongside a slower one is never counted, however long it takes.
 */
export function holdUps() {
  const times = new Map(waitByStep().map((s) => [s.id, s]))
  return WORK_STEPS.map((id) => ({
    id,
    count: HISTORY.filter((d) => d.bottleneck === id).length,
    avg: times.get(id)!.avg,
    cases: times.get(id)!.cases,
  })).sort((a, b) => b.count - a.count || b.avg - a.avg)
}

/** Inside the TPA payer type: average time per insurance company, slowest first. */
export function byInsurer() {
  const tpa = HISTORY.filter((d) => d.payer === 'TPA')
  const names = [...new Set(tpa.map((d) => d.insurer))]
  return names.map((insurer) => {
    const ds = tpa.filter((d) => d.insurer === insurer)
    return { insurer, avg: Math.round(avg(ds.map((d) => d.tat))), count: ds.length }
  }).sort((a, b) => b.avg - a.avg)
}

/** FR4.3: average time and share within target, by payer type. */
export function byPayer(target: number) {
  const payers = ['Cash', 'Corporate', 'Govt scheme', 'TPA']
  return payers.map((payer) => {
    const ds = HISTORY.filter((d) => d.payer === payer)
    return {
      payer,
      avg: Math.round(avg(ds.map((d) => d.tat))),
      within: Math.round((ds.filter((d) => d.tat <= target).length / ds.length) * 100),
      count: ds.length,
    }
  }).sort((a, b) => b.avg - a.avg)
}

/** FR4.4: how many discharges left in each hour of the day. */
export function byHourLeft() {
  const counts = new Map<number, number>()
  for (const d of HISTORY) {
    const h = new Date(d.leftAt).getHours()
    counts.set(h, (counts.get(h) ?? 0) + 1)
  }
  const hours = [...counts.keys()]
  const out = []
  for (let h = Math.min(...hours); h <= Math.max(...hours); h++) {
    out.push({ hour: h, label: `${h}:00`, count: counts.get(h) ?? 0 })
  }
  return out
}

/**
 * Replays one past discharge through the step order (PRD §6) with one step sped up.
 * Each step starts when the steps it depends on have finished, so speeding up a step
 * that runs alongside a slower one changes nothing. That's the point of the estimate.
 */
function replay(d: PastDischarge, faster: StepId | null, factor: number): number {
  const end: Partial<Record<StepId, number>> = { advised: 0 }
  const order: StepId[] = ['orders', 'summary', 'bill', 'tpa', 'pharmacy', 'settle', 'gatepass']
  for (const id of order) {
    const took = d.steps[id]
    const start = Math.max(0, ...DEPENDS_ON[id].map((dep) => end[dep] ?? 0))
    if (took == null) { end[id] = start; continue } // step not needed (e.g. TPA for cash)
    end[id] = start + took * (id === faster ? factor : 1)
  }
  return end.gatepass!
}

/** FR4.5: estimated average time and share within target if one step were `pct`% faster. */
export function whatIf(step: StepId, pct: number, target: number) {
  const before = HISTORY.map((d) => replay(d, null, 1))
  const after = HISTORY.map((d) => replay(d, step, 1 - pct / 100))
  const within = (xs: number[]) => Math.round((xs.filter((x) => x <= target).length / xs.length) * 100)
  return {
    beforeAvg: avg(before),
    afterAvg: avg(after),
    saved: avg(before) - avg(after),
    withinBefore: within(before),
    withinAfter: within(after),
  }
}

/** Which step, sped up by the same amount, saves the most time overall? */
export function bestLevers(pct: number, target: number) {
  return WORK_STEPS.map((id) => ({ id, saved: whatIf(id, pct, target).saved })).sort((a, b) => b.saved - a.saved)
}

/** FR4.6: one row per past discharge, ready for a spreadsheet. */
export function toCsv(target: number, ward: string): string {
  const header = ['discharge_id', 'ward', 'date', 'payer_type', 'insurer', 'advised_at', 'left_at', 'tat_minutes', 'within_target', 'held_up_by']
  const rows = HISTORY.map((d) => [
    d.id, ward, d.date, d.payer, d.insurer === 'None' ? '' : d.insurer, d.advisedAt.slice(0, 16), d.leftAt.slice(0, 16),
    d.tat.toFixed(0), d.tat <= target ? 'yes' : 'no', STEP_SHORT[d.bottleneck as StepId] ?? d.bottleneck,
  ])
  const note = '# Synthetic data. This prototype shows live status and timings. It makes no predictions.'
  return [note, header.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n')
}
