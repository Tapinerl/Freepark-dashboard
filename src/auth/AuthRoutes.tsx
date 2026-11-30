import { useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthProvider'
import { LoadingState } from '../components/ui'

function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">P</span>
      <span>
        <strong>FreePark</strong>
        <small>ADMIN · HELSINKI</small>
      </span>
    </div>
  )
}
export function Login() {
  const auth = useAuth()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const target =
    typeof location.state?.from === 'string' &&
    location.state.from.startsWith('/') &&
    !location.state.from.startsWith('//')
      ? location.state.from
      : '/overview'
  if (auth.status === 'ready') return <Navigate to={target} replace />
  if (auth.status === 'denied') return <Navigate to="/access-denied" replace />
  if (auth.status === 'loading')
    return (
      <div className="auth-page">
        <LoadingState label="Checking authentication and backend membership…" />
      </div>
    )
  return (
    <main className="auth-page">
      <div className="auth-card">
        <Brand />
        <h1>Sign in to FreePark Admin</h1>
        <p>Use your administrator account. Backend membership controls access.</p>
        {auth.status === 'unconfigured' ? (
          <p role="alert">
            Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then restart Vite.
          </p>
        ) : auth.status === 'error' ? (
          <>
            <p role="alert">
              Backend membership could not be checked. Check the admin API connection and allowed
              origin.
            </p>
            <button className="button" onClick={auth.recheck}>
              Check connection again
            </button>
          </>
        ) : (
          <form
            className="review-form"
            onSubmit={async (event) => {
              event.preventDefault()
              setError('')
              setBusy(true)
              try {
                await auth.signIn(email.trim(), password)
              } catch (err) {
                setError((err as Error).message)
              } finally {
                setBusy(false)
              }
            }}
          >
            <label>
              Email
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
                aria-describedby={error ? 'login-error' : undefined}
              />
            </label>
            {error && (
              <p id="login-error" role="alert">
                {error}
              </p>
            )}
            <button className="button button-primary" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
        <p className="muted">Administrator registration is managed by your operator.</p>
        {auth.logoutError && <p role="alert">{auth.logoutError}</p>}
        {(auth.logoutError || auth.status === 'error') && <SignOut />}
      </div>
    </main>
  )
}
export function SignOut() {
  const auth = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <>
      <button
        className="logout"
        disabled={busy || auth.status === 'unconfigured'}
        onClick={async () => {
          setBusy(true)
          setError('')
          try {
            await auth.signOut()
          } catch (err) {
            setError((err as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        {busy ? 'Signing out…' : 'Log out'}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
export function AccessDenied() {
  const auth = useAuth()
  if (auth.status === 'ready') return <Navigate to="/overview" replace />
  return (
    <main className="auth-page">
      <div className="auth-card">
        <Brand />
        <h1>Access Denied</h1>
        <p>
          Your Supabase account has no current permission to access this workspace. Ask a backend
          operator to check membership.
        </p>
        <button className="button" onClick={auth.recheck}>
          Recheck membership
        </button>
        <SignOut />
      </div>
    </main>
  )
}
export function ProtectedRoutes() {
  const auth = useAuth()
  const location = useLocation()
  if (auth.status === 'loading')
    return (
      <div className="auth-page">
        <LoadingState label="Checking authentication and backend membership…" />
      </div>
    )
  if (auth.status === 'denied') return <Navigate to="/access-denied" replace />
  if (auth.status !== 'ready')
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  return <Outlet />
}
