// Voice note (M10). Speak or type a quick update in Hinglish → see it sorted into a draft →
// fix anything marked "Please check" → Save note. Nothing is saved before Save.
// Speech-to-text is the browser's own (free, "basic accuracy"); the audio is never stored by
// Wardline. The sorting is simple rules (lib/voiceDraft.ts): no AI, no diagnoses, no doses added.
import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CheckCircle2, Keyboard, Mic, Plus, Sparkles, Square, Trash2, X } from 'lucide-react'
import { CONDITION_WORD } from '../lib/handover'
import { useStore } from '../lib/store'
import { clockTime } from '../lib/timers'
import type { Condition, Patient } from '../lib/types'
import { dueFromClock, placeUnsorted, SAMPLE_NOTES, sortNote, type Target, type VoiceDraft } from '../lib/voiceDraft'
import { saveNote } from '../lib/wardOps'

// The browser's speech recogniser (Chrome, Edge, Safari). Not in TypeScript's built-in types yet.
interface Recogniser {
  lang: string; continuous: boolean; interimResults: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void; abort(): void
}
type RecogniserClass = new () => Recogniser
const Speech: RecogniserClass | undefined =
  (window as unknown as { SpeechRecognition?: RecogniserClass; webkitSpeechRecognition?: RecogniserClass }).SpeechRecognition
  ?? (window as unknown as { webkitSpeechRecognition?: RecogniserClass }).webkitSpeechRecognition

const MAX_SECONDS = 120
type Stage = 'idle' | 'recording' | 'typing' | 'review'

export function VoiceNote({ p }: { p: Patient }) {
  const { wardAct, actingAs } = useStore()
  const [stage, setStage] = useState<Stage>('idle')
  const [text, setText] = useState('')          // what was said (finished words)
  const [interim, setInterim] = useState('')    // words still being recognised
  const [seconds, setSeconds] = useState(0)
  const [viaVoice, setViaVoice] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [draft, setDraft] = useState<VoiceDraft | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const rec = useRef<Recogniser | null>(null)
  const finalText = useRef('')

  // Stop listening if the nurse leaves the card mid-recording.
  useEffect(() => () => rec.current?.abort(), [])
  useEffect(() => {
    if (stage !== 'recording') return
    const t = window.setInterval(() => setSeconds((s) => {
      if (s + 1 >= MAX_SECONDS) rec.current?.stop()
      return s + 1
    }), 1000)
    return () => clearInterval(t)
  }, [stage])

  function reset() {
    rec.current?.abort()
    setStage('idle'); setText(''); setInterim(''); setSeconds(0); setDraft(null); setProblem(null); setViaVoice(false)
    finalText.current = ''
  }

  function startRecording() {
    setSaved(null); setProblem(null)
    if (!Speech || !navigator.onLine) {
      setProblem('Voice not available here, please type.')
      setStage('typing')
      return
    }
    const r = new Speech()
    r.lang = 'en-IN' // gives Hinglish in Latin letters, which the sorter reads
    r.continuous = true
    r.interimResults = true
    finalText.current = ''
    r.onresult = (e) => {
      let live = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) finalText.current = `${finalText.current} ${res[0].transcript}`.trim()
        else live += res[0].transcript
      }
      setText(finalText.current)
      setInterim(live)
    }
    r.onerror = (e) => {
      setProblem(e.error === 'not-allowed' || e.error === 'service-not-allowed'
        ? 'The microphone is blocked. Allow it from the address bar, or type the note instead.'
        : e.error === 'no-speech' ? "Didn't hear anything. Try again, or type the note." : 'Voice not available, please type.')
    }
    r.onend = () => {
      setInterim('')
      rec.current = null
      setStage('typing') // always land on the editable text, so nothing said is lost
      if (finalText.current) setViaVoice(true)
    }
    rec.current = r
    setSeconds(0); setText(''); setStage('recording')
    try { r.start() } catch { setProblem('Voice not available, please type.'); setStage('typing') }
  }

  function sort(from = text) {
    if (!from.trim()) return
    setDraft(sortNote(from, Date.now()))
    setStage('review')
  }

  function save() {
    if (!draft) return
    const now = Date.now()
    const d = placeUnsorted(draft, now)
    wardAct((w, c) => saveNote(w, p.id, {
      concern: d.concern.trim() || null,
      actions: d.actions.map((a) => a.trim()).filter(Boolean),
      tasks: d.tasks.filter((t) => t.text.trim()).map((t) => ({ text: t.text.trim(), dueAt: dueFromClock(t.time, now) })),
      condition: d.condition,
      family: d.family.trim() || null,
      viaVoice,
    }, c))
    setSaved(`Saved${viaVoice ? ' · via voice' : ''} · confirmed by ${actingAs} · ${clockTime(now)}`)
    reset()
  }

  const field = 'min-h-11 w-full rounded-xl bg-white px-3 text-[15px] shadow-[inset_0_0_0_1px_var(--color-line)]'

  return (
    <section className="card p-5 sm:p-6" aria-labelledby="vn-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="vn-title" className="flex items-center gap-2 text-base font-semibold"><span className="text-ink-3"><Mic size={16} aria-hidden /></span>Quick update</h2>
        <span className="text-xs text-ink-3">Speak or type in Hinglish. Nothing is saved until you press Save.</span>
      </div>

      <div aria-live="polite">
        {saved && stage === 'idle' && (
          <p className="mt-3 flex items-center gap-2 text-sm font-medium text-st-green-text"><CheckCircle2 size={16} className="shrink-0" aria-hidden /> {saved}</p>
        )}
        {problem && (
          <p className="mt-3 flex items-center gap-2 rounded-xl bg-st-amber-soft p-3 text-sm text-st-amber-text"><AlertCircle size={16} className="shrink-0" aria-hidden /> {problem}</p>
        )}
      </div>

      {stage === 'idle' && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={startRecording}><Mic size={16} aria-hidden /> Record voice note</button>
            <button className="btn btn-ghost" onClick={() => { setSaved(null); setStage('typing') }}><Keyboard size={16} aria-hidden /> Type instead</button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-3">Try a sample:</span>
            {SAMPLE_NOTES.map((s) => (
              <button key={s.label} className="min-h-11 rounded-full bg-inset px-3 text-ink-2 hover:text-ink"
                onClick={() => { setSaved(null); setText(s.text); setViaVoice(true); sort(s.text) }}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {stage === 'recording' && (
        <div className="mt-3 space-y-3">
          <div className="flex items-center gap-3">
            <span className="relative flex size-3"><span className="absolute inline-flex size-full animate-ping rounded-full bg-st-red-text opacity-60 motion-reduce:animate-none" /><span className="relative inline-flex size-3 rounded-full bg-st-red-text" /></span>
            <span className="text-sm font-medium">Listening</span>
            <span className="tnum text-sm text-ink-3">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} / 2:00</span>
            <span className="text-xs text-ink-3">· basic accuracy</span>
            <button className="btn btn-primary ml-auto" onClick={() => rec.current?.stop()}><Square size={14} aria-hidden /> Stop</button>
          </div>
          <p className="min-h-16 rounded-xl bg-inset p-3 text-[15px]">
            {text}{interim && <span className="text-ink-3"> {interim}</span>}
            {!text && !interim && <span className="text-ink-3">Start speaking. For example: “Dr. Pillai ko call kiya, 10 baje CBC bhejna hai.”</span>}
          </p>
        </div>
      )}

      {stage === 'typing' && (
        <div className="mt-3 space-y-2">
          <label className="block text-xs font-medium text-ink-3">{viaVoice ? 'What you said (fix any words it misheard)' : 'Your note'}
            <textarea className={`${field} mt-1 min-h-28 py-2.5`} value={text} onChange={(e) => setText(e.target.value)} autoFocus
              placeholder="Platelet kam hai. Dr. Pillai ko call kiya. 10 baje platelet count bhejna hai." />
          </label>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={!text.trim()} onClick={() => sort()}><Sparkles size={16} aria-hidden /> Sort into a draft</button>
            <button className="btn btn-ghost" onClick={reset}>Discard</button>
          </div>
        </div>
      )}

      {stage === 'review' && draft && (
        <Review draft={draft} setDraft={setDraft} text={text} current={p.condition} currentConcern={p.concern}
          onBack={() => setStage('typing')} onDiscard={reset} onSave={save} field={field} />
      )}
    </section>
  )
}

// ── The draft, for the nurse to check ─────────────────────────────────────

const PLACE: { to: Target; label: string }[] = [
  { to: 'skip', label: 'Leave out' }, { to: 'concern', label: 'Key concern' }, { to: 'action', label: 'Done' },
  { to: 'task', label: 'New task' }, { to: 'family', label: 'Family note' },
]

function Review({ draft, setDraft, text, current, currentConcern, onBack, onDiscard, onSave, field }: {
  draft: VoiceDraft; setDraft: (d: VoiceDraft) => void; text: string; current: Condition; currentConcern: string
  onBack: () => void; onDiscard: () => void; onSave: () => void; field: string
}) {
  const set = (patch: Partial<VoiceDraft>) => setDraft({ ...draft, ...patch })
  const checks = (draft.concernCheck ? 1 : 0) + (draft.conditionCheck ? 1 : 0) + draft.tasks.filter((t) => t.check).length + draft.unsorted.length
  const empty = !draft.concern && !draft.actions.length && !draft.tasks.length && !draft.condition && !draft.family && draft.unsorted.every((u) => u.to === 'skip')

  return (
    <div className="mt-3 space-y-4">
      <details className="rounded-xl bg-inset px-3 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center text-ink-2">What you said</summary>
        <p className="pb-3 text-ink">{text}</p>
      </details>

      <p className="flex items-center gap-2 text-sm text-ink-2">
        <AlertCircle size={16} className="shrink-0 text-ink-3" aria-hidden />
        <span>A draft from your own words, sorted by simple rules. {checks > 0 ? <strong className="font-semibold text-st-amber-text">{checks} thing{checks === 1 ? '' : 's'} to check.</strong> : 'Check it before saving.'}</span>
      </p>

      <Field label="Condition" check={draft.conditionCheck}>
        <select className={field} aria-label="Condition" value={draft.condition ?? ''} onChange={(e) => set({ condition: (e.target.value || null) as Condition | null, conditionCheck: false })}>
          <option value="">No change (now {CONDITION_WORD[current]})</option>
          {(['stable', 'watch', 'critical'] as Condition[]).map((c) => <option key={c} value={c}>{CONDITION_WORD[c]}</option>)}
        </select>
      </Field>

      <Field label="Key concern" check={draft.concernCheck} hint={draft.concern && currentConcern ? `Replaces: “${currentConcern}”` : undefined}>
        <input className={field} aria-label="Key concern" value={draft.concern} placeholder="No new concern" onChange={(e) => set({ concern: e.target.value, concernCheck: false })} />
      </Field>

      <Field label="Done" check={false}>
        <ul className="space-y-1.5">
          {draft.actions.map((a, i) => (
            <li key={i} className="flex gap-2">
              <input className={field} value={a} aria-label={`Done ${i + 1}`} onChange={(e) => set({ actions: draft.actions.map((x, j) => (j === i ? e.target.value : x)) })} />
              <IconButton label={`Remove: ${a}`} onClick={() => set({ actions: draft.actions.filter((_, j) => j !== i) })} />
            </li>
          ))}
          {draft.actions.length === 0 && <li className="text-sm text-ink-3">Nothing recorded as done.</li>}
        </ul>
      </Field>

      <Field label="New tasks" check={false}>
        <ul className="space-y-2">
          {draft.tasks.map((t) => (
            <li key={t.id} className={`rounded-xl p-2 ${t.check ? 'bg-st-amber-soft' : 'bg-inset'}`}>
              <div className="flex flex-wrap gap-2">
                <input className={`${field.replace('w-full', '')} min-w-[160px] flex-1`} value={t.text} aria-label="Task"
                  onChange={(e) => set({ tasks: draft.tasks.map((x) => (x.id === t.id ? { ...x, text: e.target.value } : x)) })} />
                <input className={`${field.replace('w-full', '')} tnum w-36 shrink-0`} type="time" value={t.time} aria-label={`Due time for ${t.text}`}
                  onChange={(e) => set({ tasks: draft.tasks.map((x) => (x.id === t.id ? { ...x, time: e.target.value, check: false } : x)) })} />
                <IconButton label={`Remove task: ${t.text}`} onClick={() => set({ tasks: draft.tasks.filter((x) => x.id !== t.id) })} />
              </div>
              {t.check && <p className="mt-1 px-1 text-xs font-medium text-st-amber-text">Please check the time{t.time ? '' : ': none was said'}.</p>}
            </li>
          ))}
        </ul>
        <button className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-navy"
          onClick={() => set({ tasks: [...draft.tasks, { id: `new${Date.now()}`, text: '', time: '', check: false }] })}>
          <Plus size={15} aria-hidden /> Add a task
        </button>
      </Field>

      {draft.family && (
        <Field label="Family note (added)" check={false}>
          <input className={field} aria-label="Family note" value={draft.family} onChange={(e) => set({ family: e.target.value })} />
        </Field>
      )}

      {draft.unsorted.length > 0 && (
        <Field label="Please check: where does this go?" check>
          <ul className="space-y-2">
            {draft.unsorted.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-st-amber-soft p-2">
                <span className="min-w-0 flex-1 px-1 text-[15px]">{u.text}</span>
                <select className="min-h-11 rounded-xl bg-white px-3 text-sm shadow-[inset_0_0_0_1px_var(--color-line)]" value={u.to} aria-label={`Where to put: ${u.text}`}
                  onChange={(e) => set({ unsorted: draft.unsorted.map((x) => (x.id === u.id ? { ...x, to: e.target.value as Target } : x)) })}>
                  {PLACE.map((o) => <option key={o.to} value={o.to}>{o.label}</option>)}
                </select>
              </li>
            ))}
          </ul>
        </Field>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <button className="btn btn-primary" disabled={empty} onClick={onSave}><CheckCircle2 size={16} aria-hidden /> Save note</button>
        <button className="btn btn-ghost" onClick={onBack}>Edit what I said</button>
        <button className="btn btn-ghost ml-auto" onClick={onDiscard}><Trash2 size={15} aria-hidden /> Discard</button>
      </div>
    </div>
  )
}

function Field({ label, check, hint, children }: { label: string; check: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 flex flex-wrap items-center gap-2 text-xs font-medium text-ink-3">
        {label}
        {check && <span className="rounded-full bg-st-amber-soft px-2 py-0.5 font-semibold text-st-amber-text">Please check</span>}
      </p>
      {children}
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  )
}

function IconButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-white hover:text-ink" aria-label={label} onClick={onClick}>
      <X size={16} aria-hidden />
    </button>
  )
}
