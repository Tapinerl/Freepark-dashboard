import { useState } from 'react'
import { FileCheck2, Image, ScanSearch } from 'lucide-react'
import { Badge, DataTable, EmptyState, PageHeader, Tabs } from '../../components/ui'
const statuses = ['Pending', 'Flagged', 'Approved', 'Rejected'] as const
export default function Moderation() {
  const [status, setStatus] = useState<(typeof statuses)[number]>('Pending')
  return (
    <>
      <PageHeader
        title="Moderation"
        description="A dedicated workspace for reviewing community contributions."
      >
        <Badge>Contributions not enabled</Badge>
      </PageHeader>
      <Tabs label="Submission status" options={statuses} value={status} onChange={setStatus} />
      <div className="moderation-layout">
        <section className="table-panel" aria-labelledby="community-submissions-heading">
          <h2 id="community-submissions-heading" className="sr-only">
            Community submissions
          </h2>
          <DataTable
            caption={`${status} community submissions`}
            headings={['Submission', 'Location', 'Evidence', 'Submitted', 'Status']}
          >
            <tr>
              <td colSpan={5}>
                <EmptyState title={`No ${status.toLowerCase()} submissions`}>
                  Community submissions will appear here once user contributions are enabled.
                </EmptyState>
              </td>
            </tr>
          </DataTable>
        </section>
        <aside className="review-placeholder">
          <p className="eyebrow">Submission review</p>
          <h2>Evidence before approval.</h2>
          <p className="muted">
            Select a submission to inspect its location, evidence and potential matches when
            contributions become available.
          </p>
          <ul className="review-checks">
            <li>
              <Image size={18} />
              <span>
                Photos & supporting evidence<small>Planned</small>
              </span>
            </li>
            <li>
              <ScanSearch size={18} />
              <span>
                Duplicate detection<small>Planned</small>
              </span>
            </li>
            <li>
              <FileCheck2 size={18} />
              <span>
                Human review & audit history<small>Protected API required</small>
              </span>
            </li>
          </ul>
          <button className="button" disabled>
            Review submission
          </button>
        </aside>
      </div>
      <div className="page-note">
        Community moderation is separate from imported-source verification. No submissions, photos
        or user accounts are simulated.
      </div>
    </>
  )
}
