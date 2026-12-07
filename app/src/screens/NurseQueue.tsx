// My queue for a nurse (M11): the handover tasks they own, due-soonest first, plus tasks
// nobody owns yet, which they can take with one tap. Doses and checks stay on each card.
import { CheckCircle2, ChevronRight, Inbox, UserPlus } from 'lucide-react'
import { DueChip } from '../components/HandoverBits'
import { isOverdue } from '../lib/handover'
import { myTasks, unownedTasks } from '../lib/queue'
import { useStore } from '../lib/store'
import type { Task } from '../lib/types'
import { setTaskDone, setTaskOwner } from '../lib/wardOps'

export function NurseQueue({ now }: { now: number }) {
  const { ward, wardAct, actingAs } = useStore()
  const mine = myTasks(ward, actingAs)
  const free = unownedTasks(ward)
  const late = mine.filter((t) => isOverdue(t, now)).length
  const bedOf = (t: Task) => ward.patients.find((p) => p.id === t.patientId)?.bed ?? '?'

  const summary = mine.length === 0
    ? 'Nothing assigned to you right now.'
    : `${mine.length} task${mine.length === 1 ? '' : 's'} assigned to you${late ? `, ${late} past due` : ''}.`

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section>
        <span className="tick-label text-ink-2" style={{ ['--tick' as string]: 'var(--color-navy)' }}>My queue · {actingAs}</span>
        <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em]">{mine.length === 0 ? 'All clear' : 'Your tasks'}</h1>
        <p className="mt-1 text-[15px] text-ink-2" aria-live="polite">
          {summary}
          {free.length > 0 && <span className="font-medium text-st-amber-text"> {free.length} task{free.length === 1 ? ' has' : 's have'} no owner.</span>}
        </p>
      </section>

      {mine.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-st-green-soft text-st-green-text"><Inbox size={22} aria-hidden /></span>
          <p className="text-[15px] font-medium">No tasks assigned to you.</p>
          <p className="text-sm text-ink-3">Tasks you add on a patient card, or take from “No owner yet”, show up here.</p>
        </div>
      ) : (
        <ol className="card divide-y divide-line px-2 sm:px-4" aria-label="Your tasks, soonest due first">
          {mine.map((t) => (
            <li key={t.id} className="flex items-center gap-2 py-2">
              <button className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-inset" aria-label={`Mark done: ${t.text}, bed ${bedOf(t)}`}
                onClick={() => wardAct((w, c) => setTaskDone(w, t.id, true, c))}>
                <span className="size-5 rounded-md shadow-[inset_0_0_0_2px_var(--color-ink-3)]" />
              </button>
              <a href={`#/patient/${t.patientId}`} className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 hover:text-navy">
                <span className="w-10 text-lg font-light tnum">{bedOf(t)}</span>
                <span className="min-w-0 flex-1 text-[15px]">{t.text}</span>
                {t.dueAt != null ? <DueChip at={t.dueAt} now={now} /> : <span className="text-xs text-ink-3">No due time</span>}
                <ChevronRight size={16} className="text-ink-3" aria-hidden />
              </a>
            </li>
          ))}
        </ol>
      )}

      {free.length > 0 && (
        <section aria-labelledby="free-title">
          <h2 id="free-title" className="text-base font-semibold">No owner yet</h2>
          <p className="text-sm text-ink-3">Take one and it moves to your list.</p>
          <ul className="card mt-2 divide-y divide-line px-4">
            {free.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <a href={`#/patient/${t.patientId}`} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 hover:text-navy">
                  <span className="w-10 text-lg font-light tnum">{bedOf(t)}</span>
                  <span className="min-w-0 flex-1 text-[15px]">{t.text}</span>
                </a>
                {t.dueAt != null && <DueChip at={t.dueAt} now={now} />}
                <button className="btn btn-ghost" onClick={() => wardAct((w) => setTaskOwner(w, t.id, actingAs))}>
                  <UserPlus size={15} aria-hidden /> Take it
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="flex items-center gap-2 text-xs text-ink-3"><CheckCircle2 size={14} aria-hidden /> Medicine doses and watch items stay on each patient card.</p>
    </div>
  )
}
