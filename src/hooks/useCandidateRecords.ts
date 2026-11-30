import { useQueries } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import { useWorkspace } from '../app/Workspace'
import { toCandidateRecord } from '../types/parking'
import type { Candidate } from '../api/admin'
export function useCandidateRecords(candidates: Candidate[], enabled = true) {
  const auth = useAuth(),
    { mode } = useWorkspace()
  const queries = useQueries({
    queries: candidates.map((candidate) => ({
      queryKey: [
        'admin',
        auth.member?.issuer,
        auth.member?.subject,
        mode,
        'candidate',
        candidate.kind,
        candidate.id,
      ],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        auth.api.candidate(candidate.kind, candidate.id, signal),
      enabled: enabled && mode === 'live' && auth.status === 'ready',
      retry: false,
      staleTime: 60000,
    })),
  })
  return {
    records: candidates.map((candidate, index) =>
      toCandidateRecord(candidate, queries[index]?.data),
    ),
    isLoading: queries.some((q) => q.isLoading),
    isError: queries.some((q) => q.isError),
  }
}
