import { useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { useWorkspace } from '../../app/Workspace'
import { useAdminQuery } from '../../hooks/useAdmin'
import { useCandidateRecords } from '../../hooks/useCandidateRecords'
import type { DiscoveryFilters } from '../../api/discovery'
import { demoRecords, filterCandidates } from '../../api/fixtures'
import type { ParkingRecord } from '../../types/parking'
import {
  toDiscoveryRecord,
  accessLabels,
  feeLabels,
  HELSINKI_BOUNDS,
} from '../../utils/discoveryPresentation'
import type { MapBounds } from '../../utils/discoveryPresentation'
import { formatNumber } from '../../utils/format'
import {
  Badge,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  Metric,
  PageHeader,
  Pager,
  Select,
} from '../../components/ui'
import CandidateDrawer from '../../components/parking/CandidateDrawer'
import DiscoveryDrawer from '../../components/parking/DiscoveryDrawer'
import MapView from '../../components/maps/MapView'

const PAGE_SIZE = 50
const durationOptions = [
  ['any', 'All durations'],
  ['known', 'Known duration'],
  ['unknown', 'Unknown duration'],
  ['unlimited', 'Explicitly unlimited'],
  ['30', '30 minutes'],
  ['120', '2 hours'],
  ['240', '4 hours'],
  ['1440', '24 hours'],
]
export default function ParkingSpots() {
  const { mode } = useWorkspace()
  return <ParkingWorkspace key={mode} demo={mode === 'demo'} />
}
function ParkingWorkspace({ demo }: { demo: boolean }) {
  const { api } = useAuth()
  const [access, setAccess] = useState<DiscoveryFilters['access']>('all')
  const [fee, setFee] = useState<DiscoveryFilters['fee']>('all')
  const [source, setSource] = useState<DiscoveryFilters['source']>('all')
  const [duration, setDuration] = useState('any')
  const [verification, setVerification] = useState('source')
  const [reviewStatus, setReviewStatus] = useState('pending_review')
  const [bounds, setBounds] = useState<MapBounds>(HELSINKI_BOUNDS)
  const [geography, setGeography] = useState(true)
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState<ParkingRecord | null>(null)
  const [selectedId, setSelectedId] = useState<string>()
  const [search, setSearch] = useState('')
  const discovering = verification === 'source'
  const minutes = /^\d+$/.test(duration) ? Number(duration) : undefined
  const filters: DiscoveryFilters = {
    access,
    fee,
    source,
    duration: minutes ? 'known' : (duration as DiscoveryFilters['duration']),
    ...(minutes ? { minStayMinutes: minutes, maxStayMinutes: minutes } : {}),
    ...(geography ? { bbox: bounds } : {}),
  }
  const discovery = useAdminQuery(
    ['free-parking', filters, offset],
    (signal) => api.freeParking({ ...filters, limit: PAGE_SIZE, offset }, signal),
    discovering,
  )
  const summary = useAdminQuery(
    ['free-parking-summary', filters],
    (signal) => api.freeParkingSummary(filters, signal),
    discovering,
  )
  const reviews = useAdminQuery(
    ['candidates', 'review', verification, reviewStatus, geography ? bounds : null, offset],
    (signal) =>
      api.candidates(
        {
          kind: 'review',
          eligibility: (verification === 'pending_review' ? reviewStatus : verification) as
            | 'pending_review'
            | 'needs_more_evidence'
            | 'recheck_required'
            | 'rejected'
            | 'verified'
            | 'published',
          limit: PAGE_SIZE,
          offset,
          ...(geography ? { bbox: bounds } : {}),
        },
        signal,
      ),
    !discovering,
  )
  const enriched = useCandidateRecords(reviews.data?.data || [], !discovering)
  const fixtureRows = filterCandidates(demoRecords, {
    tab: 'Candidates',
    search,
    source: source === 'all' ? 'all' : 'OpenStreetMap',
    status: 'all',
    sort: 'name-asc',
  })
  const rows = demo
    ? fixtureRows
    : discovering
      ? (discovery.data?.data || []).map(toDiscoveryRecord)
      : enriched.records
  const query = discovering ? discovery : reviews
  const total = demo ? fixtureRows.length : query.data?.pagination.total
  function reset() {
    setOffset(0)
    setSelected(null)
    setSelectedId(undefined)
  }
  function select(record: ParkingRecord) {
    setSelectedId(record.id)
    setSelected(record)
  }
  function viewport(next: MapBounds) {
    if (next.every((value, index) => value === bounds[index])) return
    setBounds(next)
    if (geography) reset()
  }
  return (
    <>
      <PageHeader
        title="Parking spots"
        description="Find source-reported free parking and check who can use it."
      >
        <Badge tone={demo ? 'warning' : 'neutral'}>
          {demo ? 'Demo data' : 'Source evidence and human verification'}
        </Badge>
      </PageHeader>
      {discovering && (
        <>
          <section className="metrics parking-metrics" aria-label="Discovery summary">
            <Metric
              label="Parking facilities"
              value={
                !demo && summary.isSuccess
                  ? formatNumber(summary.data.dedicatedFacilities.total)
                  : '\u2014'
              }
              note="Matching source facilities"
            />
            <Metric
              label="Roadside sides"
              value={
                !demo && summary.isSuccess
                  ? formatNumber(summary.data.roadsideSides.total)
                  : '\u2014'
              }
              note="Matching logical sides"
            />
            <Metric
              label="Road ways"
              value={
                !demo && summary.isSuccess
                  ? formatNumber(summary.data.roadsideWays.withMatchingSides)
                  : '\u2014'
              }
              note="Distinct ways with a matching side"
            />
          </section>
          {!demo && summary.isError && (
            <ErrorState message={summary.error.message} onRetry={() => void summary.refetch()} />
          )}
          <p className="table-context">
            {geography ? 'Current map area' : 'All stored coverage'} and discovery filters. These
            are source representations, not individual parking spaces or verified locations.
          </p>
        </>
      )}
      <div className="parking-map-workspace">
        <aside className="parking-filters" aria-label="Parking filters">
          <FilterBar>
            <Select
              label="Parking access"
              value={access}
              disabled={!discovering || demo}
              onChange={(event) => {
                setAccess(event.target.value as DiscoveryFilters['access'])
                reset()
              }}
            >
              <option value="all">All access</option>
              <option value="public">Public</option>
              <option value="customers">Customers only</option>
              <option value="private">Private</option>
              <option value="permit_restricted">Permit / restricted</option>
              <option value="unknown">Unknown</option>
              <option value="permissive">Permissive</option>
            </Select>
            <Select
              label="Parking duration"
              value={duration}
              disabled={!discovering || demo}
              onChange={(event) => {
                setDuration(event.target.value)
                reset()
              }}
            >
              {durationOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <Select
              label="Fee"
              value={fee}
              disabled={!discovering || demo}
              onChange={(event) => {
                setFee(event.target.value as DiscoveryFilters['fee'])
                reset()
              }}
            >
              <option value="all">All free-reported</option>
              <option value="unconditional">Unconditionally free</option>
              <option value="conditional">Conditionally free</option>
            </Select>
            <Select
              label="Verification"
              value={verification}
              disabled={demo}
              onChange={(event) => {
                setVerification(event.target.value)
                reset()
              }}
            >
              <option value="source">Source-reported</option>
              <option value="pending_review">Under review</option>
              <option value="verified">Verified</option>
              <option value="published">Published</option>
            </Select>
            <Select
              label="Source type"
              value={source}
              disabled={!discovering || demo}
              onChange={(event) => {
                setSource(event.target.value as DiscoveryFilters['source'])
                reset()
              }}
            >
              <option value="all">All OSM parking</option>
              <option value="osm_dedicated">Parking facilities</option>
              <option value="osm_roadside">Roadside parking</option>
            </Select>
            {verification === 'pending_review' && (
              <Select
                label="Review status"
                value={reviewStatus}
                onChange={(event) => {
                  setReviewStatus(event.target.value)
                  reset()
                }}
              >
                <option value="pending_review">Pending review</option>
                <option value="needs_more_evidence">Needs evidence</option>
                <option value="recheck_required">Needs rechecking</option>
                <option value="rejected">Rejected history</option>
              </Select>
            )}
            <Select
              label="Geographic scope"
              value={geography ? 'map' : 'all'}
              disabled={demo}
              onChange={(event) => {
                setGeography(event.target.value === 'map')
                reset()
              }}
            >
              <option value="map">Current map area</option>
              <option value="all">All stored coverage (includes missing geometry)</option>
            </Select>
          </FilterBar>
          <p className="table-context">
            {demo
              ? 'Synthetic examples; live reads and review actions are paused.'
              : !discovering
                ? 'Showing the server review list. Access, fee, duration and source-type filters apply only to Source-reported discovery and are disabled here.'
                : minutes
                  ? 'Exact normalized baseline maximum stay. Conditional-only limits without a reliable baseline are excluded.'
                  : 'Known duration includes conditional rules. Unknown duration is never treated as unlimited.'}
          </p>
          {demo && (
            <input
              className="discovery-search"
              aria-label="Search candidates"
              placeholder="Search demo examples"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
        </aside>
        <section className="discovery-map" aria-label="Parking map and legend">
          <MapView
            records={rows}
            selectedId={selectedId}
            onSelect={(id) => {
              const row = rows.find((record) => record.id === id)
              if (row) select(row)
            }}
            initialBounds={HELSINKI_BOUNDS}
            onBoundsChange={!demo ? viewport : undefined}
            message={
              demo
                ? 'Demo coordinates are intentionally omitted'
                : discovering
                  ? 'Source-reported parking'
                  : 'Human parking reviews'
            }
          />
          {discovering && (
            <p className="discovery-legend">
              <span className="legend-public">Public free reported</span>
              <span className="legend-conditional">Customers / conditional</span>
              <span className="legend-unknown">Private / restricted / unknown</span>
              <span className="legend-conflict">Fee conflict / unclear</span>
              <span>Verification is shown separately in badges.</span>
            </p>
          )}
        </section>
      </div>
      <div role="status" className="discovery-results">
        {demo
          ? rows.length + ' synthetic examples'
          : query.isLoading
            ? 'Loading parking in this area...'
            : total === undefined
              ? 'Results unavailable'
              : rows.length +
                ' loaded of ' +
                formatNumber(total) +
                ' matching ' +
                (discovering ? 'source representations' : 'reviews') +
                (geography ? ' in this map area' : ' across stored coverage') +
                (total > rows.length ? '. More results are available on other pages.' : '.')}
      </div>
      {!demo && query.isError && (
        <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
      )}
      {!demo && (query.isLoading || (!discovering && enriched.isLoading)) && <LoadingState />}
      {!demo && enriched.isError && !discovering && (
        <p role="alert">Some review details could not be loaded.</p>
      )}
      <div className="table-panel discovery-table">
        <DataTable
          caption={
            demo
              ? 'Synthetic parking examples'
              : discovering
                ? 'Source-reported parking locations'
                : 'Parking reviews'
          }
          headings={['Location', 'Free-parking information', 'Maximum stay', 'Verification']}
        >
          {rows.map((row) => (
            <tr
              key={row.id}
              data-candidate-key={row.id}
              className={selectedId === row.id ? 'row-selected' : ''}
            >
              <td>
                <button className="row-link" onClick={() => select(row)}>
                  {row.name}
                </button>
                <small>
                  {row.source}
                  {row.side ? ' / ' + row.side + ' road side' : ''}
                </small>
                {!row.geometry && <small>Geometry unavailable</small>}
              </td>
              <td>
                {row.discovery ? (
                  <>
                    <strong
                      className={row.discovery.feeCategory === 'ambiguous' ? 'conflict' : undefined}
                    >
                      {feeLabels[row.discovery.feeCategory]}
                    </strong>
                    <small>{accessLabels[row.discovery.access]}</small>
                  </>
                ) : (
                  <>
                    <strong>{row.fee || 'Fee unknown'}</strong>
                    <small>{row.access || 'Access unknown'}</small>
                  </>
                )}
              </td>
              <td>
                <strong>
                  {row.duration?.label || (row.maxStay ? row.maxStay + ' min' : 'Unknown')}
                </strong>
                {row.disc === true && <small>Parking disc required</small>}
                {row.duration?.conditional && <small>Conditions apply</small>}
              </td>
              <td>
                <Badge
                  tone={
                    row.verification === 'Verified review linked' || row.verification === 'Verified'
                      ? 'success'
                      : 'neutral'
                  }
                >
                  {row.verification}
                </Badge>
              </td>
            </tr>
          ))}
        </DataTable>
        {!rows.length && (demo || query.isSuccess) && (
          <EmptyState title="No parking matches these filters">
            Try another map area or change the filters. Records without geometry are available under
            All stored coverage.
          </EmptyState>
        )}
        {!demo && query.isSuccess && (
          <Pager
            offset={offset}
            total={total || 0}
            limit={PAGE_SIZE}
            busy={query.isFetching}
            onChange={(next) => {
              setOffset(next)
              setSelectedId(undefined)
              setSelected(null)
            }}
          />
        )}
      </div>
      {!demo && total !== undefined && total > 10000 && (
        <p className="table-context">
          The API limits paging to offset 10,000. Narrow the map area or filters to inspect further
          records.
        </p>
      )}
      {selected &&
        (selected.discovery ? (
          <DiscoveryDrawer key={selected.id} record={selected} onClose={() => setSelected(null)} />
        ) : (
          <CandidateDrawer key={selected.id} record={selected} onClose={() => setSelected(null)} />
        ))}
    </>
  )
}
