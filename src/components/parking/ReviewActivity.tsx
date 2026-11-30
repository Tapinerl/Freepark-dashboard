import { useAuth } from '../../auth/AuthProvider'
import { useAdminQuery } from '../../hooks/useAdmin'
import { boundedMap } from '../../utils/async'
import { eligibilityLabel } from '../../utils/parkingPresentation'
import { formatDate } from '../../utils/format'
import { EmptyState, ErrorState, LoadingState } from '../ui'
export default function ReviewActivity() {
  const { api } = useAuth()
  const activity = useAdminQuery(['review-activity'], async (signal) => {
    const reviews = await api.candidates({ kind: 'review', limit: 3, offset: 0 }, signal)
    const pages = await boundedMap(reviews.data, (row) => api.audit(row.id, 0, signal, 1))
    return {
      items: pages
        .flatMap((page) => page.data)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 3),
      inspected: reviews.data.length,
    }
  })
  if (activity.isLoading) return <LoadingState label="Loading review activity…" />
  if (activity.isError)
    return <ErrorState message={activity.error.message} onRetry={() => void activity.refetch()} />
  return activity.data?.items.length ? (
    <>
      <ol className="activity-list">
        {activity.data.items.map((row) => (
          <li key={row.id}>
            <h3>
              {(
                {
                  create: 'Review started',
                  attach_evidence: 'Evidence attached',
                  correct_geometry: 'Geometry corrected',
                  verify: 'Verification recorded',
                  approve: 'Draft approved',
                  publish: 'Publication recorded',
                  unpublish: 'Location unpublished',
                  retire: 'Review retired',
                } as Record<string, string>
              )[row.action] || eligibilityLabel(row.action)}
            </h3>
            <p>{row.reason}</p>
            <span>{formatDate(row.createdAt)}</span>
          </li>
        ))}
      </ol>
      <p className="section-footnote">
        Latest audit entry from each of {activity.data.inspected} reviews in ID order; this is not a
        global activity feed.
      </p>
    </>
  ) : (
    <EmptyState title="No review activity returned" small>
      Start a review from a real source candidate. Community activity remains unavailable.
    </EmptyState>
  )
}
