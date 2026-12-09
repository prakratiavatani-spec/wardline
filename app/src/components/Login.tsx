// Sign in. Demo logins first (one tap per role), email and password folded away below.
// All accounts are fictional; the ward holds synthetic data only.
import { useState, type FormEvent } from 'react'
import { Activity, FlaskConical, LogIn } from 'lucide-react'
import { ROLES } from '../lib/meta'
import { homeFor } from './Header'
import { DEMO_PASSWORD, demoEmail, supabase } from '../lib/supabase'

export function Login() {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  async function signIn(mail: string, pass: string, who: string) {
    setBusy(who)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: mail, password: pass })
    setBusy(null)
    // Land where this role works: manager on Overview, nurses on Handover, desks on My queue.
    if (!error && who !== 'form') window.location.hash = homeFor(who)
    if (error) setError(navigator.onLine ? "That didn't work. Check the email and password." : "You're offline. Sign in again when you're back online.")
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    signIn(email.trim(), password, 'form')
  }

  return (
    <main className="mx-auto flex min-h-svh max-w-xl flex-col justify-center px-4 py-10">
      <div className="mb-6 flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-2xl bg-navy text-white"><Activity size={20} aria-hidden /></span>
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Sign in to Wardline</h1>
          <p className="text-sm text-ink-2">One live view of the ward</p>
        </div>
      </div>

      <section className="card p-6" aria-labelledby="demo-title">
        <h2 id="demo-title" className="text-base font-semibold">Demo login</h2>
        <p className="mt-1 text-sm text-ink-2">Pick a role. Open a second device as another role to watch changes arrive live.</p>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {ROLES.map((r) => (
            <li key={r.id}>
              <button
                className="btn btn-ghost w-full justify-start text-left"
                disabled={busy != null}
                onClick={() => signIn(demoEmail(r.id), DEMO_PASSWORD, r.id)}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{r.label}</span>
                  <span className="block truncate text-xs font-normal text-ink-3">{busy === r.id ? 'Signing in…' : r.person}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>

        <details className="mt-4 text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-ink-2 hover:text-ink">Sign in with email instead</summary>
          <form onSubmit={submit} className="mt-2 space-y-3">
            <label className="block text-xs font-medium text-ink-3">
              Email
              <input className="mt-1 block min-h-11 w-full rounded-xl bg-white px-3 text-sm text-ink shadow-[inset_0_0_0_1px_var(--color-line)]"
                type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="block text-xs font-medium text-ink-3">
              Password
              <input className="mt-1 block min-h-11 w-full rounded-xl bg-white px-3 text-sm text-ink shadow-[inset_0_0_0_1px_var(--color-line)]"
                type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button className="btn btn-primary" disabled={busy != null}><LogIn size={16} aria-hidden /> Sign in</button>
          </form>
        </details>

        {error && <p role="alert" className="mt-3 text-sm font-medium text-st-red-text">{error}</p>}
      </section>

      <p className="mt-4 flex items-center gap-1.5 text-xs text-ink-3">
        <FlaskConical size={13} aria-hidden /> Synthetic data and fictional people. This prototype shows live status and timings. It makes no predictions.
      </p>
      <p className="mt-2 text-xs text-ink-3">
        Made for the ward's own devices: a hospital-issued phone or the nurses' station screen. Many wards keep personal phones out for infection control.
      </p>
    </main>
  )
}
