// Top bar: brand, ward + date, navigation, settings, "acting as" role switcher, synthetic-data label.
import { useState } from 'react'
import { Activity, ArrowRightLeft, BarChart3, FlaskConical, Gauge, Inbox, LayoutGrid, LogOut, Settings2, UserRound } from 'lucide-react'
import { shiftAt } from '../lib/handover'
import { isNurse, roleById, ROLES } from '../lib/meta'
import { myTasks, queueFor } from '../lib/queue'
import { useStore } from '../lib/store'
import { clockTime, todayLabel } from '../lib/timers'
import { SettingsPanel } from './SettingsPanel'
import { OfflineBanner } from './States'
import { useConnection } from '../lib/demoState'

export type Screen = 'overview' | 'board' | 'queue' | 'insights' | 'detail' | 'print' | 'handover' | 'patient' | 'history' | 'handoverPrint'

/** Where each role lands: Manager on Overview, nurses on Handover, desk teams on their queue. */
export function homeFor(roleId: string): string {
  const r = roleById(roleId)
  if (r.desk) return '#/queue'
  if (r.id === 'manager') return '#/overview'
  if (isNurse(r.id)) return '#/handover'
  return '#/'
}

export function Header({ now, screen }: { now: number; screen: Screen }) {
  const { role, setRole, discharges, settings, mode, signOut, ward, actingAs } = useStore()
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Offline bar lives inside the sticky header, so the 'data is from 16:48' warning never scrolls away.
  const { online, since } = useConnection()
  const r = roleById(role)
  // Nav order (PRD M11): Overview, Handover, Discharges, My queue, Insights. Each role sees what it uses.
  const nurse = isNurse(r.id)
  const queueCount = r.desk ? queueFor(discharges, r.desk, now).open.length : nurse ? myTasks(ward, actingAs).length : 0
  const showOverview = r.id === 'manager' || r.id === 'charge'
  const showHandover = nurse || r.id === 'manager'
  const showQueue = !!r.desk || nurse
  const showInsights = nurse || r.id === 'manager'
  const shift = shiftAt(now)
  const onHandover = screen === 'handover' || screen === 'patient' || screen === 'history' || screen === 'handoverPrint'

  function switchRole(id: string) {
    setRole(id)
    window.location.hash = homeFor(id)
  }

  const tab = (active: boolean) =>
    `inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors ${
      active ? 'bg-navy text-white' : 'text-ink-2 hover:bg-white'
    }`

  return (
    <>
    {/* On phones the header scrolls away (it is three rows tall); only the offline bar stays pinned. */}
    <header className="no-print top-0 z-20 sm:sticky border-b border-white/70 bg-[rgb(236_240_245/0.72)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 md:px-8">
        <a href={homeFor(role)} className="flex min-h-11 items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-navy text-white"><Activity size={18} aria-hidden /></span>
          <span className="leading-tight">
            <span className="block text-[15px] font-semibold tracking-[-0.01em]">Wardline</span>
            <span className="block text-xs text-ink-3">{settings.wardName} · {todayLabel(now)}</span>
          </span>
        </a>

        <nav aria-label="Main" className="flex items-center gap-1 rounded-full bg-white/70 p-1 shadow-[inset_0_0_0_1px_var(--color-line)]">
          {showOverview && (
            <a href="#/overview" aria-current={screen === 'overview' ? 'page' : undefined} className={tab(screen === 'overview')}>
              <Gauge size={15} aria-hidden /> Overview
            </a>
          )}
          {showHandover && (
            <a href="#/handover" aria-current={onHandover ? 'page' : undefined} className={tab(onHandover)}>
              <ArrowRightLeft size={15} aria-hidden /> Handover
            </a>
          )}
          <a href="#/" aria-current={screen === 'board' ? 'page' : undefined} className={tab(screen === 'board')}>
            <LayoutGrid size={15} aria-hidden /> Discharges
          </a>
          {showQueue && (
            <a href="#/queue" aria-current={screen === 'queue' ? 'page' : undefined} className={tab(screen === 'queue')}>
              <Inbox size={15} aria-hidden /> My queue
              {queueCount > 0 && (
                <span className={`tnum rounded-full px-1.5 text-xs ${screen === 'queue' ? 'bg-white/20' : 'bg-navy-soft text-navy'}`}>{queueCount}</span>
              )}
            </a>
          )}
          {showInsights && (
            <a href="#/insights" aria-current={screen === 'insights' ? 'page' : undefined} className={tab(screen === 'insights')}>
              <BarChart3 size={15} aria-hidden /> Insights
            </a>
          )}
        </nav>

        <div className="ml-auto flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Which shift it is, and who hands over to whom at the end of it. */}
          <span className="hidden items-center gap-1.5 rounded-full bg-white/70 px-3 py-1.5 text-xs font-medium text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line)] lg:inline-flex"
            title={`${shift.label} shift ends at ${clockTime(shift.end)}`}>
            {shift.label} shift · {shift.nurse} → {shift.nextNurse} at <span className="tnum">{clockTime(shift.end)}</span>
          </span>
          <span title="This prototype shows live status and timings. It makes no predictions." className="inline-flex items-center gap-1.5 rounded-full bg-st-amber-soft px-3 py-1.5 text-xs font-medium text-st-amber-text">
            <FlaskConical size={13} aria-hidden /> <span>Synthetic data<span className="hidden sm:inline"> · no predictions</span></span>
          </span>
          <label className="flex items-center gap-2 text-sm text-ink-2">
            <UserRound size={16} aria-hidden className="hidden text-ink-3 sm:block" />
            <span className="sr-only md:not-sr-only">Viewing as</span>
            <select
              value={role}
              onChange={(e) => switchRole(e.target.value)}
              className="min-h-11 rounded-full border-0 bg-white px-4 pr-8 text-sm font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-line)]"
            >
              {ROLES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </label>
          <button
            onClick={() => setSettingsOpen(true)}
            className="grid size-11 place-items-center rounded-full bg-white text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line)] hover:text-ink"
            aria-label="Settings"
          >
            <Settings2 size={18} aria-hidden />
          </button>
          {mode === 'cloud' && (
            <button
              onClick={signOut}
              className="grid size-11 place-items-center rounded-full bg-white text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line)] hover:text-ink"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={18} aria-hidden />
            </button>
          )}
        </div>
      </div>
      {!online && <OfflineBanner since={since} />}
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
    </header>
    {!online && <OfflineBanner since={since} compact />}
    </>
  )
}
