// The app-wide states from PRD §8: loading skeleton, offline banner and the error screen.
import { CLOUD } from '../lib/supabase'
import { Component, type ReactNode } from 'react'
import { Printer, RotateCw, TriangleAlert, WifiOff } from 'lucide-react'
import { setIntroDone, stopDemoCrash } from '../lib/demoState'
import { clear } from '../lib/storage'
import { clockTime } from '../lib/timers'

/** Loading: grey shapes where the title, tiles and cards will be, so the page doesn't jump when data arrives. */
export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <p className="sr-only" role="status">Loading the ward…</p>
      <div className="space-y-3" aria-hidden>
        <div className="skeleton h-8 w-64" />
        <div className="skeleton h-4 w-96 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card space-y-4 p-5">
            <div className="skeleton h-3 w-24" />
            <div className="skeleton h-10 w-20" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card space-y-5 p-6">
            <div className="flex items-center gap-4">
              <div className="skeleton h-12 w-14" />
              <div className="flex-1 space-y-2">
                <div className="skeleton h-4 w-40" />
                <div className="skeleton h-3 w-28" />
              </div>
            </div>
            <div className="skeleton h-2.5 w-full" />
            <div className="skeleton h-4 w-52" />
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Offline / downtime: says how old the data is, and puts printing one tap away.
 * Two layouts of the same bar: full width inside the pinned header on tablet and desktop,
 * and a one-line bar pinned on its own on phones (where the header scrolls away to save room).
 * Only one is ever displayed, so screen readers hear it once.
 */
export function OfflineBanner({ since, compact = false }: { since: number; compact?: boolean }) {
  if (compact) {
    return (
      <div role="status" className="no-print sticky top-0 z-20 border-b border-st-amber/40 bg-st-amber-soft sm:hidden">
        <div className="flex items-center gap-3 px-4 py-2">
          <WifiOff size={16} className="shrink-0 text-st-amber-text" aria-hidden />
          <p className="min-w-0 flex-1 text-xs text-ink">
            <span className="font-semibold">Offline.</span> Data from <span className="tnum font-medium">{clockTime(since)}</span>. {CLOUD ? "Changes can't be saved until you're back." : "Changes sync when you're back."}
          </p>
          <a href={location.hash.startsWith('#/handover') || location.hash.startsWith('#/patient') ? '#/handover/print' : '#/print'} className="btn btn-primary shrink-0 px-3"><Printer size={15} aria-hidden /> Print</a>
        </div>
      </div>
    )
  }
  return (
    <div role="status" className="no-print hidden border-t border-st-amber/40 bg-st-amber-soft sm:block">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-8">
        <WifiOff size={18} className="shrink-0 text-st-amber-text" aria-hidden />
        <p className="min-w-[220px] flex-1 text-sm text-ink">
          <span className="font-semibold">Offline.</span> Showing data from <span className="tnum font-medium">{clockTime(since)}</span>.
          {' '}{CLOUD ? "Changes can't be saved until you're back online." : "Changes will sync when you're back online."}
        </p>
        <div className="flex flex-wrap gap-2">
          <a href="#/handover/print" className="btn btn-primary"><Printer size={16} aria-hidden /> Handover sheet</a>
          <a href="#/print" className="btn btn-ghost"><Printer size={16} aria-hidden /> Discharge sheets</a>
        </div>
      </div>
    </div>
  )
}

/** Last resort: wipe the saved demo and reload. Used only when "Try again" hasn't helped. */
function startOver() {
  clear()
  setIntroDone(false)
  window.location.hash = '#/'
  window.location.reload()
}

/** The calm message both safety nets show. After one failed retry it also offers a fresh start. */
function ErrorPanel({ retries, onRetry, backLink }: { retries: number; onRetry: () => void; backLink: boolean }) {
  return (
    <div role="alert" className="card mx-auto mt-6 flex max-w-md flex-col items-center gap-3 p-8 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-st-amber-soft text-st-amber-text"><TriangleAlert size={22} aria-hidden /></span>
      <h1 className="text-lg font-semibold">This screen didn't load</h1>
      <p className="text-sm text-ink-2">
        {retries === 0
          ? `${CLOUD ? 'Your changes are saved to the ward.' : 'Your changes are saved on this computer.'} ${backLink ? 'Try again, or go back to the board.' : 'Try again in a moment.'}`
          : 'It still didn\'t work. The saved demo may be damaged. Starting the demo again clears changes made on this computer.'}
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        <button className={`btn ${retries === 0 ? 'btn-primary' : 'btn-ghost'}`} onClick={onRetry}>
          <RotateCw size={16} aria-hidden /> Try again
        </button>
        {retries > 0 && <button className="btn btn-primary" onClick={startOver}>Start the demo again</button>}
        {retries === 0 && backLink && <a href="#/" className="btn btn-ghost">Back to the board</a>}
      </div>
    </div>
  )
}

type BoundaryState = { failed: boolean; retries: number }

/** Error: a broken screen shows a calm message with a retry, never a blank page. */
export class ScreenErrorBoundary extends Component<{ resetKey: string; children: ReactNode }, BoundaryState> {
  state = { failed: false, retries: 0 }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: unknown) { console.error(error) }
  componentDidUpdate(prev: { resetKey: string }) {
    // Moving to another screen clears the error.
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false, retries: 0 })
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <ErrorPanel
        retries={this.state.retries}
        backLink={this.props.resetKey !== '#/'}
        onRetry={() => { stopDemoCrash(); this.setState((s) => ({ failed: false, retries: s.retries + 1 })) }}
      />
    )
  }
}

/** The outer safety net, around everything including the header, so nothing can leave a blank page. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state = { failed: false, retries: 0 }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: unknown) { console.error(error) }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="px-4 pt-16">
        <ErrorPanel retries={this.state.retries} backLink={false}
          onRetry={() => this.setState((s) => ({ failed: false, retries: s.retries + 1 }))} />
      </main>
    )
  }
}
