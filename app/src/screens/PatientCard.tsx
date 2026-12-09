// Screen H2: one patient's handover card. The outgoing nurse keeps it up to date and marks it
// ready; the incoming nurse reads it, ticks each critical item and acknowledges.
// Everything here is what staff entered or what the doctor ordered. Nothing is suggested.
import { useState, type FormEvent, type ReactNode } from 'react'
import {
  ArrowLeft, Baby, Check, CheckCircle2, CircleDashed, ClipboardList, History, Pencil, Phone, Pill, Plus,
  ShieldAlert, Stethoscope, TriangleAlert, Undo2, Users, X,
} from 'lucide-react'
import { VoiceNote } from '../components/VoiceNote'
import { BabyLink, ConditionPicker, ConditionPill, DueChip, FLAG_WORD, FlagChips } from '../components/HandoverBits'
import {
  activeHandover, allCriticalAcked, babyOf, completenessWarnings, criticalItems, dosesBetween, isOverdue, itemFor, lastHandover,
  motherOf, paedReviewOverdue, shiftAt, watchDueAt,
} from '../lib/handover'
import { useHandoverMode } from '../lib/handoverMode'
import { isNurse, STAFF, STEP_SHORT } from '../lib/meta'
import { useStore } from '../lib/store'
import { bottleneck, isComplete } from '../lib/thresholds'
import { clockTime } from '../lib/timers'
import type { Flag, Patient, Task } from '../lib/types'
import { ackCritical, acknowledge, addTask, doneWatch, editPatient, giveDose, markReady, setCondition, setTaskDone } from '../lib/wardOps'

const HOUR = 3_600_000

export function PatientCard({ id, now }: { id: string; now: number }) {
  const { ward, wardAct, role } = useStore()
  const p = ward.patients.find((x) => x.id === id)
  const canEdit = isNurse(role)

  if (!p) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <h1 className="text-lg font-semibold">Patient not found</h1>
        <p className="mt-1 text-ink-2">They may have been discharged, or the demo was reset.</p>
        <a href="#/handover" className="btn btn-primary mt-4">Back to handover</a>
      </div>
    )
  }

  const mother = motherOf(ward, p)
  const baby = babyOf(ward, p)
  const edit = (patch: Partial<Patient>, what: string) => wardAct((w) => editPatient(w, p.id, patch, what))

  return (
    <div className="space-y-6">
      <a href="#/handover" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink">
        <ArrowLeft size={16} aria-hidden /> Handover
      </a>

      {/* Who, the one-line story, and condition */}
      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start gap-x-6 gap-y-4">
          <div className="flex items-baseline gap-3">
            <span className="numeral text-[56px]">{p.bed}</span>
            <div>
              <span className="tick-label" style={{ ['--tick' as string]: 'var(--color-navy)' }}>Bed</span>
              <h1 className="text-lg font-semibold tracking-[-0.01em]">
                {p.ageSex} · <span className="tnum">{p.patientId}</span>
              </h1>
              <p className="text-sm text-ink-3">{p.diagnosis}</p>
            </div>
          </div>
          <div className="ml-auto flex flex-col items-start gap-2 sm:items-end">
            {canEdit ? <ConditionPicker value={p.condition} onChange={(c) => wardAct((w) => setCondition(w, p.id, c))} /> : <ConditionPill c={p.condition} size="lg" />}
            <span className="text-xs text-ink-3">Set by the nurse, never calculated</span>
          </div>
        </div>
        <div className="mt-4">
          <EditText label="One-line story" value={p.story} canEdit={canEdit} onSave={(v) => edit({ story: v }, 'story')} big />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <FlagChips p={p} />
          {mother && <a href={`#/patient/${mother.id}`}><BabyLink label={`Baby of bed ${mother.bed} · open mother's card`} /></a>}
          {baby && <a href={`#/patient/${baby.id}`}><BabyLink label={`Baby in ${baby.bed} · open baby's card`} /></a>}
        </div>
      </section>

      {p.flags.includes('allergy') && (
        <div role="note" className="flex items-center gap-3 rounded-2xl bg-st-red-text px-5 py-3 text-white">
          <ShieldAlert size={20} aria-hidden />
          <p className="text-[15px] font-semibold">Allergy: {p.allergy || 'see notes'}</p>
        </div>
      )}

      {/* Phone: handover box, then the clinical picture, then the rest. Wide screens: two columns. */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px] xl:grid-rows-[auto_1fr]">
        <div className="xl:col-start-2 xl:row-start-1">
          <HandoverBox p={p} now={now} canEdit={canEdit} />
        </div>
        <div className="space-y-6 xl:col-start-1 xl:row-span-2 xl:row-start-1">
          {canEdit && <VoiceNote key={p.id} p={p} />}
          <Section title="Key concern" icon={<TriangleAlert size={16} aria-hidden />}>
            <EditText label="What worries me about this patient" value={p.concern} canEdit={canEdit} onSave={(v) => edit({ concern: v }, 'key concern')} />
          </Section>

          <Section title="If-then plan" icon={<ClipboardList size={16} aria-hidden />}>
            <EditList items={p.ifThen} canEdit={canEdit} placeholder="If BP drops below 90, call Dr. Mehta" empty="No if-then plan yet."
              onSave={(v) => edit({ ifThen: v }, 'if-then plan')} />
          </Section>

          <Tasks p={p} now={now} canEdit={canEdit} />
          <Medicines p={p} now={now} canEdit={canEdit} />
          <Watch p={p} now={now} canEdit={canEdit} />
          <DischargeLink p={p} now={now} />
        </div>

        <aside className="space-y-6 xl:col-start-2 xl:row-start-2" aria-label="Care team, family, flags and notes">
          <CareTeam p={p} />
          <Section title="Family and attendant" icon={<Users size={16} aria-hidden />}>
            <EditText label="Who is staying, language, any concern" value={p.family} canEdit={canEdit} onSave={(v) => edit({ family: v }, 'family note')} />
          </Section>
          {canEdit && <Flags p={p} />}
          <Section title="Notes" icon={<Pencil size={16} aria-hidden />}>
            <EditText label="Notes" value={p.notes} canEdit={canEdit} multiline onSave={(v) => edit({ notes: v }, 'notes')} />
          </Section>
          <Activity p={p} />
        </aside>
      </div>
    </div>
  )
}

// ── Handover: ready (outgoing) or acknowledge (incoming) ───────────────────

function HandoverBox({ p, now, canEdit }: { p: Patient; now: number; canEdit: boolean }) {
  const { ward, wardAct, actingAs } = useStore()
  const h = activeHandover(ward, now)
  const [mode, setMode] = useHandoverMode(h, actingAs)
  const [confirming, setConfirming] = useState(false)
  if (!h) return <Section title="Handover" icon={<CircleDashed size={16} aria-hidden />}><p className="text-sm text-ink-3">This shift's handover hasn't started. Start it from the Handover board.</p></Section>

  const item = itemFor(ward, h.id, p.id)
  const crit = criticalItems(ward, p, now)
  const warnings = completenessWarnings(ward, p, now)
  const allTicked = allCriticalAcked(ward, item, p, now)
  const last = lastHandover(ward, h)

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="hb-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="hb-title" className="text-base font-semibold">Handover · {h.outgoing} → {h.incoming}</h2>
        {canEdit && !h.completedAt && (
          <button className="min-h-11 text-sm text-ink-3 underline-offset-2 hover:text-ink hover:underline" onClick={() => setMode(mode === 'handing' ? 'taking' : 'handing')}>
            {mode === 'handing' ? 'I’m taking over instead' : 'I’m handing over instead'}
          </button>
        )}
      </div>
      {last && (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-ink-3">
          <Phone size={13} className="mt-0.5 shrink-0" aria-hidden />
          <span>Last handover: {last.outgoing} → {last.incoming} at <span className="tnum">{clockTime(last.completedAt!)}</span>. Something unclear from that shift? Call {last.outgoing}.</span>
        </p>
      )}

      {item?.ackAt ? (
        <p className="mt-3 flex items-center gap-2 text-sm font-medium text-st-green-text">
          <CheckCircle2 size={18} className="shrink-0" aria-hidden /> <span>Acknowledged by {item.ackBy} at <span className="tnum">{clockTime(item.ackAt)}</span></span>
        </p>
      ) : mode === 'handing' ? (
        <div className="mt-3 space-y-3">
          {item?.readyAt ? (
            <>
              <p className="flex items-center gap-2 text-sm font-medium text-st-blue-text">
                <CheckCircle2 size={18} className="shrink-0" aria-hidden /> <span>Ready since <span className="tnum">{clockTime(item.readyAt)}</span> · {item.readyBy}</span>
              </p>
              {item.warnings.length > 0 && <WarningList items={item.warnings} title="Handed over with these gaps:" />}
              {canEdit && <button className="btn btn-ghost" onClick={() => wardAct((w, c) => markReady(w, p.id, false, c))}><Undo2 size={16} aria-hidden /> Take back</button>}
            </>
          ) : confirming ? (
            // Gentle and inline: the nurse can fix things or hand over anyway (the warning is logged).
            <>
              <WarningList items={warnings} title="Before you hand over, check:" />
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-ghost" onClick={() => setConfirming(false)}>Fix first</button>
                <button className="btn btn-primary" onClick={() => { wardAct((w, c) => markReady(w, p.id, true, c)); setConfirming(false) }}>Hand over anyway</button>
              </div>
            </>
          ) : canEdit ? (
            <button className="btn btn-primary w-full justify-center" onClick={() => (warnings.length ? setConfirming(true) : wardAct((w, c) => markReady(w, p.id, true, c)))}>
              <Check size={16} aria-hidden /> Ready to hand over
            </button>
          ) : (
            <p className="text-sm text-ink-3">Not marked ready yet.</p>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {!item?.readyAt && <p className="text-sm text-st-amber-text">Not marked ready by {h.outgoing} yet. You can still read and acknowledge.</p>}
          {crit.length > 0 ? (
            <fieldset>
              <legend className="text-sm font-medium">Acknowledge each critical item</legend>
              <ul className="mt-2 space-y-1.5">
                {crit.map((c) => {
                  const ack = item?.criticalAcks[c.key]
                  return (
                    <li key={c.key}>
                      <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl p-2.5 ${ack ? 'bg-st-green-soft' : 'bg-st-red-soft'}`}>
                        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-navy)]" checked={!!ack} disabled={!canEdit}
                          onChange={(e) => wardAct((w, cx) => ackCritical(w, p.id, c.key, e.target.checked, cx))} />
                        <span className="min-w-0 text-sm">
                          {c.label}
                          {ack && <span className="block text-xs text-ink-3">Ticked by {ack.by} at <span className="tnum">{clockTime(ack.at)}</span></span>}
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </fieldset>
          ) : <p className="text-sm text-ink-3">No critical items on this card.</p>}
          {canEdit && (
            <button className="btn btn-primary w-full justify-center" disabled={!allTicked} onClick={() => wardAct((w, c) => acknowledge(w, p.id, c))}>
              <CheckCircle2 size={16} aria-hidden /> Acknowledge handover
            </button>
          )}
          {canEdit && !allTicked && <p className="text-xs text-ink-3">Tick every critical item above first.</p>}
        </div>
      )}
    </section>
  )
}

function WarningList({ items, title }: { items: string[]; title: string }) {
  if (!items.length) return null
  return (
    <div className="rounded-xl bg-st-amber-soft p-3 text-sm">
      <p className="font-medium text-st-amber-text">{title}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-ink">
        {items.map((w) => <li key={w}>{w}</li>)}
      </ul>
    </div>
  )
}

// ── Tasks, medicines, watch items ─────────────────────────────────────────

function Tasks({ p, now, canEdit }: { p: Patient; now: number; canEdit: boolean }) {
  const { ward, wardAct } = useStore()
  const shiftStart = shiftAt(now).start
  const all = ward.tasks.filter((t) => t.patientId === p.id)
  const open = all.filter((t) => t.status === 'open').sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))
  const done = all.filter((t) => t.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 4)
  const isBaby = !!p.motherId

  return (
    <Section title={isBaby ? 'Baby checklist and tasks' : 'Pending tasks'} icon={isBaby ? <Baby size={16} aria-hidden /> : <ClipboardList size={16} aria-hidden />}>
      {isBaby && paedReviewOverdue(ward, p, now) && (
        <p className="mb-3 rounded-xl bg-st-red-soft p-3 text-sm font-medium text-st-red-text">Paediatrician review is overdue for this baby.</p>
      )}
      {open.length === 0 ? <p className="text-sm text-ink-3">No open tasks.</p> : (
        <ul className="divide-y divide-line">
          {open.map((t) => <TaskRow key={t.id} t={t} now={now} canEdit={canEdit} carried={t.createdAt < shiftStart}
            onDone={() => wardAct((w, c) => setTaskDone(w, t.id, true, c))} />)}
        </ul>
      )}
      {canEdit && <AddTask onAdd={(text, dueAt, owner) => wardAct((w, c) => addTask(w, p.id, { text, dueAt, owner }, c))} now={now} />}
      {done.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-ink-2">Recently done ({done.length})</summary>
          <ul className="space-y-1.5 pb-1">
            {done.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 text-ink-2">
                <CheckCircle2 size={15} className="text-st-green-text" aria-hidden />
                <span className="line-through decoration-ink-3/50">{t.text}</span>
                <span className="text-xs text-ink-3">{t.doneBy} · <span className="tnum">{t.doneAt ? clockTime(t.doneAt) : ''}</span></span>
                {canEdit && <button className="min-h-11 text-xs text-ink-3 hover:text-ink" onClick={() => wardAct((w, c) => setTaskDone(w, t.id, false, c))}>Undo</button>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  )
}

function TaskRow({ t, now, canEdit, carried, onDone }: { t: Task; now: number; canEdit: boolean; carried: boolean; onDone: () => void }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      {canEdit ? (
        <button onClick={onDone} aria-label={`Mark done: ${t.text}`} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-inset">
          <span className="size-5 rounded-md shadow-[inset_0_0_0_2px_var(--color-ink-3)]" />
        </button>
      ) : <CircleDashed size={18} className="mt-0.5 shrink-0 text-ink-3" aria-hidden />}
      <div className="min-w-0 flex-1 pt-2">
        <p className="text-[15px]">
          {t.kind === 'doctor_review' && !/^doctor review/i.test(t.text) && <span className="mr-1.5 rounded bg-navy-soft px-1.5 py-0.5 text-xs font-medium text-navy">Doctor review</span>}
          {t.text}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-ink-3">
          {t.dueAt != null ? <DueChip at={t.dueAt} now={now} /> : <span className="rounded-full bg-st-amber-soft px-2 py-0.5 font-medium text-st-amber-text">No due time</span>}
          {t.owner ? <span>{t.owner}</span> : <span className="rounded-full bg-st-amber-soft px-2 py-0.5 font-medium text-st-amber-text">No owner</span>}
          {carried && <span className={isOverdue(t, now) ? 'font-medium text-st-red-text' : ''}>· Carried over from an earlier shift</span>}
        </div>
      </div>
    </li>
  )
}

function AddTask({ onAdd, now }: { onAdd: (text: string, dueAt: number | null, owner: string | null) => void; now: number }) {
  const [text, setText] = useState('')
  const [time, setTime] = useState('')
  const [owner, setOwner] = useState('')
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!text.trim()) return
    let due: number | null = null
    if (time) {
      const [h, m] = time.split(':').map(Number)
      due = new Date(now).setHours(h, m, 0, 0)
      if (due < now - 6 * HOUR) due += 24 * HOUR // a morning time typed at night means tomorrow
    }
    onAdd(text.trim(), due, owner.trim() || null)
    setText(''); setTime(''); setOwner('')
  }
  const field = 'min-h-11 rounded-xl bg-white px-3 text-sm shadow-[inset_0_0_0_1px_var(--color-line)]'
  return (
    <form onSubmit={submit} className="mt-3 flex flex-wrap gap-2" aria-label="Add a task">
      <input className={`${field} min-w-[200px] flex-1`} placeholder="Add a task, e.g. Send CBC sample" value={text} onChange={(e) => setText(e.target.value)} aria-label="Task" />
      <input className={`${field} tnum`} type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Due time" />
      <input className={`${field} w-40`} list="staff-names" placeholder="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Owner" />
      <datalist id="staff-names">{Object.values(STAFF).flat().map((n) => <option key={n} value={n} />)}</datalist>
      <button className="btn btn-primary" disabled={!text.trim()}><Plus size={16} aria-hidden /> Add</button>
    </form>
  )
}

function Medicines({ p, now, canEdit }: { p: Patient; now: number; canEdit: boolean }) {
  const { ward, wardAct } = useStore()
  const meds = ward.medicines.filter((m) => m.patientId === p.id)
  if (meds.length === 0) return null
  const shift = shiftAt(now)
  // Overdue doses from earlier, then everything to the end of the next shift.
  const doses = dosesBetween(ward, p, now - 8 * HOUR, shift.end + (shift.end - shift.start))
    .filter((d) => d.givenAt == null || d.givenAt > now - 4 * HOUR)
  return (
    <Section title="Medicine schedule" icon={<Pill size={16} aria-hidden />} note="As ordered by the doctor. A reminder list, not a medication record.">
      <ul className="divide-y divide-line">
        {doses.map((d) => {
          const m = meds.find((x) => x.id === d.medicineId)!
          const nextShift = d.dueAt >= shift.end
          return (
            <li key={d.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <span className="w-12 text-sm font-medium tnum">{clockTime(d.dueAt)}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[15px]">{m.name} <span className="text-sm text-ink-3">· {m.route}</span></p>
                {nextShift && <p className="text-xs text-ink-3">Next shift</p>}
              </div>
              {d.givenAt ? (
                <span className="inline-flex items-center gap-1 text-xs text-st-green-text">
                  <CheckCircle2 size={14} aria-hidden /> Given {clockTime(d.givenAt)} · {d.givenBy}
                  {canEdit && <button className="ml-1 min-h-11 px-1 text-ink-3 hover:text-ink" onClick={() => wardAct((w, c) => giveDose(w, d.id, false, c))}>Undo</button>}
                </span>
              ) : (
                <>
                  {(d.dueAt < now || d.dueAt < now + 30 * 60_000) && <DueChip at={d.dueAt} now={now} what="dose" />}
                  {canEdit && <button className="btn btn-ghost" onClick={() => wardAct((w, c) => giveDose(w, d.id, true, c))}><Check size={15} aria-hidden /> Given</button>}
                </>
              )}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function Watch({ p, now, canEdit }: { p: Patient; now: number; canEdit: boolean }) {
  const { ward, wardAct } = useStore()
  const items = ward.watch.filter((x) => x.patientId === p.id)
  if (items.length === 0) return null
  return (
    <Section title="Watch items" icon={<Stethoscope size={16} aria-hidden />}>
      <ul className="divide-y divide-line">
        {items.map((x) => {
          const due = watchDueAt(x)
          return (
            <li key={x.id} className="flex flex-wrap items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-[15px]">{x.label}</p>
                {x.lastDoneAt && <p className="text-xs text-ink-3">Last done {clockTime(x.lastDoneAt)} · {x.lastDoneBy}</p>}
              </div>
              {due != null && <DueChip at={due} now={now} />}
              {canEdit && x.everyHours != null && <button className="btn btn-ghost" onClick={() => wardAct((w, c) => doneWatch(w, x.id, c))}><Check size={15} aria-hidden /> Done now</button>}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function DischargeLink({ p, now }: { p: Patient; now: number }) {
  const { discharges, ward } = useStore()
  const mother = motherOf(ward, p)
  const dId = p.dischargeId ?? mother?.dischargeId
  const d = discharges.find((x) => x.id === dId)
  if (!d) return null
  const neck = bottleneck(d, now)
  return (
    <Section title="Discharge" icon={<ClipboardList size={16} aria-hidden />}>
      <a href={`#/discharge/${d.id}`} className="inset flex items-center gap-3 p-3 hover:bg-white">
        <p className="text-sm">
          {isComplete(d) ? 'Discharged.' : neck
            ? <>Discharge in progress · <span className="font-medium">{STEP_SHORT[neck.step.id]}</span> · {Math.round(neck.mins)} min</>
            : 'Discharge in progress.'}
          {mother && <span className="text-ink-3"> (with mother, bed {mother.bed})</span>}
        </p>
        <span className="ml-auto text-sm font-medium text-navy">Open</span>
      </a>
    </Section>
  )
}

// ── Care team, flags, activity ────────────────────────────────────────────

function CareTeam({ p }: { p: Patient }) {
  const { ward } = useStore()
  const h = activeHandover(ward, Date.now())
  return (
    <Section title="Care team" icon={<Users size={16} aria-hidden />}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {p.doctor && <><dt className="text-ink-3">Doctor</dt><dd>{p.doctor}</dd></>}
        {p.paediatrician && <><dt className="text-ink-3">Paediatrician</dt><dd>{p.paediatrician}</dd></>}
        {h && <><dt className="text-ink-3">Nurse</dt><dd>{h.outgoing}, then {h.incoming}</dd></>}
      </dl>
      {p.escalation.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-medium text-ink-3">Who to call, in order</p>
          <ol className="mt-1 space-y-1 text-sm">
            {p.escalation.map((e, i) => <li key={e} className="flex items-center gap-2"><Phone size={13} className="text-ink-3" aria-hidden />{i + 1}. {e}</li>)}
          </ol>
        </div>
      )}
    </Section>
  )
}

function Flags({ p }: { p: Patient }) {
  const { wardAct } = useStore()
  const all: Flag[] = ['allergy', 'isolation', 'fall_risk', 'npo', 'family_concern']
  const toggle = (f: Flag) => {
    const flags = p.flags.includes(f) ? p.flags.filter((x) => x !== f) : [...p.flags, f]
    wardAct((w) => editPatient(w, p.id, { flags }, `flags (${FLAG_WORD[f].toLowerCase()} ${p.flags.includes(f) ? 'off' : 'on'})`))
  }
  return (
    <Section title="Flags" icon={<ShieldAlert size={16} aria-hidden />}>
      <div className="flex flex-wrap gap-2">
        {all.map((f) => (
          <button key={f} aria-pressed={p.flags.includes(f)} onClick={() => toggle(f)}
            className={`btn min-h-11 ${p.flags.includes(f) ? (f === 'allergy' ? 'bg-st-red-text text-white' : 'btn-primary') : 'btn-ghost'}`}>
            {FLAG_WORD[f]}
          </button>
        ))}
      </div>
      {p.flags.includes('allergy') && (
        <div className="mt-3">
          <EditText label="Allergic to" value={p.allergy} canEdit onSave={(v) => wardAct((w) => editPatient(w, p.id, { allergy: v }, 'allergy'))} />
        </div>
      )}
    </Section>
  )
}

function Activity({ p }: { p: Patient }) {
  const { ward } = useStore()
  const log = ward.log.filter((e) => e.patientId === p.id).slice(0, 40)
  return (
    <Section title="Activity" icon={<History size={16} aria-hidden />}>
      {log.length === 0 ? <p className="text-sm text-ink-3">No changes yet.</p> : (
        <ol className="max-h-[360px] space-y-3 overflow-y-auto pr-1" tabIndex={0} aria-label="Activity, newest first">
          {log.map((e, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span className="w-11 shrink-0 text-ink-3 tnum">{clockTime(e.at)}</span>
              <div className="min-w-0"><p>{e.text}</p><p className="text-xs text-ink-3">{e.who}</p></div>
            </li>
          ))}
        </ol>
      )}
    </Section>
  )
}

// ── Building blocks ───────────────────────────────────────────────────────

function Section({ title, icon, note, children }: { title: string; icon: ReactNode; note?: string; children: ReactNode }) {
  const id = `sec-${title.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <section className="card p-5 sm:p-6" aria-labelledby={id}>
      <h2 id={id} className="flex items-center gap-2 text-base font-semibold"><span className="text-ink-3">{icon}</span>{title}</h2>
      {note && <p className="mt-0.5 text-xs text-ink-3">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

/** Shows text; nurses press Edit to change it. Saves only on Save. */
function EditText({ label, value, onSave, canEdit, multiline, big }: {
  label: string; value: string; onSave: (v: string) => void; canEdit: boolean; multiline?: boolean; big?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  if (!editing) {
    return (
      <div className="flex items-start gap-2">
        <p className={`min-w-0 flex-1 whitespace-pre-wrap ${big ? 'text-[17px] font-medium' : 'text-[15px]'} ${value ? '' : 'text-ink-3'}`}>{value || 'Nothing written yet.'}</p>
        {canEdit && (
          <button className="grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-inset hover:text-ink" aria-label={`Edit ${label.toLowerCase()}`}
            onClick={() => { setDraft(value); setEditing(true) }}>
            <Pencil size={16} aria-hidden />
          </button>
        )}
      </div>
    )
  }
  const field = 'block w-full rounded-xl bg-white px-3 py-2.5 text-[15px] shadow-[inset_0_0_0_1px_var(--color-line)]'
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(draft.trim()); setEditing(false) }} className="space-y-2">
      <label className="block text-xs font-medium text-ink-3">{label}
        {multiline
          ? <textarea className={`${field} mt-1 min-h-24`} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
          : <input className={`${field} mt-1 min-h-11`} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />}
      </label>
      <div className="flex gap-2">
        <button className="btn btn-primary">Save</button>
        <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
      </div>
    </form>
  )
}

/** A list of lines (the if-then plan). Add one, or remove one, and it saves straight away. */
function EditList({ items, onSave, canEdit, placeholder, empty }: {
  items: string[]; onSave: (v: string[]) => void; canEdit: boolean; placeholder: string; empty: string
}) {
  const [draft, setDraft] = useState('')
  return (
    <div>
      {items.length === 0 ? <p className="text-sm text-st-amber-text">{empty}</p> : (
        <ul className="space-y-1.5">
          {items.map((line, i) => (
            <li key={i} className="flex items-start gap-2 rounded-xl bg-inset px-3 py-2">
              <span className="min-w-0 flex-1 pt-2.5 text-[15px] sm:pt-0 sm:leading-[44px]">{line}</span>
              {canEdit && (
                <button className="grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white hover:text-ink" aria-label={`Remove: ${line}`}
                  onClick={() => onSave(items.filter((_, j) => j !== i))}>
                  <X size={16} aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (draft.trim()) { onSave([...items, draft.trim()]); setDraft('') } }}>
          <input className="min-h-11 min-w-0 flex-1 rounded-xl bg-white px-3 text-sm shadow-[inset_0_0_0_1px_var(--color-line)]" placeholder={placeholder}
            value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Add an if-then line" />
          <button className="btn btn-ghost" disabled={!draft.trim()}><Plus size={16} aria-hidden /> Add</button>
        </form>
      )}
    </div>
  )
}
