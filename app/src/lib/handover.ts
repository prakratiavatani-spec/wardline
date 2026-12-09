// Rules for shift handover. Facts, clock times and simple counts only: nothing is predicted,
// and the system never sets a patient's condition or suggests treatment.
import { shiftSettings } from './thresholds'
import type { Condition, Dose, Handover, HandoverItem, Patient, ShiftId, Task, WardData, WatchItem } from './types'

const MIN = 60_000
const HOUR = 60 * MIN

export const SHIFT_ORDER: ShiftId[] = ['morning', 'evening', 'night']
export const SHIFT_LABEL: Record<ShiftId, string> = { morning: 'Morning', evening: 'Evening', night: 'Night' }
export const CONDITION_WORD: Record<Condition, string> = { stable: 'Stable', watch: 'Watch', critical: 'Critical' }
export const CONDITION_RANK: Record<Condition, number> = { critical: 0, watch: 1, stable: 2 }

// ── Shifts ───────────────────────────────────────────────────────────────

export interface ShiftWindow {
  id: ShiftId
  label: string
  start: number
  end: number
  nurse: string
  next: ShiftId
  nextNurse: string
  /** "2026-12-07-evening": names the handover at the end of this shift. */
  handoverId: string
}

/** Minutes after midnight for "08:00". */
function clockMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + (m || 0)
}

const dayKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Which shift a moment falls in. Night runs past midnight, so it belongs to the day it started. */
export function shiftAt(t: number): ShiftWindow {
  const s = shiftSettings()
  const midnight = new Date(t).setHours(0, 0, 0, 0)
  // Try today's three shifts and yesterday's night.
  const candidates: { id: ShiftId; start: number }[] = []
  for (const dayStart of [midnight - 24 * HOUR, midnight]) {
    for (const id of SHIFT_ORDER) candidates.push({ id, start: dayStart + clockMin(s[id]) * MIN })
  }
  candidates.sort((a, b) => a.start - b.start)
  let pick = candidates[0]
  for (const c of candidates) if (c.start <= t) pick = c
  const i = candidates.indexOf(pick)
  const end = candidates[i + 1]?.start ?? pick.start + 12 * HOUR
  const next = SHIFT_ORDER[(SHIFT_ORDER.indexOf(pick.id) + 1) % 3]
  return {
    id: pick.id, label: SHIFT_LABEL[pick.id], start: pick.start, end,
    nurse: s.roster[pick.id], next, nextNurse: s.roster[next],
    handoverId: `${dayKey(pick.start)}-${pick.id}`,
  }
}

/** The handover to show: one still open (even if it's running late), otherwise this shift's. */
export function activeHandover(w: WardData, now: number): Handover | null {
  const open = w.handovers.filter((h) => h.completedAt == null).sort((a, b) => b.id.localeCompare(a.id))[0]
  if (open) return open
  return w.handovers.find((h) => h.id === shiftAt(now).handoverId) ?? null
}

/** The last finished handover before this one. Nurses told us gaps get filled by phoning whoever handed over last. */
export function lastHandover(w: WardData, current: Handover | null): Handover | null {
  return w.handovers
    .filter((h) => h.completedAt != null && h.id !== current?.id)
    .sort((a, b) => b.completedAt! - a.completedAt!)[0] ?? null
}

export function itemFor(w: WardData, handoverId: string, patientId: string): HandoverItem | undefined {
  return w.items.find((i) => i.handoverId === handoverId && i.patientId === patientId)
}

// ── Due and overdue ──────────────────────────────────────────────────────

export const openTasks = (w: WardData, p: Patient) => w.tasks.filter((t) => t.patientId === p.id && t.status === 'open')
export const isOverdue = (t: Task, now: number) => t.status === 'open' && t.dueAt != null && t.dueAt < now
export const overdueTasks = (w: WardData, p: Patient, now: number) => openTasks(w, p).filter((t) => isOverdue(t, now))

/** Doses not yet given: overdue (past due) or due within the next 30 minutes. */
export function dosesNeedingAttention(w: WardData, p: Patient, now: number) {
  const pending = w.doses.filter((d) => d.patientId === p.id && d.givenAt == null)
  return {
    overdue: pending.filter((d) => d.dueAt < now),
    dueSoon: pending.filter((d) => d.dueAt >= now && d.dueAt <= now + 30 * MIN),
  }
}

export function dosesBetween(w: WardData, p: Patient, from: number, to: number): Dose[] {
  return w.doses.filter((d) => d.patientId === p.id && d.dueAt >= from && d.dueAt < to).sort((a, b) => a.dueAt - b.dueAt)
}

/** When a repeat watch item is next due (null if it doesn't repeat). */
export function watchDueAt(x: WatchItem): number | null {
  if (!x.everyHours) return null
  return (x.lastDoneAt ?? 0) + x.everyHours * HOUR
}
export const watchOverdue = (w: WardData, p: Patient, now: number) =>
  w.watch.filter((x) => x.patientId === p.id && (watchDueAt(x) ?? Infinity) < now)

/** Baby: paediatrician review not done within the hours set in Settings. */
export function paedReviewOverdue(w: WardData, p: Patient, now: number): boolean {
  if (!p.bornAt) return false
  const review = w.tasks.find((t) => t.patientId === p.id && t.kind === 'baby_check' && /paediatrician/i.test(t.text))
  if (review && review.status === 'done') return false
  return now - p.bornAt > shiftSettings().paedReviewHours * HOUR
}

export const babyOf = (w: WardData, p: Patient) => w.patients.find((b) => b.motherId === p.id) ?? null
export const motherOf = (w: WardData, p: Patient) => (p.motherId ? w.patients.find((m) => m.id === p.motherId) ?? null : null)

// ── Completeness check (gentle, rule-based, never blocking) ───────────────

export function completenessWarnings(w: WardData, p: Patient, now: number): string[] {
  const out: string[] = []
  if (p.condition !== 'stable' && p.ifThen.filter(Boolean).length === 0) {
    out.push(`${CONDITION_WORD[p.condition]}, but there's no if-then plan`)
  }
  const loose = openTasks(w, p).filter((t) => t.dueAt == null || !t.owner)
  if (loose.length) out.push(`${loose.length} open task${loose.length === 1 ? ' has' : 's have'} no due time or owner`)
  const meds = w.medicines.filter((m) => m.patientId === p.id)
  const shift = shiftAt(now)
  const nextShiftEnd = shift.end + (shift.end - shift.start)
  if (meds.length && dosesBetween(w, p, shift.end, nextShiftEnd).length === 0) {
    out.push('No medicines listed for the next shift')
  }
  return out
}

// ── Critical items: each one acknowledged on its own ──────────────────────

export interface CriticalItem { key: string; label: string }

export function criticalItems(w: WardData, p: Patient, now: number): CriticalItem[] {
  const out: CriticalItem[] = []
  if (p.condition === 'critical') out.push({ key: 'condition', label: `Condition is Critical. ${p.concern}`.trim() })
  if (p.flags.includes('allergy')) out.push({ key: 'allergy', label: `Allergy: ${p.allergy || 'see notes'}` })
  p.ifThen.filter(Boolean).forEach((line, i) => out.push({ key: `ifthen:${i}`, label: line }))
  for (const t of overdueTasks(w, p, now)) out.push({ key: `task:${t.id}`, label: `Overdue: ${t.text}` })
  for (const d of dosesNeedingAttention(w, p, now).overdue) {
    const m = w.medicines.find((x) => x.id === d.medicineId)
    out.push({ key: `dose:${d.id}`, label: `Overdue dose: ${m?.name ?? 'medicine'}` })
  }
  return out
}

export function allCriticalAcked(w: WardData, item: HandoverItem | undefined, p: Patient, now: number): boolean {
  return criticalItems(w, p, now).every((c) => item?.criticalAcks[c.key])
}

// ── Ordering and the summary sentence ─────────────────────────────────────

/** Critical → Watch → Stable, then most overdue first. Babies sit right after their mother. */
export function sortForHandover(w: WardData, now: number): Patient[] {
  const score = (p: Patient) => CONDITION_RANK[p.condition] * 1000 - overdueTasks(w, p, now).length - dosesNeedingAttention(w, p, now).overdue.length
  const mothersAndSingles = w.patients.filter((p) => !p.motherId).sort((a, b) => score(a) - score(b) || a.bed.localeCompare(b.bed, undefined, { numeric: true }))
  const out: Patient[] = []
  for (const p of mothersAndSingles) {
    out.push(p)
    const baby = babyOf(w, p)
    if (baby) out.push(baby)
  }
  return out
}

export function handoverSummary(w: WardData, h: Handover, now: number) {
  const total = w.patients.length
  const acked = w.patients.filter((p) => itemFor(w, h.id, p.id)?.ackAt).length
  const ready = w.patients.filter((p) => itemFor(w, h.id, p.id)?.readyAt).length
  const openCritical = w.patients.reduce((n, p) => {
    const item = itemFor(w, h.id, p.id)
    return n + criticalItems(w, p, now).filter((c) => !item?.criticalAcks[c.key]).length
  }, 0)
  return { total, acked, ready, openCritical }
}

export const fmtDuration = (ms: number) => {
  const m = Math.max(0, Math.round(ms / MIN))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ''}`.trim()
}

// ── History ──────────────────────────────────────────────────────────────

export const LATE_AFTER_MIN = 30

/** The shift change a handover belongs to (its shift's end). */
export const changeTimeOf = (h: Handover) => shiftAt(h.startedAt ?? 0).end

/** Finished more than 30 minutes after the shift change. */
export const isLateHandover = (h: Handover) => h.completedAt != null && h.completedAt - changeTimeOf(h) > LATE_AFTER_MIN * MIN

// ── Links to the discharge board ─────────────────────────────────────────

export const patientForDischarge = (w: WardData, dischargeId: string) => w.patients.find((p) => p.dischargeId === dischargeId) ?? null

/** Mother going home with her baby: the baby's checklist items still open (the gate pass waits for these). */
export function babyChecksOpen(w: WardData, dischargeId: string): { baby: Patient; open: Task[] } | null {
  const mother = patientForDischarge(w, dischargeId)
  const baby = mother && babyOf(w, mother)
  if (!baby) return null
  const open = openTasks(w, baby).filter((t) => t.kind === 'baby_check')
  return open.length ? { baby, open } : null
}
