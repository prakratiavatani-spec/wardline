// The connection to Supabase (the shared online database).
// The URL and public key come from app/.env.local, written by `npm run seed`.
// If they're missing, CLOUD is false and the app quietly saves in this browser instead.
// ?state demos (loading, offline, error, empty) always use the browser-only store.
import { createClient } from '@supabase/supabase-js'
import { DEMO_STATE } from './demoState'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const CLOUD = !!url && !!key && !DEMO_STATE
export const supabase = CLOUD ? createClient(url!, key!) : null!

/** Shared password for the demo logins. Demo accounts only, synthetic data only. */
export const DEMO_PASSWORD = (import.meta.env.VITE_DEMO_PASSWORD as string | undefined) ?? ''
export const demoEmail = (role: string) => `${role}@wardline.test`
