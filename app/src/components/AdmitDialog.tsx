// "Admit patient": a new patient arrives in a free bed. Only what the nurse knows at the door;
// the rest of the card (concern, if-then plan, medicines) is filled in as the shift goes on.
// Uses the browser's built-in <dialog> (focus, Esc, dimmed background), like Start discharge.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { BED_COUNT, freeBeds } from '../lib/beds'
import { CONDITION_WORD } from '../lib/handover'
import { STAFF } from '../lib/meta'
import { useStore } from '../lib/store'
import type { Condition } from '../lib/types'
import { admitPatient } from '../lib/wardOps'

export function AdmitDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { ward, discharges, wardAct } = useStore()
  const beds = freeBeds(ward, discharges)

  const [bed, setBed] = useState(beds[0])
  const [age, setAge] = useState('')
  const [sex, setSex] = useState<'M' | 'F'>('M')
  const [diagnosis, setDiagnosis] = useState('')
  const [doctor, setDoctor] = useState(STAFF['Doctor'][0])
  const [condition, setCondition] = useState<Condition>('stable')
  const [allergy, setAllergy] = useState('')
  const [family, setFamily] = useState('')

  useEffect(() => { ref.current?.showModal() }, [])

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!bed) return
    const id = `PT-${(crypto.randomUUID?.() ?? String(Date.now())).slice(0, 12)}`
    const a = { id, bed, ageSex: `${Number(age)}${sex}`, diagnosis: diagnosis.trim(), doctor, condition, allergy: allergy.trim(), family: family.trim() }
    wardAct((w, c) => admitPatient(w, a, c))
    onClose()
    window.location.hash = `#/patient/${id}`
  }

  const field = 'mt-1.5 block min-h-11 w-full rounded-xl border-0 bg-inset px-3 text-[15px] shadow-[inset_0_0_0_1px_var(--color-line)]'
  const label = 'block text-sm font-medium text-ink-2'

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="admit-title"
      className="card m-auto w-[min(460px,calc(100vw-32px))] p-0 backdrop:bg-[rgb(20_32_56/0.25)] backdrop:backdrop-blur-sm"
    >
      <form onSubmit={submit} className="space-y-5 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="admit-title" className="text-lg font-semibold tracking-[-0.01em]">Admit a patient</h2>
            <p className="text-sm text-ink-3">{beds.length} of {BED_COUNT} beds free</p>
          </div>
          <button type="button" onClick={() => ref.current?.close()} className="grid size-11 place-items-center rounded-full hover:bg-inset" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {beds.length === 0 ? (
          <p className="text-sm text-ink-2">Every bed is taken. A bed frees once a discharge's gate pass is done.</p>
        ) : (
          <>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-3">
              <label className={label}>
                Bed
                <select className={field} value={bed} onChange={(e) => setBed(Number(e.target.value))}>
                  {beds.map((b) => <option key={b} value={b}>Bed {b}</option>)}
                </select>
              </label>
              <label className={label}>
                Age
                <input className={field} type="number" inputMode="numeric" min={16} max={110} required value={age} onChange={(e) => setAge(e.target.value)} />
              </label>
              <fieldset>
                <legend className={label}>Sex</legend>
                <div className="mt-1.5 flex gap-1">
                  {(['M', 'F'] as const).map((s) => (
                    <label key={s} className={`grid min-h-11 w-11 cursor-pointer place-items-center rounded-xl text-sm font-medium ${sex === s ? 'bg-navy text-white' : 'bg-inset text-ink shadow-[inset_0_0_0_1px_var(--color-line)]'}`}>
                      <input type="radio" name="sex" value={s} checked={sex === s} onChange={() => setSex(s)} className="sr-only" />
                      {s}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            <label className={label}>
              Reason for admission
              <input className={field} required maxLength={60} placeholder="e.g. Pneumonia, on IV antibiotics" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
            </label>

            <label className={label}>
              Doctor in charge
              <select className={field} value={doctor} onChange={(e) => setDoctor(e.target.value)}>
                {STAFF['Doctor'].map((d) => <option key={d}>{d}</option>)}
              </select>
            </label>

            <fieldset>
              <legend className={label}>Condition on arrival</legend>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {(['stable', 'watch', 'critical'] as const).map((c) => (
                  <label key={c} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl text-sm font-medium ${condition === c ? 'bg-navy text-white' : 'bg-inset text-ink shadow-[inset_0_0_0_1px_var(--color-line)]'}`}>
                    <input type="radio" name="condition" value={c} checked={condition === c} onChange={() => setCondition(c)} className="sr-only" />
                    {CONDITION_WORD[c]}
                  </label>
                ))}
              </div>
            </fieldset>

            <label className={label}>
              Allergy <span className="font-normal text-ink-3">(leave empty if none known)</span>
              <input className={field} maxLength={40} placeholder="e.g. Penicillin" value={allergy} onChange={(e) => setAllergy(e.target.value)} />
            </label>

            <label className={label}>
              Family or attendant <span className="font-normal text-ink-3">(optional)</span>
              <input className={field} maxLength={80} placeholder="e.g. Wife staying, speaks Hindi" value={family} onChange={(e) => setFamily(e.target.value)} />
            </label>

            <p className="text-xs text-ink-3">A patient ID is generated. No names are stored. You'll land on the new card to add the rest.</p>
          </>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => ref.current?.close()}>Cancel</button>
          {beds.length > 0 && <button type="submit" className="btn btn-primary">Admit</button>}
        </div>
      </form>
    </dialog>
  )
}
