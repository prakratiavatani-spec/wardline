// The rarer states (loading, offline, error, empty) are hard to see on purpose in a prototype
// that runs on one computer. Adding ?state=loading (or offline, error, empty) to the address
// shows one, e.g. http://localhost:5240/?state=offline#/  Handy for demos and the video.
import { useEffect, useState } from 'react'

export type DemoState = 'loading' | 'offline' | 'error' | 'empty' | null
export const DEMO_STATE = new URLSearchParams(window.location.search).get('state') as DemoState

/** Is the browser online? Also remembers when we last had a connection, for the banner. */
export function useConnection(): { online: boolean; since: number } {
  const forced = DEMO_STATE === 'offline'
  const [online, setOnline] = useState(() => !forced && navigator.onLine)
  const [since, setSince] = useState(() => Date.now())
  useEffect(() => {
    if (forced) return
    const on = () => setOnline(true)
    const off = () => { setOnline(false); setSince(Date.now()) }
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [forced])
  return { online, since }
}

/** Shows the loading skeleton for a couple of seconds when ?state=loading is set. */
export function useDemoLoading(ms = 2500): boolean {
  const [loading, setLoading] = useState(DEMO_STATE === 'loading')
  useEffect(() => {
    if (!loading) return
    const id = setTimeout(() => setLoading(false), ms)
    return () => clearTimeout(id)
  }, [loading, ms])
  return loading
}

// ?state=error breaks the screen until "Try again" is pressed, so the retry can be seen working.
let crashing = DEMO_STATE === 'error'
export function stopDemoCrash(): void { crashing = false }
export function DemoCrash(): null {
  if (crashing) throw new Error('Demo error (?state=error)')
  return null
}

// First-time guide on the board: shown until someone presses "Got it".
const INTRO_KEY = 'dischargeflow:intro-done'
export function introDone(): boolean {
  try { return localStorage.getItem(INTRO_KEY) === '1' } catch { return false }
}
export function setIntroDone(done: boolean): void {
  try { if (done) localStorage.setItem(INTRO_KEY, '1'); else localStorage.removeItem(INTRO_KEY) } catch { /* ignore */ }
}
