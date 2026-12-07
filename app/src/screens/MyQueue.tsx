// Screen 3: one team's queue (FR3.1 to FR3.3). Only this desk's steps, oldest first,
// with one tap to Start or mark Done. Built to work on a phone at the billing counter too.
import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Inbox, MessageSquarePlus, Undo2, UserX } from 'lucide-react'
import { StatusPill } from '../components/StatusPill'
import { activeWord, TONE } from '../components/tone'
import { isNurse, roleById, STEP_ICON, STEP_SHORT, stepWord } from '../lib/meta'
import { NurseQueue } from './NurseQueue'
import { queueFor, type QueueItem } from '../lib/queue'
import { useStore } from '../lib/store'
import { limitFor, DEPENDS_ON, getStep, stepTone } from '../lib/thresholds'
import { formatMins } from '../lib/timers'
import type { Discharge, Step } from '../lib/types'

/** What the last "Done" changed, so it can be undone for a few seconds. */
interface LastDone { dischargeId: string; before: Step; label: string }
const UNDO_MS = 8000

export function MyQueue({ now }: { now: number }) {
  const { discharges, role, restoreStep } = useStore()
  const r = roleById(role)
  const [lastDone, setLastDone] = useState<LastDone | null>(null)
  const [holdUndo, setHoldUndo] = useState(false)

  // Hide the undo bar after a few seconds. A new Done restarts the timer,
  // and it stays while the pointer or keyboard focus is on it.
  useEffect(() => {
    if (!lastDone || holdUndo) return
    const t = setTimeout(() => setLastDone(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [lastDone, holdUndo])

  if (isNurse(r.id)) return <NurseQueue now={now} />
  if (!r.desk) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <h1 className="text-lg font-semibold">No queue for this role</h1>
        <p className="mt-1 text-ink-2">{r.label} doesn't have a desk queue. The Overview shows the whole ward.</p>
        <a href="#/overview" className="btn btn-primary mt-4">Go to the Overview</a>
      </div>
    )
  }

  const { open, upcoming } = queueFor(discharges, r.desk, now)
  // Only count steps actually past their normal time (amber can also just mean "waiting").
  const overdue = open.filter((i) => limitFor(i.step.id) && i.mins > limitFor(i.step.id))
  const unclaimed = open.filter((i) => i.step.status === 'not_started')
  const oldest = open[0]

  // One plain sentence, like the board.
  // When empty, the card already says "Nothing waiting", so the sentence looks ahead instead.
  const summary = open.length === 0
    ? upcoming.length > 0
      ? `${upcoming.length} coming up once earlier steps are done.`
      : 'Nothing coming up either. You’re fully caught up.'
    : `${open.length} waiting on ${r.deskLabel}.` +
      (oldest ? ` Longest: Bed ${oldest.d.bed}, ${stepWord(oldest.step.id)}, ${formatMins(oldest.mins)}.` : '')

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section>
        <span className="tick-label text-ink-2" style={{ ['--tick' as string]: 'var(--color-navy)' }}>My queue · {r.label}</span>
        <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em]">{open.length === 0 ? 'All clear' : 'Waiting on your desk'}</h1>
        <p className="mt-1 text-[15px] text-ink-2" aria-live="polite">
          {summary}
          {unclaimed.length > 0 && <span className="font-medium text-st-blue-text"> {unclaimed.length} new, not picked up.</span>}
          {overdue.length > 0 && <span className="font-medium text-st-amber-text"> {overdue.length} past normal time.</span>}
        </p>
      </section>

      {open.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-st-green-soft text-st-green-text"><Inbox size={22} aria-hidden /></span>
          <p className="text-[15px] font-medium">Nothing waiting on your desk.</p>
          <p className="text-sm text-ink-3">New work appears here as soon as the step before it is done.</p>
        </div>
      ) : (
        <ol className="space-y-3" aria-label="Open steps, longest waiting first">
          {open.map((item) => (
            <QueueRow
              key={item.d.id + item.step.id}
              item={item}
              now={now}
              onDone={(before) => setLastDone({ dischargeId: item.d.id, before, label: `Bed ${item.d.bed} · ${stepWord(item.step.id)} marked done` })}
            />
          ))}
        </ol>
      )}

      {upcoming.length > 0 && (
        // Collapsed to one line when long, so it never pushes against today's work.
        // <details> is the browser's built-in open/close, keyboard accessible for free.
        <details open={upcoming.length <= 3} className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-ink-2 [&::-webkit-details-marker]:hidden">
            <ChevronRight size={16} className="transition-transform group-open:rotate-90" aria-hidden />
            Coming up · {upcoming.length}
            <span className="font-normal text-ink-3">waiting for an earlier step</span>
          </summary>
          <ul className="card mt-1 divide-y divide-line px-5">
            {upcoming.map(({ d, step }) => {
              const blockers = DEPENDS_ON[step.id]
                .map((id) => getStep(d, id))
                .filter((s) => s.status !== 'done' && s.status !== 'not_needed')
                .map((s) => STEP_SHORT[s.id])
              return (
                <li key={d.id + step.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm">
                  <span className="font-medium tnum">Bed {d.bed}</span>
                  <span className="text-ink-2">{STEP_SHORT[step.id]}</span>
                  <span className="text-ink-3">waiting for {blockers.join(' and ')}</span>
                  <span className="ml-auto text-xs text-ink-3">{d.payerType}</span>
                </li>
              )
            })}
          </ul>
        </details>
      )}

      {/* Fix 1: forgiveness. A mis-tapped Done can be taken back for a few seconds. */}
      <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center px-4">
        {lastDone && (
          <div
            className="pointer-events-auto flex items-center gap-4 rounded-full bg-ink py-2 pl-5 pr-2 text-sm text-white shadow-[var(--shadow-lift)]"
            onMouseEnter={() => setHoldUndo(true)}
            onMouseLeave={() => setHoldUndo(false)}
            onFocus={() => setHoldUndo(true)}
            onBlur={() => setHoldUndo(false)}
          >
            <span>{lastDone.label}</span>
            <button
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/15 px-4 font-medium hover:bg-white/25"
              onClick={() => { restoreStep(lastDone.dischargeId, lastDone.before); setLastDone(null); setHoldUndo(false) }}
            >
              <Undo2 size={15} aria-hidden /> Undo
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/** Short task names for phone rows, where the full step name would wrap to 4 lines. */
const TASK_SHORT: Record<Step['id'], string> = {
  advised: 'Advised',
  orders: 'Nurse orders',
  summary: 'Discharge summary',
  bill: 'Final bill',
  tpa: 'TPA approval',
  pharmacy: 'Medicines and returns',
  settle: 'Bill settlement',
  gatepass: 'Gate pass',
}

/** Fix 4: the one detail each desk needs to plan its work. */
function deskDetail(d: Discharge, step: Step): string {
  switch (step.id) {
    case 'pharmacy': {
      const parts = []
      if (d.numMedicines > 0) parts.push(`${d.numMedicines} medicines`)
      if (d.hasReturns) parts.push('returns to process')
      return parts.join(' · ') || 'Medicine list not recorded'
    }
    case 'tpa':
      return d.insurer === 'Suraksha Health TPA' ? `${d.insurer} · usually slow` : d.insurer
    case 'bill':
    case 'settle':
      return d.payerType === 'TPA' ? `TPA · ${d.insurer}` : d.payerType
    default:
      return d.payerType
  }
}

function QueueRow({ item, now, onDone }: { item: QueueItem; now: number; onDone: (before: Step) => void }) {
  const { setStatus, setNote } = useStore()
  const { d, step, mins } = item
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setLocalNote] = useState(step.note)
  const noteRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (noteOpen) noteRef.current?.focus() }, [noteOpen])

  const tone = stepTone(d, step, now)
  const shown = tone === 'grey' ? 'blue' : tone
  const isNew = step.status === 'not_started'
  const Icon = STEP_ICON[step.id]
  const limit = limitFor(step.id)

  // Fix 3: the main action plus the one alternative a desk needs most.
  const primary = isNew ? { label: 'Start', to: 'in_progress' as const } : { label: 'Done', to: 'done' as const }
  const secondary = step.status === 'in_progress' ? { label: 'Waiting on someone', to: 'waiting' as const }
    : step.status === 'waiting' ? { label: 'Resume', to: 'in_progress' as const }
    : null

  function act(to: typeof primary.to | 'waiting') {
    if (to === 'done') onDone(step) // remember the step as it was, for Undo
    setStatus(d.id, step.id, to)
  }
  function saveNote() {
    if (note.trim() !== step.note) setNote(d.id, step.id, note.trim())
    setNoteOpen(false)
  }

  return (
    // Phone: bed | step | time on one line, then the buttons underneath.
    // Wider screens: everything on one line with the buttons at the end.
    <li className="card relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 overflow-hidden p-4 pl-5 lg:grid-cols-[auto_minmax(0,1fr)_120px_330px] lg:gap-x-5">
      {/* Coloured left edge, like the event chips in the reference. New work gets a dashed edge. */}
      {isNew
        ? <span className={`absolute inset-y-3 left-0 border-l-4 border-dashed ${TONE[shown].border}`} aria-hidden />
        : <span className={`absolute inset-y-3 left-0 w-1 rounded-r-full ${TONE[shown].fill}`} aria-hidden />}

      {/* Bed: the thing staff say out loud */}
      <a href={`#/discharge/${d.id}`} className="group flex min-h-11 items-center gap-1" aria-label={`Bed ${d.bed}, open discharge details`}>
        <span className="numeral min-w-10 text-[36px]">{d.bed}</span>
        <ChevronRight size={14} className="text-ink-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </a>

      <div className="min-w-0">
        {/* Fix 2: status visible at every size */}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <p className="flex items-start gap-2 text-[15px] font-medium leading-snug">
            <Icon size={16} className={`mt-0.5 shrink-0 ${TONE[shown].text}`} aria-hidden />
            <span className="sm:hidden">{TASK_SHORT[step.id]}</span>
            <span className="hidden sm:inline">{step.name}</span>
          </p>
          <StatusPill status={step.status} tone={isNew ? 'blue' : tone} ready={isNew} />
        </div>
        <p className="mt-1 flex flex-wrap gap-x-1.5 text-xs text-ink-3">
          <span className="whitespace-nowrap font-medium text-ink-2">{deskDetail(d, step)}</span>
          {step.owner
            ? <span className="whitespace-nowrap">· {step.owner}</span>
            : <span className="inline-flex items-center gap-1 whitespace-nowrap font-medium text-st-amber-text">· <UserX size={12} aria-hidden />No owner</span>}
          <span className="hidden whitespace-nowrap tnum sm:inline">· {d.patientId}</span>
        </p>
        {step.note && !noteOpen && <p className="mt-1 text-xs text-ink-2">Note: {step.note}</p>}
      </div>

      <div className="flex flex-col items-end">
        <span className={`text-[22px] font-light tracking-[-0.02em] tnum ${TONE[shown].text}`}>{formatMins(mins)}</span>
        <span className="whitespace-nowrap text-xs text-ink-3">
          {activeWord(tone, mins, limit)}<span className="hidden sm:inline">{limit ? ` · normal ${formatMins(limit)}` : ''}</span>
        </span>
      </div>

      <div className="col-span-3 flex items-center justify-end gap-2 lg:col-span-1">
        <button
          className="grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-inset hover:text-ink"
          aria-label={`Add a note for Bed ${d.bed}`}
          aria-expanded={noteOpen}
          onClick={() => setNoteOpen((o) => !o)}
        >
          <MessageSquarePlus size={18} aria-hidden />
        </button>
        {secondary && (
          <button className="btn btn-ghost whitespace-nowrap" onClick={() => act(secondary.to)}>{secondary.label}</button>
        )}
        <button className="btn btn-primary min-w-[96px]" onClick={() => act(primary.to)}>{primary.label}</button>
      </div>

      {noteOpen && (
        <input
          ref={noteRef}
          value={note}
          onChange={(e) => setLocalNote(e.target.value)}
          onBlur={saveNote}
          onKeyDown={(e) => { if (e.key === 'Enter') saveNote(); if (e.key === 'Escape') { setLocalNote(step.note); setNoteOpen(false) } }}
          placeholder="Short note, e.g. insurer asked for summary copy"
          aria-label={`Note for Bed ${d.bed}`}
          maxLength={120}
          className="col-span-full min-h-11 rounded-full border-0 bg-inset px-4 text-sm placeholder:text-ink-3"
        />
      )}
    </li>
  )
}
