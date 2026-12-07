// Translating between the app's shapes (camelCase, times as numbers) and database rows
// (snake_case, times as text). One rule for every table: names change case, and any field
// ending in "At" is a time.
import type { Discharge, WardData } from './types'

const toSnake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
const toCamel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())

export function toRow(obj: object, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    out[toSnake(k)] = k.endsWith('At') && typeof v === 'number' ? new Date(v).toISOString() : v
  }
  return { ...out, ...extra }
}

export function fromRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) {
    if (k === 'ward_id' || k === 'change_note') continue
    const key = toCamel(k)
    out[key] = k.endsWith('_at') && typeof v === 'string' ? Date.parse(v) : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v) && k === 'every_hours' ? Number(v) : v
  }
  return out as T
}

/** Everything "Reset demo data" sends to the database, in row form. */
export function resetPayload(wardId: string, discharges: Discharge[], ward: WardData) {
  const iso = (t: number | null) => (t == null ? null : new Date(t).toISOString())
  return {
    ward_id: wardId,
    discharges: discharges.map((d) => ({
      id: d.id, bed: d.bed, patient_id: d.patientId, age: d.age, payer_type: d.payerType, insurer: d.insurer,
      num_medicines: d.numMedicines, has_returns: d.hasReturns, advised_at: iso(d.advisedAt),
    })),
    discharge_steps: discharges.flatMap((d) => d.steps.map((s, i) => ({
      discharge_id: d.id, step_id: s.id, position: i, name: s.name, owner_role: s.ownerRole, owner: s.owner,
      status: s.status, started_at: iso(s.startedAt), completed_at: iso(s.completedAt), note: s.note,
    }))),
    patients: ward.patients.map((x) => toRow(x)),
    medicines: ward.medicines.map((x) => toRow(x)),
    medicine_doses: ward.doses.map((x) => toRow(x)),
    tasks: ward.tasks.map((x) => toRow(x)),
    watch_items: ward.watch.map((x) => toRow(x)),
    handovers: ward.handovers.map((x) => toRow(x)),
    handover_items: ward.items.map((x) => toRow(x)),
    activity_log: [
      ...discharges.flatMap((d) => d.log.map((e) => ({ discharge_id: d.id, at: iso(e.at), who: e.who, what: e.text, table_name: 'discharges' }))),
      ...ward.log.map((e) => ({ patient_id: e.patientId, at: iso(e.at), who: e.who, what: e.text, table_name: 'patients' })),
    ],
  }
}

export const EMPTY_WARD: WardData = { patients: [], tasks: [], medicines: [], doses: [], watch: [], handovers: [], items: [], log: [] }
