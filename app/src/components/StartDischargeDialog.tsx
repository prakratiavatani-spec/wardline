// FR1.6: "Start discharge" form. Uses the browser's built-in <dialog>, which handles
// focus, the Esc key and the dimmed background for us.
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { insurerFor, PAYERS, STAFF, TPA_INSURERS } from '../lib/meta'
import { useStore } from '../lib/store'
import { isComplete } from '../lib/thresholds'
import { linkDischarge } from '../lib/wardOps'
import type { PayerType } from '../lib/types'

export function StartDischargeDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { discharges, startDischarge, ward, wardAct } = useStore()
  // Only patients on the ward who aren't already going home. Their card gets tied to this discharge.
  const busyBeds = new Set(discharges.filter((d) => !isComplete(d)).map((d) => String(d.bed)))
  const patients = ward.patients.filter((p) => !p.motherId && !busyBeds.has(String(p.bed)))
    .sort((a, b) => Number(a.bed) - Number(b.bed))

  const [pid, setPid] = useState(patients[0]?.id ?? '')
  const patient = patients.find((p) => p.id === pid)
  const [payer, setPayer] = useState<PayerType>('Cash')
  const [insurer, setInsurer] = useState(TPA_INSURERS[0])
  const [doctor, setDoctor] = useState(patients[0]?.doctor && STAFF['Doctor'].includes(patients[0].doctor) ? patients[0].doctor : STAFF['Doctor'][0])

  useEffect(() => { ref.current?.showModal() }, [])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!patient) return
    const id = startDischarge({ bed: Number(patient.bed), payerType: payer, insurer: insurerFor(payer, insurer), doctor,
      patientId: patient.patientId, age: parseInt(patient.ageSex) || 0 })
    wardAct((w) => linkDischarge(w, patient.id, id))
    onClose()
    window.location.hash = `#/discharge/${id}`
  }

  const field = 'mt-1.5 block min-h-11 w-full rounded-xl border-0 bg-inset px-3 text-[15px] shadow-[inset_0_0_0_1px_var(--color-line)]'

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="start-title"
      className="card m-auto w-[min(440px,calc(100vw-32px))] p-0 backdrop:bg-[rgb(20_32_56/0.25)] backdrop:backdrop-blur-sm"
    >
      <form onSubmit={submit} className="space-y-5 p-6">
        <div className="flex items-center justify-between">
          <h2 id="start-title" className="text-lg font-semibold tracking-[-0.01em]">Start a discharge</h2>
          <button type="button" onClick={() => ref.current?.close()} className="grid size-11 place-items-center rounded-full hover:bg-inset" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <label className="block text-sm font-medium text-ink-2">
          Patient
          <select className={field} value={pid} onChange={(e) => {
            setPid(e.target.value)
            const d = patients.find((p) => p.id === e.target.value)?.doctor
            if (d && STAFF['Doctor'].includes(d)) setDoctor(d)
          }}>
            {patients.map((p) => <option key={p.id} value={p.id}>Bed {p.bed} · {p.ageSex} · {p.diagnosis}</option>)}
          </select>
        </label>
        {patients.length === 0 && <p className="text-sm text-ink-3">Everyone on the ward is already going home.</p>}

        <fieldset>
          <legend className="text-sm font-medium text-ink-2">Payer type</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {PAYERS.map((p) => (
              <label key={p} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-xl text-sm font-medium transition-colors ${payer === p ? 'bg-navy text-white' : 'bg-inset text-ink shadow-[inset_0_0_0_1px_var(--color-line)]'}`}>
                <input type="radio" name="payer" value={p} checked={payer === p} onChange={() => setPayer(p)} className="sr-only" />
                {p}
              </label>
            ))}
          </div>
          {(payer === 'TPA' || payer === 'Govt scheme') && (
            <p className="mt-2 text-xs text-ink-3">Adds the insurance / TPA approval step.</p>
          )}
        </fieldset>

        {payer === 'TPA' && (
          <label className="block text-sm font-medium text-ink-2">
            Insurer
            <select className={field} value={insurer} onChange={(e) => setInsurer(e.target.value)}>
              {TPA_INSURERS.map((i) => <option key={i}>{i}</option>)}
            </select>
          </label>
        )}

        <label className="block text-sm font-medium text-ink-2">
          Advised by
          <select className={field} value={doctor} onChange={(e) => setDoctor(e.target.value)}>
            {STAFF['Doctor'].map((d) => <option key={d}>{d}</option>)}
          </select>
        </label>

        <p className="text-xs text-ink-3">When the gate pass is done, the patient leaves the ward lists and the bed shows as free.</p>

        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => ref.current?.close()}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!patient}>Start discharge</button>
        </div>
      </form>
    </dialog>
  )
}
