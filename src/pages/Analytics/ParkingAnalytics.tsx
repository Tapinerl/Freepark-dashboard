import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { useAdminQuery, useDashboard, useSources } from '../../hooks/useAdmin'
import { classificationDefinitions, getClassificationReport } from '../../api/analytics'
import { DataTable, ErrorState, LoadingState, Metric, SectionHeader } from '../../components/ui'
import { formatNumber } from '../../utils/format'

export default function ParkingAnalytics() {
  const { api } = useAuth(),
    dashboard = useDashboard(),
    sources = useSources()
  const classifications = useAdminQuery(['classification-report'], (signal) =>
    getClassificationReport(api, signal),
  )
  const verified = useAdminQuery(['verified-current-count'], (signal) =>
    api.candidates({ kind: 'review', eligibility: 'verified', limit: 1 }, signal),
  )
  const imported = sources.data?.data.reduce((count, source) => count + source.sourceRecords, 0)
  const pageScope = sources.data && sources.data.pagination.total > sources.data.data.length
  const stateCount = (state: string) =>
    dashboard.data
      ? typeof dashboard.data.reviewStates[state] === 'number'
        ? (dashboard.data.reviewStates[state] as number)
        : state in dashboard.data.reviewStates
          ? undefined
          : 0
      : undefined
  return (
    <>
      <section className="section-block">
        <SectionHeader title="Parking data overview" />
        <p className="report-explanation">
          Stored source rows, source parking representations, human reviews and published locations
          measure different things. None is an estimate of individual parking spaces.
        </p>
        <div className="metrics analytics-metrics">
          <Metric
            label="Imported source records"
            value={formatNumber(imported)}
            note={
              pageScope
                ? 'Source rows in this inventory page only'
                : 'Source rows, including facilities, road ways and zones'
            }
          />
          <Metric
            label="Reviews needing attention"
            value={formatNumber(dashboard.data?.pendingReviews)}
            note="Pending, needs more evidence and recheck reviews"
          />
          <Metric
            label="Currently verified reviews"
            value={formatNumber(verified.data?.pagination.total)}
            note="Current verified review representations; publication is separate"
          />
          <Metric
            label="Published locations"
            value={formatNumber(dashboard.data?.publishedSpots)}
            note="Canonical locations passing every public-search safeguard"
          />
        </div>
        {dashboard.isError && (
          <ErrorState message={dashboard.error.message} onRetry={() => void dashboard.refetch()} />
        )}
        {sources.isError && (
          <ErrorState message={sources.error.message} onRetry={() => void sources.refetch()} />
        )}
        {verified.isError && <ErrorState message={verified.error.message} />}
      </section>
      <section className="section-block">
        <SectionHeader title="How much might be free?" />
        <p className="report-explanation">
          These are imported classifications, not human verification. Each row has its own unit;
          counts from different rows are never added together.
        </p>
        {classifications.isLoading && <LoadingState label="Counting imported classifications…" />}
        {classifications.isError && (
          <ErrorState
            message={classifications.error.message}
            onRetry={() => void classifications.refetch()}
          />
        )}
        {classifications.data && (
          <DataTable
            caption="Imported classifications by measurement unit"
            headings={[
              'Dataset and unit',
              ...classificationDefinitions.map((status) => status.label),
            ]}
          >
            {classifications.data.map((group) => (
              <tr key={group.kind}>
                <th scope="row">
                  {group.label}
                  <small>{group.unit}</small>
                </th>
                {classificationDefinitions.map((status) => (
                  <td key={status.key}>
                    <span className={`classification-value classification-${status.key}`}>
                      {formatNumber(group.counts[status.key])}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </DataTable>
        )}
        {classifications.data && (
          <div className="classification-bars">
            {classifications.data.map((group) => {
              const total = Object.values(group.counts).reduce((sum, n) => sum + n, 0)
              return (
                <div key={group.kind}>
                  <p>
                    {group.label}: {formatNumber(total)} classified {group.unit}
                  </p>
                  {total ? (
                    <div
                      className="classification-bar"
                      role="img"
                      aria-label={`${group.label}: ${classificationDefinitions.map((status) => `${group.counts[status.key]} ${status.label}`).join(', ')}`}
                    >
                      {classificationDefinitions.map(
                        (status) =>
                          group.counts[status.key] > 0 && (
                            <span
                              key={status.key}
                              className={`bar-${status.key}`}
                              style={{ width: `${(group.counts[status.key] / total) * 100}%` }}
                              title={`${status.label}: ${group.counts[status.key]} ${group.unit}`}
                            />
                          ),
                      )}
                    </div>
                  ) : (
                    <p className="muted">No classified records returned.</p>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <div className="classification-explanations">
          {classificationDefinitions.map((status) => (
            <div key={status.key}>
              <h3>{status.label}</h3>
              <p>{status.description}</p>
            </div>
          ))}
        </div>
        <Link className="text-link" to="/parking-spots">
          Work through free parking candidates
        </Link>
      </section>
      <section className="section-block">
        <SectionHeader title="Human verification progress" />
        <p className="report-explanation">
          Human decisions are separate from imported classifications. Stored verified states may
          have expired or changed evidence; the current verified metric above applies the backend's
          current-state filter. Published locations are a subset subject to additional safeguards.
        </p>
        <DataTable caption="Human review progress" headings={['Stage', 'Count', 'Meaning']}>
          <tr>
            <th scope="row">Not reviewed</th>
            <td>Unavailable</td>
            <td>
              The API does not count distinct source records without a linked review. Subtracting
              reviews from source counts would be invalid.
            </td>
          </tr>
          <tr>
            <th scope="row">Under review / needs evidence / recheck</th>
            <td>{formatNumber(dashboard.data?.pendingReviews)}</td>
            <td>Reviews requiring administrative attention, including stale verified reviews.</td>
          </tr>
          <tr>
            <th scope="row">Stored verified review state</th>
            <td>{formatNumber(stateCount('verified'))}</td>
            <td>Stored human review state; not a guarantee of current publication.</td>
          </tr>
          <tr>
            <th scope="row">Rejected reviews</th>
            <td>{formatNumber(stateCount('rejected'))}</td>
            <td>Human rejected decisions. Original imported evidence is retained.</td>
          </tr>
          <tr>
            <th scope="row">Published locations</th>
            <td>{formatNumber(dashboard.data?.publishedSpots)}</td>
            <td>Canonical locations currently allowed through the public API.</td>
          </tr>
        </DataTable>
      </section>
      <section className="section-block">
        <SectionHeader title="Which sources need attention?" />
        <p className="report-explanation">
          Counts describe stored inventory, not complete Helsinki coverage. Geometry issues count
          source records. Import dates describe past sync events, not current external accuracy.
        </p>
        {sources.data && (
          <DataTable
            caption="Source usefulness and geometry quality"
            headings={[
              'Source',
              'Source records',
              'OSM facilities',
              'Road ways / logical sides',
              'City parking / zone features',
              'Geometry issues',
            ]}
          >
            {sources.data.data.map((source) => (
              <tr key={source.id}>
                <th scope="row">{source.name}</th>
                <td>{source.sourceRecords}</td>
                <td>{source.osmFacilities}</td>
                <td>
                  {source.osmRoadWays} ways / {source.logicalSides} sides
                </td>
                <td>
                  {source.cityParkingFeatures} parking / {source.cityZoneFeatures} zones
                </td>
                <td>{source.geometryErrors} source records</td>
              </tr>
            ))}
          </DataTable>
        )}
        <Link to="/data-sources" className="text-link">
          Inspect source attribution and historical imports
        </Link>
      </section>
    </>
  )
}
