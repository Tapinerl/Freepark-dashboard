import { useMemo, useState } from 'react'
import { List, Map, Search, ChevronLeft, ChevronRight } from 'lucide-react'
import { useWorkspace } from '../../app/Workspace'
import { usePublished } from '../../hooks/useParking'
import { usePageSize } from '../../hooks/usePageSize'
import { demoRecords, filterCandidates } from '../../api/fixtures'
import { SEARCH_AREA_LABEL } from '../../api/client'
import type { ParkingRecord, ParkingTab } from '../../types/parking'
import { toParkingRecord } from '../../types/parking'
import { formatDate, formatNumber } from '../../utils/format'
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

const tabs: ParkingTab[] = ['Candidates', 'Under review', 'Published', 'Rejected']
export default function ParkingSpots() {
  const { mode, setMode } = useWorkspace()
  const pageSize = usePageSize()
  return <ParkingWorkspace key={mode} mode={mode} setMode={setMode} pageSize={pageSize} />
}
function ParkingWorkspace({
  mode,
  setMode,
  pageSize,
}: {
  mode: 'live' | 'demo'
  setMode: (value: 'live' | 'demo') => void
  pageSize: number
}) {
  const [tab, setTab] = useState<ParkingTab>('Candidates')
  const [search, setSearch] = useState('')
  const [source, setSource] = useState('all')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('name-asc')
  const [pageStart, setPageStart] = useState(0)
  const page = Math.floor(pageStart / pageSize)
  const [selected, setSelected] = useState<ParkingRecord | null>(null)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [view, setView] = useState<'list' | 'split'>('list')
  const summary = usePublished(0, 1)
  const query = usePublished(page * pageSize, pageSize, tab === 'Published')
  const filtered = useMemo(
    () => filterCandidates(demoRecords, { tab, search, source, status, sort }),
    [tab, search, source, status, sort],
  )
  const rows = useMemo(
    () =>
      mode === 'demo'
        ? filtered.slice(page * pageSize, (page + 1) * pageSize)
        : tab === 'Published'
          ? (query.data?.data || []).map(toParkingRecord)
          : [],
    [mode, filtered, page, pageSize, tab, query.data],
  )
  const total =
    mode === 'demo' ? filtered.length : tab === 'Published' ? query.data?.pagination.total || 0 : 0
  const resetPage = () => {
    setPageStart(0)
    setChecked(new Set())
  }
  const demo = mode === 'demo'
  const headings = [
    <input
      type="checkbox"
      aria-label="Select all visible rows"
      checked={rows.length > 0 && rows.every((r) => checked.has(r.id))}
      disabled={!rows.length}
      onChange={(event) =>
        setChecked(event.target.checked ? new Set(rows.map((r) => r.id)) : new Set())
      }
    />,
    'Location / source ID',
    'Source',
    'Category',
    'Fee',
    'Access',
    'Eligibility',
    'Verification',
    'Last updated',
  ]
  return (
    <>
      <PageHeader
        title="Parking spots"
        description="Imported candidates need human verification before they can be published."
      >
        <Badge tone={demo ? 'warning' : 'neutral'}>
          {demo ? 'Demo data' : 'Inspection workspace'}
        </Badge>
      </PageHeader>
      <section className="metrics" aria-label="Parking summary">
        <Metric
          label="Potential parking candidates"
          value={demo ? demoRecords.filter((r) => r.tab === 'Candidates').length : '—'}
          note={demo ? 'Synthetic fixture records' : 'Candidate API not connected'}
        />
        <Metric
          label="Under review"
          value={demo ? demoRecords.filter((r) => r.tab === 'Under review').length : '—'}
          note={demo ? 'Synthetic fixture records' : 'Review API not connected'}
        />
        <Metric label="Verified" note="Protected reporting required" />
        <Metric
          label="Published"
          value={demo ? '—' : formatNumber(summary.data?.pagination.total)}
          note={
            demo
              ? 'No live measurements in demo'
              : summary.isError
                ? 'Public search unavailable'
                : SEARCH_AREA_LABEL
          }
        />
      </section>
      <div className="table-toolbar">
        <Tabs
          options={tabs}
          value={tab}
          onChange={(value) => {
            setTab(value)
            resetPage()
            setSelected(null)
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
      <FilterBar>
        <div className="search-input">
          <Search size={17} aria-hidden="true" />
          <input
            aria-label="Search candidates"
            placeholder="Search location or source ID…"
            value={search}
            disabled={!demo}
            onChange={(event) => {
              setSearch(event.target.value)
              resetPage()
            }}
          />
        </div>
        <Select
          label="Filter by source"
          value={source}
          disabled={!demo}
          onChange={(event) => {
            setSource(event.target.value)
            resetPage()
          }}
        >
          <option value="all">All sources</option>
          <option>OpenStreetMap</option>
          <option>City of Helsinki</option>
        </Select>
        <Select
          label="Filter by eligibility"
          value={status}
          disabled={!demo}
          onChange={(event) => {
            setStatus(event.target.value)
            resetPage()
          }}
        >
          <option value="all">All eligibility</option>
          <option value="free candidate">Free candidate</option>
          <option value="needs review">Needs review</option>
          <option value="unknown">Unknown</option>
        </Select>
        <Select
          label="Sort candidates"
          value={sort}
          disabled={!demo}
          onChange={(event) => {
            setSort(event.target.value)
            resetPage()
          }}
        >
          <option value="name-asc">Location A–Z</option>
          <option value="name-desc">Location Z–A</option>
        </Select>
        {demo && (search || source !== 'all' || status !== 'all') && (
          <button
            className="text-link"
            onClick={() => {
              setSearch('')
              setSource('all')
              setStatus('all')
              resetPage()
            }}
          >
            Clear filters
          </button>
        )}
      </FilterBar>
      <p className="table-context">
        {demo
          ? 'Demo data · Synthetic classification cases, with no real coordinates or review actions.'
          : tab === 'Published'
            ? `${SEARCH_AREA_LABEL} · ordered by distance · filters are not supported by this API.`
            : 'Candidate search and review status require a protected, paginated admin API.'}
      </p>
      {checked.size > 0 && (
        <div className="selection-bar" role="status">
          {checked.size} selected <span>Bulk actions are unavailable.</span>
          <button className="text-link" onClick={() => setChecked(new Set())}>
            Clear selection
          </button>
        </div>
      )}
      <div className={view === 'split' ? 'parking-split' : ''}>
        <div className="table-panel">
          <DataTable
            headings={headings}
            caption={`${tab} parking locations${demo ? ' — demo data' : ''}`}
          >
            {rows.map((row) => (
              <tr key={row.id} className={selected?.id === row.id ? 'row-selected' : ''}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${row.name}`}
                    checked={checked.has(row.id)}
                    onChange={(event) =>
                      setChecked((previous) => {
                        const next = new Set(previous)
                        if (event.target.checked) next.add(row.id)
                        else next.delete(row.id)
                        return next
                      })
                    }
                  />
                </td>
                <td>
                  <button className="row-link" onClick={() => setSelected(row)}>
                    {row.name}
                  </button>
                  <small>{row.externalId || row.id}</small>
                  {row.side && <small>{row.side} roadside observation</small>}
                </td>
                <td>{row.source}</td>
                <td className="capitalize">{row.category}</td>
                <td>
                  {row.fee ? (
                    <Badge tone="success">{row.fee}</Badge>
                  ) : (
                    <span className="muted">Unknown</span>
                  )}
                </td>
                <td>
                  {row.access === 'conflicting' ? (
                    <Badge tone="warning">Conflicting</Badge>
                  ) : (
                    row.access || <span className="muted">Unknown</span>
                  )}
                </td>
                <td>
                  <Badge tone={row.eligibility === 'needs review' ? 'warning' : 'neutral'}>
                    {row.eligibility}
                  </Badge>
                </td>
                <td>
                  <Badge
                    tone={
                      row.verification === 'verified'
                        ? 'success'
                        : row.verification === 'rejected'
                          ? 'error'
                          : 'neutral'
                    }
                  >
                    {row.verification}
                  </Badge>
                </td>
                <td className="date-cell">{formatDate(row.lastUpdated)}</td>
              </tr>
            ))}
          </DataTable>
          {!rows.length &&
            (mode === 'live' && tab === 'Published' && query.isLoading ? (
              <LoadingState />
            ) : mode === 'live' && tab === 'Published' && query.isError ? (
              <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
            ) : (
              <EmptyState
                title={
                  demo
                    ? 'No candidates match these filters'
                    : tab === 'Published'
                      ? 'No published parking spots in this area'
                      : `${tab === 'Candidates' ? 'Candidate inspection' : tab} is not connected`
                }
                action={
                  !demo && tab !== 'Published' ? (
                    <button className="button" onClick={() => setMode('demo')}>
                      Explore with demo data
                    </button>
                  ) : undefined
                }
              >
                {demo
                  ? 'Try a different source, eligibility status or search term.'
                  : tab === 'Published'
                    ? 'Only verified and explicitly published canonical locations appear in the public search.'
                    : 'Source imports and local verification services exist. Browser access awaits secure admin APIs.'}
              </EmptyState>
            ))}
          <footer className="pagination">
            <span>
              {total
                ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, total)} of ${formatNumber(total)} ${demo ? 'fixtures' : 'results'}`
                : 'No records'}
              {checked.size > 0 ? ` · ${checked.size} selected` : ''}
            </span>
            <div>
              <button
                className="icon-button"
                aria-label="Previous page"
                disabled={page === 0}
                onClick={() => {
                  setPageStart((page - 1) * pageSize)
                  setChecked(new Set())
                }}
              >
                <ChevronLeft size={18} />
              </button>
              <span>Page {page + 1}</span>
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
                  setChecked(new Set())
                }}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </footer>
        </div>
        {view === 'split' && (
          <div className="parking-map-panel">
            <MapView
              records={rows}
              selectedId={selected?.id}
              onSelect={(id) => setSelected(rows.find((r) => r.id === id) || null)}
              message={
                demo
                  ? 'Fixture coordinates are intentionally omitted'
                  : 'Published geometries · current page only'
              }
            />
            <p className="table-context">
              Blue: OpenStreetMap · Teal: City of Helsinki. Source geometry is preserved. Select a
              table row to inspect all available facts.
            </p>
          </div>
        )}
      </div>
      <div className="page-note">
        Publication requires documented fee and access evidence, exact geometry and a current human
        approval. Source classification alone does not establish eligibility.
      </div>
      {selected && <CandidateDrawer record={selected} onClose={() => setSelected(null)} />}
    </>
  )
}
