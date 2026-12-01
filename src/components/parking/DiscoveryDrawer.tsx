import { useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import type { ParkingRecord } from '../../types/parking'
import { accessLabels, feeLabels } from '../../utils/discoveryPresentation'
import { Badge, DetailDrawer, JsonFacts } from '../ui'
import { CreateReview, ReviewInspection, SourceInspection } from './LiveCandidateDrawer'
import QuickPublish from './QuickPublish'

export default function DiscoveryDrawer({
  record,
  onClose,
}: {
  record: ParkingRecord
  onClose: () => void
}) {
  const item = record.discovery!
  const { member } = useAuth()
  const [reviewing, setReviewing] = useState(false)
  const [reviewId, setReviewId] = useState<string>()
  const [technical, setTechnical] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const linked =
    item.reviews.find((review) => review.effectiveState !== 'rejected') || item.reviews[0]
  const canStart = item.sourceType !== 'osm_roadside' || item.observationId !== null
  return (
    <DetailDrawer title={record.name} subtitle="Source-reported parking" onClose={onClose}>
      <div className="drawer-badges">
        <Badge
          tone={
            item.feeCategory === 'ambiguous'
              ? 'error'
              : item.feeCategory === 'conditional'
                ? 'warning'
                : 'neutral'
          }
        >
          {feeLabels[item.feeCategory]}
        </Badge>
        <Badge>{record.verification}</Badge>
      </div>
      <p className="report-explanation">
        Source evidence is not confirmation of free public parking. Check signs, access and
        conditions.
      </p>
      {!reviewing && !linked && canStart && (
        <QuickPublish
          onBusyChange={setPublishing}
          onCreated={setReviewId}
          candidate={{
            kind: item.sourceType,
            source_record_id: item.sourceRecordId,
            observation_id: item.observationId,
            geometry: item.geometry,
          }}
          onOpenReview={(id) => {
            setReviewId(id)
            setReviewing(true)
          }}
        />
      )}
      <dl className="facts">
        {[
          ['Maximum stay', record.duration!.label],
          ['Access', accessLabels[item.access]],
          [
            'Parking disc',
            item.parkingDiscRequired === null
              ? 'Unknown'
              : item.parkingDiscRequired
                ? 'Required'
                : 'No requirement reported',
          ],
          ['Source', record.source],
          [
            'Geometry',
            item.geometryMeaning === 'approximate_road_centerline'
              ? 'Approximate road centerline; not exact parking spaces'
              : item.geometry
                ? 'Source feature'
                : 'Unavailable',
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="muted">{record.location?.qualification}</p>
      {item.timeRestrictions.openingHours && (
        <p>Reported opening hours: {item.timeRestrictions.openingHours.raw}</p>
      )}
      {item.parkingAvailability && (
        <p>Roadside parking: {item.parkingAvailability.replaceAll('_', ' ')}</p>
      )}
      {(item.freeParkingConditions.length > 0 ||
        item.durationRules.length > 0 ||
        item.timeRestrictions.conditionalRules.length > 0 ||
        item.timeRestrictions.parkingRules.length > 0) && (
        <section className="drawer-section">
          <h3>Parking conditions</h3>
          <ul className="discovery-conditions">
            {item.freeParkingConditions.map((expression, index) => (
              <li key={`fee-${index}`}>
                {expression.key}: {expression.value}
              </li>
            ))}
            {item.durationRules.map((rule, index) => (
              <li key={`duration-${index}`}>
                {rule.raw}
                {rule.schedule ? ` · ${rule.schedule.raw}` : ''}
                {rule.conditional ? ' · Conditional duration' : ''}
                {!['parsed', 'unlimited'].includes(rule.status) ||
                rule.schedule?.supported === false
                  ? ' · Interpretation needs checking'
                  : ''}
              </li>
            ))}
            {item.timeRestrictions.conditionalRules.map((rule, index) => (
              <li key={`condition-${index}`}>
                {rule.raw}
                {!rule.supported ? ' · Interpretation needs checking' : ''}
              </li>
            ))}
            {item.timeRestrictions.parkingRules.map((rule, index) => (
              <li key={`parking-${index}`}>
                {rule.value}
                {rule.schedule ? ` · ${rule.schedule.raw}` : ''}
                {!rule.supported ? ' · Interpretation needs checking' : ''}
              </li>
            ))}
          </ul>
          <p className="muted">
            A free introductory period is not a maximum permitted stay. Duration rules and their
            conditions must be checked together.
          </p>
        </section>
      )}
      {item.qualityFlags.length > 0 && (
        <p className="discovery-warning" role="note">
          Source information needs checking:{' '}
          {item.qualityFlags.map((flag) => flag.toLowerCase().replaceAll('_', ' ')).join('; ')}.
        </p>
      )}
      {!reviewing ? (
        <button
          className="button button-primary"
          disabled={publishing || (!linked && (!canStart || member?.role !== 'admin'))}
          onClick={() => {
            setReviewing(true)
            setReviewId(linked?.id || reviewId)
          }}
        >
          {member?.role === 'admin' ? 'Review parking' : 'Inspect review'}
        </button>
      ) : reviewId ? (
        <ReviewInspection key={reviewId} reviewId={reviewId} />
      ) : (
        <CreateReview
          candidate={{ source_record_id: item.sourceRecordId, observation_id: item.observationId }}
          initialOpen
          onCreated={setReviewId}
        />
      )}
      {!canStart && !linked && (
        <p className="muted">
          This roadside record has no current side observation. It can be inspected, but a
          side-specific review cannot be started yet.
        </p>
      )}
      {item.reviews.length > 1 && (
        <label className="review-form">
          Linked review
          <select
            value={reviewId || ''}
            onChange={(event) => {
              setReviewId(event.target.value)
              setReviewing(true)
            }}
          >
            <option value="" disabled>
              Select a review
            </option>
            {item.reviews.map((review, index) => (
              <option key={review.id} value={review.id}>
                Review {index + 1} · {review.effectiveState.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
      )}
      {item.additionalReviews && (
        <p className="muted">
          More linked reviews exist. Use the verification filter to browse the server review lists.
        </p>
      )}
      {!reviewId && (
        <details
          className="section-block"
          onToggle={(event) => setTechnical(event.currentTarget.open)}
        >
          <summary>Technical details</summary>
          <JsonFacts
            value={{
              identity: item.id,
              sourceRecordId: item.sourceRecordId,
              observationId: item.observationId,
              originalClassification: item.originalClassification,
              timeRestrictions: item.timeRestrictions,
              unnormalizedDurationEvidence: item.unnormalizedDurationEvidence,
              qualityFlags: item.qualityFlags,
            }}
          />
          {technical && (
            <SourceInspection
              sourceId={item.sourceRecordId}
              observationId={item.observationId || undefined}
            />
          )}
        </details>
      )}
      <p className="section-footnote">
        {item.attribution.attribution || item.attribution.name} ·{' '}
        {item.attribution.licenseName || 'License not provided'}
      </p>
    </DetailDrawer>
  )
}
