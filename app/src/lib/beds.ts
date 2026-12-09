// Beds and who is on the ward.
// A patient is on the ward from admission until their discharge's gate pass is done.
// After that their card leaves every list and the bed shows as free for the next admission.
// Nothing is deleted: the card and its history stay in the record.
import { isComplete } from './thresholds'
import type { Discharge, Patient, WardData } from './types'

/** Beds on this ward. A fixed number for the demo; real wards would set it in Settings. */
export const BED_COUNT = 30

export function goneHome(p: Patient, discharges: Discharge[]): boolean {
  if (!p.dischargeId) return false
  const d = discharges.find((x) => x.id === p.dischargeId)
  return !!d && isComplete(d)
}

// Remembers the last answer, so screens get the same object back until the data changes.
let last: { ward: WardData; discharges: Discharge[]; out: WardData } | null = null

/** The ward as staff see it: only patients still here, and only their tasks, doses and handover items. */
export function onWard(ward: WardData, discharges: Discharge[]): WardData {
  if (last && last.ward === ward && last.discharges === discharges) return last.out
  const here = ward.patients.filter((p) => !goneHome(p, discharges))
  let out = ward
  if (here.length !== ward.patients.length) {
    const ids = new Set(here.map((p) => p.id))
    out = {
      ...ward,
      patients: here,
      tasks: ward.tasks.filter((t) => ids.has(t.patientId)),
      medicines: ward.medicines.filter((m) => ids.has(m.patientId)),
      doses: ward.doses.filter((d) => ids.has(d.patientId)),
      watch: ward.watch.filter((x) => ids.has(x.patientId)),
      items: ward.items.filter((i) => ids.has(i.patientId)),
    }
  }
  last = { ward, discharges, out }
  return out
}

/** Beds with nobody in them: no patient on the ward, and no discharge still running there. */
export function freeBeds(ward: WardData, discharges: Discharge[]): number[] {
  const taken = new Set<string>()
  for (const p of onWard(ward, discharges).patients) taken.add(String(p.bed))
  for (const d of discharges) if (!isComplete(d)) taken.add(String(d.bed))
  return Array.from({ length: BED_COUNT }, (_, i) => i + 1).filter((b) => !taken.has(String(b)))
}
