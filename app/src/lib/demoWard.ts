// The demo ward for handover (M9): 22 adults and 5 mother–baby pairs on Ward 4B.
// Synthetic and fictional. Times are pinned to "now" and to the current shift, so the
// demo always opens mid-shift with a handover being prepared.
//
// Some messiness on purpose (PRD add-on §6): a few overdue tasks and doses, Watch/Critical
// patients with no if-then plan, tasks with no owner, late handovers in the history.
import { freshDemo } from './storage'
import { shiftAt } from './handover'
import { shiftSettings } from './thresholds'
import type { Condition, Discharge, Dose, Flag, Handover, HandoverItem, Medicine, Patient, Step, Task, WardData, WardLog, WatchItem } from './types'

const MIN = 60_000
const HOUR = 60 * MIN

/** A repeatable random sequence, so every reset gives the same ward. */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Seed = {
  bed: string; ageSex: string; dx: string; story: string; condition: Condition; concern: string
  ifThen?: string[]; flags?: Flag[]; allergy?: string; doctor: string; family?: string
  meds?: [string, string, string[]][]; watch?: [string, number | null, number | null][] // label, every h, minutes since last done
  tasks?: [string, number | null, string | null, Task['kind']?][] // text, due in minutes (null = no time), owner
  baby?: { story: string; dx: string; bornHoursAgo: number; paedDone: boolean; feedDone: boolean; condition: Condition; concern: string }
}

// Owners are fictional names already used across the demo.
const PATIENTS: Seed[] = [
  { bed: '1', ageSex: '67M', dx: 'COPD exacerbation', story: 'COPD flare · on nebs · O2 2 L', condition: 'watch', concern: 'Breathless on walking to the bathroom',
    ifThen: ['If SpO2 below 88% on 2 L, call Dr. Pillai'], doctor: 'Dr. Arjun Pillai',
    meds: [['Neb. Salbutamol', 'inhaled', ['06:00', '12:00', '18:00', '00:00']], ['Tab. Prednisolone 40 mg', 'oral', ['08:00']]],
    watch: [['SpO2 every 2 hrs', 2, 150]], tasks: [['Repeat ABG', 40, 'Nurse Ritu']] },
  { bed: '2', ageSex: '28F', dx: 'Post-op, LSCS day 1', story: '28F · C-section day 1 · BP watch · baby with paediatrician', condition: 'watch', concern: 'BP creeping up since afternoon',
    ifThen: ['If BP above 150/100, call Dr. Iyer'], doctor: 'Dr. Kavita Iyer', family: 'Husband staying. Speaks Hindi and Marathi.',
    meds: [['Inj. Ceftriaxone 1 g', 'IV', ['08:00', '20:00']], ['Tab. Paracetamol 650 mg', 'oral', ['08:00', '14:00', '20:00', '02:00']]],
    watch: [['BP every 4 hrs', 4, 200], ['Urine output hourly', 1, 50]],
    tasks: [['Remove urinary catheter', 90, 'Nurse Kavya'], ['Breastfeeding support visit', null, null]],
    baby: { story: 'Baby of bed 2 · LSCS · 3.1 kg · feeding well', dx: 'Newborn, LSCS', bornHoursAgo: 26, paedDone: true, feedDone: true, condition: 'stable', concern: 'Mild jaundice, watch colour' } },
  { bed: '4', ageSex: '31F', dx: 'Normal delivery day 1', story: '31F · normal delivery · stable · going home tomorrow', condition: 'stable', concern: 'Anxious about feeding',
    doctor: 'Dr. Kavita Iyer', family: 'Mother-in-law staying. Speaks Tamil only.',
    meds: [['Tab. Iron + folic acid', 'oral', ['14:00']]],
    tasks: [['Teach cord care before discharge', 120, 'Nurse Kavya']],
    baby: { story: 'Baby of bed 4 · born 2.8 kg', dx: 'Newborn, normal delivery', bornHoursAgo: 15, paedDone: false, feedDone: true, condition: 'watch', concern: 'Paediatrician review still pending' } },
  { bed: '5', ageSex: '63M', dx: 'Cellulitis left leg', story: '63M · cellulitis · going home today · bill pending', condition: 'stable', concern: 'Wants to leave before dark',
    doctor: 'Dr. Meera Rao', flags: ['allergy'], allergy: 'Penicillin',
    meds: [['Tab. Linezolid 600 mg', 'oral', ['08:00', '20:00']]], tasks: [['Hand over discharge medicines', 30, 'Nurse Joseph']] },
  { bed: '6', ageSex: '72F', dx: 'UTI, confused at night', story: '72F · UTI · confused at night · fall risk', condition: 'watch', concern: 'Tried to climb out of bed last night',
    flags: ['fall_risk', 'family_concern'], doctor: 'Dr. Sana Qureshi', family: 'Son visits evenings, worried about the falls.',
    meds: [['Inj. Ceftriaxone 1 g', 'IV', ['10:00', '22:00']]], watch: [['Fall risk: bed low, rails up', null, null], ['Check every hour at night', 1, 30]],
    tasks: [['Urine culture report: chase lab', -45, null]] },
  { bed: '7', ageSex: '59M', dx: 'Type 2 diabetes, foot ulcer', story: '59M · diabetic foot · TPA approval awaited', condition: 'stable', concern: 'Sugars high in the evenings',
    ifThen: ['If sugar above 300, give sliding scale and inform Dr. Rao'], doctor: 'Dr. Meera Rao',
    meds: [['Inj. Insulin, sliding scale', 'subcut', ['07:30', '12:30', '19:30']], ['Tab. Metformin 500 mg', 'oral', ['08:00', '20:00']]],
    watch: [['Sugar before meals', 6, 280]], tasks: [['Dressing change', -20, 'Nurse Ritu']] },
  { bed: '8', ageSex: '45M', dx: 'Dengue, platelets low', story: '45M · dengue day 5 · platelets 38k', condition: 'critical', concern: 'Platelets dropping, gum bleed this morning',
    ifThen: ['If any fresh bleeding, call Dr. Pillai at once', 'If BP below 90 systolic, start fluids as charted and call duty registrar'],
    flags: ['isolation'], doctor: 'Dr. Arjun Pillai',
    meds: [['IV fluids as charted', 'IV', ['06:00', '14:00', '22:00']], ['Tab. Paracetamol 650 mg', 'oral', ['08:00', '14:00', '20:00', '02:00']]],
    watch: [['Vitals every 2 hrs', 2, 140], ['Platelet count 6-hourly', 6, 300]], tasks: [['Send platelet count', -35, 'Nurse Joseph'], ['Doctor review: bleeding', 15, 'Dr. Arjun Pillai', 'doctor_review']] },
  { bed: '10', ageSex: '38F', dx: 'Post-op lap chole day 2', story: '38F · gallbladder removed · walking well', condition: 'stable', concern: 'Shoulder tip pain', doctor: 'Dr. Sana Qureshi',
    meds: [['Tab. Paracetamol 650 mg', 'oral', ['08:00', '14:00', '20:00']]], tasks: [] },
  { bed: '11', ageSex: '26F', dx: 'Post-op, LSCS day 2', story: '26F · C-section day 2 · first baby', condition: 'stable', concern: 'Pain on moving', flags: ['allergy'], allergy: 'Diclofenac',
    doctor: 'Dr. Kavita Iyer', meds: [['Tab. Paracetamol 650 mg', 'oral', ['08:00', '14:00', '20:00']], ['Inj. Enoxaparin 40 mg', 'subcut', ['20:00']]],
    baby: { story: 'Baby of bed 11 · 2.6 kg · sleepy feeder', dx: 'Newborn, LSCS', bornHoursAgo: 40, paedDone: true, feedDone: true, condition: 'watch', concern: 'Feeding slowly, weigh tomorrow' } },
  { bed: '13', ageSex: '81M', dx: 'Fracture neck of femur, post-op day 3', story: '81M · hip fixed day 3 · needs turning', condition: 'watch', concern: 'Red patch on sacrum',
    flags: ['fall_risk'], doctor: 'Dr. Arjun Pillai', meds: [['Inj. Enoxaparin 40 mg', 'subcut', ['20:00']]],
    watch: [['Turn every 2 hrs', 2, 170]], tasks: [['Physio review', 60, null]] },
  { bed: '14', ageSex: '29F', dx: 'Normal delivery day 2', story: '29F · normal delivery · going home today with baby', condition: 'stable', concern: 'None, keen to go home',
    doctor: 'Dr. Kavita Iyer', family: 'Husband and sister. Speaks Hindi.', meds: [['Tab. Iron + folic acid', 'oral', ['14:00']]],
    baby: { story: 'Baby of bed 14 · going home with mother', dx: 'Newborn, normal delivery', bornHoursAgo: 34, paedDone: true, feedDone: true, condition: 'stable', concern: 'Birth vaccines still to give' } },
  { bed: '15', ageSex: '55F', dx: 'Hypertensive urgency', story: '55F · BP 190/110 on admission · settling', condition: 'watch', concern: 'Headache comes back when BP rises',
    doctor: 'Dr. Meera Rao', meds: [['Tab. Amlodipine 5 mg', 'oral', ['08:00']], ['Tab. Labetalol 100 mg', 'oral', ['08:00', '20:00']]],
    watch: [['BP every 2 hrs', 2, 100]], tasks: [['ECG', -60, 'Nurse Ritu']] },
  { bed: '16', ageSex: '46M', dx: 'Acute gastroenteritis', story: '46M · gastro · tolerating diet · going home', condition: 'stable', concern: 'None', doctor: 'Dr. Sana Qureshi',
    meds: [['Tab. Ondansetron 4 mg', 'oral', ['08:00', '16:00']]], tasks: [] },
  { bed: '17', ageSex: '34M', dx: 'Head injury, observation', story: '34M · fall from bike · GCS 15 · obs', condition: 'watch', concern: 'Vomited once this afternoon',
    flags: ['npo'], doctor: 'Dr. Arjun Pillai', meds: [['IV fluids as charted', 'IV', ['08:00', '16:00', '00:00']]],
    watch: [['Neuro obs hourly', 1, 70], ['Nil by mouth until CT review', null, null]], tasks: [['CT head report', 30, 'Dr. Arjun Pillai', 'doctor_review']] },
  { bed: '18', ageSex: '56M', dx: 'Post-op appendicectomy day 2', story: '56M · appendix out · going home · govt scheme papers', condition: 'stable', concern: 'Worried about the scheme paperwork',
    doctor: 'Dr. Sana Qureshi', meds: [['Tab. Cefixime 200 mg', 'oral', ['08:00', '20:00']]], tasks: [] },
  { bed: '19', ageSex: '70M', dx: 'Stroke, right-sided weakness', story: '70M · stroke day 2 · swallow not assessed', condition: 'critical', concern: 'Speech slurring more than this morning',
    flags: ['npo', 'fall_risk'], doctor: 'Dr. Meera Rao',
    meds: [['Tab. Aspirin 150 mg (via tube once inserted)', 'oral', ['08:00']]], watch: [['Neuro obs hourly', 1, 80]],
    tasks: [['Doctor review: speech change', -25, 'Dr. Meera Rao', 'doctor_review'], ['Swallow assessment', null, null]] },
  { bed: '20', ageSex: '24F', dx: 'Asthma attack, resolving', story: '24F · asthma · much better', condition: 'stable', concern: 'None', doctor: 'Dr. Arjun Pillai',
    meds: [['Neb. Budesonide', 'inhaled', ['08:00', '20:00']]] },
  { bed: '21', ageSex: '58M', dx: 'Community-acquired pneumonia', story: '58M · pneumonia · going home · scheme approval pending', condition: 'stable', concern: 'Cough at night',
    doctor: 'Dr. Arjun Pillai', meds: [['Tab. Amoxicillin-clav 625 mg', 'oral', ['08:00', '20:00']]], tasks: [] },
  { bed: '22', ageSex: '61F', dx: 'CKD, fluid overload', story: '61F · kidney disease · on fluid restriction', condition: 'critical', concern: 'Urine output low since noon',
    doctor: 'Dr. Meera Rao', flags: ['allergy'], allergy: 'Contrast dye',
    meds: [['Inj. Furosemide 40 mg', 'IV', ['08:00', '16:00']]], watch: [['Urine output hourly', 1, 95], ['Fluid restriction 1 L/day', null, null]],
    tasks: [['Potassium result', -50, null]] },
  { bed: '24', ageSex: '33F', dx: 'Pre-eclampsia, delivered', story: '33F · pre-eclampsia · delivered this morning · magnesium running', condition: 'critical', concern: 'Reflexes brisk, on magnesium',
    ifThen: ['If breathing below 12/min or reflexes absent, stop magnesium and call Dr. Iyer'], doctor: 'Dr. Kavita Iyer', family: 'Husband staying. Speaks Bengali.',
    meds: [['Inj. Magnesium sulphate (as charted)', 'IV', ['10:00', '14:00', '18:00', '22:00']], ['Tab. Labetalol 100 mg', 'oral', ['08:00', '20:00']]],
    watch: [['Reflexes and breathing hourly', 1, 40], ['Urine output hourly', 1, 40]], tasks: [],
    baby: { story: 'Baby of bed 24 · preterm 34 weeks · 2.1 kg', dx: 'Newborn, preterm', bornHoursAgo: 9, paedDone: false, feedDone: false, condition: 'watch', concern: 'First feed not yet, sugars to check' } },
  { bed: '25', ageSex: '49M', dx: 'Anaemia, transfusion', story: '49M · Hb 6.8 · second unit of blood running', condition: 'watch', concern: 'Shivered in first unit',
    ifThen: ['If fever or rash during transfusion, stop it and call duty registrar'], doctor: 'Dr. Sana Qureshi', flags: ['allergy'], allergy: 'Sulfa drugs',
    meds: [['Blood, 2nd unit', 'IV', ['16:00']]], watch: [['Vitals every 15 min during transfusion', 0.25, 10]] },
  { bed: '27', ageSex: '64M', dx: 'Typhoid fever', story: '64M · typhoid · fever settled · bill being prepared', condition: 'stable', concern: 'None',
    doctor: 'Dr. Meera Rao', meds: [['Tab. Azithromycin 500 mg', 'oral', ['08:00']]], tasks: [] },
]

const ESCALATION: Record<string, string[]> = {
  'Dr. Arjun Pillai': ['Dr. Arjun Pillai (ext 214)', 'Duty registrar (ext 200)'],
  'Dr. Meera Rao': ['Dr. Meera Rao (ext 216)', 'Duty registrar (ext 200)'],
  'Dr. Sana Qureshi': ['Dr. Sana Qureshi (ext 218)', 'Duty registrar (ext 200)'],
  'Dr. Kavita Iyer': ['Dr. Kavita Iyer (ext 230)', 'Obstetric registrar (ext 231)'],
}
const PAEDS = ['Dr. Rohan Fernandes', 'Dr. Ananya Bose']

/** Discharges plus the ward, both pinned to now. */
export function freshWorld(now = Date.now()): { discharges: Discharge[]; ward: WardData } {
  const r = rng(4242)
  const shift = shiftAt(now)
  const roster = shiftSettings().roster
  const discharges = freshDemo(now)
  discharges.push(motherDischarge(now))
  const byBed = new Map(discharges.filter((d) => d.steps[7].status !== 'done').map((d) => [String(d.bed), d]))

  const patients: Patient[] = []
  const tasks: Task[] = []
  const medicines: Medicine[] = []
  const doses: Dose[] = []
  const watch: WatchItem[] = []
  const log: WardLog[] = []
  const nurseAt = (t: number) => shiftAt(t).nurse

  const addMeds = (p: Patient, meds: Seed['meds'] = []) => {
    meds.forEach(([name, route, times], mi) => {
      const m: Medicine = { id: `${p.id}-M${mi}`, patientId: p.id, name, route, times }
      medicines.push(m)
      // Doses from 10 hours ago to 20 hours ahead. Past ones are given, except a few left overdue.
      for (const day of [-1, 0, 1]) {
        for (const hhmm of times) {
          const [h, mm] = hhmm.split(':').map(Number)
          const due = new Date(now).setHours(h, mm, 0, 0) + day * 24 * HOUR
          if (due < now - 10 * HOUR || due > now + 20 * HOUR) continue
          const missed = due < now && due > now - 90 * MIN && r() < 0.25
          const given = due < now && !missed
          const at = due + Math.round(r() * 20) * MIN
          doses.push({ id: `${m.id}-${due}`, medicineId: m.id, patientId: p.id, dueAt: due, givenAt: given ? at : null, givenBy: given ? nurseAt(at) : null })
          if (given && at > now - 3 * HOUR) log.push({ at, who: nurseAt(at), text: `Gave ${name}`, patientId: p.id })
        }
      }
    })
  }

  PATIENTS.forEach((s, i) => {
    const d = byBed.get(s.bed)
    const p: Patient = {
      id: `PT${String(i + 1).padStart(2, '0')}`, bed: s.bed, patientId: d?.patientId ?? `P-${Math.floor(200000 + r() * 700000)}`,
      ageSex: s.ageSex, story: s.story, diagnosis: s.dx, condition: s.condition, concern: s.concern, ifThen: s.ifThen ?? [],
      flags: s.flags ?? [], allergy: s.allergy ?? '', doctor: s.doctor, paediatrician: '', escalation: ESCALATION[s.doctor] ?? [],
      family: s.family ?? '', notes: '', dischargeId: d?.id ?? null, motherId: null, bornAt: null,
    }
    patients.push(p)
    addMeds(p, s.meds)
    ;(s.watch ?? []).forEach(([label, every, ago], wi) => watch.push({
      id: `${p.id}-W${wi}`, patientId: p.id, label, everyHours: every, lastDoneAt: ago == null ? null : now - ago * MIN, lastDoneBy: ago == null ? null : nurseAt(now - ago * MIN),
    }))
    ;(s.tasks ?? []).forEach(([text, dueIn, owner, kind], ti) => tasks.push({
      id: `${p.id}-T${ti}`, patientId: p.id, text, kind: kind ?? 'task', dueAt: dueIn == null ? null : now + dueIn * MIN, owner,
      status: 'open', createdBy: roster[shift.id], createdAt: now - (60 + ti * 25) * MIN, doneAt: null, doneBy: null,
    }))
    log.push({ at: now - Math.round(20 + r() * 200) * MIN, who: roster[shift.id], text: `Updated card: ${s.concern.toLowerCase()}`, patientId: p.id })

    if (s.baby) {
      const b = s.baby
      const baby: Patient = {
        id: `${p.id}B`, bed: `${s.bed}B`, patientId: `P-${Math.floor(200000 + r() * 700000)}`, ageSex: 'Newborn',
        story: b.story, diagnosis: b.dx, condition: b.condition, concern: b.concern, ifThen: [], flags: [], allergy: '',
        doctor: '', paediatrician: PAEDS[i % 2], escalation: [`${PAEDS[i % 2]} (ext 240)`, 'Paediatric registrar (ext 241)'],
        family: '', notes: '', dischargeId: null, motherId: p.id, bornAt: now - b.bornHoursAgo * HOUR,
      }
      p.paediatrician = baby.paediatrician
      patients.push(baby)
      const born = baby.bornAt!
      const checks: [string, boolean, number][] = [
        ['Paediatrician review', b.paedDone, 4], ['First feed', b.feedDone, 1],
        ['Birth vaccines (BCG, OPV, Hep B)', b.bornHoursAgo > 30 ? false : b.paedDone, 20], ['Newborn checks', b.paedDone, 6],
      ]
      checks.forEach(([text, done, hrs], ci) => tasks.push({
        id: `${baby.id}-C${ci}`, patientId: baby.id, text, kind: 'baby_check', dueAt: born + hrs * HOUR,
        owner: ci === 0 ? baby.paediatrician : 'Nurse Kavya', status: done ? 'done' : 'open', createdBy: 'Labour room', createdAt: born,
        doneAt: done ? born + hrs * HOUR * 0.8 : null, doneBy: done ? (ci === 0 ? baby.paediatrician : nurseAt(born + hrs * HOUR * 0.8)) : null,
      }))
      if (b.bornHoursAgo < 30) addMeds(baby, [['Vitamin D drops 400 IU', 'oral', ['09:00']]])
    }
  })

  // ── Handovers: the one being prepared now, and 30 days of history ──
  const handovers: Handover[] = []
  const items: HandoverItem[] = []
  const current: Handover = {
    id: shift.handoverId, shift: shift.id, outgoing: roster[shift.id], incoming: roster[shift.next],
    startedAt: Math.max(shift.start, now - 40 * MIN), completedAt: null, warnings: 0, criticalItems: 0, unackedCritical: 0,
  }
  handovers.push(current)
  // About two in three cards already marked ready by the outgoing nurse; none acknowledged yet.
  patients.forEach((p, i) => {
    if (i % 3 === 2) return
    const at = now - Math.round(5 + r() * 30) * MIN
    const warnings: string[] = []
    if (p.condition !== 'stable' && p.ifThen.length === 0) warnings.push(`${p.condition === 'critical' ? 'Critical' : 'Watch'}, but there's no if-then plan`)
    items.push({ handoverId: current.id, patientId: p.id, readyAt: at, readyBy: current.outgoing, warnings, ackAt: null, ackBy: null, criticalAcks: {} })
    current.warnings += warnings.length
  })

  // History: every shift change for 30 days, with a few late handovers and missed acknowledgements.
  let t = shift.start - 1
  for (let n = 0; n < 90; n++) {
    const s = shiftAt(t)
    const changeAt = s.end
    const late = r() < 0.12
    const begin = changeAt - Math.round(20 + r() * 25) * MIN
    const done = changeAt + Math.round((late ? 35 + r() * 40 : 5 + r() * 20)) * MIN
    const crit = Math.round(2 + r() * 6)
    handovers.push({
      id: s.handoverId, shift: s.id, outgoing: roster[s.id], incoming: roster[s.next],
      startedAt: begin, completedAt: done, warnings: Math.round(r() * (late ? 6 : 3)), criticalItems: crit,
      unackedCritical: r() < 0.08 ? 1 : 0,
    })
    t = s.start - 1
  }

  log.sort((a, b) => b.at - a.at)
  return { discharges, ward: { patients, tasks, medicines, doses, watch, handovers, items, log } }
}

/** Bed 14's mother is going home with her baby, so the gate-pass rule (both complete) can be seen. */
function motherDischarge(now: number): Discharge {
  const at = (m: number | null) => (m == null ? null : now + m * MIN)
  const mk = (id: Step['id'], name: string, ownerRole: string, owner: string | null, status: Step['status'], s: number | null, c: number | null): Step =>
    ({ id, name, ownerRole, owner, status, startedAt: at(s), completedAt: at(c), note: '' })
  return {
    id: 'T010', bed: 14, patientId: 'P-418820', age: 29, payerType: 'Cash', insurer: 'None', numMedicines: 2, hasReturns: false,
    advisedAt: at(-95)!,
    steps: [
      mk('advised', 'Discharge advised', 'Doctor', 'Dr. Kavita Iyer', 'done', -95, -95),
      mk('orders', 'Discharge orders executed', 'Staff nurse', 'Nurse Kavya', 'done', -95, -70),
      mk('summary', 'Discharge summary prepared', 'Summary executive', 'Pooja (Summary)', 'done', -95, -40),
      mk('bill', 'Final bill prepared', 'Billing desk', 'Sneha (Billing)', 'done', -70, -30),
      mk('tpa', 'Insurance / TPA approval', 'TPA desk', null, 'not_needed', null, null),
      mk('pharmacy', 'Medicines issued and returns processed', 'Pharmacy', 'Lata (Pharmacy)', 'done', -40, -20),
      mk('settle', 'Bill settled and handed over', 'Billing desk', 'Sneha (Billing)', 'in_progress', -15, null),
      mk('gatepass', 'Gate pass issued, patient leaves', 'Security', null, 'not_started', null, null),
    ],
    log: [
      { at: at(-15)!, who: 'Sneha (Billing)', text: 'Started “Bill settled and handed over”' },
      { at: at(-95)!, who: 'Dr. Kavita Iyer', text: 'Advised discharge' },
    ],
  }
}

