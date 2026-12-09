// Screen H1: the handover board. One row per patient, so the incoming nurse can see who is
// Critical, what is overdue and what isn't acknowledged yet, without opening a single card.
import { useState } from 'react'
import { AlertCircle, ArrowRightLeft, Baby, CheckCircle2, ChevronRight, CircleDashed, ClipboardCheck, History, ListChecks, Printer, TriangleAlert, UserPlus } from 'lucide-react'
import { AdmitDialog } from '../components/AdmitDialog'
import { BabyLink, ConditionPill, DueChip, FlagChips } from '../components/HandoverBits'
import { BED_COUNT, freeBeds } from '../lib/beds'
import {
  activeHandover, babyOf, criticalItems, dosesNeedingAttention, handoverSummary, itemFor, motherOf,
  openTasks, overdueTasks, paedReviewOverdue, SHIFT_LABEL, shiftAt, sortForHandover, watchOverdue,
} from '../lib/handover'
import { useHandoverMode, type HandoverMode } from '../lib/handoverMode'
import { isNurse, STEP_SHORT } from '../lib/meta'
import { useStore } from '../lib/store'
import { bottleneck, isComplete } from '../lib/thresholds'
import { clockTime } from '../lib/timers'
import type { Handover, Patient, WardData } from '../lib/types'
import { markAllReady, startHandover } from '../lib/wardOps'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'critical', label: 'Critical' },
  { id: 'unacked', label: 'Not acknowledged' },
  { id: 'overdue', label: 'Has overdue tasks' },
  { id: 'discharging', label: 'Discharging today' },
] as const
type FilterId = (typeof FILTERS)[number]['id']

function overdueCount(w: WardData, p: Patient, now: number) {
  return overdueTasks(w, p, now).length + dosesNeedingAttention(w, p, now).overdue.length + watchOverdue(w, p, now).length
}

export function HandoverBoard({ now }: { now: number }) {
  const { ward, wardAct, role, actingAs, discharges } = useStore()
  const h = activeHandover(ward, now)
  const [mode, setMode] = useHandoverMode(h, actingAs)
  const [filter, setFilter] = useState<FilterId>('all')
  const canEdit = isNurse(role)
  const shift = shiftAt(now)

  if (ward.patients.length === 0) {
    return <Empty title="No patients on the ward" body="When patients are admitted, their handover cards appear here." />
  }

  // First handover of the shift: nothing to show until someone opens it.
  if (!h) {
    return (
      <div className="space-y-6">
        <Title />
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-navy-soft text-navy"><ClipboardCheck size={22} aria-hidden /></span>
          <p className="text-[15px] font-medium">{shift.label} → {SHIFT_LABEL[shift.next]} handover hasn't started</p>
          <p className="max-w-md text-sm text-ink-3">
            Start it when you begin getting cards ready. {shift.nurse} hands over to {shift.nextNurse} at {clockTime(shift.end)}.
          </p>
          {canEdit && (
            <button className="btn btn-primary mt-1" onClick={() => wardAct((w, c) => startHandover(w, shift.nurse, shift.nextNurse, c))}>
              Start handover
            </button>
          )}
        </div>
      </div>
    )
  }

  const sum = handoverSummary(ward, h, now)
  const done = h.completedAt != null
  const all = sortForHandover(ward, now)
  const dischargingIds = new Set(discharges.filter((d) => !isComplete(d)).map((d) => d.id))
  const shown = all.filter((p) => matchesWith(filter, p))
  const from = SHIFT_LABEL[h.shift]
  const to = SHIFT_LABEL[nextOf(h)]
  const notReady = sum.total - sum.ready

  return (
    <div className="space-y-6">
      <Title />

      {/* The sentence, then the bar */}
      <section className="card p-5 sm:p-6" aria-labelledby="ho-sum">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id="ho-sum" className="text-[17px] font-semibold tracking-[-0.01em]" aria-live="polite">
              {done
                ? <>Handover complete · <span className="tnum">{clockTime(h.completedAt!)}</span> · {h.outgoing} → {h.incoming}</>
                : <>{from} → {to} handover: <span className="tnum">{sum.acked} of {sum.total}</span> patients acknowledged.{' '}
                  {sum.openCritical > 0 ? <span className="text-st-red-text">{sum.openCritical} critical item{sum.openCritical === 1 ? '' : 's'} still open.</span> : 'No critical items open.'}</>}
            </h2>
            <p className="mt-1 text-sm text-ink-2">
              {h.outgoing} → {h.incoming} · started <span className="tnum">{h.startedAt ? clockTime(h.startedAt) : '–'}</span>
              {!done && <> · {sum.ready} of {sum.total} ready{h.warnings > 0 && <> · {h.warnings} warning{h.warnings === 1 ? '' : 's'} logged</>}</>}
            </p>
          </div>
          {done ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-st-green-soft px-3 py-1.5 text-sm font-semibold text-st-green-text">
              <CheckCircle2 size={16} aria-hidden /> All acknowledged
            </span>
          ) : canEdit && mode === 'handing' && notReady > 0 ? (
            <button className="btn btn-primary" onClick={() => wardAct((w, c) => markAllReady(w, c))}>
              <ListChecks size={16} aria-hidden /> Mark all ready ({notReady})
            </button>
          ) : null}
        </div>
        <Progress acked={sum.acked} ready={sum.ready} total={sum.total} />
      </section>

      {/* Who am I in this handover? Changes what the cards ask for. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ModeSwitch mode={mode} setMode={setMode} h={h} disabled={done} />
        <div className="flex gap-2">
          <a href="#/handover/history" className="btn btn-ghost"><History size={16} aria-hidden /> History</a>
          <a href="#/handover/print" className="btn btn-ghost"><Printer size={16} aria-hidden /> Print sheet</a>
        </div>
      </div>

      <div role="group" aria-label="Filter patients" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const on = filter === f.id
          const count = all.filter((p) => matchesWith(f.id, p)).length
          return (
            <button key={f.id} aria-pressed={on} onClick={() => setFilter(f.id)} className={`btn min-h-11 ${on ? 'btn-primary' : 'btn-ghost'}`}>
              {f.label}
              <span className={`tnum rounded-full px-1.5 text-xs ${on ? 'bg-white/20' : 'bg-inset text-ink-3'}`}>{count}</span>
            </button>
          )
        })}
      </div>

      {shown.length === 0 ? (
        <div className="card p-10 text-center text-ink-3">Nothing matches this filter right now.</div>
      ) : (
        <ul aria-label="Patients" className="space-y-2.5">
          {shown.map((p) => <Row key={p.id} p={p} h={h} now={now} />)}
        </ul>
      )}
    </div>
  )

  function matchesWith(id: FilterId, p: Patient) {
    const item = itemFor(ward, h!.id, p.id)
    if (id === 'critical') return p.condition === 'critical'
    if (id === 'unacked') return !item?.ackAt
    if (id === 'overdue') return overdueCount(ward, p, now) > 0
    if (id === 'discharging') {
      const dId = p.dischargeId ?? motherOf(ward, p)?.dischargeId ?? null
      return dId != null && dischargingIds.has(dId)
    }
    return true
  }
}

const nextOf = (h: Handover) => (h.shift === 'morning' ? 'evening' : h.shift === 'evening' ? 'night' : 'morning')

function Title() {
  const { ward, discharges, role } = useStore()
  const [admitting, setAdmitting] = useState(false)
  const free = freeBeds(ward, discharges).length
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[28px] font-semibold tracking-[-0.02em]">Handover</h1>
        <p className="text-sm text-ink-3"><span className="tnum">{ward.patients.length}</span> patients on the ward · <span className="tnum">{free}</span> of {BED_COUNT} beds free</p>
      </div>
      {isNurse(role) && (
        <button className="btn btn-ghost" onClick={() => setAdmitting(true)}><UserPlus size={16} aria-hidden /> Admit patient</button>
      )}
      {admitting && <AdmitDialog onClose={() => setAdmitting(false)} />}
    </div>
  )
}

function Progress({ acked, ready, total }: { acked: number; ready: number; total: number }) {
  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`
  return (
    <div className="mt-4">
      <div className="relative h-2.5 overflow-hidden rounded-full bg-inset" role="img" aria-label={`${acked} of ${total} acknowledged, ${ready} of ${total} ready`}>
        <div className="absolute inset-y-0 left-0 rounded-full bg-st-blue/35" style={{ width: pct(ready) }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-st-green" style={{ width: pct(acked) }} />
      </div>
      <div className="mt-2 flex gap-4 text-xs text-ink-3">
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-st-green" aria-hidden />Acknowledged</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-st-blue/50" aria-hidden />Ready to hand over</span>
      </div>
    </div>
  )
}

function ModeSwitch({ mode, setMode, h, disabled }: { mode: HandoverMode; setMode: (m: HandoverMode) => void; h: Handover; disabled: boolean }) {
  const opts: { id: HandoverMode; label: string }[] = [
    { id: 'handing', label: `Handing over (${h.outgoing})` },
    { id: 'taking', label: `Taking over (${h.incoming})` },
  ]
  return (
    <div role="group" aria-label="My part in this handover" className="inline-flex flex-wrap items-center gap-1 rounded-full bg-white/70 p-1 shadow-[inset_0_0_0_1px_var(--color-line)]">
      <ArrowRightLeft size={15} className="ml-2 text-ink-3" aria-hidden />
      {opts.map((o) => (
        <button key={o.id} aria-pressed={mode === o.id} disabled={disabled} onClick={() => setMode(o.id)}
          className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium ${mode === o.id ? 'bg-navy text-white' : 'text-ink-2 hover:bg-white'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Row({ p, h, now }: { p: Patient; h: Handover; now: number }) {
  const { ward, discharges } = useStore()
  const item = itemFor(ward, h.id, p.id)
  const overdue = overdueTasks(ward, p, now)
  const doses = dosesNeedingAttention(ward, p, now)
  const watchLate = watchOverdue(ward, p, now)
  const open = openTasks(ward, p)
  const crit = criticalItems(ward, p, now)
  const critOpen = crit.filter((c) => !item?.criticalAcks[c.key]).length
  const d = p.dischargeId ? discharges.find((x) => x.id === p.dischargeId && !isComplete(x)) : undefined
  const neck = d ? bottleneck(d, now) : null
  const isBaby = !!p.motherId
  const baby = babyOf(ward, p)
  const firstLate = [...overdue.map((t) => t.dueAt!), ...doses.overdue.map((x) => x.dueAt)].sort((a, b) => a - b)[0]
  const nextDose = doses.dueSoon[0]

  return (
    <li className={isBaby ? 'ml-6 sm:ml-10' : ''}>
      <a href={`#/patient/${p.id}`} className="card group flex items-start gap-3 p-4 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] sm:gap-4">
        <span className="sr-only">Bed {p.bed}. </span>
        <span className="numeral w-12 shrink-0 text-[30px] sm:w-14 sm:text-[34px]" aria-hidden>{p.bed}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <ConditionPill c={p.condition} />
            {isBaby && <BabyLink label={`Baby of bed ${motherOf(ward, p)?.bed}`} />}
            {baby && <BabyLink label={`Baby in ${baby.bed}`} />}
            <p className="min-w-0 truncate text-[15px] font-medium">{p.story}</p>
          </div>
          <p className="mt-1 line-clamp-2 text-sm text-ink-2">
            <span className="text-ink-3">Concern: </span>{p.concern || '–'}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <FlagChips p={p} />
            {firstLate != null && <DueChip at={firstLate} now={now} />}
            {overdue.length + doses.overdue.length > 1 && <span className="rounded-full bg-st-red-soft px-2.5 py-1 text-xs font-medium text-st-red-text">{overdue.length + doses.overdue.length} overdue</span>}
            {watchLate.length > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-st-amber-soft px-2.5 py-1 text-xs font-medium text-st-amber-text"><AlertCircle size={13} aria-hidden />{watchLate[0].label} due</span>}
            {nextDose && <DueChip at={nextDose.dueAt} now={now} what="dose" />}
            {paedReviewOverdue(ward, p, now) && <span className="inline-flex items-center gap-1 rounded-full bg-st-red-soft px-2.5 py-1 text-xs font-medium text-st-red-text"><Baby size={13} aria-hidden />Paediatrician review overdue</span>}
            {d && neck && <span className="rounded-full bg-navy-soft px-2.5 py-1 text-xs font-medium text-navy">Discharge · {STEP_SHORT[neck.step.id]}</span>}
            <span className="rounded-full bg-inset px-2.5 py-1 text-xs text-ink-3 tnum">{open.length} open task{open.length === 1 ? '' : 's'}</span>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
          <HandoverState item={item} critOpen={critOpen} />
          <ChevronRight className="mt-1 text-ink-3 transition-transform group-hover:translate-x-0.5" size={18} aria-hidden />
        </div>
      </a>
    </li>
  )
}

function HandoverState({ item, critOpen }: { item: ReturnType<typeof itemFor>; critOpen: number }) {
  if (item?.ackAt) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-st-green-text">
        <CheckCircle2 size={15} aria-hidden /> Acknowledged <span className="font-normal text-ink-3 tnum">{clockTime(item.ackAt)}</span>
      </span>
    )
  }
  return (
    <>
      {item?.readyAt ? (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-st-blue-text"><CheckCircle2 size={15} aria-hidden /> Ready</span>
      ) : (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-3"><CircleDashed size={15} aria-hidden /> Not ready</span>
      )}
      {item && item.warnings.length > 0 && (
        <span className="inline-flex items-center gap-1 text-xs text-st-amber-text"><TriangleAlert size={13} aria-hidden />{item.warnings.length} warning{item.warnings.length === 1 ? '' : 's'}</span>
      )}
      {critOpen > 0 && <span className="text-xs font-medium text-st-red-text tnum">{critOpen} critical to ack</span>}
    </>
  )
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="card flex flex-col items-center gap-2 p-10 text-center">
      <p className="text-[15px] font-medium">{title}</p>
      <p className="text-sm text-ink-3">{body}</p>
    </div>
  )
}

