// M11: the ward at a glance, for the nurse manager. Live counts on top (they change as
// staff tap things on their own devices), then today so far, then the last 30 days.
// Counts and clock times only. Nothing is predicted, scored or ranked by a model.
import { useMemo, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardList, Clock, Download, Eye } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { axisProps, BarCount, C, ChartCard, hoursTick, Table, Tip } from '../components/ChartBits'
import { ConditionPill } from '../components/HandoverBits'
import { StatTile } from '../components/StatTile'
import { activeHandover, fmtDuration, handoverSummary, LATE_AFTER_MIN } from '../lib/handover'
import { dailyTrend } from '../lib/insights'
import { STEP_SHORT } from '../lib/meta'
import { criticalAckByDay, handoverTimeByShift, needsAttention, overviewCsv, recentActivity, todaySoFar, wardNow } from '../lib/overview'
import { useStore } from '../lib/store'
import { BED_COUNT, freeBeds } from '../lib/beds'
import { bottleneck, delayScore, isPastTarget, targetMin, tatMin } from '../lib/thresholds'
import { clockTime, formatMins } from '../lib/timers'

export function Overview({ now }: { now: number }) {
  const { ward, discharges, settings } = useStore()
  const target = targetMin()
  const n = wardNow(ward, discharges, now)
  const h = activeHandover(ward, now)
  const hs = h ? handoverSummary(ward, h, now) : null
  const today = todaySoFar(ward, discharges, now)
  const attention = needsAttention(ward, now).slice(0, 6)
  const feed = recentActivity(ward, discharges)

  const byShift = useMemo(() => handoverTimeByShift(ward), [ward])
  const ack = useMemo(() => criticalAckByDay(ward), [ward])
  const tat = useMemo(() => dailyTrend(target), [target])
  const slowShift = byShift.reduce((a, b) => (b.avg > a.avg ? b : a), byShift[0])
  const ackAll = ack.reduce((s, d) => ({ crit: s.crit + d.crit, missed: s.missed + d.missed }), { crit: 0, missed: 0 })
  const ackPct = ackAll.crit ? Math.round(((ackAll.crit - ackAll.missed) / ackAll.crit) * 1000) / 10 : 100
  const tatLast7 = tat.slice(-7).reduce((s, d) => s + d.avg, 0) / Math.max(1, tat.slice(-7).length)

  const { critical, watch, stable } = n.byCondition
  const free = freeBeds(ward, discharges).length
  const overdue = n.overdueTasks + n.overdueDoses
  const sentence = n.patients === 0 ? `No patients on the ward. ${n.active.length ? `${n.active.length} discharges in progress.` : ''}`.trim() : `${n.patients} patients: ${critical} Critical, ${watch} Watch, ${stable} Stable. ` +
    `${overdue === 0 ? 'Nothing overdue' : `${overdue} overdue (${n.overdueTasks} task${n.overdueTasks === 1 ? '' : 's'}, ${n.overdueDoses} dose${n.overdueDoses === 1 ? '' : 's'})`}. ` +
    `${n.active.length} discharge${n.active.length === 1 ? '' : 's'} in progress${n.late.length ? `, ${n.late.length} running late` : ''}. ` +
    `${free} of ${BED_COUNT} beds free.`

  function exportCsv() {
    const blob = new Blob([overviewCsv(ward, settings.wardName, target)], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `wardline-${settings.wardName.toLowerCase().replace(/\s+/g, '-')}-overview.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.02em]">Ward overview</h1>
          <p className="mt-1 max-w-3xl text-[15px] text-ink-2" aria-live="polite">{sentence}</p>
        </div>
        <button className="btn btn-ghost" onClick={exportCsv}><Download size={16} aria-hidden /> Export CSV</button>
      </section>

      {/* Right now */}
      <section aria-label="Right now" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="card p-5">
          <span className="tick-label" style={{ ['--tick' as string]: 'var(--color-navy)' }}>Patients on the ward</span>
          <p className="mt-3 numeral text-[34px] sm:text-[44px]">{n.patients}</p>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5">
            {(['critical', 'watch', 'stable'] as const).map((c) => (
              <span key={c} className="inline-flex items-center gap-1"><ConditionPill c={c} /><span className="text-sm font-medium tnum">{n.byCondition[c]}</span></span>
            ))}
          </div>
        </div>
        <StatTile label="Open tasks" value={n.open} tick="var(--color-st-blue)" hint={n.overdueTasks ? `${n.overdueTasks} past their due time` : 'None past their due time'} />
        <StatTile label="Overdue (tasks and doses)" value={overdue} tick="var(--color-st-red)" hint={`${n.overdueDoses} medicine dose${n.overdueDoses === 1 ? '' : 's'} not ticked as given`} />
        <StatTile label="Discharges in progress" value={n.active.length} tick="var(--color-st-blue)"
          hint={n.late.length ? `${n.late.length} past the ${formatMins(target)} target` : `None past the ${formatMins(target)} target`} />
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-6">
          <HandoverStatus h={h} hs={hs} now={now} />

          <Panel title="Needs attention" icon={<AlertTriangle size={16} aria-hidden />} note="Critical, or something overdue. Set by nurses, never calculated.">
            {attention.length === 0 ? <p className="text-sm text-ink-3">No Critical patients and nothing overdue.</p> : (
              <ul className="divide-y divide-line">
                {attention.map(({ p, overdue: o }) => (
                  <li key={p.id}>
                    <a href={`#/patient/${p.id}`} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2.5 hover:text-navy">
                      <span className="w-10 text-lg font-light tnum">{p.bed}</span>
                      <ConditionPill c={p.condition} />
                      <span className="order-last w-full pl-[52px] text-sm text-ink-2 sm:order-none sm:w-auto sm:min-w-0 sm:flex-1 sm:truncate sm:pl-0">{p.concern || p.story}</span>
                      {o > 0 && <span className="ml-auto inline-flex shrink-0 sm:ml-0 items-center gap-1 rounded-full bg-st-red-soft px-2 py-0.5 text-xs font-medium text-st-red-text"><Clock size={12} aria-hidden /> {o} overdue</span>}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Discharges in progress" icon={<ClipboardList size={16} aria-hidden />} action={<a href="#/" className="text-sm font-medium text-navy">All discharges</a>}>
            {n.active.length === 0 ? <p className="text-sm text-ink-3">No discharges in progress.</p> : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {[...n.active].sort((a, b) => delayScore(b, now) - delayScore(a, now)).map((d) => {
                  const neck = bottleneck(d, now)
                  const late = isPastTarget(d, now)
                  return (
                    <li key={d.id}>
                      <a href={`#/discharge/${d.id}`} className="inset flex min-h-14 items-center gap-3 p-3 hover:bg-white">
                        <span className="w-9 text-xl font-light tnum">{d.bed}</span>
                        <span className="min-w-0 flex-1 text-sm">
                          <span className="block truncate">{neck ? `${STEP_SHORT[neck.step.id]} · ${formatMins(neck.mins)}` : 'In progress'}</span>
                          <span className="block text-xs text-ink-3 tnum">{formatMins(tatMin(d, now))} since advice</span>
                        </span>
                        {late && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-st-red-soft px-2 py-0.5 text-xs font-medium text-st-red-text"><Clock size={12} aria-hidden /> Late</span>}
                      </a>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel title="Today so far" icon={<CheckCircle2 size={16} aria-hidden />}>
            <dl className="grid grid-cols-2 gap-4">
              <Fact label="Discharged today" value={String(today.completed)} />
              <Fact label="Average discharge time" value={today.avgTat == null ? '–' : formatMins(today.avgTat)} sub={`Target ${formatMins(target)}`} />
              <Fact label="Slowest step today" value={today.slowest ? today.slowest.name : '–'} sub={today.slowest ? `${formatMins(today.slowest.avg!)} on average` : 'No steps finished yet'} />
              <Fact label="Handovers today" value={`${today.handoversOnTime} on time`} sub={today.handoversLate ? `${today.handoversLate} late (over ${LATE_AFTER_MIN} min)` : 'None late'} />
            </dl>
          </Panel>

          <Panel title="Recent activity" icon={<Eye size={16} aria-hidden />} note="Updates live as staff make changes.">
            <ol className="max-h-[420px] space-y-3 overflow-y-auto pr-1" tabIndex={0} aria-label="Recent activity, newest first">
              {feed.map((e, i) => (
                <li key={i} className="flex gap-3 text-sm">
                  <span className="w-11 shrink-0 text-ink-3 tnum">{clockTime(e.at)}</span>
                  <div className="min-w-0">
                    {e.href ? <a href={e.href} className="hover:text-navy hover:underline">{e.bed && <span className="font-medium">Bed {e.bed} · </span>}{e.text}</a> : e.text}
                    <p className="text-xs text-ink-3">{e.who}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>

      {/* Last 30 days */}
      <section aria-labelledby="days30" className="space-y-4">
        <h2 id="days30" className="text-lg font-semibold tracking-[-0.01em]">Last 30 days</h2>
        {ack.length === 0 ? (
          <div className="card p-8 text-center text-sm text-ink-3">No handover history yet. These charts fill in as handovers are completed.</div>
        ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <ChartCard
            title="Handover finish time, by shift"
            takeaway={`${slowShift.shift} handovers finish latest: ${slowShift.avg} min after the shift change on average.`}
            table={<Table head={['Shift', 'Handovers', 'Average after change', `Late (over ${LATE_AFTER_MIN} min)`]} rows={byShift.map((s) => [s.shift, s.count, `${s.avg} min`, s.late])} />}
          >
            <ResponsiveContainer width="100%" height={200}>
              <BarChart accessibilityLayer={false} data={byShift} layout="vertical" margin={{ top: 4, right: 56, bottom: 0, left: 8 }}>
                <XAxis type="number" hide domain={[0, 'dataMax']} />
                <YAxis type="category" dataKey="shift" {...axisProps} width={72} />
                <Tooltip cursor={{ fill: C.grid, opacity: 0.4 }} content={<Tip render={(p) => `${p.shift}: ${p.avg} min after the change, ${p.late} of ${p.count} late`} />} />
                <Bar dataKey="avg" radius={[0, 4, 4, 0]} barSize={22}>
                  {byShift.map((s) => <Cell key={s.shift} fill={s.shift === slowShift.shift ? C.main : C.soft} />)}
                  <LabelList dataKey="avg" content={BarCount} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <p className="text-xs text-ink-3">Minutes after the shift change.</p>
          </ChartCard>

          <ChartCard
            title="Critical items acknowledged"
            takeaway={`${ackPct}% of critical items were acknowledged by the incoming nurse; ${ackAll.missed} were missed.`}
            table={<Table head={['Date', 'Critical items', 'Missed', 'Acknowledged']} rows={ack.map((d) => [d.label, d.crit, d.missed, `${d.pct}%`])} />}
          >
            <ResponsiveContainer width="100%" height={200}>
              <LineChart accessibilityLayer={false} data={ack} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="label" {...axisProps} interval={9} />
                <YAxis {...axisProps} domain={[80, 100]} ticks={[80, 90, 100]} tickFormatter={(v) => `${v}%`} />
                <Tooltip content={<Tip render={(p) => `${p.label}: ${p.pct}% acknowledged (${p.missed} of ${p.crit} missed)`} />} />
                <Line dataKey="pct" stroke={C.main} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard
            title="Average discharge time"
            takeaway={`Last 7 days: ${formatMins(Math.round(tatLast7))} on average, against a ${formatMins(target)} target.`}
            table={<Table head={['Date', 'Discharges', 'Average']} rows={tat.map((d) => [d.label, d.count, formatMins(d.avg)])} />}
          >
            <ResponsiveContainer width="100%" height={200}>
              <LineChart accessibilityLayer={false} data={tat} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="label" {...axisProps} interval={9} />
                <YAxis {...axisProps} tickFormatter={hoursTick} ticks={[0, 120, 240]} domain={[0, 300]} />
                <ReferenceLine y={target} stroke={C.target} strokeDasharray="4 4" label={{ value: 'Target', position: 'insideTopRight', fill: C.target, fontSize: 12 }} />
                <Tooltip content={<Tip render={(p) => `${p.label}: ${formatMins(p.avg)} average over ${p.count} discharges`} />} />
                <Line dataKey="avg" stroke={C.main} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
        )}
      </section>
    </div>
  )
}

function HandoverStatus({ h, hs, now }: { h: ReturnType<typeof activeHandover>; hs: ReturnType<typeof handoverSummary> | null; now: number }) {
  if (!h || !hs) {
    return (
      <Panel title="Handover" icon={<ClipboardList size={16} aria-hidden />} action={<a href="#/handover" className="text-sm font-medium text-navy">Open</a>}>
        <p className="text-sm text-ink-3">This shift's handover hasn't started yet.</p>
      </Panel>
    )
  }
  const pctAck = hs.total ? Math.round((hs.acked / hs.total) * 100) : 0
  const pctReady = hs.total ? Math.round((hs.ready / hs.total) * 100) : 0
  const done = h.completedAt != null
  return (
    <Panel title={`Handover · ${h.outgoing} → ${h.incoming}`} icon={<ClipboardList size={16} aria-hidden />}
      action={<a href="#/handover" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-navy">Open <ArrowRight size={14} aria-hidden /></a>}>
      <p className="text-sm text-ink-2">
        {done
          ? <>Complete at <span className="tnum">{clockTime(h.completedAt!)}</span>.</>
          : <>Started <span className="tnum">{h.startedAt ? clockTime(h.startedAt) : '–'}</span>{h.startedAt ? ` (${fmtDuration(now - h.startedAt)} ago)` : ''}. {hs.acked} of {hs.total} acknowledged, {hs.ready} ready.</>}
      </p>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-inset" role="img" aria-label={`${pctAck}% acknowledged, ${pctReady}% ready`}>
        <div className="relative h-full">
          <span className="absolute inset-y-0 left-0 rounded-full bg-st-blue/40" style={{ width: `${pctReady}%` }} />
          <span className="absolute inset-y-0 left-0 rounded-full bg-st-green" style={{ width: `${pctAck}%` }} />
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-4">
        <Fact label="Acknowledged" value={`${pctAck}%`} />
        <Fact label="Critical items open" value={String(hs.openCritical)} warn={hs.openCritical > 0} />
        <Fact label="Gaps handed over" value={String(h.warnings)} />
      </dl>
    </Panel>
  )
}

function Panel({ title, icon, note, action, children }: { title: string; icon: ReactNode; note?: string; action?: ReactNode; children: ReactNode }) {
  const id = `ov-${title.replace(/\W+/g, '-').toLowerCase()}`
  return (
    <section className="card p-5 sm:p-6" aria-labelledby={id}>
      <div className="flex items-center justify-between gap-2">
        <h2 id={id} className="flex items-center gap-2 text-base font-semibold"><span className="text-ink-3">{icon}</span>{title}</h2>
        {action}
      </div>
      {note && <p className="mt-0.5 text-xs text-ink-3">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  )
}

function Fact({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className={`mt-0.5 text-lg font-semibold tracking-[-0.01em] ${warn ? 'text-st-red-text' : ''}`}>{value}</dd>
      {sub && <dd className="text-xs text-ink-3">{sub}</dd>}
    </div>
  )
}

