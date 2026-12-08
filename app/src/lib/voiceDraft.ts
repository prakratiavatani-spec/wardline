// Turns a nurse's own words (spoken or typed, Hinglish or English) into a draft:
// key concern, what was done, new tasks with times, a condition change, family note.
// Simple rules, no AI: it runs in the browser, costs nothing and sends nothing anywhere.
// It never adds anything the nurse didn't say. Whatever it isn't sure about is marked
// "Please check", and nothing is saved until the nurse presses Save.
import type { Condition } from './types'

const MIN = 60_000
const HOUR = 60 * MIN

export interface DraftTask { id: string; text: string; time: string; check: boolean } // time "HH:MM" or ""
export interface DraftLine { id: string; text: string; to: Target }
export type Target = 'concern' | 'action' | 'task' | 'family' | 'skip'

export interface VoiceDraft {
  concern: string
  concernCheck: boolean
  actions: string[]
  tasks: DraftTask[]
  condition: Condition | null
  conditionCheck: boolean
  family: string
  /** Bits the rules couldn't place. The nurse picks where each goes. */
  unsorted: DraftLine[]
}

let n = 0
const uid = () => `v${Date.now().toString(36)}${(n++).toString(36)}`

// ── Words the rules look for ─────────────────────────────────────────────

// Something already done: the clause ends with a past-tense verb ("call kiya", "de diya", "informed").
const PAST = /\b(kiya|kiye|ki|kar diya|kar di|kar diye|diya|di|diye|de diya|de di|liya|li|le liya|bheja|bheji|bhej diya|bhej di|lagaya|lagayi|laga diya|laga di|bola|boli|bataya|batayi|bata diya|kara diya|kara di|karwaya|karwa diya|lag gaya|ho gaya|ho gayi|aa gaya|aa gayi|mil gaya|informed|called|gave|given|sent|done|checked|started|stopped|removed|changed)( hai| hain| tha| thi| the| gaya| gayi| hua| hui)?$/i
// Something still to do: "bhejna hai", "check karna", "lagana hai", "next shift".
const FUTURE = /\b(karna|karni|karne|karwana|dena|deni|dene|bhejna|bhejni|bhejne|lena|leni|lene|lagana|lagani|dekhna|dekhni|rakhna|rakhni|nikalna|badalna|need to|needs to|has to|have to|to be done|to send|to give|to check|due|next shift|follow ?up|recheck|remind)\b/i
const CONCERN = /\b(dard|pain|bukhar|fever|temp|ghabrahat|anxious|pareshan|worried|worry|concern|saans|breath|breathless|khoon|bleed|bleeding|sugar|bp|pressure|ulti|vomit|chakkar|dizzy|kam|low|high|drop|gir|sujan|swelling|neend|confus|behosh|drowsy|kha nahi|pee nahi|urine|platelet|spo2|oxygen|baaki|pending|infection|rash|weak|kamzor)\b/i
const FAMILY = /\b(family|ghar wale|gharwale|beta|beti|bete|husband|pati|wife|patni|maa|papa|mother-in-law|saas|attendant|relative|rishtedaar|bhai|behen)\b/i
// Things that happened to the patient ("BP 90 pe aa gaya") are a concern, not an action the nurse took.
const HAPPENED = /\b(hua|hui|hue|aa gaya|aa gayi|ho gaya|ho gayi|gir gaya|gir gayi|badh gaya|badh gayi|ghat gaya|ghat gayi|started|dropped|rose)( hai| hain| tha| thi)?$/i
const NEGATION = /\b(nahi|nahin|not|no)\b/i

const WORD_NUM: Record<string, number> = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, aadhe: 0.5, half: 0.5, 'half an': 0.5 }

// ── Times ────────────────────────────────────────────────────────────────

const CLOCK = /\b(subah|morning|dopahar|afternoon|shaam|sham|evening|raat|night)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(baje|bje|bajkar|am|pm|o'?clock)\b/i
const IN_ABOUT = /\b(har\s+)?(\d+|ek|do|teen|chaar|char|paanch|aadhe|half an|half)\s*(ghante|ghanta|ghanton|hours?|hrs?|min|mins|minutes?)\s*(mein|me|mai|baad|bad|later)?\b/i
const IN_PREFIX = /\bin\s+(\d+)\s*(hours?|hrs?|min|mins|minutes?)\b/i

const hhmm = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** The next time the clock shows h:m, from now. */
function nextAt(h: number, m: number, now: number): number {
  const t = new Date(now).setHours(h, m, 0, 0)
  return t > now - 15 * MIN ? t : t + 24 * HOUR
}

/** Finds a time in the clause. Returns the clause without it, and whether the time is a guess. */
export function findTime(clause: string, now: number): { time: string; rest: string; check: boolean } | null {
  let m = clause.match(CLOCK)
  if (m) {
    const word = (m[1] ?? '').toLowerCase()
    const suffix = m[4].toLowerCase()
    let h = Number(m[2]) % 24
    const min = Number(m[3] ?? 0)
    let check = false
    if (/subah|morning|am/.test(word + suffix)) h = h % 12
    else if (/dopahar|afternoon/.test(word)) h = h < 12 && h <= 5 ? h + 12 : h
    else if (/shaam|sham|evening|pm/.test(word + suffix)) h = h < 12 ? h + 12 : h
    else if (/raat|night/.test(word)) h = h >= 7 && h < 12 ? h + 12 : h
    else if (h <= 12) {
      // "10 baje" with no morning/evening: take whichever 10 o'clock comes next, and ask the nurse to check.
      const a = nextAt(h % 12, min, now), b = nextAt((h % 12) + 12, min, now)
      h = new Date(Math.min(a, b)).getHours()
      check = true
    }
    return { time: hhmm(nextAt(h, min, now)), rest: clause.replace(m[0], ' '), check }
  }
  const hourly = clause.match(/\bhar\s+(ghante|hour)\b|\b(hourly|every hour)\b/i)
  if (hourly) return { time: hhmm(now + HOUR), rest: clause, check: true }
  m = clause.match(IN_ABOUT) ?? clause.match(IN_PREFIX)
  if (m) {
    const every = clause.match(IN_ABOUT) ? !!m[1] : false
    const raw = (clause.match(IN_ABOUT) ? m[2] : m[1]).toLowerCase()
    const unit = (clause.match(IN_ABOUT) ? m[3] : m[2]).toLowerCase()
    const qty = WORD_NUM[raw] ?? Number(raw)
    const ms = qty * (unit.startsWith('m') ? MIN : HOUR)
    // "har 2 ghante" (every 2 hours) keeps its words in the task, and the first one is due in 2 hours.
    return { time: hhmm(now + ms), rest: every ? clause : clause.replace(m[0], ' '), check: every }
  }
  return null
}

// ── Splitting what was said into clauses ─────────────────────────────────

const tidy = (s: string) => {
  const t = s.replace(/\s+/g, ' ').replace(/^[\s,;:-]+|[\s,;:-]+$/g, '').replace(/^(aur|and|phir|then|toh|to|also|bhi)\s+/i, '')
    .replace(/\s+(in|mein|me|baad|at|by|pe|par)$/i, '').replace(/\u2024/g, '.')
  return t ? t[0].toUpperCase() + t.slice(1) : ''
}

export function clauses(text: string): string[] {
  // "Dr. Pillai" is not the end of a sentence.
  const parts = text.replace(/\b(Dr|Sr|Mr|Mrs|Ms|No|St)\./g, '$1\u2024')
    .split(/[.!?\n।;]+|,\s*|\s+(?:aur phir|and then|phir|then)\s+/i)
    .flatMap((p) => {
      // Split on "aur"/"and" only when both sides are full thoughts, so "BP aur pulse check karna" stays whole.
      const bits = p.split(/\s+(?:aur|and)\s+/i)
      return bits.length > 1 && bits.every((b) => b.trim().split(/\s+/).length >= 3) ? bits : [p]
    })
    .map(tidy)
    .filter(Boolean)
  // A scrap of one or two words ("101 tha") belongs with the thought before it.
  const out: string[] = []
  for (const p of parts) {
    if (out.length && p.split(/\s+/).length < 3 && !FUTURE.test(p) && !CLOCK.test(p)) out[out.length - 1] += `, ${p[0].toLowerCase()}${p.slice(1)}`
    else out.push(p)
  }
  return out
}

function conditionIn(c: string): { value: Condition; check: boolean } | null {
  const neg = NEGATION.test(c)
  if (/\b(critical|serious|sinking)\b/i.test(c)) return { value: 'critical', check: neg }
  if (/\b(watch|nazar)\b/i.test(c) && /\b(condition|patient|rakh|on)\b/i.test(c)) return { value: 'watch', check: neg }
  if (/\b(stable)\b/i.test(c)) return { value: 'stable', check: neg }
  if (/\b(theek|thik|better|behtar)\b/i.test(c) && c.split(/\s+/).length <= 6) return { value: 'stable', check: true }
  return null
}

// ── The draft ────────────────────────────────────────────────────────────

export function sortNote(text: string, now: number): VoiceDraft {
  const d: VoiceDraft = { concern: '', concernCheck: false, actions: [], tasks: [], condition: null, conditionCheck: false, family: '', unsorted: [] }
  const concerns: string[] = []
  const family: string[] = []

  for (const c of clauses(text)) {
    const time = findTime(c, now)
    const bare = (time ? time.rest : c).trim().replace(/\s+/g, ' ')

    const cond = conditionIn(c)
    if (cond && c.split(/\s+/).length <= 6) {
      // A short "condition critical hai": only the condition. A second mention wins, but asks to check.
      d.conditionCheck = d.conditionCheck || cond.check || (d.condition != null && d.condition !== cond.value)
      d.condition = cond.value
      continue
    }

    if (HAPPENED.test(bare) && CONCERN.test(c)) concerns.push(c)
    else if (PAST.test(bare)) d.actions.push(c)
    else if (FUTURE.test(c) || (time && !PAST.test(bare))) {
      d.tasks.push({ id: uid(), text: tidy(time && !time.check ? time.rest : time ? time.rest : c), time: time?.time ?? '', check: !time || time.check })
    } else if (FAMILY.test(c)) family.push(c)
    else if (CONCERN.test(c)) concerns.push(c)
    else d.unsorted.push({ id: uid(), text: c, to: 'skip' })
  }

  d.concern = concerns.join('; ')
  d.concernCheck = concerns.length > 1
  d.family = family.join('. ')
  return d
}

/** Puts the bits the nurse placed by hand into the draft. */
export function placeUnsorted(d: VoiceDraft, now: number): VoiceDraft {
  const out: VoiceDraft = { ...d, actions: [...d.actions], tasks: [...d.tasks], unsorted: [] }
  for (const u of d.unsorted) {
    if (u.to === 'concern') out.concern = [out.concern, u.text].filter(Boolean).join('; ')
    if (u.to === 'action') out.actions.push(u.text)
    if (u.to === 'family') out.family = [out.family, u.text].filter(Boolean).join('. ')
    if (u.to === 'task') {
      const t = findTime(u.text, now)
      out.tasks.push({ id: uid(), text: tidy(t ? t.rest : u.text), time: t?.time ?? '', check: true })
    }
  }
  return out
}

/** "18:30" typed in a task → a time stamp (tomorrow if it's already well past). */
export function dueFromClock(time: string, now: number): number | null {
  if (!/^\d{2}:\d{2}$/.test(time)) return null
  const [h, m] = time.split(':').map(Number)
  return nextAt(h, m, now)
}

/** Three fictional Hinglish notes, for demos and for trying it without a microphone. */
export const SAMPLE_NOTES: { label: string; text: string }[] = [
  {
    label: 'Low platelets',
    text: 'Platelet abhi bhi kam hai, gum se thoda bleeding hua. Dr. Pillai ko call kiya, unhone count repeat karne bola. 10 baje platelet count bhejna hai. Vitals har 2 ghante check karna hai. Condition critical hai.',
  },
  {
    label: 'Fever overnight',
    text: 'Patient ko raat se bukhar hai, 101 tha. Paracetamol 6 baje de diya. Family pareshan hai, beta raat ko rukega. Subah 8 baje CBC sample bhejna hai.',
  },
  {
    label: 'Post-op pain',
    text: 'Knee wale patient ka pain abhi bhi 7 hai, rescue dose de diya. Drain mein 50 ml aaya. 1 ghante mein pain score dobara check karna hai. Physio ko inform kar diya, kal subah walk karana hai.',
  },
]
