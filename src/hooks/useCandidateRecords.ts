import { useQueries } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import { useWorkspace } from '../app/Workspace'
import { candidateKey, toCandidateRecord } from '../types/parking'
import type { Candidate } from '../api/admin'
export function useCandidateRecords(
  candidates: Candidate[],
  enabled = true,
  reviewLinks: Record<string, string> = {},
) {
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
  const linked = candidates.map((candidate) => reviewLinks[candidateKey(candidate)])
  const reviewIds = [...new Set(linked.filter((id): id is string => !!id))]
  const reviews = useQueries({
    queries: reviewIds.map((reviewId) => ({
      queryKey: ['admin', auth.member?.issuer, auth.member?.subject, mode, 'review', reviewId],
      queryFn: ({ signal }: { signal: AbortSignal }) => auth.api.review(reviewId, signal),
      enabled: enabled && mode === 'live' && auth.status === 'ready',
      retry: false,
      staleTime: 15000,
    })),
  })
  return {
    records: candidates.map((candidate, index) => {
      const record = toCandidateRecord(candidate, queries[index]?.data)
      const review = reviews[reviewIds.indexOf(linked[index])]?.data
      return {
        ...record,
        id: candidateKey(candidate),
        reviewId: linked[index],
        ...(review
          ? {
              verification:
                review.effectiveState === 'verified'
                  ? 'Verified'
                  : review.effectiveState === 'rejected'
                    ? 'Rejected'
                    : 'Under review',
            }
          : {}),
      }
    }),
    isLoading: queries.some((q) => q.isLoading),
    isError: queries.some((q) => q.isError),
  }
}
