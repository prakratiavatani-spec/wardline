// Builds one team's queue: every step owned by their desk, across all discharges.
import { elapsedMin, isActive, isComplete } from './thresholds'
import type { Discharge, Step, WardData } from './types'

export interface QueueItem {
  d: Discharge
  step: Step
  mins: number // how long it has been open (0 if it can't start yet)
}

export function queueFor(discharges: Discharge[], desk: string, now: number) {
  const open: QueueItem[] = []
  const upcoming: QueueItem[] = []
  for (const d of discharges) {
    if (isComplete(d)) continue
    for (const step of d.steps) {
      if (step.ownerRole !== desk) continue
      if (step.status === 'done' || step.status === 'not_needed') continue
      if (isActive(d, step)) open.push({ d, step, mins: elapsedMin(d, step, now) ?? 0 })
      else upcoming.push({ d, step, mins: 0 })
    }
  }
  // FR3.1: oldest first, meaning whatever has been waiting longest is at the top.
  open.sort((a, b) => b.mins - a.mins)
  upcoming.sort((a, b) => a.d.advisedAt - b.d.advisedAt)
  return { open, upcoming }
}

// ── A nurse's own tasks (M11) ────────────────────────────────────────────

/** "Sr. Kavya (Staff nurse)" → "kavya". Task owners are written as "Nurse Kavya" or "Sr. Kavya (Staff nurse)". */
const firstName = (name: string) => name.replace(/\(.*\)/, '').replace(/\b(sr|sister|nurse|dr|mr|mrs|ms)\.?\s+/gi, '').trim().split(/\s+/)[0]?.toLowerCase() ?? ''

export function isMine(owner: string | null, me: string): boolean {
  if (!owner) return false
  return owner === me || firstName(owner) === firstName(me)
}

export function myTasks(w: WardData, me: string) {
  return w.tasks.filter((t) => t.status === 'open' && isMine(t.owner, me))
    .sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))
}

export const unownedTasks = (w: WardData) =>
  w.tasks.filter((t) => t.status === 'open' && !t.owner).sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))
