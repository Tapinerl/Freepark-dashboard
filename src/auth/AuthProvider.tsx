import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { AdminError, createAdminApi } from '../api/admin'
import type { AdminApi, Member } from '../api/admin'
import { supabase } from './supabase'
import { useWorkspace } from '../app/Workspace'

type Status = 'loading' | 'signed_out' | 'ready' | 'denied' | 'error' | 'unconfigured'
type AuthState = {
  status: Status
  member: Member | null
  email: string | null
  logoutError?: string
}
type Auth = AuthState & {
  api: AdminApi
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  recheck: () => void
}
const Context = createContext<Auth | null>(null)
export function AuthProvider({
  children,
  client = supabase,
}: {
  children: ReactNode
  client?: SupabaseClient | null
}) {
  const cache = useQueryClient()
  const { mode } = useWorkspace()
  const dataMode = useRef(mode)
  useEffect(() => {
    dataMode.current = mode
  }, [mode])
  const [state, setState] = useState<AuthState>({
    status: client ? 'loading' : 'unconfigured',
    member: null,
    email: null,
  })
  const current = useRef(state)
  const epoch = useRef(0)
  const session = useRef<Session | null>(null)
  const stopped = useRef(false)
  const logoutPending = useRef(false)
  const checking = useRef<AbortController | null>(null)
  function update(next: AuthState) {
    current.current = next
    setState(next)
  }
  function clear() {
    epoch.current++
    checking.current?.abort()
    void cache.cancelQueries()
    cache.clear()
  }
  function lost(status: 401 | 403) {
    clear()
    update({
      status: status === 403 ? 'denied' : 'signed_out',
      member: null,
      email: session.current?.user.email ?? null,
    })
    if (status === 401) {
      session.current = null
      void client?.auth.signOut({ scope: 'local' }).catch(() => {
        /* Protected access is already removed. */
      })
    }
  }
  // This factory stores callbacks; it never invokes them during render.
  // eslint-disable-next-line react-hooks/refs
  const [api] = useState(() =>
    createAdminApi({
      epoch: () => epoch.current,
      canMutate: () =>
        dataMode.current === 'live' &&
        current.current.status === 'ready' &&
        current.current.member?.role === 'admin',
      lost,
      token: async () => {
        if (!client || !session.current || logoutPending.current)
          throw new AdminError('Sign in to continue.', 401)
        const owner = session.current.user.id
        const tokenEpoch = epoch.current
        let result: { data: { session: Session | null }; error: unknown }
        try {
          result = await client.auth.getSession()
          if (
            result.data.session?.expires_at &&
            result.data.session.expires_at * 1000 <= Date.now() + 30000
          )
            result = await client.auth.refreshSession()
        } catch {
          if (epoch.current === tokenEpoch) lost(401)
          throw new AdminError('Your session has expired. Sign in again.', 401)
        }
        if (epoch.current !== tokenEpoch)
          throw new AdminError('The account changed. Reload the current view.')
        if (result.error || !result.data.session || result.data.session.user.id !== owner) {
          lost(401)
          throw new AdminError('Your session has expired. Sign in again.', 401)
        }
        return result.data.session.access_token
      },
    }),
  )
  async function check(next: Session | null, background = false) {
    if (stopped.current || logoutPending.current) return
    const changed = next?.user.id !== session.current?.user.id
    session.current = next
    if (!next) {
      clear()
      update({ status: 'signed_out', member: null, email: null })
      return
    }
    if (changed || !background) {
      clear()
      update({ status: 'loading', member: null, email: next.user.email ?? null })
    }
    checking.current?.abort()
    const controller = new AbortController()
    checking.current = controller
    const revision = epoch.current
    try {
      const member = await api.me(controller.signal)
      if (controller.signal.aborted || stopped.current || revision !== epoch.current) return
      if (member.subject !== next.user.id) {
        lost(403)
        return
      }
      if (
        current.current.member &&
        (member.issuer !== current.current.member.issuer ||
          member.subject !== current.current.member.subject ||
          member.role !== current.current.member.role)
      )
        clear()
      update({ status: 'ready', member, email: next.user.email ?? null })
    } catch (error) {
      if (controller.signal.aborted || stopped.current || revision !== epoch.current) return
      if (!(error instanceof AdminError && (error.status === 401 || error.status === 403))) {
        clear()
        update({ status: 'error', member: null, email: next.user.email ?? null })
      }
    }
  }
  useEffect(() => {
    stopped.current = false
    if (!client) return
    // Leave the SDK callback synchronous; membership requests run after the auth event.
    const subscription = client.auth.onAuthStateChange((event, next) => {
      if (logoutPending.current && event !== 'SIGNED_OUT') return
      if (event === 'SIGNED_OUT') {
        session.current = null
        clear()
        update({ status: 'signed_out', member: null, email: null })
        return
      }
      if (next?.user.id !== session.current?.user.id) {
        clear()
        update({ status: 'loading', member: null, email: null })
      }
      setTimeout(() => void check(next, event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN'), 0)
    }).data.subscription
    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!stopped.current) void check(error ? null : data.session)
      })
      .catch(() => {
        if (!stopped.current) lost(401)
      })
    const focus = () => {
      if (session.current && !logoutPending.current) void check(session.current, true)
    }
    window.addEventListener('focus', focus)
    const interval = window.setInterval(focus, 60000)
    return () => {
      stopped.current = true
      checking.current?.abort()
      subscription.unsubscribe()
      window.removeEventListener('focus', focus)
      clearInterval(interval)
    }
    // The client is fixed for the lifetime of this provider; mutable authorization lives in refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client])
  async function signIn(email: string, password: string) {
    if (!client) throw new Error('Configure the Supabase project connection first.')
    logoutPending.current = false
    const result = await client.auth.signInWithPassword({ email, password }).catch(() => null)
    const data = result?.data
    const error = result?.error
    if (!data || error || !data.session)
      throw new Error('Sign-in failed. Check your email and password, or try again later.')
    await check(data.session)
  }
  async function signOut() {
    logoutPending.current = true
    clear()
    session.current = null
    update({ status: 'signed_out', member: null, email: null })
    try {
      const result = await client?.auth.signOut({ scope: 'local' })
      if (result?.error) throw new Error('Sign-out failed')
    } catch {
      update({
        status: 'signed_out',
        member: null,
        email: null,
        logoutError:
          'Protected data was cleared. Sign-out could not be confirmed with Supabase; retry sign-out before leaving this browser.',
      })
    }
  }
  return (
    <Context value={{ ...state, api, signIn, signOut, recheck: () => void check(session.current) }}>
      {children}
    </Context>
  )
}
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const auth = useContext(Context)
  if (!auth) throw new Error('AuthProvider is required')
  return auth
}
