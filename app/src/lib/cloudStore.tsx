// The shared store: reads and writes the ward in Supabase, so every device sees the same thing.
//
// How it works, in plain words:
//   1. Nobody signed in → show the login screen.
//   2. Signed in → load the whole ward (it's small: a few dozen rows).
//   3. Listen for changes. Whenever anyone changes anything, load the ward again.
//      That's how a second device updates within a second or two.
//   4. A change made here shows at once (so the tap feels instant), then is saved.
//      If the save fails, we say why and reload the real data.
//   5. The last data loaded is kept in this browser, so the board still shows
//      something (with the offline banner) if the connection drops.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Login } from '../components/Login'
import { PageSkeleton } from '../components/States'
import { setIntroDone } from './demoState'
import { ROLES } from './meta'
import { Ctx, STEP_TEMPLATE, type Store } from './store'
import { DEMO_PASSWORD, demoEmail, supabase } from './supabase'
import { applySettings, DEFAULT_SETTINGS, type Settings } from './thresholds'
import { freshWorld } from './demoWard'
import { fromRow, resetPayload, toRow } from './wardDb'
import { onWard } from './beds'
import type { Change } from './wardOps'
import type { Discharge, Dose, Handover, HandoverItem, LogEntry, Medicine, Patient, Status, Step, StepId, Task, WardData, WatchItem } from './types'

const CACHE_KEY = 'dischargeflow:cloud-cache:v2'

interface Me { name: string; role: string; wardId: string }
interface Ward { discharges: Discharge[]; settings: Settings; clinical: WardData }

// ── Turning database rows into the shapes the screens already use ──────────

const ms = (t: string | null) => (t == null ? null : Date.parse(t))
const iso = (t: number | null) => (t == null ? null : new Date(t).toISOString())

type StepRow = {
  step_id: StepId; position: number; name: string; owner_role: string; owner: string | null
  status: Status; started_at: string | null; completed_at: string | null; note: string
}
type DischargeRow = {
  id: string; bed: number; patient_id: string; age: number; payer_type: Discharge['payerType']; insurer: string
  num_medicines: number; has_returns: boolean; advised_at: string; discharge_steps: StepRow[]
}

function toDischarge(r: DischargeRow, log: LogEntry[]): Discharge {
  return {
    id: r.id, bed: r.bed, patientId: r.patient_id, age: r.age, payerType: r.payer_type, insurer: r.insurer,
    numMedicines: r.num_medicines, hasReturns: r.has_returns, advisedAt: ms(r.advised_at)!,
    steps: [...r.discharge_steps].sort((a, b) => a.position - b.position).map((s) => ({
      id: s.step_id, name: s.name, ownerRole: s.owner_role, owner: s.owner, status: s.status,
      startedAt: ms(s.started_at), completedAt: ms(s.completed_at), note: s.note,
    })),
    log,
  }
}

async function loadWard(wardId: string): Promise<Ward> {
  const all = (table: string) => supabase.from(table).select('*').eq('ward_id', wardId).limit(5000)
  const [ward, ds, log, patients, tasks, medicines, doses, watch, handovers, items] = await Promise.all([
    supabase.from('wards').select('name, target_min, thresholds, shifts').eq('id', wardId).single(),
    supabase.from('discharges').select('*, discharge_steps(*)').eq('ward_id', wardId).order('advised_at', { ascending: false }),
    supabase.from('activity_log').select('discharge_id, patient_id, at, who, what').eq('ward_id', wardId)
      .order('at', { ascending: false }).limit(3000),
    all('patients'), all('tasks'), all('medicines'), all('medicine_doses'), all('watch_items'), all('handovers'), all('handover_items'),
  ])
  const failed = [ward, ds, log, patients, tasks, medicines, doses, watch, handovers, items].find((r) => r.error)?.error
  if (failed) throw failed
  if (!ward.data) throw new Error('Ward not found')

  const logsBy = new Map<string, LogEntry[]>()
  for (const e of log.data ?? []) {
    if (!e.discharge_id) continue
    const list = logsBy.get(e.discharge_id) ?? []
    list.push({ at: ms(e.at)!, who: e.who, text: e.what })
    logsBy.set(e.discharge_id, list)
  }
  return {
    discharges: ((ds.data ?? []) as DischargeRow[]).map((r) => toDischarge(r, logsBy.get(r.id) ?? [])),
    settings: {
      wardName: ward.data.name, targetMin: ward.data.target_min,
      thresholds: { ...DEFAULT_SETTINGS.thresholds, ...ward.data.thresholds },
      shifts: { ...DEFAULT_SETTINGS.shifts, ...ward.data.shifts },
    },
    clinical: {
      patients: (patients.data ?? []).map((r) => fromRow<Patient>(r)),
      tasks: (tasks.data ?? []).map((r) => fromRow<Task>(r)),
      medicines: (medicines.data ?? []).map((r) => fromRow<Medicine>(r)),
      doses: (doses.data ?? []).map((r) => fromRow<Dose>(r)),
      watch: (watch.data ?? []).map((r) => ({ ...fromRow<WatchItem>(r), everyHours: r.every_hours == null ? null : Number(r.every_hours) })),
      handovers: (handovers.data ?? []).map((r) => fromRow<Handover>(r)),
      items: (items.data ?? []).map((r) => fromRow<HandoverItem>(r)),
      // One change can touch two rows (a card and its handover); show it once.
      log: (log.data ?? []).filter((e, i, a) => !e.discharge_id && !(i > 0 && a[i - 1].what === e.what && a[i - 1].who === e.who))
        .map((e) => ({ at: ms(e.at)!, who: e.who, text: e.what, patientId: e.patient_id })),
    },
  }
}

function readCache(): Ward | null {
  try {
    const w = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    return w?.clinical?.patients ? w : null
  } catch { return null }
}
function writeCache(w: Ward) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(w)) } catch { /* storage blocked: fine */ }
}

// ── The provider ────────────────────────────────────────────────────────────

export function CloudStoreProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined) // undefined = still checking
  const [me, setMe] = useState<Me | null>(null)
  const [ward, setWard] = useState<Ward | null>(readCache)
  const [problem, setProblem] = useState<string | null>(null)
  const reloadTimer = useRef<number | undefined>(undefined)
  // Quick taps (ticking four critical items in a row) must not overwrite each other:
  // each change builds on the latest screen state, saves go out one at a time in order,
  // and a reload never replaces the screen while a save is still on its way.
  const latest = useRef<Ward | null>(ward)
  latest.current = ward
  const saving = useRef(0)
  const edits = useRef(0)
  const reloadWanted = useRef(false)
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve())

  // 1. Who is signed in? (Supabase remembers the login in this browser.)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  // 2. Their name, role and ward.
  useEffect(() => {
    if (!session) { setMe(null); return }
    supabase.from('staff').select('name, role, ward_id').eq('user_id', session.user.id).single().then(({ data, error }) => {
      if (error || !data) { setProblem('This login has no staff record. Run npm run seed again.'); return }
      // Demo logins are named after their role id (staff2@… is the next-shift nurse), so use that when it matches.
      const prefix = session.user.email?.split('@')[0] ?? ''
      const role = ROLES.some((r) => r.id === prefix) ? prefix : data.role
      setMe({ name: data.name, role, wardId: data.ward_id })
    })
  }, [session])

  const reload = useCallback(async () => {
    if (!me) return
    if (saving.current > 0) { reloadWanted.current = true; return }
    const startedAt = edits.current
    try {
      const w = await loadWard(me.wardId)
      // Someone tapped while this was loading: the data is already out of date, so load again after their save.
      if (edits.current !== startedAt || saving.current > 0) { reloadWanted.current = true; return }
      latest.current = w
      setWard(w)
      writeCache(w)
    } catch {
      setProblem(navigator.onLine ? "Couldn't load the latest data. Showing what was last saved here." : null)
    }
  }, [me])

  // 3. Load once, then reload whenever anyone changes anything in this ward.
  useEffect(() => {
    if (!me) return
    // The demo ward ages (times are built from "now"). If nobody has reset it for 6 hours,
    // the database swaps in a freshly built one first; otherwise this does nothing.
    const world = freshWorld()
    Promise.resolve(supabase.rpc('refresh_if_stale', { payload: resetPayload(me.wardId, world.discharges, world.ward) }))
      .catch(() => {})
      .finally(() => reload())
    // Several changes often arrive together (a step and its log line), so wait 150 ms and load once.
    const soon = () => { clearTimeout(reloadTimer.current); reloadTimer.current = window.setTimeout(reload, 150) }
    const channel = supabase.channel(`ward-${me.wardId}`)
    for (const table of ['wards', 'discharges', 'discharge_steps', 'activity_log', 'patients', 'tasks', 'medicine_doses', 'watch_items', 'handovers', 'handover_items']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon)
    }
    channel.subscribe()
    // Back online, or back to this tab: catch up on anything missed.
    window.addEventListener('online', reload)
    window.addEventListener('focus', soon)
    return () => {
      supabase.removeChannel(channel)
      window.removeEventListener('online', reload)
      window.removeEventListener('focus', soon)
    }
  }, [me, reload])

  if (session === undefined) return <Shell><PageSkeleton /></Shell>
  if (!session) return <Login />
  if (!me || !ward) return <Shell><PageSkeleton />{problem && <p className="mt-4 text-center text-sm text-st-red-text">{problem}</p>}</Shell>

  applySettings(ward.settings)
  const actingAs = me.name

  /** Show a change at once, save it, and if the save fails, say why and reload. */
  async function change(optimistic: (w: Ward) => Ward, save: () => PromiseLike<{ error: unknown; data?: unknown[] | null }>, deniedText: string) {
    if (!navigator.onLine) { setProblem("You're offline, so this change wasn't saved. Try again when you're back online."); return }
    edits.current++
    saving.current++
    const next = latest.current ? optimistic(latest.current) : latest.current
    latest.current = next
    setWard(next)
    // Wait for earlier saves, so the database sees changes in the order they were made.
    const run = saveQueue.current.then(save, save)
    saveQueue.current = run.then(() => undefined, () => undefined)
    let error: unknown = null, data: unknown[] | null | undefined
    try { ({ error, data } = await run) } catch (e) { error = e }
    saving.current--
    // The database quietly skips rows a role isn't allowed to change, so "0 rows" means "not allowed".
    // Rules the database explains itself (like the mother–baby gate pass) are shown as written.
    const said = (error as { message?: string } | null)?.message ?? ''
    if (error || (Array.isArray(data) && data.length === 0)) {
      setProblem(/gate pass|row-level security|permission/i.test(said) ? (/gate pass/i.test(said) ? said : deniedText) : error ? "That change didn't save. Showing the latest data." : deniedText)
      reloadWanted.current = true
    }
    // Once the last save lands, load the real data once (it also picks up anyone else's changes).
    if (saving.current === 0) { reloadWanted.current = false; reload() }
  }

  function updateStep(dischargeId: string, stepId: StepId, patch: (s: Step) => Step) {
    const d = latest.current!.discharges.find((x) => x.id === dischargeId)!
    const next = patch(d.steps.find((s) => s.id === stepId)!)
    return change(
      (w) => ({ ...w, discharges: w.discharges.map((x) => x.id !== dischargeId ? x : { ...x, steps: x.steps.map((s) => (s.id === stepId ? next : s)) }) }),
      () => supabase.from('discharge_steps')
        .update({ status: next.status, owner: next.owner, note: next.note, started_at: iso(next.startedAt), completed_at: iso(next.completedAt) })
        .eq('discharge_id', dischargeId).eq('step_id', stepId).select('step_id'),
      `Your role can't change “${next.name}”. Ask the ${next.ownerRole.toLowerCase()} or the charge nurse.`,
    )
  }

  const store: Store = {
    ward: onWard(ward.clinical, ward.discharges),
    wardAct(op) {
      let ch: Change
      try { ch = op(latest.current!.clinical, { who: actingAs, now: Date.now() }) } catch { return }
      change(
        (w) => ({ ...w, clinical: { ...ch.ward, log: [{ at: Date.now(), who: actingAs, text: ch.text, patientId: ch.patientId }, ...ch.ward.log] } }),
        async () => {
          // Each changed row is saved with the sentence for the log; the database adds who and when.
          for (const wr of ch.writes) {
            const r = await supabase.from(wr.table).upsert(toRow(wr.row, { ward_id: me!.wardId, change_note: ch.text })).select()
            if (r.error || !r.data?.length) return r
          }
          return { error: null, data: [true] }
        },
        'Only nurses can change patient cards and handovers. Your role can read them.',
      )
    },
    mode: 'cloud',
    signOut: () => { supabase.auth.signOut(); localStorage.removeItem(CACHE_KEY); setWard(null) },
    discharges: ward.discharges,
    role: me.role,
    actingAs,
    // Switching role = signing in as that role's demo account.
    setRole: async (id) => {
      const { error } = await supabase.auth.signInWithPassword({ email: demoEmail(id), password: DEMO_PASSWORD })
      if (error) setProblem(`Couldn't switch to ${ROLES.find((r) => r.id === id)?.label ?? id}.`)
    },

    // (The activity log is written by the database itself, so these don't write log lines.)
    setStatus(dischargeId, stepId, status) {
      const now = Date.now()
      updateStep(dischargeId, stepId, (s) => ({
        ...s, status,
        startedAt: status === 'not_started' ? null : s.startedAt ?? now,
        completedAt: status === 'done' ? now : null,
        owner: s.owner ?? (status === 'not_started' || status === 'not_needed' ? null : actingAs),
      }))
    },
    setOwner: (dischargeId, stepId, owner) => { updateStep(dischargeId, stepId, (s) => ({ ...s, owner })) },
    setNote: (dischargeId, stepId, note) => { updateStep(dischargeId, stepId, (s) => ({ ...s, note })) },
    restoreStep: (dischargeId, before) => { updateStep(dischargeId, before.id, () => before) },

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
        id, bed, patientId: patientId ?? `P-${Math.floor(100000 + Math.random() * 900000)}`, age: age ?? 0, payerType, insurer,
        numMedicines: 0, hasReturns: false, advisedAt: now, steps,
        log: [{ at: now, who: actingAs, text: `Started discharge (advised by ${doctor})` }],
      }
      change(
        (w) => ({ ...w, discharges: [d, ...w.discharges] }),
        async () => {
          const a = await supabase.from('discharges').insert({
            id, ward_id: me!.wardId, bed, patient_id: d.patientId, age: d.age, payer_type: payerType, insurer,
            advised_at: iso(now), created_by: actingAs,
          })
          if (a.error) return a
          return supabase.from('discharge_steps').insert(steps.map((s, i) => ({
            discharge_id: id, step_id: s.id, position: i, name: s.name, owner_role: s.ownerRole, owner: s.owner,
            status: s.status, started_at: iso(s.startedAt), completed_at: iso(s.completedAt), note: '',
          })))
        },
        'Only nurses can start a discharge.',
      )
      return id
    },

    settings: ward.settings,
    saveSettings(s) {
      change(
        (w) => ({ ...w, settings: s }),
        () => supabase.from('wards').update({ name: s.wardName, target_min: s.targetMin, thresholds: s.thresholds, shifts: s.shifts }).eq('id', me!.wardId).select('id'),
        'Only the charge nurse or manager can change ward settings.',
      )
    },

    async resetDemo() {
      setIntroDone(false)
      // The app builds a fresh demo (pinned to now and the current shift); the database swaps it in.
      const world = freshWorld()
      const { error } = await supabase.rpc('reset_ward', { payload: resetPayload(me!.wardId, world.discharges, world.ward) })
      if (error) setProblem(/Only/.test(error.message) ? 'Only the charge nurse or manager can reset the demo.' : "The reset didn't work. Showing the latest data.")
      reload()
    },
  }

  return (
    <Ctx.Provider value={store}>
      {children}
      {problem && <Problem text={problem} onClose={() => setProblem(null)} />}
    </Ctx.Provider>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-6 md:px-8" aria-busy="true">{children}</main>
}

/** A small message at the bottom when a change didn't save. Stays until closed, so nobody misses it. */
function Problem({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div role="alert" className="no-print fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-[var(--shadow-lift)]">
      <p className="flex-1">{text}</p>
      <button className="min-h-11 rounded-full px-3 font-medium text-white/80 hover:text-white" onClick={onClose}>Close</button>
    </div>
  )
}

