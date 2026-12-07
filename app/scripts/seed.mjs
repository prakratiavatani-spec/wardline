// Loads the demo into Supabase: the ward, one login per role, and today's discharges.
// Run from the app folder:  npm run seed
// Safe to run again: it updates what's there and resets the discharges to "now".
//
// Reads keys from ../supabase/.env (never committed). Writes app/.env.local with the
// public values the app needs, plus a shared password for the demo logins.
import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

const ENV = new URL('../../supabase/.env', import.meta.url)
const APP_ENV = new URL('../.env.local', import.meta.url)
const TODAY = new URL('../src/data/today.json', import.meta.url)

if (!existsSync(ENV)) {
  console.error('Missing supabase/.env. Copy supabase/.env.example to supabase/.env and fill it in.')
  process.exit(1)
}
process.loadEnvFile(ENV)
const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY } = process.env
for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY })) {
  if (!v) { console.error(`supabase/.env is missing ${k}`); process.exit(1) }
}

// One shared password for the demo logins, made once and kept in supabase/.env.
let password = process.env.DEMO_PASSWORD
if (!password) {
  password = `demo-${randomBytes(9).toString('base64url')}`
  appendFileSync(ENV, `\n# Shared password for the demo logins (made by the seed script)\nDEMO_PASSWORD=${password}\n`)
}

const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } })
const WARD = 'ward-4b'

// Fictional people, one per role. Emails use .test, which can never be a real address.
const PEOPLE = [
  { role: 'charge',   name: 'Sister Priya (Charge nurse)', email: 'charge@wardline.test' },
  { role: 'staff',    name: 'Sr. Kavya (Staff nurse)',     email: 'staff@wardline.test' },
  { role: 'staff',    name: 'Sr. Meena (Staff nurse)',     email: 'staff2@wardline.test' },
  { role: 'billing',  name: 'Rahul (Billing)',             email: 'billing@wardline.test' },
  { role: 'tpa',      name: 'Farah (TPA)',                 email: 'tpa@wardline.test' },
  { role: 'pharmacy', name: 'Manoj (Pharmacy)',            email: 'pharmacy@wardline.test' },
  { role: 'summary',  name: 'Pooja (Summary)',             email: 'summary@wardline.test' },
  { role: 'manager',  name: 'Dr. Nisha (Manager)',         email: 'manager@wardline.test' },
]

function stop(what, error) {
  if (error) { console.error(`${what} failed:`, error.message); process.exit(1) }
}

// 1. The ward and its default settings (same as the app's defaults).
{
  const { error } = await db.from('wards').upsert({
    id: WARD, name: 'Ward 4B', target_min: 180,
    thresholds: { advised: 0, orders: 30, summary: 60, bill: 45, tpa: 120, pharmacy: 30, settle: 30, gatepass: 15 },
  })
  stop('Saving the ward', error)
  console.log('✓ Ward 4B')
}

// 2. One login per role. Existing ones get the current password.
{
  const { data, error } = await db.auth.admin.listUsers({ perPage: 200 })
  stop('Listing logins', error)
  for (const p of PEOPLE) {
    let user = data.users.find((u) => u.email === p.email)
    if (user) {
      const r = await db.auth.admin.updateUserById(user.id, { password })
      stop(`Updating ${p.email}`, r.error)
    } else {
      const r = await db.auth.admin.createUser({ email: p.email, password, email_confirm: true })
      stop(`Creating ${p.email}`, r.error)
      user = r.data.user
    }
    const s = await db.from('staff').upsert({ user_id: user.id, ward_id: WARD, name: p.name, role: p.role })
    stop(`Saving ${p.name}`, s.error)
  }
  console.log(`✓ ${PEOPLE.length} demo logins`)
}

// 3. Today's discharges and the handover ward, pinned to now and the current shift.
//    The app's own demo builder makes them (the same one "Reset demo data" uses).
{
  const { createServer } = await import('vite')
  const vite = await createServer({ root: new URL('..', import.meta.url).pathname, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
  try {
    const { freshWorld } = await vite.ssrLoadModule('/src/lib/demoWard.ts')
    const { resetPayload } = await vite.ssrLoadModule('/src/lib/wardDb.ts')
    const world = freshWorld()
    const r = await db.rpc('reset_ward', { payload: resetPayload(WARD, world.discharges, world.ward) })
    stop('Loading the demo', r.error)
    console.log(`✓ ${world.discharges.length} discharges and ${world.ward.patients.length} patient cards, timers starting now`)
  } finally {
    await vite.close()
  }
}

// 4. The public values the app needs (the secret key is never written here).
writeFileSync(APP_ENV, [
  '# Made by npm run seed. Public values only; safe in the browser.',
  `VITE_SUPABASE_URL=${SUPABASE_URL}`,
  `VITE_SUPABASE_ANON_KEY=${SUPABASE_ANON_KEY}`,
  `VITE_DEMO_PASSWORD=${password}`,
  '',
].join('\n'))
console.log('✓ Wrote app/.env.local. Restart the dev server to connect.')
