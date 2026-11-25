import { useQuery } from '@tanstack/react-query'
import { getHealth, getPublishedSpots, getPublishedDetail } from '../api/client'
import { useWorkspace } from '../app/Workspace'
export function usePublished(offset = 0, limit = 10, enabled = true) {
  const { mode } = useWorkspace()
  return useQuery({
    queryKey: ['published', mode, offset, limit],
    queryFn: ({ signal }) => getPublishedSpots(offset, limit, signal),
    enabled: mode === 'live' && enabled,
    staleTime: 30000,
    retry: false,
  })
}
export function useHealth() {
  const { mode } = useWorkspace()
  return useQuery({
    queryKey: ['health', mode],
    queryFn: ({ signal }) => getHealth(signal),
    enabled: mode === 'live',
    staleTime: 30000,
    retry: false,
  })
}
export function usePublishedDetail(id: string | null) {
  const { mode } = useWorkspace()
  return useQuery({
    queryKey: ['detail', mode, id],
    queryFn: ({ signal }) => getPublishedDetail(id!, signal),
    enabled: mode === 'live' && id !== null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
}
