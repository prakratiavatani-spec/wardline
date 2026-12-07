// Rules for "is this step on time?" and "what is holding this discharge up?"
import type { Discharge, Step, StepId } from './types'

// Normal time per step, in minutes (PRD §7). Amber past this, red past double.
// orders and settle are not in the PRD: 30 min is a placeholder until nurse interviews.
export const DEFAULT_THRESHOLDS: Record<StepId, number> = {
  advised: 0,
  orders: 30,
  summary: 60,
  bill: 45,
  tpa: 120,
  pharmacy: 30,
  settle: 30,
  gatepass: 15,
}

export const DEFAULT_TARGET_MIN = 180 // overall target: 3 hours

/** Shift start times ("08:00") and the nurse in charge of each (fictional). */
export interface ShiftSettings {
  morning: string
  evening: string
  night: string
  roster: { morning: string; evening: string; night: string }
  /** Flag a baby whose paediatrician review hasn't happened this many hours after birth. */
  paedReviewHours: number
}

/** What the Settings panel can change. */
export interface Settings {
  wardName: string
  targetMin: number
  thresholds: Record<StepId, number>
  shifts: ShiftSettings
}

export const DEFAULT_SHIFTS: ShiftSettings = {
  morning: '08:00',
  evening: '14:00',
  night: '20:00',
  roster: { morning: 'Sr. Anjali', evening: 'Sr. Kavya', night: 'Sr. Meena' },
  paedReviewHours: 12, // placeholder until nurse research
}

export const DEFAULT_SETTINGS: Settings = {
  wardName: 'Ward 4B',
  targetMin: DEFAULT_TARGET_MIN,
  thresholds: DEFAULT_THRESHOLDS,
  shifts: DEFAULT_SHIFTS,
}

// The settings in use right now. The store calls applySettings() whenever they change,
// and every rule below reads from here, so one save updates every screen.
let current: Settings = DEFAULT_SETTINGS

export function applySettings(s: Settings): void {
  current = s
}

/** Normal time for a step, in minutes (amber past this, red past double). */
export function limitFor(id: StepId): number {
  return current.thresholds[id]
}

/** The overall turnaround target, in minutes. */
export function shiftSettings(): ShiftSettings {
  return current.shifts ?? DEFAULT_SHIFTS
}

export function targetMin(): number {
  return current.targetMin
}

// Which steps must be done before each step can begin (PRD §6).
export const DEPENDS_ON: Record<StepId, StepId[]> = {
  advised: [],
  orders: ['advised'],
  summary: ['advised'],
  bill: ['orders'],
  tpa: ['bill', 'summary'],
  pharmacy: ['orders'],
  settle: ['bill', 'summary', 'tpa'],
  gatepass: ['pharmacy', 'settle'],
}

const MIN = 60_000

export function getStep(d: Discharge, id: StepId): Step {
  return d.steps.find((s) => s.id === id)!
}

/** When could this step first begin? null if something before it is still open. */
export function readySince(d: Discharge, step: Step): number | null {
  if (step.id === 'advised') return d.advisedAt
  let latest = d.advisedAt
  for (const depId of DEPENDS_ON[step.id]) {
    const dep = getStep(d, depId)
    if (dep.status === 'not_needed') continue
    if (dep.status !== 'done' || dep.completedAt == null) return null
    latest = Math.max(latest, dep.completedAt)
  }
  return latest
}

/**
 * The step's clock starts when it became possible (or when someone started it early).
 * This means "nobody picked it up" counts as waiting, which is where delays hide.
 */
export function clockStart(d: Discharge, step: Step): number | null {
  const ready = readySince(d, step)
  const candidates = [ready, step.startedAt].filter((x): x is number => x != null)
  return candidates.length ? Math.min(...candidates) : null
}

/** Minutes the step has taken (done) or has been open so far (active). */
export function elapsedMin(d: Discharge, step: Step, now: number): number | null {
  const start = clockStart(d, step)
  if (start == null) return null
  const end = step.status === 'done' && step.completedAt != null ? step.completedAt : now
  return Math.max(0, (end - start) / MIN)
}

/** A step is "active" if it is being worked on, waiting, or ready but not picked up. */
export function isActive(d: Discharge, step: Step): boolean {
  if (step.status === 'in_progress' || step.status === 'waiting') return true
  return step.status === 'not_started' && readySince(d, step) != null
}

export type Tone = 'grey' | 'blue' | 'amber' | 'red' | 'green'

/** The colour a step should show, with the meaning fixed by PRD §9. */
export function stepTone(d: Discharge, step: Step, now: number, thresholds = current.thresholds): Tone {
  if (step.status === 'done') return 'green'
  if (step.status === 'not_needed') return 'grey'
  if (!isActive(d, step)) return 'grey'
  const mins = elapsedMin(d, step, now) ?? 0
  const limit = thresholds[step.id]
  if (limit && mins > limit * 2) return 'red'
  if (limit && mins > limit) return 'amber'
  if (step.status === 'waiting') return 'amber'
  if (step.status === 'not_started') return 'grey'
  return 'blue'
}

export function isComplete(d: Discharge): boolean {
  return getStep(d, 'gatepass').status === 'done'
}

export function leftAt(d: Discharge): number | null {
  return isComplete(d) ? getStep(d, 'gatepass').completedAt : null
}

/** Total minutes from advice to leaving (or to now, if still in progress). */
export function tatMin(d: Discharge, now: number): number {
  return ((leftAt(d) ?? now) - d.advisedAt) / MIN
}

/** The bottleneck: the active step that has waited longest relative to its normal time. */
export function bottleneck(d: Discharge, now: number, thresholds = current.thresholds) {
  let best: { step: Step; mins: number; ratio: number } | null = null
  for (const step of d.steps) {
    if (step.id === 'advised' || !isActive(d, step)) continue
    const mins = elapsedMin(d, step, now) ?? 0
    const ratio = mins / (thresholds[step.id] || 30)
    if (!best || ratio > best.ratio) best = { step, mins, ratio }
  }
  return best
}

/**
 * How delayed is this discharge, as one number for sorting? The worse of:
 * the bottleneck step's time vs its normal time, and total time vs the 3h target.
 * 1.0 = exactly at the limit; above 1 = late.
 */
export function delayScore(d: Discharge, now: number, thresholds = current.thresholds): number {
  const stepRatio = bottleneck(d, now, thresholds)?.ratio ?? 0
  return Math.max(stepRatio, tatMin(d, now) / targetMin())
}

// ── Rule-based signals (PRD add-on M8). Facts and simple sums only, no predictions. ──

/** "Running late": still open and past the total-time target set in Settings. */
export function isPastTarget(d: Discharge, now: number): boolean {
  return !isComplete(d) && tatMin(d, now) > targetMin()
}

/** "Unassigned": steps that are active right now but nobody owns. */
export function unassignedSteps(d: Discharge): Step[] {
  return isComplete(d) ? [] : d.steps.filter((s) => isActive(d, s) && !s.owner)
}

/** Active steps that have passed their normal time (shown amber or red). */
export function overSteps(d: Discharge, now: number): Step[] {
  if (isComplete(d)) return []
  return d.steps.filter((s) => isActive(d, s) && (elapsedMin(d, s, now) ?? 0) > limitFor(s.id))
}
