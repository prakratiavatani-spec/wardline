// Small pieces shared by the handover screens. Every colour comes with an icon and a word.
import { AlertTriangle, Baby, BedDouble, CheckCircle2, Clock, Eye, HeartHandshake, Pill, ShieldAlert, Utensils, Users } from 'lucide-react'
import { CONDITION_WORD } from '../lib/handover'
import { clockTime } from '../lib/timers'
import type { Condition, Flag, Patient } from '../lib/types'

const CONDITION_STYLE: Record<Condition, { cls: string; Icon: typeof Eye }> = {
  stable: { cls: 'bg-st-green-soft text-st-green-text', Icon: CheckCircle2 },
  watch: { cls: 'bg-st-amber-soft text-st-amber-text', Icon: Eye },
  critical: { cls: 'bg-st-red-soft text-st-red-text', Icon: AlertTriangle },
}

/** Stable / Watch / Critical. Set by the nurse, never calculated. */
export function ConditionPill({ c, size = 'md' }: { c: Condition; size?: 'md' | 'lg' }) {
  const { cls, Icon } = CONDITION_STYLE[c]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold ${cls} ${size === 'lg' ? 'px-3 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'}`}>
      <Icon size={size === 'lg' ? 16 : 13} aria-hidden /> {CONDITION_WORD[c]}
    </span>
  )
}

/** Three buttons for the nurse to set the condition. */
export function ConditionPicker({ value, onChange }: { value: Condition; onChange: (c: Condition) => void }) {
  return (
    <div role="group" aria-label="Condition" className="inline-flex rounded-full bg-inset p-1">
      {(['stable', 'watch', 'critical'] as Condition[]).map((c) => {
        const on = value === c
        const { cls, Icon } = CONDITION_STYLE[c]
        return (
          <button key={c} type="button" aria-pressed={on} onClick={() => onChange(c)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${on ? `${cls} shadow-[inset_0_0_0_1.5px_currentColor]` : 'text-ink-2 hover:text-ink'}`}>
            <Icon size={15} aria-hidden /> {CONDITION_WORD[c]}
          </button>
        )
      })}
    </div>
  )
}

/** Shown on every view of a patient with an allergy (PRD add-on §8). */
export function AllergyChip({ allergy }: { allergy: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-st-red-text px-2.5 py-1 text-xs font-semibold text-white">
      <ShieldAlert size={13} aria-hidden /> Allergy: {allergy || 'see card'}
    </span>
  )
}

const FLAG: Record<Exclude<Flag, 'allergy'>, { word: string; Icon: typeof Eye }> = {
  isolation: { word: 'Isolation', Icon: Users },
  fall_risk: { word: 'Fall risk', Icon: BedDouble },
  npo: { word: 'Nil by mouth', Icon: Utensils },
  family_concern: { word: 'Family concern', Icon: HeartHandshake },
}
export const FLAG_WORD: Record<Flag, string> = { allergy: 'Allergy', isolation: 'Isolation', fall_risk: 'Fall risk', npo: 'Nil by mouth', family_concern: 'Family concern' }

export function FlagChips({ p }: { p: Patient }) {
  return (
    <>
      {p.flags.includes('allergy') && <AllergyChip allergy={p.allergy} />}
      {p.flags.filter((f): f is Exclude<Flag, 'allergy'> => f !== 'allergy').map((f) => {
        const { word, Icon } = FLAG[f]
        return (
          <span key={f} className="inline-flex items-center gap-1 rounded-full bg-inset px-2.5 py-1 text-xs font-medium text-ink-2">
            <Icon size={13} aria-hidden /> {word}
          </span>
        )
      })}
    </>
  )
}

/** Red "overdue 35 min", blue "due 17:30". */
export function DueChip({ at, now, what }: { at: number; now: number; what?: string }) {
  const late = at < now
  const mins = Math.round(Math.abs(now - at) / 60_000)
  const span = mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)}h ${mins % 60}m`
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium tnum ${late ? 'bg-st-red-soft text-st-red-text' : 'bg-st-blue-soft text-st-blue-text'}`}>
      {what === 'dose' ? <Pill size={13} aria-hidden /> : <Clock size={13} aria-hidden />}
      {late ? `Overdue ${span}` : `Due ${clockTime(at)}`}
    </span>
  )
}

export function BabyLink({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-navy-soft px-2.5 py-1 text-xs font-medium text-navy">
      <Baby size={13} aria-hidden /> {label}
    </span>
  )
}
