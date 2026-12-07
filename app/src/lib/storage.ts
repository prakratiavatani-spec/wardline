// Saving and loading the demo state in the browser (localStorage).
// Every read and write is wrapped in try/catch: private windows or blocked storage
// must never break the app, they just mean changes aren't remembered.
import todayData from '../data/today.json'
import type { Settings } from './thresholds'
import type { Discharge, LogEntry, Step, WardData } from './types'

const KEY = 'dischargeflow:v1'
const MIN = 60_000

export interface SavedState {
  discharges: Discharge[]
  role: string
  settings?: Settings
  ward?: WardData
}

/**
 * today.json stores times as "minutes before now" (e.g. advised -190).
 * Here we pin those to the real clock, so whenever the demo opens it looks like
 * a live ward with timers already running.
 */
export function freshDemo(now = Date.now()): Discharge[] {
  const at = (m: number | null) => (m == null ? null : Math.round(now + m * MIN))
  return todayData.discharges.map((d) => {
    const steps = d.steps.map((s) => ({
      id: s.id, name: s.name, ownerRole: s.ownerRole, owner: s.owner, status: s.status,
      startedAt: at(s.startedMin), completedAt: at(s.completedMin), note: s.note,
    })) as Step[]

    // Rebuild a believable activity log from the step times.
    const log: LogEntry[] = [{ at: at(d.advisedMin)!, who: steps[0].owner ?? 'Doctor', text: 'Advised discharge' }]
    for (const s of steps.slice(1)) {
      if (s.startedAt && s.owner) log.push({ at: s.startedAt, who: s.owner, text: `Started “${s.name}”` })
      if (s.status === 'waiting' && s.startedAt) log.push({ at: s.startedAt + 5 * MIN, who: s.owner ?? s.ownerRole, text: `Marked “${s.name}” as waiting` })
      if (s.completedAt) log.push({ at: s.completedAt, who: s.owner ?? s.ownerRole, text: `Completed “${s.name}”` })
    }
    log.sort((a, b) => b.at - a.at)

    return {
      id: d.id, bed: d.bed, patientId: d.patientId, age: d.age,
      payerType: d.payerType, insurer: d.insurer, numMedicines: d.numMedicines, hasReturns: d.hasReturns,
      advisedAt: at(d.advisedMin)!, steps, log,
    } as Discharge
  })
}

const STEP_ORDER = ['advised', 'orders', 'summary', 'bill', 'tpa', 'pharmacy', 'settle', 'gatepass']
const STATUSES = ['not_started', 'in_progress', 'waiting', 'done', 'not_needed']
const isTime = (v: unknown) => v === null || typeof v === 'number'

/** Does a saved discharge have every field the screens rely on? Anything odd means "don't trust it". */
function looksRight(d: Discharge): boolean {
  return !!d && typeof d.id === 'string' && typeof d.bed === 'number' && typeof d.advisedAt === 'number'
    && typeof d.insurer === 'string' && typeof d.payerType === 'string' && Array.isArray(d.log)
    && Array.isArray(d.steps) && d.steps.length === STEP_ORDER.length
    && d.steps.every((s, i) => s && s.id === STEP_ORDER[i] && STATUSES.includes(s.status) && isTime(s.startedAt) && isTime(s.completedAt))
}

/**
 * Reads the saved demo. If it's damaged (an old version, a half-written save, someone editing it by hand),
 * the discharges are dropped so the app starts a fresh demo instead of crashing. Settings are kept if they look fine.
 */
export function load(): SavedState | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as SavedState
    const settings = saved?.settings && typeof saved.settings === 'object' && typeof saved.settings.wardName === 'string' && typeof saved.settings.thresholds === 'object'
      ? saved.settings : undefined
    const role = typeof saved?.role === 'string' ? (saved.role === 'quality' ? 'manager' : saved.role) : 'charge'
    const discharges = Array.isArray(saved?.discharges) && saved.discharges.every(looksRight) ? saved.discharges : []
    // The handover ward: if any part looks wrong, drop it and a fresh demo ward is made.
    const w = saved?.ward
    const ward = w && ['patients', 'tasks', 'medicines', 'doses', 'watch', 'handovers', 'items', 'log'].every((k) => Array.isArray((w as unknown as Record<string, unknown>)[k])) ? w : undefined
    return { discharges, role, settings, ward }
  } catch {
    return null
  }
}

export function save(state: SavedState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* storage unavailable: keep working in memory */
  }
}

export function clear(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
