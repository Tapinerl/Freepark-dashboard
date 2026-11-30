import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import { useWorkspace } from '../app/Workspace'
export function useAdminQuery<T>(
  key: readonly unknown[],
  read: (signal: AbortSignal) => Promise<T>,
  enabled = true,
  staleTime = 15000,
  preservePrevious = false,
) {
  const auth = useAuth()
  const { mode } = useWorkspace()
  return useQuery({
    queryKey: ['admin', auth.member?.issuer, auth.member?.subject, mode, ...key],
    queryFn: ({ signal }) => read(signal),
    enabled: mode === 'live' && auth.status === 'ready' && enabled,
    retry: false,
    staleTime,
    placeholderData: (previous, previousQuery) => {
      const scope = ['admin', auth.member?.issuer, auth.member?.subject, mode, key[0]]
      return preservePrevious &&
        scope.every((value, index) => previousQuery?.queryKey[index] === value)
        ? previous
        : undefined
    },
  })
}
export function useDashboard() {
  const { api } = useAuth()
  return useAdminQuery(['dashboard'], (signal) => api.dashboard(signal))
}
export function useSources(offset = 0) {
  const { api } = useAuth()
  return useAdminQuery(['sources', offset], (signal) => api.sources(offset, signal))
}
export function useRefreshAdmin() {
  const cache = useQueryClient()
  return async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ['admin'] }),
      cache.invalidateQueries({ queryKey: ['published'] }),
      cache.invalidateQueries({ queryKey: ['detail'] }),
    ])
  }
}
