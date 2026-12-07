// One step in the detail screen's vertical timeline (FR2.1, FR2.2):
// who owns it, its status, its timer, one-tap actions and a short note.
import { useState } from 'react'
import { Baby, UserX } from 'lucide-react'
import { babyChecksOpen } from '../lib/handover'
import { STAFF, STEP_ICON, STEP_SHORT } from '../lib/meta'
import { useStore } from '../lib/store'
import { limitFor, DEPENDS_ON, elapsedMin, getStep, isActive, readySince, stepTone } from '../lib/thresholds'
import { clockTime, formatMins } from '../lib/timers'
import type { Discharge, Status, Step } from '../lib/types'
import { StatusPill } from './StatusPill'
import { TONE } from './tone'

// The obvious next move for each status, plus one alternative.
const ACTIONS: Record<Status, { label: string; to: Status; primary?: boolean }[]> = {
  not_started: [{ label: 'Start', to: 'in_progress', primary: true }, { label: 'Mark done', to: 'done' }],
  in_progress: [{ label: 'Mark done', to: 'done', primary: true }, { label: 'Waiting on someone', to: 'waiting' }],
  waiting: [{ label: 'Mark done', to: 'done', primary: true }, { label: 'Resume', to: 'in_progress' }],
  done: [],
  not_needed: [],
}

export function StepRow({ d, step, now, last }: { d: Discharge; step: Step; now: number; last: boolean }) {
  const { setStatus, setOwner, setNote, ward } = useStore()
  // Mother and baby leave together: no gate pass while the baby's checklist is open (the database checks this too).
  const babyHold = step.id === 'gatepass' ? babyChecksOpen(ward, d.id) : null
  const [note, setLocalNote] = useState(step.note)
  const tone = stepTone(d, step, now)
  const active = isActive(d, step)
  const ready = readySince(d, step) != null
  const mins = elapsedMin(d, step, now)
  const limit = limitFor(step.id)
  const Icon = STEP_ICON[step.id]
  const railTone = tone === 'grey' && active ? 'blue' : tone
  // A finished step stays green, but its time turns amber/red if it ran past normal.
  const overBy = mins != null && limit ? mins / limit : 0
  const timeColour = step.status === 'done'
    ? overBy > 2 ? 'text-st-red-text' : overBy > 1 ? 'text-st-amber-text' : 'text-st-green-text'
    : TONE[tone === 'grey' ? 'blue' : tone].text

  if (step.status === 'not_needed') {
    return (
      <li className="relative flex gap-4 pb-4">
        <Rail tone="grey" last={last} dashed><Icon size={16} aria-hidden /></Rail>
        <div className="flex min-h-10 items-center gap-3 text-sm text-ink-3">
          <span className="line-through decoration-ink-3/40">{step.name}</span>
          <StatusPill status="not_needed" tone="grey" />
        </div>
      </li>
    )
  }

  const owners = STAFF[step.ownerRole] ?? []
  const ownerOptions = step.owner && !owners.includes(step.owner) ? [step.owner, ...owners] : owners
  const saveNote = () => { if (note.trim() !== step.note) setNote(d.id, step.id, note.trim()) }

  const ownerSelect = (compact: boolean) => (
    <label className="flex items-center gap-2">
      <span className="sr-only">Owner of {step.name}</span>
      <select
        value={step.owner ?? ''}
        onChange={(e) => setOwner(d.id, step.id, e.target.value || null)}
        className={`min-h-11 rounded-full border-0 px-3 pr-8 text-sm ${
          step.owner ? (compact ? 'bg-transparent text-ink-3 hover:bg-inset' : 'bg-inset text-ink') : 'bg-st-amber-soft font-medium text-st-amber-text'
        }`}
      >
        <option value="">{step.owner ? 'Unassign' : 'No owner · assign'}</option>
        {ownerOptions.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      {!step.owner && <UserX size={14} className="text-st-amber-text" aria-hidden />}
    </label>
  )

  // Can't begin yet: one quiet line saying what it's waiting for. No actions,
  // so the step that actually needs attention stands out. Owner can still be lined up.
  if (step.status === 'not_started' && !ready) {
    const blockers = DEPENDS_ON[step.id]
      .map((id) => getStep(d, id))
      .filter((s) => s.status !== 'done' && s.status !== 'not_needed')
      .map((s) => STEP_SHORT[s.id])
    return (
      <li className="relative flex gap-4 pb-3">
        <Rail tone="grey" last={last} hollow><Icon size={16} aria-hidden /></Rail>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 pt-3 pl-4">
          <h3 className="text-[15px] text-ink-2">{step.name}</h3>
          <span className="text-xs text-ink-3">
            Waiting for {[...blockers, ...(babyHold ? [`baby ${babyHold.baby.bed}'s checklist`] : [])].join(' and ')}
          </span>
          <div className="ml-auto">{ownerSelect(true)}</div>
        </div>
      </li>
    )
  }

  return (
    <li className="relative flex gap-4 pb-5">
      <Rail tone={railTone} last={last} hollow={step.status === 'not_started'}><Icon size={16} aria-hidden /></Rail>

      <div className={`min-w-0 flex-1 rounded-2xl p-4 ${active ? 'bg-white shadow-[inset_0_0_0_1px_var(--color-line)]' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-medium">{step.name}</h3>
            <p className="text-xs text-ink-3">{step.ownerRole}</p>
          </div>
          <StatusPill status={step.status} tone={tone} ready={ready} />
        </div>

        {step.id === 'advised' ? (
          <p className="mt-2 text-sm text-ink-2">{step.owner} · <span className="tnum">{clockTime(d.advisedAt)}</span></p>
        ) : (
          <>
            {/* Facts row: owner, start, timer */}
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              {ownerSelect(false)}
              {step.startedAt && <span className="text-ink-3">Started <span className="tnum text-ink-2">{clockTime(step.startedAt)}</span></span>}
              {mins != null && (
                <span className={`tnum font-medium ${timeColour}`}>
                  {step.status === 'done' ? `Took ${formatMins(mins)}` : `${step.status === 'not_started' ? 'Unclaimed' : 'Open'} ${formatMins(mins)}`}
                  {limit > 0 && <span className="font-normal text-ink-3"> · normal {formatMins(limit)}</span>}
                </span>
              )}
              {step.status === 'done' && (
                <button className="ml-auto min-h-11 rounded-full px-3 text-sm text-ink-3 hover:bg-inset hover:text-ink" onClick={() => setStatus(d.id, step.id, 'in_progress')}>
                  Undo
                </button>
              )}
            </div>
            {step.status === 'done' && step.note && <p className="mt-2 text-sm text-ink-2">Note: {step.note}</p>}

            {/* Actions + note (open steps only, so finished ones stay compact) */}
            {step.status !== 'done' && babyHold && (
              <p className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-st-amber-soft p-3 text-sm text-st-amber-text">
                <Baby size={16} aria-hidden />
                <span>Baby in bed {babyHold.baby.bed} still has {babyHold.open.length} checklist item{babyHold.open.length === 1 ? '' : 's'} open ({babyHold.open.map((t) => t.text).join(', ')}). Both must be complete before the gate pass.</span>
                <a href={`#/patient/${babyHold.baby.id}`} className="font-medium underline underline-offset-2">Open baby's card</a>
              </p>
            )}
            {step.status !== 'done' && <div className="mt-3 flex flex-wrap items-center gap-2">
              {ACTIONS[step.status].filter((a) => !(babyHold && a.to === 'done')).map((a) => (
                <button
                  key={a.label}
                  className={`btn ${a.primary ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setStatus(d.id, step.id, a.to)}
                >
                  {a.label}
                </button>
              ))}
              <input
                value={note}
                onChange={(e) => setLocalNote(e.target.value)}
                onBlur={saveNote}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                placeholder="Add a short note"
                aria-label={`Note for ${step.name}`}
                maxLength={120}
                className="min-h-11 min-w-[180px] flex-1 rounded-full border-0 bg-inset px-4 text-sm placeholder:text-ink-3"
              />
            </div>}
          </>
        )}
      </div>
    </li>
  )
}

function Rail({ tone, last, hollow, dashed, children }: {
  tone: keyof typeof TONE; last: boolean; hollow?: boolean; dashed?: boolean; children: React.ReactNode
}) {
  return (
    <div className="relative flex w-10 shrink-0 justify-center">
      {!last && <span className={`absolute top-10 bottom-0 w-px ${dashed ? 'border-l border-dashed border-st-grey' : 'bg-line'}`} />}
      <span
        className={`relative mt-3 grid size-10 place-items-center rounded-xl ${
          hollow ? `border-2 ${TONE[tone].border} bg-white ${TONE[tone].text}` : `${TONE[tone].soft} ${TONE[tone].text}`
        }`}
      >
        {children}
      </span>
    </div>
  )
}
