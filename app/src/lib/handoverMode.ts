// "Am I handing over or taking over?" Remembered for this handover in this browser, so the
// board and the patient cards agree. It starts from the signed-in name: the incoming nurse
// (e.g. Sr. Meena) starts on "Taking over", everyone else on "Handing over".
import { useEffect, useState } from 'react'
import type { Handover } from './types'

export type HandoverMode = 'handing' | 'taking'
const KEY = 'wardline:handover-mode'

function guess(h: Handover | null, actingAs: string): HandoverMode {
  return h && actingAs.startsWith(h.incoming) ? 'taking' : 'handing'
}

export function useHandoverMode(h: Handover | null, actingAs: string): [HandoverMode, (m: HandoverMode) => void] {
  const key = `${KEY}:${h?.id ?? 'none'}:${actingAs}`
  const read = () => {
    try { return (sessionStorage.getItem(key) as HandoverMode | null) ?? guess(h, actingAs) } catch { return guess(h, actingAs) }
  }
  const [mode, setMode] = useState<HandoverMode>(read)
  // A different handover or person: start again from the guess.
  useEffect(() => { setMode(read()) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return [mode, (m) => { setMode(m); try { sessionStorage.setItem(key, m) } catch { /* fine */ } }]
}
