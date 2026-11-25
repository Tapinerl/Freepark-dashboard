import { Link } from 'react-router-dom'
import { BarChart3, Database, Search } from 'lucide-react'
import { Badge, DataTable, EmptyState, PageHeader, SectionHeader } from '../../components/ui'
const reports = [
  ['Coverage by source', 'OSM records / City features', 'Imported geometries and source extent'],
  [
    'Dedicated vs roadside',
    'Dedicated records / side observations',
    'Separate counts; different units',
  ],
  [
    'Classification distribution',
    'Classified source records',
    'Eligible, conditional and unresolved cases',
  ],
  ['Fee & access completeness', 'Source records', 'Explicit values and missing information'],
  ['Geometry quality', 'Geometries per source', 'Invalid, absent or unsupported geometries'],
  [
    'Source comparison',
    'Matched source pairs',
    'Potential duplicates and conflicting restrictions',
  ],
]
export default function Analytics() {
  return (
    <>
      <PageHeader
        title="Analytics"
        description="Understand source quality before drawing conclusions about parking coverage."
      >
        <Badge>Data quality first</Badge>
      </PageHeader>
      <div className="analytics-intro">
        <Database size={21} />
        <div>
          <h2>Reporting is not connected yet</h2>
          <p>
            These reports require a protected reporting API. Imported source records, roadside
            observations, City features and verified locations will be counted separately.
          </p>
        </div>
        <Link className="text-link" to="/data-sources">
          Inspect sources
        </Link>
      </div>
      <section className="section-block">
        <SectionHeader title="Source quality reports">
          <Badge>Read-only · planned integration</Badge>
        </SectionHeader>
        <DataTable
          caption="Available data quality report categories"
          headings={['Report', 'Unit of analysis', 'What it will show', 'Availability']}
        >
          {reports.map(([title, unit, description]) => (
            <tr key={title}>
              <td>
                <strong>{title}</strong>
              </td>
              <td>{unit}</td>
              <td className="muted">{description}</td>
              <td>
                <Badge>Not available</Badge>
              </td>
            </tr>
          ))}
        </DataTable>
      </section>
      <div className="analytics-grid">
        <section className="outline-panel">
          <SectionHeader title="Import history" icon={<BarChart3 size={19} />} />
          <EmptyState title="No import report connected" small>
            Import outcomes and synchronization trends require actual historical runs.
          </EmptyState>
        </section>
        <section className="outline-panel">
          <SectionHeader title="Search analytics" icon={<Search size={19} />}>
            <Badge>Future feature</Badge>
          </SectionHeader>
          <p className="muted">
            Search events are not collected. Behavioral charts will be available once measurement is
            implemented.
          </p>
          <ul className="future-list">
            {[
              'Search volume & unsuccessful searches',
              'Most searched destinations',
              'Neighborhood demand',
              'Coverage opportunities',
            ].map((label) => (
              <li key={label}>
                <span>{label}</span>
                <span>Not available yet</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="page-note">
        No estimates, generated insights or sample charts are displayed as measurements.
      </div>
    </>
  )
}
