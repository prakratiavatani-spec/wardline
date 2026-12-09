// Every change a nurse can make on the ward, as small functions:
//   (ward, who, now) → the new ward + which rows changed + a line for the activity log.
// The store applies the new ward at once (so taps feel instant); in cloud mode it also
// saves the changed rows to Supabase, where the database writes the log itself.
import { activeHandover, allCriticalAcked, completenessWarnings, criticalItems, itemFor, shiftAt } from './handover'
import { clockTime } from './timers'
import { ESCALATION } from './demoWard'
import type { Condition, Handover, HandoverItem, Patient, Task, WardData } from './types'

export type Table = 'patients' | 'tasks' | 'medicine_doses' | 'watch_items' | 'handovers' | 'handover_items'
export interface Write { table: Table; row: object }
export interface Change { ward: WardData; writes: Write[]; text: string; patientId: string | null }
export interface Ctx { who: string; now: number }

const newId = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(0, 18)

function patchPatient(w: WardData, id: string, patch: Partial<Patient>): { ward: WardData; row: Patient } {
  const row = { ...w.patients.find((p) => p.id === id)!, ...patch }
  return { ward: { ...w, patients: w.patients.map((p) => (p.id === id ? row : p)) }, row }
}

function upsertItem(w: WardData, item: HandoverItem): WardData {
  const exists = w.items.some((i) => i.handoverId === item.handoverId && i.patientId === item.patientId)
  return { ...w, items: exists ? w.items.map((i) => (i.handoverId === item.handoverId && i.patientId === item.patientId ? item : i)) : [...w.items, item] }
}

const blankItem = (h: Handover, patientId: string): HandoverItem =>
  ({ handoverId: h.id, patientId, readyAt: null, readyBy: null, warnings: [], ackAt: null, ackBy: null, criticalAcks: {} })

const bedOf = (w: WardData, id: string) => `bed ${w.patients.find((p) => p.id === id)?.bed}`

// ── The patient card ──────────────────────────────────────────────────────

export function setCondition(w: WardData, pid: string, c: Condition): Change {
  const { ward, row } = patchPatient(w, pid, { condition: c })
  return { ward, writes: [{ table: 'patients', row }], text: `Set ${bedOf(w, pid)} condition to ${c[0].toUpperCase() + c.slice(1)}`, patientId: pid }
}

/** Story, concern, if-then lines, flags, allergy, family note, notes. `what` names the field for the log. */
export function editPatient(w: WardData, pid: string, patch: Partial<Patient>, what: string): Change {
  const { ward, row } = patchPatient(w, pid, patch)
  return { ward, writes: [{ table: 'patients', row }], text: `Updated ${what} for ${bedOf(w, pid)}`, patientId: pid }
}

export function addTask(w: WardData, pid: string, input: Pick<Task, 'text' | 'dueAt' | 'owner'> & { kind?: Task['kind'] }, c: Ctx): Change {
  const t: Task = { id: newId(), patientId: pid, kind: input.kind ?? 'task', text: input.text, dueAt: input.dueAt, owner: input.owner,
    status: 'open', createdBy: c.who, createdAt: c.now, doneAt: null, doneBy: null }
  return { ward: { ...w, tasks: [...w.tasks, t] }, writes: [{ table: 'tasks', row: t }], text: `Added task for ${bedOf(w, pid)}: ${t.text}`, patientId: pid }
}

export function setTaskDone(w: WardData, taskId: string, done: boolean, c: Ctx): Change {
  const t = w.tasks.find((x) => x.id === taskId)!
  const row: Task = { ...t, status: done ? 'done' : 'open', doneAt: done ? c.now : null, doneBy: done ? c.who : null }
  return { ward: { ...w, tasks: w.tasks.map((x) => (x.id === taskId ? row : x)) }, writes: [{ table: 'tasks', row }],
    text: `${done ? 'Done' : 'Reopened'}: ${t.text} (${bedOf(w, t.patientId)})`, patientId: t.patientId }
}

export function giveDose(w: WardData, doseId: string, given: boolean, c: Ctx): Change {
  const d = w.doses.find((x) => x.id === doseId)!
  const m = w.medicines.find((x) => x.id === d.medicineId)
  const row = { ...d, givenAt: given ? c.now : null, givenBy: given ? c.who : null }
  return { ward: { ...w, doses: w.doses.map((x) => (x.id === doseId ? row : x)) }, writes: [{ table: 'medicine_doses', row }],
    text: `${given ? 'Gave' : 'Unticked'} ${m?.name ?? 'dose'} (${bedOf(w, d.patientId)})`, patientId: d.patientId }
}

export function doneWatch(w: WardData, watchId: string, c: Ctx): Change {
  const x = w.watch.find((v) => v.id === watchId)!
  const row = { ...x, lastDoneAt: c.now, lastDoneBy: c.who }
  return { ward: { ...w, watch: w.watch.map((v) => (v.id === watchId ? row : v)) }, writes: [{ table: 'watch_items', row }],
    text: `Done: ${x.label} (${bedOf(w, x.patientId)})`, patientId: x.patientId }
}

// ── Handover ──────────────────────────────────────────────────────────────

/** First handover of the shift: open the record so cards can be marked ready. */
export function startHandover(w: WardData, outgoing: string, incoming: string, c: Ctx): Change {
  const s = shiftAt(c.now)
  const h: Handover = { id: s.handoverId, shift: s.id, outgoing, incoming, startedAt: c.now, completedAt: null, warnings: 0, criticalItems: 0, unackedCritical: 0 }
  return { ward: { ...w, handovers: [h, ...w.handovers] }, writes: [{ table: 'handovers', row: h }],
    text: `Started ${s.label.toLowerCase()} handover (${outgoing} → ${incoming})`, patientId: null }
}

/** Outgoing nurse: this card is ready. Any completeness warnings are recorded, never blocking. */
export function markReady(w: WardData, pid: string, ready: boolean, c: Ctx): Change {
  const h = activeHandover(w, c.now)!
  const p = w.patients.find((x) => x.id === pid)!
  const warnings = ready ? completenessWarnings(w, p, c.now) : []
  const before = itemFor(w, h.id, pid) ?? blankItem(h, pid)
  const item: HandoverItem = { ...before, readyAt: ready ? c.now : null, readyBy: ready ? c.who : null, warnings }
  const hRow: Handover = { ...h, warnings: h.warnings - before.warnings.length + warnings.length }
  let ward = upsertItem(w, item)
  ward = { ...ward, handovers: ward.handovers.map((x) => (x.id === h.id ? hRow : x)) }
  const note = warnings.length ? ` with ${warnings.length} warning${warnings.length === 1 ? '' : 's'}: ${warnings.join('; ')}` : ''
  return { ward, writes: [{ table: 'handover_items', row: item }, { table: 'handovers', row: hRow }],
    text: ready ? `Marked ${bedOf(w, pid)} ready to hand over${note}` : `Took ${bedOf(w, pid)} back from ready`, patientId: pid }
}

export function markAllReady(w: WardData, c: Ctx): Change {
  const h = activeHandover(w, c.now)!
  let ward = w
  const writes: Write[] = []
  let n = 0
  for (const p of w.patients) {
    if (itemFor(ward, h.id, p.id)?.readyAt) continue
    const ch = markReady(ward, p.id, true, c)
    ward = ch.ward
    writes.push(ch.writes[0])
    n++
  }
  writes.push({ table: 'handovers', row: ward.handovers.find((x) => x.id === h.id)! })
  return { ward, writes, text: `Marked ${n} remaining card${n === 1 ? '' : 's'} ready to hand over`, patientId: null }
}

/** Incoming nurse ticks one critical item (an if-then plan, an allergy, an overdue task…). */
export function ackCritical(w: WardData, pid: string, key: string, on: boolean, c: Ctx): Change {
  const h = activeHandover(w, c.now)!
  const before = itemFor(w, h.id, pid) ?? blankItem(h, pid)
  const acks = { ...before.criticalAcks }
  if (on) acks[key] = { at: c.now, by: c.who }
  else delete acks[key]
  const item = { ...before, criticalAcks: acks }
  const label = criticalItems(w, w.patients.find((p) => p.id === pid)!, c.now).find((x) => x.key === key)?.label ?? key
  return { ward: upsertItem(w, item), writes: [{ table: 'handover_items', row: item }],
    text: `${on ? 'Acknowledged' : 'Unticked'} for ${bedOf(w, pid)}: ${label}`, patientId: pid }
}

/** Incoming nurse: I've taken this patient over. When every patient is acknowledged, the handover is complete. */
export function acknowledge(w: WardData, pid: string, c: Ctx): Change {
  const h = activeHandover(w, c.now)!
  const p = w.patients.find((x) => x.id === pid)!
  const before = itemFor(w, h.id, pid) ?? blankItem(h, pid)
  if (!allCriticalAcked(w, before, p, c.now)) throw new Error('Acknowledge each critical item first')
  const item = { ...before, ackAt: c.now, ackBy: c.who }
  let ward = upsertItem(w, item)
  const writes: Write[] = [{ table: 'handover_items', row: item }]
  let text = `Acknowledged handover for ${bedOf(w, pid)}`

  const everyone = ward.patients.every((x) => itemFor(ward, h.id, x.id)?.ackAt)
  if (everyone) {
    const crit = ward.patients.reduce((n, x) => n + criticalItems(ward, x, c.now).length, 0)
    const hRow: Handover = { ...h, completedAt: c.now, criticalItems: crit, unackedCritical: 0 }
    ward = { ...ward, handovers: ward.handovers.map((x) => (x.id === h.id ? hRow : x)) }
    writes.push({ table: 'handovers', row: hRow })
    text += `. Handover complete (${h.outgoing} → ${h.incoming})`
  }
  return { ward, writes, text, patientId: pid }
}

// ── Voice notes ───────────────────────────────────────────────────────────

export interface ConfirmedNote {
  concern: string | null            // replaces the key concern when given
  actions: string[]
  tasks: { text: string; dueAt: number | null }[]
  condition: Condition | null
  family: string | null             // added to the family note
  viaVoice: boolean
}

/** The nurse confirmed a voice (or typed) note: one change to the card, plus any new tasks. */
export function saveNote(w: WardData, pid: string, note: ConfirmedNote, c: Ctx): Change {
  const p = w.patients.find((x) => x.id === pid)!
  const stamp = `[${clockTime(c.now)} · ${note.viaVoice ? 'via voice · ' : ''}confirmed by ${c.who}]`
  const body = [
    note.concern ? `Concern: ${note.concern}.` : '',
    note.actions.length ? `Done: ${note.actions.join('; ')}.` : '',
    note.tasks.length ? `New tasks: ${note.tasks.map((t) => t.text + (t.dueAt ? ` (${clockTime(t.dueAt)})` : '')).join('; ')}.` : '',
    note.condition && note.condition !== p.condition ? `Condition set to ${note.condition[0].toUpperCase() + note.condition.slice(1)}.` : '',
  ].filter(Boolean).join(' ')
  const patch: Partial<Patient> = { notes: [`${stamp} ${body}`.trim(), p.notes].filter(Boolean).join('\n') }
  if (note.concern) patch.concern = note.concern
  if (note.condition) patch.condition = note.condition
  if (note.family) patch.family = [p.family, note.family].filter(Boolean).join(' · ')
  let { ward, row } = patchPatient(w, pid, patch)
  const writes: Write[] = [{ table: 'patients', row }]
  for (const t of note.tasks) {
    const ch = addTask(ward, pid, { text: t.text, dueAt: t.dueAt, owner: c.who, kind: /^doctor review/i.test(t.text) ? 'doctor_review' : 'task' }, c)
    ward = ch.ward
    writes.push(ch.writes[0])
  }
  const what = [note.concern && 'concern', note.actions.length && `${note.actions.length} done`, note.tasks.length && `${note.tasks.length} task${note.tasks.length === 1 ? '' : 's'}`,
    note.condition && note.condition !== p.condition && 'condition'].filter(Boolean).join(', ')
  return { ward, writes, text: `${note.viaVoice ? 'Voice note' : 'Note'} for ${bedOf(w, pid)} confirmed by ${c.who}${what ? `: ${what}` : ''}`, patientId: pid }
}

/** A nurse takes an unowned task (or hands one back). */
export function setTaskOwner(w: WardData, taskId: string, owner: string | null): Change {
  const t = w.tasks.find((x) => x.id === taskId)!
  const row: Task = { ...t, owner }
  return { ward: { ...w, tasks: w.tasks.map((x) => (x.id === taskId ? row : x)) }, writes: [{ table: 'tasks', row }],
    text: owner ? `${owner} took: ${t.text} (${bedOf(w, t.patientId)})` : `Unassigned: ${t.text} (${bedOf(w, t.patientId)})`, patientId: t.patientId }
}

// ── Admission and discharge ───────────────────────────────────────────────

export interface Admission {
  bed: number
  ageSex: string        // "52M"
  diagnosis: string     // short: "Kidney stone, removed"
  doctor: string
  condition: Patient['condition']
  allergy: string       // empty if none known
  family: string
  id?: string           // chosen by the caller, so the screen can open the new card straight away
}

/** A new patient arrives in a free bed. The nurse fills in the rest of the card as the shift goes on. */
export function admitPatient(w: WardData, a: Admission, c: Ctx): Change {
  const p: Patient = {
    id: a.id ?? `PT-${newId()}`, bed: String(a.bed), patientId: `P-${Math.floor(100000 + Math.random() * 900000)}`,
    ageSex: a.ageSex, story: `${a.ageSex} · ${a.diagnosis} · admitted ${clockTime(c.now)}`, diagnosis: a.diagnosis,
    condition: a.condition, concern: '', ifThen: [], flags: a.allergy ? ['allergy'] : [], allergy: a.allergy,
    doctor: a.doctor, paediatrician: '', escalation: ESCALATION[a.doctor] ?? [], family: a.family, notes: '',
    dischargeId: null, motherId: null, bornAt: null,
  }
  return { ward: { ...w, patients: [...w.patients, p] }, writes: [{ table: 'patients', row: p }], text: `Admitted to bed ${a.bed}: ${a.ageSex}, ${a.diagnosis}`, patientId: p.id }
}

/** Ties a patient's card to the discharge just started for them, so the bed frees once the gate pass is done. */
export function linkDischarge(w: WardData, pid: string, dischargeId: string): Change {
  const { ward, row } = patchPatient(w, pid, { dischargeId })
  return { ward, writes: [{ table: 'patients', row }], text: `Discharge started for ${bedOf(w, pid)}`, patientId: pid }
}
