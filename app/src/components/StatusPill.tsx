// A small rounded label: icon + word + colour. Used for step status.
import { CheckCircle2, Circle, CircleDashed, CircleDot, Hourglass, MinusCircle } from 'lucide-react'
import type { Tone } from '../lib/thresholds'
import { STATUS_WORD } from '../lib/store'
import type { Status } from '../lib/types'
import { TONE } from './tone'

const ICON = {
  not_started: Circle,
  in_progress: CircleDot,
  waiting: Hourglass,
  done: CheckCircle2,
  not_needed: MinusCircle,
  ready: CircleDashed,
}

export function StatusPill({ status, tone, ready }: { status: Status; tone: Tone; ready?: boolean }) {
  const key = status === 'not_started' && ready ? 'ready' : status
  const Icon = ICON[key]
  const word = key === 'ready' ? 'Ready, not picked up' : STATUS_WORD[status]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${TONE[tone].soft} ${TONE[tone].text}`}>
      <Icon size={14} strokeWidth={2} aria-hidden />
      {word}
    </span>
  )
}
