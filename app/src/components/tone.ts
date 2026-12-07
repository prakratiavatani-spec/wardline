// Tailwind class names for each status colour, so components stay consistent.
import type { Tone } from '../lib/thresholds'

export const TONE = {
  grey:  { fill: 'bg-st-grey',  text: 'text-st-grey-text',  soft: 'bg-inset',          border: 'border-st-grey' },
  blue:  { fill: 'bg-st-blue',  text: 'text-st-blue-text',  soft: 'bg-st-blue-soft',  border: 'border-st-blue' },
  amber: { fill: 'bg-st-amber', text: 'text-st-amber-text', soft: 'bg-st-amber-soft', border: 'border-st-amber' },
  red:   { fill: 'bg-st-red',   text: 'text-st-red-text',   soft: 'bg-st-red-soft',   border: 'border-st-red' },
  green: { fill: 'bg-st-green', text: 'text-st-green-text', soft: 'bg-st-green-soft', border: 'border-st-green' },
} satisfies Record<Tone, Record<string, string>>

/** The word for an active step: amber can mean "past normal time" or just "waiting on someone". */
export function activeWord(tone: Tone, mins: number, limit: number): string {
  if (tone === 'red') return 'Overdue'
  if (tone === 'amber') return limit && mins > limit ? 'Running over' : 'Waiting on someone'
  if (tone === 'grey') return 'Not picked up'
  return 'On time'
}

/** The word that goes with a colour, so colour is never the only signal. */
export const TONE_WORD: Record<Tone, string> = {
  grey: 'Not started',
  blue: 'On time',
  amber: 'Running over',
  red: 'Overdue',
  green: 'Done',
}
