// Numbers for the manager's Overview. Counts of what staff entered and clock times only:
// nothing here is predicted or scored.
import { changeTimeOf, CONDITION_RANK, dosesNeedingAttention, isLateHandover, isOverdue, SHIFT_LABEL, SHIFT_ORDER } from './handover'
import { dailyTrend, WORK_STEPS } from './insights'
import { STEP_SHORT } from './meta'
import { elapsedMin, isComplete, isPastTarget, leftAt, tatMin } from './thresholds'
import type { Condition, Discharge, ShiftId, WardData } from './types'

const MIN = 60_000
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0)

// ── Right now ────────────────────────────────────────────────────────────

export function wardNow(w: WardData, discharges: Discharge[], now: number) {
  const byCondition: Record<Condition, number> = { critical: 0, watch: 0, stable: 0 }
  for (const p of w.patients) byCondition[p.condition]++
  const open = w.tasks.filter((t) => t.status === 'open')
  const overdueTasks = open.filter((t) => isOverdue(t, now))
  const overdueDoses = w.patients.flatMap((p) => dosesNeedingAttention(w, p, now).overdue)
  const active = discharges.filter((d) => !isComplete(d))
  const late = active.filter((d) => isPastTarget(d, now))
  return { patients: w.patients.length, byCondition, open: open.length, overdueTasks: overdueTasks.length, overdueDoses: overdueDoses.length, active, late }
}

/** Patients a manager would want to know about first: Critical, or anything overdue. */
export function needsAttention(w: WardData, now: number) {
  return w.patients
    .map((p) => ({
      p,
      overdue: w.tasks.filter((t) => t.patientId === p.id && isOverdue(t, now)).length + dosesNeedingAttention(w, p, now).overdue.length,
    }))
    .filter((x) => x.p.condition === 'critical' || x.overdue > 0)
    .sort((a, b) => CONDITION_RANK[a.p.condition] - CONDITION_RANK[b.p.condition] || b.overdue - a.overdue)
}

// ── Today so far ─────────────────────────────────────────────────────────

export function todaySoFar(w: WardData, discharges: Discharge[], now: number) {
  const day = startOfDay(now)
  const doneToday = discharges.filter((d) => isComplete(d) && (leftAt(d) ?? 0) >= day)
  const avgTat = avg(doneToday.map((d) => tatMin(d, now)))
  // Slowest step: the longest average among steps finished today.
  const steps = WORK_STEPS.map((id) => {
    const mins = discharges.flatMap((d) => d.steps.filter((s) => s.id === id && s.status === 'done' && (s.completedAt ?? 0) >= day).map((s) => elapsedMin(d, s, now) ?? 0))
    return { id, name: STEP_SHORT[id], avg: avg(mins), count: mins.length }
  }).filter((s) => s.avg != null)
  const slowest = steps.sort((a, b) => b.avg! - a.avg!)[0] ?? null
  const handovers = w.handovers.filter((h) => h.completedAt != null && h.completedAt >= day)
  const late = handovers.filter(isLateHandover).length
  return { completed: doneToday.length, avgTat, slowest, handoversOnTime: handovers.length - late, handoversLate: late }
}

// ── Recent activity, across patients and discharges ──────────────────────

export interface FeedItem { at: number; who: string; text: string; bed: string | null; href: string | null }

export function recentActivity(w: WardData, discharges: Discharge[], limit = 14): FeedItem[] {
  const fromWard: FeedItem[] = w.log.map((e) => {
    const p = e.patientId ? w.patients.find((x) => x.id === e.patientId) : null
    return { at: e.at, who: e.who, text: e.text, bed: p?.bed ?? null, href: p ? `#/patient/${p.id}` : '#/handover' }
  })
  const fromDischarges: FeedItem[] = discharges.flatMap((d) => d.log.map((e) => ({ at: e.at, who: e.who, text: e.text, bed: String(d.bed), href: `#/discharge/${d.id}` })))
  return [...fromWard, ...fromDischarges].sort((a, b) => b.at - a.at).slice(0, limit)
}

// ── Last 30 days ─────────────────────────────────────────────────────────

const pastHandovers = (w: WardData) => w.handovers.filter((h) => h.completedAt != null && h.startedAt != null)

/** Minutes after the shift change that each shift's handover finished, on average. */
export function handoverTimeByShift(w: WardData) {
  return SHIFT_ORDER.map((id: ShiftId) => {
    const hs = pastHandovers(w).filter((h) => h.shift === id)
    return {
      shift: SHIFT_LABEL[id],
      avg: Math.round(avg(hs.map((h) => (h.completedAt! - changeTimeOf(h)) / MIN)) ?? 0),
      late: hs.filter(isLateHandover).length,
      count: hs.length,
    }
  })
}

/** Per day: share of critical items the incoming nurse acknowledged. */
export function criticalAckByDay(w: WardData) {
  const byDay = new Map<string, { crit: number; missed: number; handovers: number; late: number }>()
  for (const h of pastHandovers(w)) {
    const day = h.id.slice(0, 10)
    const x = byDay.get(day) ?? { crit: 0, missed: 0, handovers: 0, late: 0 }
    x.crit += h.criticalItems; x.missed += h.unackedCritical; x.handovers++; x.late += isLateHandover(h) ? 1 : 0
    byDay.set(day, x)
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, x]) => ({
    date,
    label: new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
    pct: x.crit ? Math.round(((x.crit - x.missed) / x.crit) * 1000) / 10 : 100,
    ...x,
  }))
}

/** One row per day, for the CSV download. */
export function overviewCsv(w: WardData, ward: string, target: number): string {
  const tat = new Map(dailyTrend(target).map((d) => [d.date, d]))
  const header = ['date', 'ward', 'handovers', 'late_handovers', 'critical_items', 'critical_not_acknowledged', 'pct_critical_acknowledged', 'discharges', 'avg_discharge_minutes']
  const rows = criticalAckByDay(w).map((d) => [d.date, ward, d.handovers, d.late, d.crit, d.missed, d.pct, tat.get(d.date)?.count ?? '', tat.get(d.date)?.avg ?? ''])
  const note = '# Synthetic data. Counts and clock times only; this prototype makes no predictions.'
  return [note, header.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n')
}
