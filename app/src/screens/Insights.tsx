// Screen 4: quality insights (FR4.1 to FR4.6), for the quality / operations manager.
// Each chart leads with one plain sentence (the takeaway), then the chart, then a table.
import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { axisProps, BarCount, BarMins, C, ChartCard, hoursTick, Table, Tip } from '../components/ChartBits'
import { StatTile } from '../components/StatTile'
import { STEP_SHORT } from '../lib/meta'
import { bestLevers, byHourLeft, byInsurer, byPayer, dailyTrend, HISTORY, holdUps, toCsv, whatIf, WORK_STEPS } from '../lib/insights'
import { useStore } from '../lib/store'
import { targetMin } from '../lib/thresholds'
import { formatMins } from '../lib/timers'
import type { StepId } from '../lib/types'

export function Insights() {
  const { settings } = useStore()
  const target = targetMin()

  const trend = useMemo(() => {
    const days = dailyTrend(target)
    // 7-day rolling average smooths out the day-to-day noise of 6 to 10 discharges.
    return days.map((d, i) => {
      const win = days.slice(Math.max(0, i - 6), i + 1)
      // Only draw the line once a full week is available, so the start doesn't fake a dip.
      return { ...d, rolling: i >= 6 ? Math.round(win.reduce((s, x) => s + x.avg, 0) / win.length) : null }
    })
  }, [target])
  const trendWord = (a: number, b: number) => (Math.abs(a - b) < 5 ? 'Steady' : a < b ? 'Faster lately' : 'Slower lately')
  const steps = useMemo(holdUps, [])
  const insurers = useMemo(byInsurer, [])
  const payers = useMemo(() => byPayer(target), [target])
  const hours = useMemo(() => {
    // Discharges after 9 pm are rare and some run past midnight in the synthetic data: group them.
    const raw = byHourLeft()
    const late = raw.filter((h) => h.hour >= 21 || h.hour < 9).reduce((s, h) => s + h.count, 0)
    return [...raw.filter((h) => h.hour >= 9 && h.hour < 21), { hour: 21, label: '21:00+', count: late }]
  }, [])

  const allAvg = HISTORY.reduce((s, d) => s + d.tat, 0) / HISTORY.length
  const allWithin = Math.round((HISTORY.filter((d) => d.tat <= target).length / HISTORY.length) * 100)
  const last7 = trend.slice(-7).reduce((s, d) => s + d.avg, 0) / 7
  // Compare with the week before, the question a manager actually asks ("better than last week?").
  const prev7 = trend.slice(-14, -7).reduce((s, d) => s + d.avg, 0) / 7
  const after4 = Math.round((hours.filter((h) => h.hour >= 16).reduce((s, h) => s + h.count, 0) / HISTORY.length) * 100)
  const peak = hours.reduce((a, b) => (b.count > a.count ? b : a))
  const cash = payers.find((p) => p.payer === 'Cash')!

  function exportCsv() {
    const blob = new Blob([toCsv(target, settings.wardName)], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `wardline-${settings.wardName.toLowerCase().replace(/\s+/g, '-')}-tat.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="tick-label text-ink-2" style={{ ['--tick' as string]: 'var(--color-navy)' }}>Insights · {settings.wardName}</span>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.02em]">Discharge time, last 60 days</h1>
          <p className="mt-1 max-w-3xl text-[15px] text-ink-2">
            {HISTORY.length} discharges took {formatMins(allAvg)} on average from advice to leaving.
            {' '}{allWithin}% left within the {formatMins(target)} target.
          </p>
        </div>
        <button className="btn btn-ghost" onClick={exportCsv}>
          <Download size={16} aria-hidden /> Export CSV
        </button>
      </section>

      <section aria-label="Summary" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="Average time" value={formatMins(allAvg)} tick="var(--color-navy)" hint={`Target ${formatMins(target)}`} />
        <StatTile label="Within target" value={`${allWithin}%`} tick="var(--color-navy)" hint={`${HISTORY.length} discharges`} />
        <StatTile label="Biggest hold-up" value={STEP_SHORT[steps[0].id]} tick="var(--color-navy)" hint={`Held up ${steps[0].count} of ${HISTORY.length} discharges`} />
        <StatTile label="Last 7 days" value={formatMins(last7)} tick="var(--color-navy)" hint={`Week before: ${formatMins(prev7)}`} />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        {/* FR4.1 */}
        <ChartCard
          title="Average time per day"
          takeaway={`${trendWord(last7, prev7)}: ${formatMins(last7)} over the last 7 days vs ${formatMins(prev7)} the week before. Dots are single days; the line is the 7-day average, so it starts after the first week.`}
          table={<Table head={['Date', 'Discharges', 'Average', 'Within target']} rows={trend.map((d) => [d.label, d.count, formatMins(d.avg), `${d.within}%`])} />}
        >
          <ResponsiveContainer width="100%" height={240}>
            <LineChart accessibilityLayer={false} data={trend} margin={{ top: 16, right: 56, bottom: 0, left: -8 }}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="label" {...axisProps} interval={9} />
              <YAxis {...axisProps} tickFormatter={hoursTick} ticks={[0, 60, 120, 180, 240, 300]} domain={[0, 300]} />
              <ReferenceLine y={target} stroke={C.target} strokeWidth={1}
                label={{ value: `Target ${formatMins(target)}`, position: 'right', fill: C.target, fontSize: 12 }} />
              <Tooltip content={<Tip render={(p) => `${p.label}: ${formatMins(p.avg)} that day${p.rolling != null ? ` · 7-day ${formatMins(p.rolling)}` : ''}`} />} cursor={{ stroke: C.grid }} />
              {/* Faint dots: each single day. They show the data is there from day one, before the line can start. */}
              <Line dataKey="avg" stroke="none" dot={{ r: 2, fill: C.soft, stroke: 'none' }} activeDot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="rolling" stroke={C.main} strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* FR4.2 */}
        <ChartCard
          title="Which step holds discharges up"
          takeaway={`${STEP_SHORT[steps[0].id]} was the hold-up for ${steps[0].count} of ${HISTORY.length} discharges, then ${STEP_SHORT[steps[1].id].toLowerCase()} (${steps[1].count}). A slow step that runs alongside a slower one isn't counted.`}
          table={<Table head={['Step', 'Times it was the hold-up', 'Average time', 'Cases']} rows={steps.map((s) => [STEP_SHORT[s.id], s.count, formatMins(s.avg), s.cases])} />}
        >
          <ResponsiveContainer width="100%" height={240}>
            <BarChart accessibilityLayer={false} data={steps.filter((s) => s.count > 0).map((s) => ({ ...s, name: STEP_SHORT[s.id] }))} layout="vertical" margin={{ top: 4, right: 64, bottom: 0, left: 8 }} barCategoryGap={6}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="name" {...axisProps} width={104} />
              <Tooltip content={<Tip render={(p) => `${p.name}: held up ${p.count} discharges · takes ${formatMins(p.avg)} on average`} />} cursor={{ fill: 'rgb(34 57 106 / 0.05)' }} />
              <Bar dataKey="count" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false}>
                {steps.map((s, i) => <Cell key={s.id} fill={i === 0 ? C.main : C.soft} />)}
                <LabelList dataKey="count" content={BarCount} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* FR4.3 */}
        <ChartCard
          title="Average time by payer"
          takeaway={`${payers[0].payer} cases take ${formatMins(payers[0].avg)} on average, about ${(payers[0].avg / cash.avg).toFixed(1)}× cash. ${insurers[0].insurer} is the slowest insurer at ${formatMins(insurers[0].avg)}.`}
          table={<Table head={['Payer', 'Average', 'Within target', 'Discharges']} rows={[
            ...payers.map((p) => [p.payer, formatMins(p.avg), `${p.within}%`, p.count]),
            ...insurers.map((i) => [`TPA: ${i.insurer}`, formatMins(i.avg), '', i.count]),
          ]} />}
          extra={<InsurerRows insurers={insurers} />}
        >
          <ResponsiveContainer width="100%" height={240}>
            <BarChart accessibilityLayer={false} data={payers} layout="vertical" margin={{ top: 20, right: 64, bottom: 0, left: 8 }} barCategoryGap={14}>
              <XAxis type="number" hide domain={[0, 'dataMax']} />
              <YAxis type="category" dataKey="payer" {...axisProps} width={104} />
              <ReferenceLine x={target} stroke={C.target} strokeWidth={1}
                label={{ value: `Target`, position: 'top', fill: C.target, fontSize: 12 }} />
              <Tooltip content={<Tip render={(p) => `${p.payer}: ${formatMins(p.avg)} on average · ${p.within}% within target`} />} cursor={{ fill: 'rgb(34 57 106 / 0.05)' }} />
              <Bar dataKey="avg" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false}>
                {payers.map((p, i) => <Cell key={p.payer} fill={i === 0 ? C.main : C.soft} />)}
                <LabelList dataKey="avg" content={BarMins} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* FR4.4 */}
        <ChartCard
          title="When patients leave"
          takeaway={`Most leave around ${peak.label}. ${after4}% leave after 4 pm, when the next admission is often already waiting for the bed.`}
          table={<Table head={['Hour', 'Discharges']} rows={hours.map((h) => [h.label, h.count])} />}
        >
          <ResponsiveContainer width="100%" height={240}>
            <BarChart accessibilityLayer={false} data={hours} margin={{ top: 16, right: 8, bottom: 0, left: -16 }} barCategoryGap={3}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="label" {...axisProps} interval={0} tickFormatter={(l: string) => l.replace(':00', '')} />
              <YAxis {...axisProps} allowDecimals={false} />
              <Tooltip content={<Tip render={(p) => `${p.label}: ${p.count} discharges`} />} cursor={{ fill: 'rgb(34 57 106 / 0.05)' }} />
              <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
                {hours.map((h) => <Cell key={h.hour} fill={h.hour >= 16 ? C.main : C.soft} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <WhatIf target={target} />
    </div>
  )
}

/** FR4.5: pick a step and how much faster, see the estimated effect on average time. */
function WhatIf({ target }: { target: number }) {
  const [step, setStep] = useState<StepId>('bill')
  const [pct, setPct] = useState(30)
  const r = whatIf(step, pct, target)
  const levers = bestLevers(pct, target)
  const max = levers[0].saved || 1

  return (
    <section className="card p-6" aria-labelledby="whatif-title">
      <h2 id="whatif-title" className="text-base font-semibold">What if one step were faster?</h2>
      <p className="mt-1 text-sm text-ink-3">Replays the last 60 days with one step sped up. Steps that run side by side with a slower step save little.</p>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm font-medium text-ink-2">
              Step
              <select
                value={step}
                onChange={(e) => setStep(e.target.value as StepId)}
                className="mt-1.5 block min-h-11 rounded-xl border-0 bg-inset px-3 pr-8 text-[15px] shadow-[inset_0_0_0_1px_var(--color-line)]"
              >
                {WORK_STEPS.map((id) => <option key={id} value={id}>{STEP_SHORT[id]}</option>)}
              </select>
            </label>
            <label className="min-w-[200px] flex-1 text-sm font-medium text-ink-2">
              <span className="flex justify-between"><span>Faster by</span><span className="tnum text-ink">{pct}%</span></span>
              <input type="range" min={10} max={50} step={10} value={pct} onChange={(e) => setPct(Number(e.target.value))}
                className="mt-3 block h-11 w-full accent-[var(--color-navy)]" />
            </label>
          </div>

          <div className="inset grid grid-cols-2 gap-4 p-4" aria-live="polite">
            <div>
              <span className="tick-label" style={{ ['--tick' as string]: 'var(--color-navy)' }}>Average time</span>
              <p className="mt-2 text-[28px] font-light tracking-[-0.02em]">{formatMins(r.afterAvg)}</p>
              <p className="text-xs text-ink-3">from {formatMins(r.beforeAvg)} · saves about <span className="font-medium text-ink-2">{Math.round(r.saved)} min</span></p>
            </div>
            <div>
              <span className="tick-label" style={{ ['--tick' as string]: 'var(--color-navy)' }}>Within target</span>
              <p className="mt-2 text-[28px] font-light tracking-[-0.02em]">{r.withinAfter}%</p>
              <p className="text-xs text-ink-3">from {r.withinBefore}%</p>
            </div>
          </div>
          <p className="text-xs text-ink-3">Replays the last 30 days with that step faster. A simple sum on past data, not a prediction.</p>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-ink-2">Time saved if each step were {pct}% faster</h3>
          <p className="mt-0.5 text-xs text-ink-3">Pick a row to try that step.</p>
          <ul className="mt-2">
            {levers.map((l) => (
              <li key={l.id}>
                {/* Each row is a button: tapping it picks that step in the controls on the left. */}
                <button
                  type="button"
                  onClick={() => setStep(l.id)}
                  aria-pressed={l.id === step}
                  className={`grid min-h-11 w-full grid-cols-[110px_minmax(0,1fr)_56px] items-center gap-3 rounded-lg px-2 text-left text-sm hover:bg-inset ${l.id === step ? 'bg-inset' : ''}`}
                >
                  <span className={l.id === step ? 'font-semibold' : 'text-ink-2'}>{STEP_SHORT[l.id]}</span>
                  <span className="h-2.5 rounded-r-[4px] bg-[var(--color-line)]/60">
                    <span className="block h-full rounded-r-[4px]" style={{ width: `${(l.saved / max) * 100}%`, background: l.id === step ? C.main : C.soft }} />
                  </span>
                  <span className="text-right tnum text-ink-3">{Math.round(l.saved)} min</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

/** The TPA bar, split by insurance company: a short list that shares the chart's colours. */
function InsurerRows({ insurers }: { insurers: { insurer: string; avg: number; count: number }[] }) {
  const max = insurers[0].avg
  return (
    <div className="mt-4 border-t border-line pt-4">
      <h3 className="text-sm font-semibold text-ink-2">TPA cases by insurer</h3>
      <ul className="mt-3 space-y-2">
        {insurers.map((i, n) => (
          <li key={i.insurer} className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_64px] items-center gap-3 text-sm">
            <span className={`truncate ${n === 0 ? 'font-semibold' : 'text-ink-2'}`}>{i.insurer}</span>
            <span className="h-2.5 rounded-r-[4px] bg-inset">
              <span className="block h-full rounded-r-[4px]" style={{ width: `${(i.avg / max) * 100}%`, background: n === 0 ? C.main : C.soft }} />
            </span>
            <span className="text-right tnum text-ink-3">{formatMins(i.avg)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3">
        Based on {Math.min(...insurers.map((i) => i.count))} to {Math.max(...insurers.map((i) => i.count))} discharges per insurer.
      </p>
    </div>
  )
}
