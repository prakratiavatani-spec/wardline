// The shapes of the data the app works with.

export type StepId = 'advised' | 'orders' | 'summary' | 'bill' | 'tpa' | 'pharmacy' | 'settle' | 'gatepass'

export type Status = 'not_started' | 'in_progress' | 'waiting' | 'done' | 'not_needed'

export type PayerType = 'Cash' | 'TPA' | 'Corporate' | 'Govt scheme'

export interface Step {
  id: StepId
  name: string
  ownerRole: string
  owner: string | null
  status: Status
  startedAt: number | null    // when someone pressed Start (ms since 1970)
  completedAt: number | null  // when someone pressed Done
  note: string
}

export interface LogEntry {
  at: number
  who: string
  text: string
}

export interface Discharge {
  id: string
  bed: number
  patientId: string
  age: number
  payerType: PayerType
  insurer: string
  numMedicines: number
  hasReturns: boolean
  advisedAt: number
  steps: Step[]
  log: LogEntry[]
}


// ── Shift handover (M9). Everything here is entered by staff; nothing is predicted. ──

export type Condition = 'stable' | 'watch' | 'critical'
export type Flag = 'allergy' | 'isolation' | 'fall_risk' | 'npo' | 'family_concern'
export type ShiftId = 'morning' | 'evening' | 'night'

export interface Patient {
  id: string
  bed: string                 // "7", or "7B" for a baby
  patientId: string           // "P-702345", no names on lists
  ageSex: string              // "28F"
  story: string               // one line by the nurse: "28F · C-section day 1 · BP watch"
  diagnosis: string           // short, synthetic
  condition: Condition        // set by the nurse, never calculated
  concern: string             // "what worries me about this patient"
  ifThen: string[]            // "If BP drops below 90, call Dr. Mehta"
  flags: Flag[]
  allergy: string             // what they're allergic to, if the allergy flag is set
  doctor: string
  paediatrician: string
  escalation: string[]        // who to call, in order
  family: string              // who is staying, language, any concern
  notes: string
  dischargeId: string | null  // linked discharge, if one is in progress
  motherId: string | null     // set on a baby's card
  bornAt: number | null       // babies only
}

export interface Task {
  id: string
  patientId: string
  text: string
  kind: 'task' | 'doctor_review' | 'baby_check'
  dueAt: number | null
  owner: string | null
  status: 'open' | 'done'
  createdBy: string
  createdAt: number
  doneAt: number | null
  doneBy: string | null
}

export interface Medicine {
  id: string
  patientId: string
  name: string                // as ordered by the doctor, e.g. "Inj. Ceftriaxone 1 g"
  route: string               // free text: IV, oral…
  times: string[]             // "08:00", "20:00"
}

/** One scheduled dose. Ticking "Given" records who and when. A reminder list, not a medication record. */
export interface Dose {
  id: string
  medicineId: string
  patientId: string
  dueAt: number
  givenAt: number | null
  givenBy: string | null
}

/** "BP every 4 hrs", "Fall risk". A repeat timer makes it come due again. */
export interface WatchItem {
  id: string
  patientId: string
  label: string
  everyHours: number | null
  lastDoneAt: number | null
  lastDoneBy: string | null
}

export interface Handover {
  id: string                  // "2026-12-07-evening": the shift that hands over
  shift: ShiftId
  outgoing: string
  incoming: string
  startedAt: number | null
  completedAt: number | null
  warnings: number
  criticalItems: number
  unackedCritical: number
}

export interface HandoverItem {
  handoverId: string
  patientId: string
  readyAt: number | null
  readyBy: string | null
  warnings: string[]          // completeness warnings the nurse saw and handed over anyway
  ackAt: number | null
  ackBy: string | null
  criticalAcks: Record<string, { at: number; by: string }>
}

export interface WardLog {
  at: number
  who: string
  text: string
  patientId: string | null
}

export interface WardData {
  patients: Patient[]
  tasks: Task[]
  medicines: Medicine[]
  doses: Dose[]
  watch: WatchItem[]
  handovers: Handover[]
  items: HandoverItem[]
  log: WardLog[]
}
