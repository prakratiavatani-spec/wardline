// The app's shared memory. Every screen reads discharges from here and every change
// goes through one of these actions.
//
// Two versions of the same store:
//   local: saves in this browser only (localStorage). Used when Supabase isn't set up, and for ?state demos.
//   cloud: saves to Supabase so every device sees the same ward live (cloudStore.tsx).
// Screens can't tell the difference; they only call useStore().
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { clear, load, save, type SavedState } from './storage'
import { freshWorld } from './demoWard'
import { EMPTY_WARD } from './wardDb'
import type { Change, Ctx as OpCtx } from './wardOps'
import { DEMO_STATE, setIntroDone } from './demoState'
import { applySettings, DEFAULT_SETTINGS, type Settings } from './thresholds'
import { ROLES } from './meta'
import { onWard } from './beds'
import { CLOUD, databaseAwake } from './supabase'
import { CloudStoreProvider } from './cloudStore'
import { PageSkeleton } from '../components/States'
import { Moon } from 'lucide-react'
import type { Discharge, PayerType, Status, Step, StepId, WardData } from './types'

export const STEP_TEMPLATE: Pick<Step, 'id' | 'name' | 'ownerRole'>[] = [
  { id: 'advised', name: 'Discharge advised', ownerRole: 'Doctor' },
  { id: 'orders', name: 'Discharge orders executed', ownerRole: 'Staff nurse' },
  { id: 'summary', name: 'Discharge summary prepared', ownerRole: 'Summary executive' },
  { id: 'bill', name: 'Final bill prepared', ownerRole: 'Billing desk' },
  { id: 'tpa', name: 'Insurance / TPA approval', ownerRole: 'TPA desk' },
  { id: 'pharmacy', name: 'Medicines issued and returns processed', ownerRole: 'Pharmacy' },
  { id: 'settle', name: 'Bill settled and handed over', ownerRole: 'Billing desk' },
  { id: 'gatepass', name: 'Gate pass issued, patient leaves', ownerRole: 'Security' },
]

export const STATUS_WORD: Record<Status, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  waiting: 'Waiting on someone',
  done: 'Done',
  not_needed: 'Not needed',
}

export interface NewDischarge { bed: number; payerType: PayerType; insurer: string; doctor: string; patientId?: string; age?: number }

export interface Store {
  /** 'cloud' when connected to Supabase, 'local' when saving in this browser only. */
  mode: 'local' | 'cloud'
  signOut: () => void
  discharges: Discharge[]
  role: string
  actingAs: string
  setRole: (id: string) => void
  setStatus: (dischargeId: string, stepId: StepId, status: Status) => void
  setOwner: (dischargeId: string, stepId: StepId, owner: string | null) => void
  setNote: (dischargeId: string, stepId: StepId, note: string) => void
  restoreStep: (dischargeId: string, before: Step) => void
  settings: Settings
  saveSettings: (s: Settings) => void
  startDischarge: (input: NewDischarge) => string
  resetDemo: () => void
  /** Patients, tasks, medicines and handovers (M9). */
  ward: WardData
  /** Run one ward change (see wardOps.ts): shows at once, saves, and logs who did it. */
  wardAct: (op: (w: WardData, c: OpCtx) => Change) => void
}

export const Ctx = createContext<Store | null>(null)
const STALE_AFTER_MS = 12 * 60 * 60_000

function initialState(): SavedState & { settings: Settings; ward: WardData } {
  const saved = load()
  const settings = { ...DEFAULT_SETTINGS, ...saved?.settings }
  // A demo saved more than 12 hours ago would show silly timers, so start fresh
  // (but keep the person's settings). Damaged saves arrive here with no discharges, so they start fresh too.
  if (DEMO_STATE === 'empty') return { discharges: [], ward: EMPTY_WARD, role: saved?.role ?? 'charge', settings }
  applySettings(settings) // the demo ward is pinned to this ward's shift times
  const fresh = !saved || !saved.ward || saved.discharges.every((d) => Date.now() - d.advisedAt > STALE_AFTER_MS)
  if (!fresh) return { ...saved, ward: saved.ward!, settings }
  const world = freshWorld()
  return { discharges: world.discharges, ward: world.ward, role: saved?.role ?? 'charge', settings }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  // Before using the shared database, check it's awake. If not, fall back to the demo ward in this browser.
  const [backend, setBackend] = useState<'checking' | 'cloud' | 'asleep' | 'local'>(CLOUD ? 'checking' : 'local')
  useEffect(() => { if (CLOUD) databaseAwake().then((ok) => setBackend(ok ? 'cloud' : 'asleep')) }, [])
  if (backend === 'checking') return <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 md:px-8"><PageSkeleton /></main>
  if (backend === 'cloud') return <CloudStoreProvider>{children}</CloudStoreProvider>
  return <LocalStoreProvider>{backend === 'asleep' && <AsleepNote />}{children}</LocalStoreProvider>
}

/** Shown when the shared database didn't answer: the visitor still gets the full app, saved in their browser. */
function AsleepNote() {
  return (
    <p role="status" className="flex items-center justify-center gap-2 bg-inset px-4 py-2 text-center text-[13px] text-ink-2">
      <Moon size={14} aria-hidden className="shrink-0" />
      Showing the demo ward on this device. Changes stay in this browser, and live sync between devices is paused.
    </p>
  )
}

/** The original browser-only store. */
function LocalStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(initialState)
  // ?state=empty is a look-only demo, so it never overwrites the saved ward.
  useEffect(() => { if (DEMO_STATE !== 'empty') save(state) }, [state])
  // Hand the current settings to the rules before any screen draws.
  applySettings(state.settings)

  const actingAs = ROLES.find((r) => r.id === state.role)?.person ?? 'Charge nurse'

  /** Change one step of one discharge and add a log line, in a single update. */
  function updateStep(dischargeId: string, stepId: StepId, change: (s: Step) => Step, logText: string) {
    setState((prev) => ({
      ...prev,
      discharges: prev.discharges.map((d) =>
        d.id !== dischargeId ? d : {
          ...d,
          steps: d.steps.map((s) => (s.id === stepId ? change(s) : s)),
          log: [{ at: Date.now(), who: actingAs, text: logText }, ...d.log],
        }),
    }))
  }

  const store: Store = {
    ward: onWard(state.ward, state.discharges),
    wardAct(op) {
      setState((prev) => {
        try {
          const ch = op(prev.ward, { who: actingAs, now: Date.now() })
          return { ...prev, ward: { ...ch.ward, log: [{ at: Date.now(), who: actingAs, text: ch.text, patientId: ch.patientId }, ...ch.ward.log] } }
        } catch {
          return prev // the screen stops this from happening; nothing to change
        }
      })
    },
    mode: 'local',
    signOut: () => {},
    discharges: state.discharges,
    role: state.role,
    actingAs,
    setRole: (id) => setState((p) => ({ ...p, role: id })),

    setStatus(dischargeId, stepId, status) {
      const now = Date.now()
      const d = state.discharges.find((x) => x.id === dischargeId)!
      const step = d.steps.find((s) => s.id === stepId)!
      updateStep(dischargeId, stepId, (s) => ({
        ...s,
        status,
        startedAt: status === 'not_started' ? null : s.startedAt ?? now,
        completedAt: status === 'done' ? now : null,
        // whoever starts an unowned step becomes its owner
        owner: s.owner ?? (status === 'not_started' || status === 'not_needed' ? null : actingAs),
      }), `Changed “${step.name}” to ${STATUS_WORD[status].toLowerCase()}`)
    },

    setOwner(dischargeId, stepId, owner) {
      const step = state.discharges.find((x) => x.id === dischargeId)!.steps.find((s) => s.id === stepId)!
      updateStep(dischargeId, stepId, (s) => ({ ...s, owner }),
        owner ? `Assigned “${step.name}” to ${owner}` : `Unassigned “${step.name}”`)
    },

    setNote(dischargeId, stepId, note) {
      const step = state.discharges.find((x) => x.id === dischargeId)!.steps.find((s) => s.id === stepId)!
      updateStep(dischargeId, stepId, (s) => ({ ...s, note }),
        note ? `Note on “${step.name}”: ${note}` : `Cleared note on “${step.name}”`)
    },

    /** Undo: put a step back exactly as it was (status, times, owner, note). */
    restoreStep(dischargeId, before) {
      updateStep(dischargeId, before.id, () => before, `Undid last change to “${before.name}”`)
    },

    startDischarge({ bed, payerType, insurer, doctor, patientId, age }) {
      const now = Date.now()
      const id = `N${now.toString(36).toUpperCase()}`
      const needsTpa = payerType === 'TPA' || payerType === 'Govt scheme'
      const steps: Step[] = STEP_TEMPLATE.map((t) => ({
        ...t,
        owner: t.id === 'advised' ? doctor : null,
        status: t.id === 'advised' ? 'done' : t.id === 'tpa' && !needsTpa ? 'not_needed' : 'not_started',
        startedAt: t.id === 'advised' ? now : null,
        completedAt: t.id === 'advised' ? now : null,
        note: '',
      }))
      const d: Discharge = {
        id, bed, patientId: patientId ?? `P-${Math.floor(100000 + Math.random() * 900000)}`, age: age ?? 0,
        payerType, insurer, numMedicines: 0, hasReturns: false, advisedAt: now, steps,
        log: [{ at: now, who: actingAs, text: `Started discharge (advised by ${doctor})` }],
      }
      setState((p) => ({ ...p, discharges: [d, ...p.discharges] }))
      return id
    },

    settings: state.settings,
    saveSettings: (settings) => setState((p) => ({ ...p, settings })),

    /** Back to the starting demo: today's discharges re-anchored to now, guide shown again. Settings are kept. */
    resetDemo() {
      clear()
      setIntroDone(false) // show the first-time guide again
      const world = freshWorld()
      setState((p) => ({ discharges: world.discharges, ward: world.ward, role: p.role, settings: p.settings }))
    },
  }

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore must be used inside <StoreProvider>')
  return s
}
