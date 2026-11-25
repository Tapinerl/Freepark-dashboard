import { useState } from 'react'
import { Database, ExternalLink, Layers, RefreshCw } from 'lucide-react'
import {
  Badge,
  DataTable,
  DetailDrawer,
  EmptyState,
  Metric,
  PageHeader,
  SectionHeader,
} from '../../components/ui'
import { useHealth } from '../../hooks/useParking'
import { useWorkspace } from '../../app/Workspace'

const sources = [
  {
    id: 'osm',
    name: 'OpenStreetMap',
    subtitle: 'Community maintained geographic data',
    icon: Layers,
    type: 'Dedicated parking & roadside observations',
    attribution: '© OpenStreetMap contributors · Open Database License (ODbL)',
    url: 'https://www.openstreetmap.org/copyright',
    metrics: ['Total imported records', 'Dedicated-parking records', 'Roadside observations'],
    limitations:
      'OSM source records and side-specific roadside observations have different units. A road way does not identify individual parking spaces. Missing fee or access tags do not establish free public parking.',
  },
  {
    id: 'city',
    name: 'City of Helsinki',
    subtitle: 'Municipal open geographic data',
    icon: Database,
    type: 'Parking-place features & parking zones',
    attribution:
      'City of Helsinki · Dataset-specific license information requires the source metadata API.',
    url: 'https://hri.fi/en_gb/',
    metrics: ['Parking-place features', 'Payment-zone features', 'Resident / business zones'],
    limitations:
      'A parking-place feature is not a verified canonical location. Payment and resident zones provide restriction context; they do not establish unconditional free parking. Dataset license details must be retained per source.',
  },
]
type Source = (typeof sources)[number]
export default function DataSources() {
  const [selected, setSelected] = useState<Source | null>(null)
  const health = useHealth()
  const { mode } = useWorkspace()
  return (
    <>
      <PageHeader
        title="Data sources"
        description="Inspect source coverage, synchronization and the quality of imported evidence."
      >
        <button
          className="button"
          disabled={mode === 'demo' || health.isFetching}
          onClick={() => void health.refetch()}
        >
          <RefreshCw size={15} className={health.isFetching ? 'spin' : ''} />
          Check API health
        </button>
      </PageHeader>
      <div className="source-status-line">
        <Badge tone={health.isSuccess ? 'success' : health.isError ? 'error' : 'neutral'}>
          {mode === 'demo'
            ? 'Live health paused'
            : health.isSuccess
              ? 'Public API responding'
              : health.isError
                ? 'Public API unavailable'
                : 'Checking API'}
        </Badge>
        <span>API liveness is separate from import health. Source reports are not connected.</span>
      </div>
      <div className="source-cards">
        {sources.map((source) => (
          <article className="source-card" key={source.id}>
            <header>
              <div className="source-icon">
                <source.icon size={23} strokeWidth={1.6} />
              </div>
              <div>
                <h2>{source.name}</h2>
                <p className="muted">{source.subtitle}</p>
              </div>
              <Badge>Unavailable</Badge>
            </header>
            <p className="source-dataset">{source.type}</p>
            <div className="metrics source-metrics">
              {source.metrics.map((label) => (
                <Metric key={label} label={label} note="Reporting API required" />
              ))}
            </div>
            <dl className="source-facts">
              <div>
                <dt>Last successful synchronization</dt>
                <dd>Not available</dd>
              </div>
              <div>
                <dt>Geometry errors</dt>
                <dd>
                  <Badge>Not reported</Badge>
                </dd>
              </div>
              <div>
                <dt>Classification health</dt>
                <dd>
                  <Badge>Not reported</Badge>
                </dd>
              </div>
            </dl>
            <footer>
              <span>{source.id === 'osm' ? 'Open Database License' : 'Municipal open data'}</span>
              <button className="text-link" onClick={() => setSelected(source)}>
                Inspect source
              </button>
            </footer>
          </article>
        ))}
      </div>
      <section className="section-block">
        <SectionHeader title="Import history">
          <Badge>Protected API required</Badge>
        </SectionHeader>
        <DataTable
          caption="Source import runs"
          headings={['Source', 'Started', 'Duration', 'Records', 'Result']}
        >
          <tr>
            <td colSpan={5}>
              <EmptyState title="Import history is not connected" small>
                Historical runs will appear when an authorized reporting endpoint is available.
              </EmptyState>
            </td>
          </tr>
        </DataTable>
      </section>
      <div className="page-note">
        <RefreshCw size={16} />
        <span>
          Imports run through existing backend tooling. The dashboard does not trigger imports or
          execute database scripts.
        </span>
      </div>
      {selected && (
        <DetailDrawer
          title={selected.name}
          subtitle="Source details"
          onClose={() => setSelected(null)}
        >
          <Badge>Source reporting unavailable</Badge>
          <section className="drawer-section">
            <h3>Dataset</h3>
            <p>{selected.type}</p>
            <dl className="facts">
              {[
                ...selected.metrics,
                'Last successful synchronization',
                'Geometry errors',
                'Classification health',
              ].map((label) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>Not available</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="drawer-section">
            <h3>Dataset limitations</h3>
            <p className="muted">{selected.limitations}</p>
          </section>
          <section className="drawer-section">
            <h3>Source attribution</h3>
            <p>{selected.attribution}</p>
            <a
              className="text-link external-link"
              href={selected.url}
              target="_blank"
              rel="noreferrer"
            >
              Source and licensing information
              <ExternalLink size={14} />
            </a>
          </section>
          <section className="drawer-section">
            <h3>Historical import runs</h3>
            <EmptyState title="No import history connected" small>
              Import timestamps, errors and row counts require protected reporting.
            </EmptyState>
          </section>
        </DetailDrawer>
      )}
    </>
  )
}
