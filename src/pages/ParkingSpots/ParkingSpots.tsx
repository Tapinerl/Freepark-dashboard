import { useState } from 'react'
import { List, Map, Search, ChevronLeft, ChevronRight } from 'lucide-react'
import { useWorkspace } from '../../app/Workspace'
import { useAuth } from '../../auth/AuthProvider'
import { useAdminQuery, useDashboard } from '../../hooks/useAdmin'
import { useShortlist } from '../../hooks/useShortlist'
import { useCandidateRecords } from '../../hooks/useCandidateRecords'
import { demoRecords, filterCandidates } from '../../api/fixtures'
import { isFreeCandidate } from '../../api/shortlist'
import type { CandidateFilters } from '../../api/reviewValidation'
import type { ParkingRecord } from '../../types/parking'
import { candidateKey } from '../../types/parking'
import { durationInfo, eligibilityLabel, matchesDuration } from '../../utils/parkingPresentation'
import type { DurationFilter } from '../../utils/parkingPresentation'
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
  Select,
  Tabs,
} from '../../components/ui'
import CandidateDrawer from '../../components/parking/CandidateDrawer'
import MapView from '../../components/maps/MapView'

type ViewTab = 'Free parking candidates' | 'Under review' | 'Published'
const liveTabs: ViewTab[] = ['Free parking candidates', 'Under review', 'Published']
export default function ParkingSpots() {
  const { mode } = useWorkspace()
  const pageSize = 25
  return <ParkingWorkspace key={mode} mode={mode} pageSize={pageSize} />
}
function ParkingWorkspace({ mode, pageSize }: { mode: 'live' | 'demo'; pageSize: number }) {
  const demo = mode === 'demo'
  const { api, member } = useAuth()
  const [tab, setTab] = useState<ViewTab>('Free parking candidates')
  const [browse, setBrowse] = useState('free_candidate')
  const shortlistView = tab === 'Free parking candidates' && browse === 'shortlist'
  const [source, setSource] = useState('all'),
    [status, setStatus] = useState('active'),
    [kind, setKind] = useState('all'),
    [area, setArea] = useState('all')
  const [search, setSearch] = useState(''),
    [duration, setDuration] = useState<DurationFilter>('any')
  const [pageStart, setPageStart] = useState(0),
    [view, setView] = useState<'list' | 'split'>(demo ? 'list' : 'split')
  const [selectedKey, setSelectedKey] = useState<string>(),
    [drawer, setDrawer] = useState<ParkingRecord | null>(null)
  const [notice, setNotice] = useState('')
  const page = Math.floor(pageStart / pageSize)
  const summary = useDashboard(),
    shortlist = useShortlist(!demo && shortlistView)
  const freeCount = useAdminQuery(['free-candidate-count'], (signal) =>
    api.candidates({ eligibility: 'free_candidate', offset: 0, limit: 1 }, signal),
  )
  const filters: CandidateFilters = {
    offset: page * pageSize,
    limit: pageSize,
    ...(tab !== 'Free parking candidates'
      ? { kind: 'review' as const }
      : kind !== 'all'
        ? { kind: kind as CandidateFilters['kind'] }
        : {}),
    ...(source !== 'all'
      ? { sourceType: source === 'OpenStreetMap' ? ('osm' as const) : ('helsinki_api' as const) }
      : {}),
    ...(tab === 'Published'
      ? { eligibility: 'published' as const }
      : tab === 'Under review' && status !== 'active'
        ? {
            eligibility: ([
              'pending_review',
              'needs_more_evidence',
              'recheck_required',
              'verified',
              'rejected',
            ].includes(status)
              ? status
              : 'pending_review') as CandidateFilters['eligibility'],
          }
        : tab === 'Free parking candidates'
          ? {
              eligibility:
                browse === 'needs_review' ? ('needs_review' as const) : ('free_candidate' as const),
            }
          : {}),
    ...(area === 'radius' ? { lon: 24.9384, lat: 60.1699, radius: 5000 } : {}),
  }
  const query = useAdminQuery(
    ['candidates', filters],
    (signal) => api.candidates(filters, signal),
    !shortlistView,
  )
  const candidates = shortlistView ? shortlist.rows : query.data?.data || []
  const enriched = useCandidateRecords(demo ? [] : candidates, true, shortlist.state.reviews)
  const fixtureRows = filterCandidates(demoRecords, {
    tab: tab === 'Free parking candidates' ? 'Candidates' : tab,
    search,
    source,
    status:
      tab === 'Free parking candidates'
        ? browse === 'needs_review'
          ? 'needs review'
          : 'free candidate'
        : 'all',
    sort: 'name-asc',
  })
  const loadedRows = demo
    ? fixtureRows.slice(page * pageSize, (page + 1) * pageSize)
    : enriched.records.map((row) => ({ ...row, reviewId: shortlist.state.reviews[row.id] }))
  const rows = loadedRows
    .filter((row) => {
      if (browse === 'needs_review')
        return row.eligibility === (demo ? 'needs review' : 'needs_review')
      if (tab === 'Under review' && status === 'rejected')
        return row.verification === 'Rejected' || row.eligibility === 'rejected'
      if (
        row.fee === 'paid' ||
        row.fee === 'conditional' ||
        ['private', 'customers', 'permit_only', 'restricted'].includes(row.access || '') ||
        row.duration?.conditional ||
        row.verification === 'Rejected'
      )
        return false
      if (tab === 'Free parking candidates')
        return (
          row.fee === 'free' && row.eligibility === (demo ? 'free candidate' : 'free_candidate')
        )
      return (
        demo ||
        [
          'pending_review',
          'needs_more_evidence',
          'recheck_required',
          'verified',
          'published',
        ].includes(row.eligibility)
      )
    })
    .filter(
      (row) =>
        matchesDuration(
          row.duration ||
            durationInfo({
              restrictions: { maxStayMinutes: row.maxStay, parkingDiscRequired: row.disc },
            }),
          duration,
        ) &&
        (!shortlistView || !search || row.name.toLowerCase().includes(search.toLowerCase())),
    )
  const active = shortlistView ? shortlist : query
  const total = demo
    ? fixtureRows.length
    : shortlistView
      ? shortlist.rows.length
      : query.data?.pagination.total || 0
  const admin = member?.role === 'admin' && !demo
  function reset() {
    setPageStart(0)
    setSelectedKey(undefined)
    setDrawer(null)
  }
  function open(row: ParkingRecord) {
    setSelectedKey(row.id)
    setDrawer(row)
  }
  function remove(id: string) {
    if (!shortlist.remove(id)) return
    setNotice(
      'Removed from your shortlist. Imported evidence and reviews are preserved. Use Replenish shortlist when you want a replacement.',
    )
  }
  return (
    <>
      <PageHeader
        title="Parking spots"
        description="Discover free parking, check the evidence and manage publication."
      >
        <Badge tone={demo ? 'warning' : 'neutral'}>
          {demo ? 'Demo data' : 'Parking management'}
        </Badge>
      </PageHeader>
      <section className="metrics parking-metrics" aria-label="Parking summary">
        <Metric
          label="Potentially free"
          value={!demo && freeCount.isSuccess ? formatNumber(freeCount.data.pagination.total) : '—'}
          note={
            demo
              ? 'Unavailable in demo mode'
              : freeCount.isError
                ? 'Unavailable'
                : 'Source candidates, not verified locations'
          }
        />
        <Metric
          label="Under review"
          value={!demo && summary.isSuccess ? formatNumber(summary.data.pendingReviews) : '—'}
          note={demo || summary.isError ? 'Unavailable' : 'All active parking reviews'}
        />
        <Metric
          label="Published"
          value={!demo && summary.isSuccess ? formatNumber(summary.data.publishedSpots) : '—'}
          note={demo || summary.isError ? 'Unavailable' : 'Publicly visible locations'}
        />
      </section>
      <div className="table-toolbar">
        <Tabs
          options={liveTabs}
          value={tab}
          onChange={(value) => {
            setTab(value)
            setSearch('')
            setStatus('active')
            setBrowse('free_candidate')
            setSource('all')
            setKind('all')
            setArea('all')
            setDuration('any')
            reset()
          }}
          label="Parking status"
        />
        <div className="view-toggle" aria-label="Parking view">
          <button
            aria-label="List view"
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
          >
            <List size={17} />
          </button>
          <button
            aria-label="Map and list view"
            aria-pressed={view === 'split'}
            onClick={() => setView('split')}
          >
            <Map size={17} />
          </button>
        </div>
      </div>
      {shortlistView && (
        <section className="shortlist-summary">
          <div>
            <h2>Free parking candidates</h2>
            <p>
              Saved locations with an explicit free-parking claim. Check each location before
              publishing.
            </p>
          </div>
          {admin && (
            <button
              className="button"
              disabled={shortlist.isFetching || shortlist.rows.filter(isFreeCandidate).length >= 10}
              onClick={() => {
                shortlist.refill()
                setNotice('Replenishment requested. Added records remain unverified source claims.')
              }}
            >
              Replenish shortlist
            </button>
          )}
        </section>
      )}
      <FilterBar>
        {(demo || shortlistView) && (
          <div className="search-input">
            <Search size={17} aria-hidden="true" />
            <input
              aria-label="Search candidates"
              placeholder="Search saved locations..."
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                reset()
              }}
            />
          </div>
        )}
        {tab === 'Under review' && !demo && (
          <Select
            label="Review status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value)
              reset()
            }}
          >
            <option value="active">Active and verified</option>
            <option value="pending_review">Pending review</option>
            <option value="needs_more_evidence">Needs evidence</option>
            <option value="recheck_required">Needs rechecking</option>
            <option value="verified">Verified</option>
            <option value="rejected">Rejected history</option>
          </Select>
        )}
        <Select
          label="Free parking duration (loaded results only)"
          value={duration}
          onChange={(event) => {
            setDuration(event.target.value as DurationFilter)
            setSelectedKey(undefined)
          }}
        >
          {[
            ['any', 'Any duration'],
            ['30', 'Up to 30 minutes'],
            ['120', 'Up to 2 hours'],
            ['240', 'Up to 4 hours'],
            ['longer', 'More than 4 hours'],
            ['unrestricted', 'No documented limit (explicit source)'],
            ['unknown', 'Unknown duration'],
          ].map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        {(search || duration !== 'any') && (
          <button
            className="text-link"
            onClick={() => {
              setSearch('')
              setDuration('any')
              reset()
            }}
          >
            Clear filters
          </button>
        )}
      </FilterBar>
      <details className="parking-advanced">
        <summary>Advanced filters</summary>
        <FilterBar>
          {tab === 'Free parking candidates' && (
            <Select
              label="Browse candidates"
              value={browse}
              onChange={(event) => {
                setBrowse(event.target.value)
                setSearch('')
                reset()
              }}
            >
              <option value="free_candidate">All free candidates</option>
              <option value="shortlist">Saved shortlist (up to 10)</option>
              <option value="needs_review">Unknown records - investigate</option>
            </Select>
          )}
          {!shortlistView && (
            <>
              <Select
                label="Filter by source"
                value={source}
                onChange={(event) => {
                  setSource(event.target.value)
                  reset()
                }}
              >
                <option value="all">All sources</option>
                <option>OpenStreetMap</option>
                <option>City of Helsinki</option>
              </Select>
              {!demo && tab === 'Free parking candidates' && (
                <Select
                  label="Candidate kind"
                  value={kind}
                  onChange={(event) => {
                    setKind(event.target.value)
                    reset()
                  }}
                >
                  <option value="all">All source types</option>
                  <option value="osm_dedicated">Parking facilities</option>
                  <option value="osm_roadside">Roadside parking</option>
                  <option value="city">City parking</option>
                </Select>
              )}
              {!demo && (
                <Select
                  label="Geographic scope"
                  value={area}
                  onChange={(event) => {
                    setArea(event.target.value)
                    reset()
                  }}
                >
                  <option value="all">All stored coverage</option>
                  <option value="radius">5 km of Helsinki centre</option>
                </Select>
              )}
            </>
          )}
        </FilterBar>
        <p className="table-context">
          Unknown imports are kept separate from free parking. Duration filters apply to loaded
          locations only.
        </p>
      </details>
      <p className="table-context">
        {demo
          ? 'Demo data - live review actions are disabled.'
          : browse === 'needs_review'
            ? 'Unknown imported records. These locations have not been classified as free.'
            : shortlistView
              ? 'Your saved candidates. Search and duration filters apply to this shortlist.'
              : 'Current page only. Duration filters apply to loaded locations.'}
      </p>
      {shortlistView && shortlist.warning && (
        <p role="alert" className="page-note">
          {shortlist.warning}
        </p>
      )}
      {notice && (
        <p role="status" className="shortlist-notice">
          {notice}
        </p>
      )}
      {shortlistView && shortlist.rows.some((row) => !isFreeCandidate(row)) && (
        <p role="alert">
          Some saved locations no longer qualify as free candidates and are hidden from this view.
        </p>
      )}
      {enriched.isError && !demo && (
        <p role="status">
          Some source details could not be loaded. Available geometry coordinates are shown; missing
          addresses and durations stay unknown.
        </p>
      )}
      <div className={view === 'split' ? 'parking-split' : ''}>
        <div className="table-panel candidate-table">
          <DataTable
            caption={`${browse === 'needs_review' ? 'Unknown imported' : tab} parking locations${demo ? ' — demo data' : ''}`}
            headings={['Location', 'Duration', 'Status', 'Actions']}
          >
            {rows.map((row) => {
              const d =
                row.duration ||
                durationInfo({
                  restrictions: { maxStayMinutes: row.maxStay, parkingDiscRequired: row.disc },
                })
              return (
                <tr
                  key={row.id}
                  data-candidate-key={row.id}
                  className={selectedKey === row.id ? 'row-selected' : ''}
                >
                  <td>
                    <button className="row-link" onClick={() => open(row)}>
                      {row.name}
                    </button>
                    {row.location?.approximate && <small>Approximate area</small>}
                    <small>{row.source}</small>
                    {!row.geometry && <small>Geometry unavailable</small>}
                  </td>
                  <td>
                    <strong>{d.label}</strong>
                    <small>
                      {d.provenance === 'review' ? 'Human review finding' : 'Source reported'}
                    </small>
                    {d.disc === true && (
                      <small className="restriction-note">Parking disc required</small>
                    )}
                    {d.conditional && (
                      <small className="restriction-note">Time or vehicle conditions apply</small>
                    )}
                  </td>
                  <td>
                    <Badge
                      tone={
                        row.verification === 'Published'
                          ? 'success'
                          : row.verification === 'Rejected'
                            ? 'error'
                            : 'neutral'
                      }
                    >
                      {row.candidate?.kind === 'review' || row.reviewId
                        ? row.verification
                        : eligibilityLabel(row.eligibility)}
                    </Badge>
                    {row.eligibility === 'free_candidate' && !row.reviewId && (
                      <small>Unverified</small>
                    )}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button className="text-link" onClick={() => open(row)}>
                        {row.candidate?.kind === 'review'
                          ? 'Open review'
                          : admin
                            ? row.reviewId
                              ? 'Resume review'
                              : 'Review & publish'
                            : 'Inspect'}
                      </button>
                      {shortlistView && admin && (
                        <button
                          className="text-link"
                          aria-label={`Remove ${row.name} from shortlist`}
                          onClick={() => remove(row.id)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })}
          </DataTable>
          {!rows.length &&
            (active.isLoading || (!demo && enriched.isLoading) ? (
              <LoadingState label="Loading candidate geometry and source details…" />
            ) : !demo && active.isError ? (
              <ErrorState message={active.error.message} onRetry={() => void active.refetch()} />
            ) : (
              <EmptyState
                title={
                  search || duration !== 'any'
                    ? 'No candidates match these filters'
                    : shortlistView
                      ? 'No suitable free candidates in this working set'
                      : 'No records match these filters'
                }
              >
                {shortlistView
                  ? 'Replenish explicitly to look for suitable real candidates. Removed or unavailable items are never invented or automatically replaced.'
                  : 'Change the filters or continue to another server page. Missing information does not establish parking permission.'}
              </EmptyState>
            ))}
          {!demo && active.isError && rows.length > 0 && (
            <ErrorState message={active.error.message} onRetry={() => void active.refetch()} />
          )}
          {shortlistView ? (
            <footer className="pagination">
              <span>{rows.length} saved candidates shown</span>
              <span>Removal does not reject or delete a source.</span>
            </footer>
          ) : (
            <footer className="pagination">
              <span>
                {active.isSuccess
                  ? `${formatNumber(total)} matching ${tab === 'Free parking candidates' && browse !== 'needs_review' ? 'free candidates' : 'records'} \u00b7 ${rows.length} shown on this page`
                  : 'Total unavailable'}
                {duration !== 'any' ? ` · ${rows.length} match duration on this page` : ''}
              </span>
              <div>
                <button
                  className="icon-button"
                  aria-label="Previous page"
                  disabled={page === 0}
                  onClick={() => {
                    setPageStart((page - 1) * pageSize)
                    setSelectedKey(undefined)
                  }}
                >
                  <ChevronLeft size={18} />
                </button>
                <span>
                  Page {page + 1}
                  {active.isSuccess ? ` of ${Math.max(1, Math.ceil(total / pageSize))}` : ''}
                </span>
                <button
                  className="icon-button"
                  aria-label="Next page"
                  disabled={
                    (page + 1) * pageSize >= total ||
                    (page + 1) * pageSize > 10000 ||
                    query.isFetching
                  }
                  onClick={() => {
                    setPageStart((page + 1) * pageSize)
                    setSelectedKey(undefined)
                  }}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            </footer>
          )}
        </div>
        {view === 'split' && (
          <div className="parking-map-panel">
            <MapView
              records={rows}
              selectedId={selectedKey}
              onSelect={(id) => {
                const record = rows.find((row) => row.id === id)
                if (record) open(record)
              }}
              message={
                demo
                  ? 'Fixture coordinates are intentionally omitted'
                  : shortlistView
                    ? 'Free parking candidates · unverified'
                    : browse === 'needs_review'
                      ? 'Unknown imported locations · not classified free'
                      : tab === 'Published'
                        ? 'Published review inventory · current page only'
                        : tab === 'Free parking candidates'
                          ? 'Free parking candidates · current page only · unverified'
                          : 'Parking reviews · current page'
              }
            />
            <p className="table-context">
              Amber: unverified claims · Blue: under review · Teal: verified · Green: published ·
              Red: rejected. Dashed lines show original road centerlines.
              {rows.some((row) => !row.geometry) && ' Some locations have no map geometry.'}
            </p>
          </div>
        )}
      </div>
      {drawer && (
        <CandidateDrawer
          key={drawer.id}
          record={drawer}
          onClose={() => setDrawer(null)}
          onReviewCreated={(reviewId) => shortlist.rememberReview(drawer.id, reviewId)}
          onRejected={() => {
            if (shortlist.state.selected.some((ref) => candidateKey(ref) === drawer.id))
              remove(drawer.id)
          }}
        />
      )}
    </>
  )
}
