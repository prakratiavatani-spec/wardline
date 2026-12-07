// Fixed reference info: short step names, icons, staff lists, roles.
import {
  ClipboardCheck, DoorOpen, FileText, Pill, Receipt, ShieldCheck, Stethoscope, Wallet, type LucideIcon,
} from 'lucide-react'
import type { StepId } from './types'

/** Short labels for tight spaces ("Billing · waiting 1h 15m") */
export const STEP_SHORT: Record<StepId, string> = {
  advised: 'Advised',
  orders: 'Nurse orders',
  summary: 'Summary',
  bill: 'Billing',
  tpa: 'TPA',
  pharmacy: 'Pharmacy',
  settle: 'Bill settlement',
  gatepass: 'Gate pass',
}

/** Step name for use mid-sentence: lowercase, except acronyms like TPA. */
export function stepWord(id: StepId): string {
  const w = STEP_SHORT[id]
  return w === 'TPA' ? w : w.toLowerCase()
}

export const STEP_ICON: Record<StepId, LucideIcon> = {
  advised: Stethoscope,
  orders: ClipboardCheck,
  summary: FileText,
  bill: Receipt,
  tpa: ShieldCheck,
  pharmacy: Pill,
  settle: Wallet,
  gatepass: DoorOpen,
}

// Fictional staff (same names as the data generator).
export const STAFF: Record<string, string[]> = {
  'Doctor': ['Dr. Meera Rao', 'Dr. Arjun Pillai', 'Dr. Sana Qureshi'],
  'Staff nurse': ['Nurse Anjali', 'Nurse Ritu', 'Nurse Joseph', 'Nurse Kavya'],
  'Summary executive': ['Pooja (Summary)', 'Imran (Summary)'],
  'Billing desk': ['Rahul (Billing)', 'Sneha (Billing)', 'Vikram (Billing)'],
  'TPA desk': ['Farah (TPA)', 'Deepak (TPA)'],
  'Pharmacy': ['Manoj (Pharmacy)', 'Lata (Pharmacy)'],
  'Security': ['Gate desk A', 'Gate desk B'],
}

/**
 * Who you are "acting as" (no real login). `person` signs the activity log.
 * `desk` is the step owner role this team works on; teams with a desk get "My queue".
 */
export const ROLES: { id: string; label: string; person: string; desk?: string; deskLabel?: string }[] = [
  { id: 'charge', label: 'Charge nurse', person: 'Sister Priya (Charge nurse)' },
  { id: 'staff', label: 'Staff nurse', person: 'Sr. Kavya (Staff nurse)' },
  { id: 'staff2', label: 'Staff nurse, next shift', person: 'Sr. Meena (Staff nurse)' },
  { id: 'billing', label: 'Billing', person: 'Rahul (Billing)', desk: 'Billing desk', deskLabel: 'the billing desk' },
  { id: 'tpa', label: 'TPA desk', person: 'Farah (TPA)', desk: 'TPA desk', deskLabel: 'the TPA desk' },
  { id: 'pharmacy', label: 'Pharmacy', person: 'Manoj (Pharmacy)', desk: 'Pharmacy', deskLabel: 'pharmacy' },
  { id: 'summary', label: 'Summary', person: 'Pooja (Summary)', desk: 'Summary executive', deskLabel: 'the summary desk' },
  { id: 'manager', label: 'Manager', person: 'Dr. Nisha (Manager)' },
]

export function roleById(id: string) {
  return ROLES.find((r) => r.id === id) ?? ROLES[0]
}

export const PAYERS = ['Cash', 'TPA', 'Corporate', 'Govt scheme'] as const
export const TPA_INSURERS = ['Suraksha Health TPA', 'Navjeevan Insurance', 'Kavach General', 'Arogya Plus']

export function insurerFor(payer: string, tpaInsurer: string): string {
  if (payer === 'TPA') return tpaInsurer
  if (payer === 'Govt scheme') return 'PM-JAY (state)'
  if (payer === 'Corporate') return 'Corporate tie-up'
  return 'None'
}

/** Nurses can change patient cards, handovers and start discharges. */
export const isNurse = (role: string) => role === 'charge' || role === 'staff' || role === 'staff2'
