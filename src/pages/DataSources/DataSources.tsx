import { useState } from 'react'
import { Database, RefreshCw } from 'lucide-react'
import {
  Badge,
  DataTable,
  DetailDrawer,
  EmptyState,
  ErrorState,
  LoadingState,
  Metric,
  PageHeader,
  Pager,
  SectionHeader,
} from '../../components/ui'
import { useAuth } from '../../auth/AuthProvider'
import { useWorkspace } from '../../app/Workspace'
import { useAdminQuery, useSources } from '../../hooks/useAdmin'
import type { Source } from '../../api/admin'
import { formatDate, formatNumber } from '../../utils/format'

// Counts have distinct units and must never be summed as parking spaces.
const sourceUnits = [
  ['sourceRecords', 'Source records'],
  ['osmFacilities', 'OSM facilities'],
  ['osmRoadWays', 'OSM road ways'],
  ['logicalSides', 'Roadside logical sides'],
  ['classifiedFacilities', 'Classified OSM facilities'],
  ['cityParkingFeatures', 'Helsinki parking-place features'],
  ['cityZoneFeatures', 'Zone features'],
  ['geometryErrors', 'Source records with geometry issues'],
] as const
export default function DataSources() {
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState<Source | null>(null)
  const query = useSources(offset)
  const { mode } = useWorkspace()
  return (
    <>
      <PageHeader
        title="Data sources"
        description="Inspect imported source inventory, historical imports and geometry quality."
      >
        <button
          className="button"
          disabled={mode === 'demo' || query.isFetching}
          onClick={() => void query.refetch()}
        >
          <RefreshCw size={15} />
          Refresh inventory
        </button>
      </PageHeader>
      <div className="source-status-line">
        <Badge>
          {mode === 'demo'
            ? 'Demo data · live inventory paused'
            : query.isSuccess
              ? 'Backend inventory'
              : query.isError
                ? 'Unavailable'
                : 'Loading'}
        </Badge>
        <span>
          Import dates are historical sync events. They do not guarantee current external data.
        </span>
      </div>
      {mode === 'demo' ? (
        <EmptyState title="Live source inventory paused">
          Synthetic candidates are available in Parking spots. No source measurements are
          fabricated.
        </EmptyState>
      ) : (
        <>
          {query.isLoading && <LoadingState />}
          {query.isError && (
            <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
          )}
          {query.data && (
            <>
              <div className="source-cards">
                {query.data.data.map((source) => (
                  <article className="source-card" key={source.id}>
                    <header>
                      <div className="source-icon">
                        <Database size={23} />
                      </div>
                      <div>
                        <h2>{source.name}</h2>
                        <p className="muted">
                          {source.sourceType} · {source.id}
                        </p>
                      </div>
                      <Badge tone={source.geometryErrors ? 'warning' : 'neutral'}>
                        {source.latestImport?.status || 'No import history'}
                      </Badge>
                    </header>
                    <p className="source-dataset">Stored inventory · distinct measurement units</p>
                    <div className="metrics source-metrics">
                      {(source.sourceType === 'osm'
                        ? (['osmFacilities', 'osmRoadWays', 'logicalSides'] as const)
                        : (['sourceRecords', 'cityParkingFeatures', 'cityZoneFeatures'] as const)
                      ).map((key) => (
                        <Metric
                          key={key}
                          label={sourceUnits.find(([field]) => field === key)![1]}
                          value={formatNumber(source[key])}
                          note="Imported units, not parking spaces"
                        />
                      ))}
                    </div>
                    <dl className="source-facts">
                      <div>
                        <dt>Last completed import</dt>
                        <dd>{formatDate(source.lastSuccessfulImportAt)}</dd>
                      </div>
                      <div>
                        <dt>Geometry issues (source records)</dt>
                        <dd>{formatNumber(source.geometryErrors)}</dd>
                      </div>
                    </dl>
                    <footer>
                      <span>
                        {source.attribution || 'Attribution not provided'} ·{' '}
                        {source.licenseName || 'License not provided'}
                      </span>
                      <button className="button" onClick={() => setSelected(source)}>
                        Inspect source
                      </button>
                    </footer>
                  </article>
                ))}
              </div>
              {query.data.data.length === 0 && (
                <EmptyState title="No source inventory returned">
                  No data sources match this page.
                </EmptyState>
              )}
              <Pager
                offset={offset}
                total={query.data.pagination.total}
                onChange={setOffset}
                busy={query.isFetching}
              />
            </>
          )}
        </>
      )}
      <section className="section-block">
        <SectionHeader title="Source limitations" />
        <p className="muted">
          Source records, OSM facilities, road ways, logical sides, City parking-place features and
          zones have different units. They are never added together as parking spaces.
          Classification does not establish verified parking permission. Payment and resident zones
          supply restriction context.
        </p>
      </section>
      {selected && mode === 'live' && (
        <SourceDrawer source={selected} onClose={() => setSelected(null)} />
      )}
    </>
  )
}
function SourceDrawer({ source, onClose }: { source: Source; onClose: () => void }) {
  const { api } = useAuth()
  const [offset, setOffset] = useState(0)
  const imports = useAdminQuery(['imports', source.id, offset], (signal) =>
    api.imports(source.id, offset, signal),
  )
  return (
    <DetailDrawer title={source.name} subtitle="Imported source inventory" onClose={onClose}>
      <section className="drawer-section">
        <h3>Dataset</h3>
        <dl className="facts">
          {sourceUnits.map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>{formatNumber(source[key])}</dd>
            </div>
          ))}
          <div>
            <dt>Last completed import</dt>
            <dd>{formatDate(source.lastSuccessfulImportAt)}</dd>
          </div>
        </dl>
      </section>
      <section className="drawer-section">
        <h3>Attribution and license</h3>
        <p>{source.attribution || 'Not provided'}</p>
        <p>{source.licenseName || 'Not provided'}</p>
        {[
          ['Source', source.sourceUrl],
          ['License', source.licenseUrl],
        ].map(([label, url]) =>
          url && /^https:\/\//i.test(url) ? (
            <p key={label}>
              <a className="text-link" href={url} target="_blank" rel="noreferrer">
                {label} information
              </a>
            </p>
          ) : null,
        )}
      </section>
      <section className="drawer-section">
        <h3>Historical import runs</h3>
        {imports.isLoading && <LoadingState />}
        {imports.isError && (
          <ErrorState message={imports.error.message} onRetry={() => void imports.refetch()} />
        )}
        {imports.data && (
          <>
            <DataTable
              caption="Source import history"
              headings={['Status / layer', 'Historical timestamps', 'Record counts', 'Error codes']}
            >
              {imports.data.data.map((run) => (
                <tr key={run.id}>
                  <td>
                    {run.status}
                    <small>{run.layer || 'Not specified'}</small>
                  </td>
                  <td>
                    Started {formatDate(run.startedAt)}
                    <small>Finished {formatDate(run.finishedAt)}</small>
                  </td>
                  <td>
                    {run.recordsReceived} received
                    <small>
                      {run.recordsCreated} created · {run.recordsUpdated} updated
                    </small>
                    <small>
                      {run.recordsUnchanged} unchanged · {run.recordsInvalid} invalid
                    </small>
                  </td>
                  <td>{run.errorCodes.join(', ') || 'None reported'}</td>
                </tr>
              ))}
            </DataTable>
            {imports.data.data.length === 0 && (
              <EmptyState title="No import history returned" small />
            )}
            <Pager
              offset={offset}
              total={imports.data.pagination.total}
              onChange={setOffset}
              busy={imports.isFetching}
            />
          </>
        )}
      </section>
    </DetailDrawer>
  )
}
