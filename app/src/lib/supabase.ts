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

/**
 * Is the shared database answering? Free Supabase projects fall asleep after a quiet week.
 * If it doesn't answer within 6 seconds, the app opens the built-in demo ward instead,
 * so a visitor never lands on an error screen. `?db=asleep` pretends it's asleep, for testing.
 */
export async function databaseAwake(): Promise<boolean> {
  if (new URLSearchParams(location.search).get('db') === 'asleep') return false
  try {
    const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: key! }, signal: AbortSignal.timeout(6000) })
    return res.ok
  } catch {
    return false
  }
}
