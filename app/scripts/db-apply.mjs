// Runs one SQL file from supabase/ against the Wardline database, with guardrails.
//
//   npm run db -- 001_discharges.sql          preview only: what the file will do. Changes nothing.
//   npm run db -- 001_discharges.sql --apply  back up, then run it
//
// Guardrails, in plain words:
//   1. Preview first. Without --apply nothing touches the database.
//   2. Only files inside supabase/ named like 001_something.sql can run.
//   3. Dangerous commands are refused outright (dropping or emptying whole tables,
//      touching logins or other schemas, changing database roles). These are never
//      needed for this prototype; if one ever is, it's a conversation with the owner first.
//   4. Before applying, every Wardline table is copied to supabase/backups/ (never committed).
//   5. All or nothing: the file runs inside one transaction. Any error → nothing changes.
//   6. A 60-second limit, so nothing can hang or lock the database.
//   7. Each run is recorded in a _migrations table (file name, fingerprint, time).
//   8. The connection string is never printed, not even in error messages.
import pg from 'pg'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'

const SUPABASE_DIR = new URL('../../supabase/', import.meta.url)
const ENV = new URL('.env', SUPABASE_DIR)

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--'))
const apply = args.includes('--apply')

function stop(msg) { console.error(`✗ ${msg}`); process.exit(1) }

// ── 2. Only our own numbered SQL files ──
if (!file) stop('Name a file, e.g. npm run db -- 001_discharges.sql')
const name = basename(file)
if (name !== file.replace(/^supabase\//, '') || !/^\d{3}_[a-z0-9_]+\.sql$/.test(name)) {
  stop('Only files inside supabase/ named like 001_something.sql can run.')
}
const path = new URL(name, SUPABASE_DIR)
if (!existsSync(path)) stop(`supabase/${name} doesn't exist.`)
const sql = readFileSync(path, 'utf8')

// ── 3. Refuse dangerous commands (comments stripped first, so notes can mention them) ──
const code = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').toLowerCase()
const FORBIDDEN = [
  [/\bdrop\s+(table|schema|database|view|materialized|type|extension)\b/, 'drops a whole table, schema or database'],
  [/\btruncate\b/, 'empties a whole table'],
  [/\b(alter|drop|create)\s+(role|user)\b/, 'changes database roles'],
  [/\b(delete\s+from|update|insert\s+into|alter\s+table|drop\s+\w+)\s+(if\s+exists\s+)?auth\./, 'changes logins (the auth schema)'],
  [/\b(delete\s+from|update|insert\s+into|alter\s+\w+|drop\s+\w+)\s+(if\s+exists\s+)?(storage|realtime|vault|extensions|supabase_functions|pg_catalog)\./, 'changes a Supabase system schema'],
  [/\bdelete\s+from\s+\w+\s*;/, 'deletes every row of a table with no condition'],
  [/\bgrant\b[^;]*\bto\s+(anon|public)\b/, 'gives access to people who are not signed in'],
]
const problems = FORBIDDEN.filter(([re]) => re.test(code)).map(([, why]) => why)
if (problems.length) stop(`Refused. This file ${problems.join('; ')}. Ask the owner before allowing that.`)

// ── 1. Preview: count what the file does, in words ──
const count = (re) => (code.match(re) ?? []).length
const preview = [
  ['tables created (if missing)', count(/\bcreate\s+table\b/g)],
  ['functions created or replaced', count(/\bcreate\s+(or\s+replace\s+)?function\b/g)],
  ['permission rules (re)created', count(/\bcreate\s+policy\b/g)],
  ['triggers (re)created', count(/\bcreate\s+trigger\b/g)],
  ['access grants', count(/\bgrant\b/g)],
  ['access removals', count(/\brevoke\b/g)],
  ['old rules/triggers removed before being recreated', count(/\bdrop\s+(policy|trigger)\s+if\s+exists\b/g)],
  ['row deletions (inside functions, run only when called)', count(/\bdelete\s+from\b/g)],
].filter(([, n]) => n > 0)
const fingerprint = createHash('sha256').update(sql).digest('hex').slice(0, 12)

console.log(`supabase/${name} · fingerprint ${fingerprint}`)
for (const [what, n] of preview) console.log(`  ${String(n).padStart(3)}  ${what}`)
if (!apply) {
  console.log('\nPreview only. Nothing was changed. Add --apply to run it.')
  process.exit(0)
}

// ── Connect (the string is never printed) ──
process.loadEnvFile(ENV)
let url = process.env.SUPABASE_DB_URL
if (!url) stop('supabase/.env has no SUPABASE_DB_URL line.')
// The password can live on its own line, which is easier to edit than the middle of the string.
const password = process.env.SUPABASE_DB_PASSWORD
if (password) {
  const u = new URL(url)
  u.password = encodeURIComponent(password)
  url = u.toString()
}
if (url.includes('[YOUR-PASSWORD]')) stop('SUPABASE_DB_URL still has [YOUR-PASSWORD] in it. Put your database password there.')
const hide = (msg) => String(msg).split(url).join('<connection string>').split(password || '\u0000').join('<password>').replace(/postgres(ql)?:\/\/[^\s]+/g, '<connection string>')

const db = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false }, statement_timeout: 60_000, connectionTimeoutMillis: 15_000 })
try {
  await db.connect()
} catch (e) {
  stop(`Couldn't connect: ${hide(e.message)}`)
}

try {
  // ── 4. Back up every Wardline table first ──
  const { rows: tables } = await db.query(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1")
  const backup = {}
  for (const { table_name } of tables) {
    backup[table_name] = (await db.query(`select * from public."${table_name.replace(/"/g, '')}"`)).rows
  }
  const dir = new URL('backups/', SUPABASE_DIR)
  mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupFile = new URL(`${stamp}_before_${name.replace('.sql', '')}.json`, dir)
  writeFileSync(backupFile, JSON.stringify(backup, null, 1))
  console.log(`\n✓ Backed up ${tables.length} tables to supabase/backups/${basename(backupFile.pathname)}`)

  // ── 5. All or nothing ──
  await db.query('begin')
  await db.query(sql)
  await db.query(`create table if not exists public._migrations (
    id bigint generated always as identity primary key, file text not null, fingerprint text not null, applied_at timestamptz not null default now())`)
  await db.query('alter table public._migrations enable row level security') // no policies: invisible to the app
  await db.query('insert into public._migrations (file, fingerprint) values ($1, $2)', [name, fingerprint])
  await db.query('commit')
  console.log(`✓ Applied supabase/${name}. Recorded in _migrations.`)
} catch (e) {
  await db.query('rollback').catch(() => {})
  stop(`Nothing was changed (rolled back). The database said: ${hide(e.message)}`)
} finally {
  await db.end()
}
