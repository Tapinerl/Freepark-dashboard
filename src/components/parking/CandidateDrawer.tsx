import { Badge, DetailDrawer, ErrorState, LoadingState } from '../ui'
import { fact, formatDate } from '../../utils/format'
import { toParkingRecord } from '../../types/parking'
import type { ParkingRecord } from '../../types/parking'
import LiveCandidateDrawer from './LiveCandidateDrawer'
import { usePublishedDetail } from '../../hooks/useParking'

export default function CandidateDrawer(props: {
  record: ParkingRecord
  onClose: () => void
  startReview?: boolean
  onReviewCreated?: (id: string) => void
  onRejected?: () => void
}) {
  return props.record.candidate && !props.record.synthetic ? (
    <LiveCandidateDrawer
      candidate={props.record.candidate}
      record={props.record}
      onClose={props.onClose}
      startReview={props.startReview}
      onReviewCreated={props.onReviewCreated}
      onRejected={props.onRejected}
    />
  ) : (
    <LegacyCandidateDrawer {...props} />
  )
}
function LegacyCandidateDrawer({
  record,
  onClose,
}: {
  record: ParkingRecord
  onClose: () => void
}) {
  const detail = usePublishedDetail(record.synthetic ? null : record.id)
  const item = detail.data ? toParkingRecord(detail.data.data) : record
  const fields = [
    ['Source', item.source],
    ['External source ID', fact(item.externalId)],
    ['Original classification', item.synthetic ? item.eligibility : 'Not exposed by public API'],
    ['Parking type / layout', item.category],
    ['Fee status', fact(item.fee)],
    ['Access restrictions', fact(item.access)],
    ['Roadside side', fact(item.side)],
    [
      'Maximum stay',
      item.maxStay === null ? 'Not provided · not assumed unlimited' : `${item.maxStay} minutes`,
    ],
    ['Parking disc required', item.disc === null ? 'Not provided' : item.disc ? 'Yes' : 'No'],
    ['Human verification', item.verification],
    ['Last verified', formatDate(item.lastVerified)],
    ['Last synchronization', formatDate(item.lastUpdated)],
    ['Geometry type', item.geometry?.type || 'Not provided'],
  ]
  return (
    <DetailDrawer
      title={item.name}
      subtitle={item.synthetic ? 'Demo data · synthetic fixture' : 'Published parking location'}
      onClose={onClose}
    >
      {!record.synthetic &&
        (detail.isLoading ? (
          <LoadingState label="Refreshing published details…" />
        ) : detail.isError ? (
          <ErrorState
            message="Current published details could not be confirmed. This location may no longer be public."
            onRetry={() => void detail.refetch()}
          />
        ) : null)}
      {!record.synthetic && !detail.isSuccess ? (
        <p className="muted">
          Current location facts are hidden until the public API confirms publication.
        </p>
      ) : (
        <>
          <div className="drawer-badges">
            <Badge tone={item.verification === 'verified' ? 'success' : 'warning'}>
              {item.verification}
            </Badge>
            <Badge>{item.eligibility}</Badge>
          </div>
          <section className="drawer-section">
            <h3>Source evidence</h3>
            <p className="muted">
              Source classification is evidence. Human approval is a separate decision.
            </p>
            <dl className="facts">
              {fields.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className={value === 'conflicting' ? 'conflict' : ''}>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="drawer-section">
            <h3>Conditional restrictions</h3>
            {item.conditions ? (
              <pre>{JSON.stringify(item.conditions, null, 2)}</pre>
            ) : (
              <p className="muted">
                No restriction details provided. Missing information does not establish unrestricted
                parking.
              </p>
            )}
          </section>
          <section className="drawer-section">
            <h3>Geometry · WGS84</h3>
            {item.geometry ? (
              <pre>{JSON.stringify(item.geometry, null, 2)}</pre>
            ) : (
              <p className="muted">
                Coordinates are omitted from synthetic fixtures. Roadside observations are not exact
                parking-space markers.
              </p>
            )}
          </section>
          <section className="drawer-section">
            <h3>Data-quality flags</h3>
            {item.qualityFlags?.length ? (
              <ul className="flag-list">
                {item.qualityFlags.map((flag) => (
                  <li key={flag}>
                    <Badge tone="warning">{flag}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                {item.qualityFlags === null
                  ? 'Not exposed by the public API.'
                  : 'No flags in this synthetic fixture. This is not a live quality assessment.'}
              </p>
            )}
          </section>
          <section className="drawer-section">
            <h3>Potential duplicates & verification history</h3>
            <p className="muted">
              Detailed matches, evidence and audit events require a protected admin API.
            </p>
          </section>
          <section className="drawer-section">
            <h3>Attribution</h3>
            <p className="muted">{fact(item.attribution)}</p>
          </section>
        </>
      )}
      <div className="safeguard-panel">
        <h3>Verification actions</h3>
        <p>
          Demo fixtures cannot be verified or published. Use live mode to inspect real backend
          records and perform evidence-based review operations.
        </p>
        <div className="flex flex-wrap gap-2">
          <button className="button" disabled>
            Verify location
          </button>
          <button className="button" disabled>
            Publish
          </button>
        </div>
      </div>
    </DetailDrawer>
  )
}
