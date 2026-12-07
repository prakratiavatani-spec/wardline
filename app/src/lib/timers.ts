// Time helpers: a ticking clock and friendly duration text.
import { useEffect, useState } from 'react'

/** Returns the current time and re-renders the component every `everyMs`, so timers tick. */
export function useNow(everyMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

/** 75 → "1h 15m", 40 → "40m", 0.4 → "<1m" */
export function formatMins(mins: number): string {
  if (mins < 1) return '<1m'
  const m = Math.round(mins)
  const h = Math.floor(m / 60)
  const r = m % 60
  if (h === 0) return `${r}m`
  return r === 0 ? `${h}h` : `${h}h ${r}m`
}

/** 1765000000000 → "10:42" */
export function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

export function todayLabel(ms: number): string {
  return new Date(ms).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
}
