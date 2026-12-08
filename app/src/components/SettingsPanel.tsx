// Settings: ward name, overall target, normal time per step, shifts, and reset demo data.
// Changes are drafted here and only applied on Save, so a half-typed number never
// turns the whole board red.
import { useEffect, useRef, useState } from 'react'
import { RotateCcw, X } from 'lucide-react'
import { STEP_SHORT } from '../lib/meta'
import { useStore } from '../lib/store'
import { DEFAULT_SETTINGS, DEFAULT_SHIFTS, type Settings, type ShiftSettings } from '../lib/thresholds'
import { SHIFT_LABEL, SHIFT_ORDER } from '../lib/handover'
import type { StepId } from '../lib/types'

const EDITABLE: StepId[] = ['orders', 'summary', 'bill', 'tpa', 'pharmacy', 'settle', 'gatepass']

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { settings, saveSettings, resetDemo, ward } = useStore()
  // The paediatrician setting only matters on a ward with newborns.
  const hasBabies = ward.patients.some((p) => p.motherId)
  const [draft, setDraft] = useState<Settings>(settings)
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetDone, setResetDone] = useState(false)

  useEffect(() => { ref.current?.showModal() }, [])

  const sh = draft.shifts ?? DEFAULT_SHIFTS
  const setShift = (patch: Partial<ShiftSettings>) => setDraft((d) => ({ ...d, shifts: { ...(d.shifts ?? DEFAULT_SHIFTS), ...patch } }))
  const setLimit = (id: StepId, v: number) => setDraft((d) => ({ ...d, thresholds: { ...d.thresholds, [id]: v } }))
  // One plain message per field that can't be saved yet, shown right under that field.
  const errors: Record<string, string> = {}
  if (draft.wardName.trim() === '') errors.ward = 'Enter a ward name'
  if (!(draft.targetMin >= 30)) errors.target = 'At least 30 minutes'
  for (const id of EDITABLE) if (!(draft.thresholds[id] >= 5)) errors[id] = 'At least 5 minutes'
  for (const id of SHIFT_ORDER) {
    if (!/^\d{2}:\d{2}$/.test(sh[id])) errors[`time-${id}`] = 'Pick a time'
    if (sh.roster[id].trim() === '') errors[`nurse-${id}`] = 'Enter a name'
  }
  if (!(sh.morning < sh.evening && sh.evening < sh.night)) errors['time-order'] = 'Morning, evening and night must start in that order'
  if (!(sh.paedReviewHours >= 1)) errors.paed = 'At least 1 hour'
  const valid = Object.keys(errors).length === 0

  function save(e: React.FormEvent) {
    e.preventDefault()
    if (!valid) return
    saveSettings({ ...draft, wardName: draft.wardName.trim(), shifts: { ...sh, roster: { morning: sh.roster.morning.trim(), evening: sh.roster.evening.trim(), night: sh.roster.night.trim() } } })
    ref.current?.close()
  }

  const field = 'mt-1.5 block min-h-11 w-full rounded-xl border-0 bg-inset px-3 text-[15px] tnum shadow-[inset_0_0_0_1px_var(--color-line)]'

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="settings-title"
      className="card m-auto max-h-[calc(100vh-32px)] w-[min(560px,calc(100vw-32px))] overflow-y-auto p-0 backdrop:bg-[rgb(20_32_56/0.25)] backdrop:backdrop-blur-sm"
    >
      <form onSubmit={save} className="space-y-6 p-6">
        <div className="flex items-center justify-between">
          <h2 id="settings-title" className="text-lg font-semibold tracking-[-0.01em]">Settings</h2>
          <button type="button" onClick={() => ref.current?.close()} className="grid size-11 place-items-center rounded-full hover:bg-inset" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-ink-2">
            Ward name
            <input className={field} value={draft.wardName} maxLength={40}
              aria-invalid={!!errors.ward} aria-describedby={errors.ward ? 'err-ward' : undefined}
              onChange={(e) => setDraft({ ...draft, wardName: e.target.value })} />
            <FieldError id="err-ward" text={errors.ward} />
          </label>
          <label className="block text-sm font-medium text-ink-2">
            Overall target (minutes)
            <input className={field} type="number" min={30} max={720} step={15} value={draft.targetMin}
              aria-invalid={!!errors.target} aria-describedby={errors.target ? 'err-target' : undefined}
              onChange={(e) => setDraft({ ...draft, targetMin: Number(e.target.value) })} />
            <FieldError id="err-target" text={errors.target} />
          </label>
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-ink-2">Normal time per step (minutes)</legend>
          <p className="mt-1 text-xs text-ink-3">A step turns amber past this time and red past double. Defaults are placeholders until nurse interviews.</p>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {EDITABLE.map((id) => (
              <label key={id} className="block text-xs font-medium text-ink-3">
                {STEP_SHORT[id]}
                <input className={field} type="number" min={5} max={600} step={5} value={draft.thresholds[id]}
                  aria-invalid={!!errors[id]} aria-describedby={errors[id] ? `err-${id}` : undefined}
                  onChange={(e) => setLimit(id, Number(e.target.value))} />
                <FieldError id={`err-${id}`} text={errors[id]} />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-sm font-medium text-ink-2">Shifts and handover</legend>
          <p className="mt-1 text-xs text-ink-3">When each shift starts and who is in charge. The handover is from one shift's nurse to the next.</p>
          <div className="mt-3 space-y-3">
            {SHIFT_ORDER.map((id) => (
              <div key={id} className="grid grid-cols-[96px_1fr] gap-3">
                <label className="block text-xs font-medium text-ink-3">
                  {SHIFT_LABEL[id]} starts
                  <input className={field} type="time" value={sh[id]} aria-invalid={!!errors[`time-${id}`]}
                    onChange={(e) => setShift({ [id]: e.target.value } as Partial<ShiftSettings>)} />
                  <FieldError id={`err-time-${id}`} text={errors[`time-${id}`]} />
                </label>
                <label className="block text-xs font-medium text-ink-3">
                  Nurse in charge
                  <input className={field} value={sh.roster[id]} maxLength={40} aria-invalid={!!errors[`nurse-${id}`]}
                    onChange={(e) => setShift({ roster: { ...sh.roster, [id]: e.target.value } })} />
                  <FieldError id={`err-nurse-${id}`} text={errors[`nurse-${id}`]} />
                </label>
              </div>
            ))}
            <FieldError id="err-time-order" text={errors['time-order']} />
            {hasBabies && <label className="block text-xs font-medium text-ink-3 sm:w-1/2">
              Flag a baby's paediatrician review after (hours)
              <input className={field} type="number" min={1} max={72} value={sh.paedReviewHours} aria-invalid={!!errors.paed}
                aria-describedby={errors.paed ? 'err-paed' : undefined}
                onChange={(e) => setShift({ paedReviewHours: Number(e.target.value) })} />
              <FieldError id="err-paed" text={errors.paed} />
            </label>}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" className="min-h-11 text-sm text-ink-3 hover:text-ink" onClick={() => setDraft(DEFAULT_SETTINGS)}>
            Restore default settings
          </button>
          <div className="flex items-center gap-2">
            {!valid && <span className="text-xs text-ink-3">Fix the fields marked above to save.</span>}
            <button type="button" className="btn btn-ghost" onClick={() => ref.current?.close()}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={!valid}>Save</button>
          </div>
        </div>

        {/* Reset demo data: asks once, inline, because it throws away every change made today. */}
        <div className="border-t border-line pt-5">
          <h3 className="text-sm font-semibold">Demo data</h3>
          <p className="mt-1 text-xs text-ink-3">Puts today's discharges back to the starting demo, with timers from now, and shows the first-time guide again. Your settings stay.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2" aria-live="polite">
            {resetDone ? (
              <span className="text-sm font-medium text-st-green-text">Demo data reset.</span>
            ) : confirmReset ? (
              <>
                <span className="text-sm text-ink-2">This undoes every change made in the demo.</span>
                <button type="button" className="btn bg-st-red-text text-white" onClick={() => { resetDemo(); setConfirmReset(false); setResetDone(true) }}>
                  Yes, reset
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(false)}>Keep my changes</button>
              </>
            ) : (
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmReset(true)}>
                <RotateCcw size={15} aria-hidden /> Reset demo data
              </button>
            )}
          </div>
        </div>
      </form>
    </dialog>
  )
}

/** A short red note under a field that can't be saved yet. Text plus colour, never colour alone. */
function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) return null
  return <span id={id} className="mt-1 block text-xs font-medium text-st-red-text">{text}</span>
}
