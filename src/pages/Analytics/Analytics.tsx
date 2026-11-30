import { useState } from 'react'
import { Search } from 'lucide-react'
import ParkingAnalytics from './ParkingAnalytics'
import {
  Badge,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  JsonFacts,
  PageHeader,
  Pager,
  SectionHeader,
} from '../../components/ui'
import { useAuth } from '../../auth/AuthProvider'
import { useWorkspace } from '../../app/Workspace'
import { useAdminQuery } from '../../hooks/useAdmin'
function Diagnostics() {
  const { api } = useAuth()
  const { mode } = useWorkspace()
  const [errorOffset, setErrorOffset] = useState(0)
  const [pairOffset, setPairOffset] = useState(0)
  const [distance, setDistance] = useState(15)
  const errors = useAdminQuery(['geometry-errors', errorOffset], (signal) =>
    api.geometryErrors(errorOffset, signal),
  )
  const comparisons = useAdminQuery(['comparisons', pairOffset, distance], (signal) =>
    api.comparisons(pairOffset, distance, signal),
  )
  return (
    <>
      {mode === 'demo' ? (
        <EmptyState title="Live quality reports paused in demo mode">
          No measurements or comparison results are fabricated.
        </EmptyState>
      ) : (
        <div className="analytics-grid">
          <section className="outline-panel">
            <SectionHeader title="Geometry quality" />
            <p className="muted">
              Unit: source records with missing, invalid, empty or import-error geometry.
            </p>
            {errors.isLoading && <LoadingState />}
            {errors.isError && (
              <ErrorState message={errors.error.message} onRetry={() => void errors.refetch()} />
            )}
            {errors.data && (
              <>
                <DataTable
                  caption="Geometry issues"
                  headings={['Source record', 'Source', 'Geometry state / code']}
                >
                  {errors.data.data.map((row) => (
                    <tr key={row.id}>
                      <td>
                        {row.externalElementType}/{row.externalId}
                        <small>{row.id}</small>
                      </td>
                      <td>{row.sourceId}</td>
                      <td>
                        {row.geometryState}
                        <small>{row.errorCode || 'Not provided'}</small>
                      </td>
                    </tr>
                  ))}
                </DataTable>
                {!errors.data.data.length && (
                  <EmptyState title="No geometry issues returned" small />
                )}
                <Pager
                  offset={errorOffset}
                  total={errors.data.pagination.total}
                  onChange={setErrorOffset}
                  busy={errors.isFetching}
                />
              </>
            )}
          </section>
          <section className="outline-panel">
            <SectionHeader title="Source comparisons" />
            <label>
              Comparison radius (metres)
              <select
                value={distance}
                onChange={(event) => {
                  setDistance(Number(event.target.value))
                  setPairOffset(0)
                }}
              >
                {[5, 15, 30, 50].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            {comparisons.isLoading && <LoadingState />}
            {comparisons.isError && (
              <ErrorState
                message={comparisons.error.message}
                onRetry={() => void comparisons.refetch()}
              />
            )}
            {comparisons.data && (
              <>
                <p>
                  {comparisons.data.coverage.validCityParkingFeatures} valid City parking-place
                  features · {comparisons.data.coverage.scope}
                </p>
                <details>
                  <summary>Page outcome counts, coverage and limitations</summary>
                  <JsonFacts
                    value={{
                      countsInPage: comparisons.data.countsInPage,
                      unmatchedWithinRadius: comparisons.data.unmatchedWithinRadius,
                      limitations: comparisons.data.limitations,
                    }}
                  />
                </details>
                {comparisons.data.pairs.map((pair, index) => (
                  <details
                    key={`${pair.cityRecordId}:${pair.osmRecordId}:${pair.observationId}:${index}`}
                  >
                    <summary>
                      {pair.distanceMeters.toFixed(1)} m · {pair.outcomes.join(', ')} · identity
                      unconfirmed
                    </summary>
                    <JsonFacts value={pair} />
                  </details>
                ))}
                {!comparisons.data.pairs.length && (
                  <EmptyState title="No source comparisons returned" small />
                )}
                <div className="pagination">
                  <span>
                    Offset {pairOffset} · {comparisons.data.pairs.length} pairs in this page
                  </span>
                  <div>
                    <button
                      className="button"
                      disabled={pairOffset === 0 || comparisons.isFetching}
                      onClick={() => setPairOffset(Math.max(0, pairOffset - 25))}
                    >
                      Previous comparisons
                    </button>
                    <button
                      className="button"
                      disabled={
                        !comparisons.data.hasMore ||
                        comparisons.data.nextOffset === null ||
                        comparisons.data.nextOffset > 10000 ||
                        comparisons.isFetching
                      }
                      onClick={() => setPairOffset(comparisons.data!.nextOffset!)}
                    >
                      Next comparisons
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </>
  )
}

export default function Analytics() {
  const { mode } = useWorkspace()
  const [diagnostics, setDiagnostics] = useState(false)
  return (
    <>
      <PageHeader
        title="Analytics"
        description="Understand what the imported data says, what needs checking and what people can actually use."
      >
        <Badge>Source claims and human reviews stay separate</Badge>
      </PageHeader>
      {mode === 'demo' ? (
        <EmptyState title="Live quality reports paused in demo mode">
          No measurements or comparison results are fabricated.
        </EmptyState>
      ) : (
        <ParkingAnalytics />
      )}
      <details
        className="section-block diagnostics-panel"
        onToggle={(event) => setDiagnostics(event.currentTarget.open)}
      >
        <summary>Inspect technical geometry errors and source comparisons</summary>
        {diagnostics && <Diagnostics />}
      </details>
      <section className="outline-panel section-block">
        <SectionHeader title="Search demand and community activity" icon={<Search size={19} />}>
          <Badge>Unavailable</Badge>
        </SectionHeader>
        <p className="report-explanation">
          Search events are not collected. Search-demand charts, community submissions and automated
          moderation remain future features.
        </p>
      </section>
    </>
  )
}
