import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Database, ShieldCheck } from 'lucide-react'
import { useWorkspace } from '../../app/Workspace'
import { usePublished } from '../../hooks/useParking'
import { useDashboard, useSources } from '../../hooks/useAdmin'
import { SEARCH_AREA_LABEL } from '../../api/client'
import { toParkingRecord } from '../../types/parking'
import MapView from '../../components/maps/MapView'
import ReviewActivity from '../../components/parking/ReviewActivity'
import { Badge, EmptyState, Metric, PageHeader, SectionHeader, Select } from '../../components/ui'
import { formatDate, formatNumber } from '../../utils/format'

export default function Overview() {
  const { mode } = useWorkspace()
  const dashboard = useDashboard()
  const sources = useSources()
  const locations = usePublished(0, 25)
  const [layer, setLayer] = useState<'coverage' | 'published'>('published')
  const [selected, setSelected] = useState<string>()
  const records = useMemo(() => (locations.data?.data || []).map(toParkingRecord), [locations.data])
  const chosen = records.find((r) => r.id === selected)
  return (
    <>
      <PageHeader title="Overview">
        <Select
          label="Overview date range"
          disabled
          title="The public API returns current results; historical ranges are not supported."
        >
          <option>Current snapshot</option>
        </Select>
      </PageHeader>
      <section className="metrics overview-metrics" aria-label="Overview metrics">
        <Metric
          label="Published parking spots"
          value={mode === 'live' ? formatNumber(dashboard.data?.publishedSpots) : '—'}
          note={
            mode === 'demo'
              ? 'Live measurements paused in demo mode'
              : dashboard.isError
                ? 'Admin inventory unavailable'
                : 'Backend inventory · publication safeguards applied'
          }
        />
        <Metric
          label="Pending reviews"
          value={mode === 'live' ? formatNumber(dashboard.data?.pendingReviews) : '—'}
          note="Pending, needs evidence and recheck reviews"
        />
        <Metric
          label="Search success rate"
          note={
            dashboard.data?.capabilities.behavioralAnalytics === false
              ? 'Unavailable · backend collects no search events'
              : 'Search tracking is not available yet'
          }
        />
        <Metric label="Automated moderation" note="Automated moderation is not enabled" />
      </section>
      <section className="coverage-section">
        <SectionHeader
          title={layer === 'published' ? 'Published parking spots' : 'Parking Demand & Coverage'}
        >
          <div className="segmented" aria-label="Future map modes">
            {['Coverage gaps', 'Search demand', 'Community spots'].map((label) => (
              <button key={label} disabled title={`${label} data is not available yet.`}>
                {label}
              </button>
            ))}
          </div>
        </SectionHeader>
        <div className="coverage-grid">
          <div>
            <MapView
              records={layer === 'published' ? records : undefined}
              selectedId={selected}
              onSelect={setSelected}
              message={
                layer === 'coverage'
                  ? 'Coverage analysis is not available yet'
                  : mode === 'demo'
                    ? 'Live locations are paused in demo mode'
                    : locations.isError
                      ? 'Published locations could not be loaded'
                      : locations.isLoading
                        ? 'Loading published parking spots…'
                        : `${formatNumber(locations.data?.pagination.total)} published ${locations.data?.pagination.total === 1 ? 'location' : 'locations'} · 5 km search area`
              }
            />
            <div className="map-caption">
              <span className="legend-swatch" />
              <span>
                {layer === 'coverage'
                  ? 'Base map only · no demand data'
                  : 'Published locations · up to 25 results, not complete coverage'}
              </span>
              <button
                className="text-link"
                aria-pressed={layer === 'published'}
                onClick={() => {
                  setLayer(layer === 'published' ? 'coverage' : 'published')
                  setSelected(undefined)
                }}
              >
                {layer === 'coverage' ? 'Show published locations' : 'Show coverage view'}
              </button>
            </div>
          </div>
          <aside className="area-panel">
            <p className="eyebrow">{chosen ? 'Selected published location' : 'Area overview'}</p>
            <h2>{chosen ? chosen.name : 'Helsinki'}</h2>
            <p className="area-context">{SEARCH_AREA_LABEL}</p>
            <div className="area-panel-divider" />
            {chosen ? (
              <>
                <Badge tone="success">Verified · published</Badge>
                <p className="area-description">
                  {chosen.source} · {chosen.category}
                </p>
              </>
            ) : (
              <>
                <h3>
                  {layer === 'published'
                    ? 'Published parking locations'
                    : 'Verified data comes first.'}
                </h3>
                <p className="area-description">
                  {layer === 'published'
                    ? 'Select a parking spot on the map to see its source and parking type.'
                    : 'Demand and community data will support coverage analysis once available.'}
                </p>
                <Badge tone={layer === 'published' ? 'success' : 'neutral'}>
                  {layer === 'published' ? 'Verified · published' : 'Demand data unavailable'}
                </Badge>
              </>
            )}
            <div className="area-panel-bottom">
              <Link className="text-link" to="/parking-spots">
                Explore parking spots
              </Link>
            </div>
          </aside>
        </div>
      </section>
      <div className="overview-bottom">
        <section>
          <SectionHeader title="FreePark Insights" icon={<Database className="accent" size={21} />}>
            <Badge>Data quality</Badge>
          </SectionHeader>
          {sources.data?.data.length ? (
            <ul className="source-observations">
              {sources.data.data.slice(0, 3).map((source) => (
                <li key={source.id}>
                  <strong>{source.name}</strong>
                  <span>
                    {formatNumber(source.geometryErrors)} geometry issues · last completed import:{' '}
                    {formatDate(source.lastSuccessfulImportAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title={
                sources.isError
                  ? 'Source health unavailable'
                  : mode === 'demo'
                    ? 'Live source health paused'
                    : 'No imported source inventory'
              }
              small
            >
              {sources.isError
                ? sources.error.message
                : 'Import timestamps describe historical runs; they do not guarantee current external data.'}
            </EmptyState>
          )}
          <div className="section-footnote">
            <ShieldCheck size={16} aria-hidden="true" />
            <span>Observations will use source evidence.</span>
            <Link className="text-link" to="/analytics">
              View analytics
            </Link>
          </div>
        </section>
        <section>
          <SectionHeader title="Review activity">
            <Link className="text-link" to="/parking-spots">
              View all
            </Link>
          </SectionHeader>
          {mode === 'live' ? (
            <ReviewActivity />
          ) : (
            <EmptyState title="Live review activity paused" small>
              Demo fixtures do not create review or publication events.
            </EmptyState>
          )}
        </section>
      </div>
      <footer className="source-footer">
        <span>Sources: OpenStreetMap · City of Helsinki</span>
        <span>Import history: see Data sources</span>
        <span className={`service-health ${dashboard.isSuccess ? 'healthy' : ''}`}>
          <span />
          {mode === 'demo'
            ? 'Live health paused'
            : dashboard.isSuccess
              ? 'Admin API responding'
              : dashboard.isLoading
                ? 'Checking API…'
                : 'Admin API unavailable'}
        </span>
      </footer>
    </>
  )
}
