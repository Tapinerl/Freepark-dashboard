import { useRef, useState } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { useWorkspace } from '../../app/Workspace'
import { useAdminQuery, useRefreshAdmin } from '../../hooks/useAdmin'
import type { Candidate, ReviewDetail } from '../../api/admin'
import { reasonSchema } from '../../api/reviewValidation'
import {
  DataTable,
  DetailDrawer,
  EmptyState,
  ErrorState,
  JsonFacts,
  LoadingState,
  Pager,
} from '../ui'
import { formatDate } from '../../utils/format'
import ReviewActions from './ReviewActions'
import MapView from '../maps/MapView'
import { toCandidateRecord } from '../../types/parking'
import type { ParkingRecord } from '../../types/parking'
import {
  durationInfo,
  eligibilityLabel,
  locationInfo,
  object,
} from '../../utils/parkingPresentation'
import { reviewMapRecords } from './GeometryForm'
import QuickPublish from './QuickPublish'

export default function LiveCandidateDrawer({
  candidate,
  onClose,
  record,
  startReview = false,
  onReviewCreated,
  onRejected,
}: {
  candidate: Candidate
  onClose: () => void
  record?: ParkingRecord
  startReview?: boolean
  onReviewCreated?: (id: string) => void
  onRejected?: () => void
}) {
  const { api } = useAuth()
  const [quickBusy, setQuickBusy] = useState(false)
  const [technicalOpen, setTechnicalOpen] = useState(false)
  const [reviewId, setReviewId] = useState(
    candidate.kind === 'review' ? candidate.id : record?.reviewId || null,
  )
  const detail = useAdminQuery(
    ['candidate', candidate.kind, candidate.id],
    (signal) => api.candidate(candidate.kind, candidate.id, signal),
    !reviewId,
  )
  return (
    <DetailDrawer
      title={
        detail.data
          ? toCandidateRecord(candidate, detail.data).name
          : record?.name || toCandidateRecord(candidate).name
      }
      subtitle={
        reviewId
          ? 'Human review · original source preserved'
          : 'Source claim · not verified parking'
      }
      onClose={onClose}
    >
      {reviewId ? (
        <ReviewInspection reviewId={reviewId} onRejected={onRejected} />
      ) : (
        <>
          {detail.isLoading && <LoadingState />}
          {detail.isError && (
            <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />
          )}
          {detail.data && 'evidence' in detail.data && (
            <>
              <ParkingFacts record={toCandidateRecord(candidate, detail.data)} />
              <QuickPublish
                candidate={candidate}
                refreshing={detail.isFetching}
                onCreated={onReviewCreated}
                onOpenReview={setReviewId}
                onBusyChange={setQuickBusy}
              />
              <CreateReview
                candidate={candidate}
                initialOpen={startReview}
                paused={quickBusy}
                onCreated={(id) => {
                  setReviewId(id)
                  onReviewCreated?.(id)
                }}
              />
              <details onToggle={(event) => setTechnicalOpen(event.currentTarget.open)}>
                <summary>Technical details</summary>
                <dl className="facts">
                  <div>
                    <dt>Candidate identity</dt>
                    <dd>
                      {candidate.kind}:{candidate.id}
                    </dd>
                  </div>
                  <div>
                    <dt>Source record ID</dt>
                    <dd>{candidate.source_record_id}</dd>
                  </div>
                  <div>
                    <dt>Observation ID</dt>
                    <dd>{candidate.observation_id || 'Not applicable'}</dd>
                  </div>
                  <div>
                    <dt>Source type</dt>
                    <dd>{candidate.source_type}</dd>
                  </div>
                </dl>
                {technicalOpen && (
                  <SourceInspection
                    sourceId={candidate.source_record_id}
                    observationId={candidate.observation_id || undefined}
                  />
                )}
                <section className="drawer-section">
                  <h3>Side observations</h3>
                  <JsonFacts value={detail.data.observations} />
                </section>
              </details>
              <MapView
                records={[toCandidateRecord(candidate)]}
                message={
                  candidate.kind === 'osm_roadside'
                    ? 'Original road centerline · not exact parking geometry'
                    : 'Original source geometry · unverified'
                }
              />
            </>
          )}
        </>
      )}
    </DetailDrawer>
  )
}
export function SourceInspection({
  sourceId,
  observationId,
}: {
  sourceId: string
  observationId?: string
}) {
  const { api } = useAuth()
  const [offset, setOffset] = useState(0)
  const [distance, setDistance] = useState(15)
  const evidence = useAdminQuery(['evidence', sourceId, observationId], (signal) =>
    api.evidence(sourceId, observationId, signal),
  )
  const matches = useAdminQuery(['matches', sourceId, offset, distance], (signal) =>
    api.matches(sourceId, offset, distance, signal),
  )
  const e = evidence.data?.data
  const city = e?.raw_data.city
  const cityClassification =
    city && typeof city === 'object' && !Array.isArray(city) ? city.classification : null
  const classification =
    e?.roadside_classification ||
    e?.dedicated_classification ||
    (cityClassification &&
    typeof cityClassification === 'object' &&
    !Array.isArray(cityClassification)
      ? cityClassification
      : {})
  return (
    <>
      <section className="drawer-section">
        <h3>Source evidence</h3>
        {evidence.isLoading && <LoadingState />}
        {evidence.isError && (
          <ErrorState message={evidence.error.message} onRetry={() => void evidence.refetch()} />
        )}
        {e && (
          <>
            <dl className="facts">
              {[
                ['Source', e.name],
                ['Original record', `${e.external_element_type}/${e.external_id}`],
                ['Attribution', e.attribution],
                ['License', e.license_name],
                ['Roadside side', e.side],
                ['Evidence version', e.evidence_version],
                ['Geometry', e.geometry?.type],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value || 'Not provided'}</dd>
                </div>
              ))}
            </dl>
            {e.name === 'OpenStreetMap' &&
              ['node', 'way', 'relation'].includes(e.external_element_type) &&
              /^\d+$/.test(e.external_id) && (
                <p>
                  <a
                    className="text-link"
                    href={`https://www.openstreetmap.org/${e.external_element_type}/${e.external_id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Inspect original OpenStreetMap object
                  </a>
                </p>
              )}
            <details>
              <summary>Original parking tags and source payload</summary>
              <JsonFacts value={e.raw_data} />
            </details>
            <details>
              <summary>
                Imported classification · fee, access, restrictions and quality flags
              </summary>
              <JsonFacts
                value={
                  e.roadside_classification || e.dedicated_classification || e.raw_data.city || null
                }
              />
            </details>
            <dl className="facts">
              <div>
                <dt>Imported fee status</dt>
                <dd>{typeof classification.fee === 'string' ? classification.fee : 'Unknown'}</dd>
              </div>
              <div>
                <dt>Imported access status</dt>
                <dd>
                  {typeof classification.access === 'string' ? classification.access : 'Unknown'}
                </dd>
              </div>
              <div>
                <dt>Imported eligibility</dt>
                <dd>
                  {typeof classification.eligibility === 'string'
                    ? classification.eligibility
                    : 'Not provided'}
                </dd>
              </div>
            </dl>
            <h4>Restrictions</h4>
            <JsonFacts value={classification.restrictions || null} />
            <h4>Data quality flags</h4>
            <JsonFacts value={classification.qualityFlags || null} />
            <details>
              <summary>Source geometry (GeoJSON)</summary>
              <JsonFacts value={e.geometry} />
            </details>
            <h4>Geometry quality</h4>
            <JsonFacts value={e.geometry_error} />
            <p className="muted">
              Evidence provenance is the imported source record and version shown above. Missing
              tags do not establish free public parking. A road way or zone is not an exact parking
              space. Classification, human verification, approval and publication are separate
              stages.
            </p>
          </>
        )}
      </section>
      <section className="drawer-section">
        <h3>Potential matches</h3>
        <p>
          Proximity suggestions have unconfirmed identity. Inspect sides, source limitations and
          restrictions before linking.
        </p>
        <label>
          Match distance (metres)
          <select
            value={distance}
            onChange={(event) => {
              setDistance(Number(event.target.value))
              setOffset(0)
            }}
          >
            {[5, 15, 30, 50].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        {matches.isLoading && <LoadingState />}
        {matches.isError && (
          <ErrorState message={matches.error.message} onRetry={() => void matches.refetch()} />
        )}
        {matches.data && (
          <>
            <p>{matches.data.warning}</p>
            {matches.data.data.length ? (
              matches.data.data.map((match) => (
                <details key={match.source_record_id}>
                  <summary>
                    {match.source_type} · {match.distance_meters.toFixed(1)} m ·{' '}
                    {match.source_record_id}
                  </summary>
                  <JsonFacts value={match} />
                </details>
              ))
            ) : (
              <EmptyState title="No potential matches in this radius" small />
            )}
            <Pager
              offset={offset}
              total={matches.data.pagination.total}
              onChange={setOffset}
              busy={matches.isFetching}
            />
          </>
        )}
      </section>
    </>
  )
}
export function CreateReview({
  candidate,
  onCreated,
  initialOpen = false,
  paused = false,
}: {
  candidate: Pick<Candidate, 'source_record_id' | 'observation_id'>
  onCreated: (id: string) => void
  initialOpen?: boolean
  paused?: boolean
}) {
  const { api, member } = useAuth()
  const { mode } = useWorkspace()
  const refresh = useRefreshAdmin()
  const [open, setOpen] = useState(initialOpen)
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  if (member?.role !== 'admin' || mode !== 'live')
    return <p className="safeguard-panel">Read only. Only an administrator can create a review.</p>
  async function create() {
    if (
      inFlight.current ||
      paused ||
      mode !== 'live' ||
      member?.role !== 'admin' ||
      !reasonSchema.safeParse(reason).success
    )
      return
    inFlight.current = true
    setBusy(true)
    setError('')
    try {
      const result = await api.create({
        sources: [
          {
            sourceRecordId: candidate.source_record_id,
            ...(candidate.observation_id ? { observationId: candidate.observation_id } : {}),
          },
        ],
        reason,
      })
      await refresh()
      onCreated(result.data.id)
    } catch (err) {
      setError((err as Error).message)
      setConfirm(false)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  return (
    <section className="safeguard-panel">
      <h3>Start a review</h3>
      <p>
        Creates a pending review using this source record
        {candidate.observation_id ? ' and its selected roadside observation' : ''}. No canonical or
        published location is created.
      </p>
      {!open ? (
        <button className="button" disabled={paused} onClick={() => setOpen(true)}>
          Start review
        </button>
      ) : (
        <form
          className="review-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (reasonSchema.safeParse(reason).success) setConfirm(true)
          }}
        >
          <label>
            Review reason
            <textarea
              required
              minLength={20}
              maxLength={4000}
              disabled={confirm || busy || paused}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          {confirm ? (
            <>
              <p>
                Confirm creation from source {candidate.source_record_id}
                {candidate.observation_id ? ` · observation ${candidate.observation_id}` : ''}?
              </p>
              <button
                type="button"
                className="button button-primary"
                disabled={busy || paused}
                onClick={() => void create()}
              >
                {busy ? 'Creating…' : 'Confirm create review'}
              </button>
            </>
          ) : (
            <button className="button" disabled={paused || !reasonSchema.safeParse(reason).success}>
              Review creation
            </button>
          )}
          <button
            type="button"
            className="text-link"
            disabled={busy}
            onClick={() => {
              setOpen(false)
              setConfirm(false)
            }}
          >
            Cancel
          </button>
        </form>
      )}
      {error && <p role="alert">{error} Reload inspection before submitting again.</p>}
    </section>
  )
}
export function ReviewInspection({
  reviewId,
  onRejected,
}: {
  reviewId: string
  onRejected?: () => void
}) {
  const { api } = useAuth()
  const detail = useAdminQuery(['review', reviewId], (signal) => api.review(reviewId, signal))
  const [offset, setOffset] = useState(0)
  const [technicalOpen, setTechnicalOpen] = useState(false)
  const audit = useAdminQuery(
    ['audit', reviewId, offset],
    (signal) => api.audit(reviewId, offset, signal),
    technicalOpen,
  )
  const [sourceIndex, setSourceIndex] = useState(0)
  const d = detail.data
  const source = d?.currentSources[sourceIndex]
  return (
    <>
      {detail.isLoading && <LoadingState label="Loading current review…" />}
      {detail.isError && (
        <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />
      )}
      {d && (
        <>
          <ReviewActions
            detail={d}
            refreshing={detail.isFetching || detail.isError}
            reload={async () => {
              await detail.refetch()
              if (technicalOpen) await audit.refetch()
            }}
            onRejected={onRejected}
          />
          <ReviewComparison detail={d} />
          <section className="drawer-section">
            <h3>Parking location</h3>
            <MapView
              records={reviewMapRecords(d)}
              message="Review location and original source geometry"
            />
          </section>
          <details onToggle={(event) => setTechnicalOpen(event.currentTarget.open)}>
            <summary>Technical details</summary>
            <ReviewFacts detail={d} />
            <button
              className="text-link"
              disabled={detail.isFetching}
              onClick={() => {
                void detail.refetch()
                void audit.refetch()
              }}
            >
              Reload review and audit
            </button>
            <section className="drawer-section">
              <h3>Linked source evidence</h3>
              <label>
                Inspected source
                <select
                  value={sourceIndex}
                  onChange={(event) => setSourceIndex(Number(event.target.value))}
                >
                  {d.currentSources.map((s, index) => (
                    <option key={s.sourceRecordId} value={index}>
                      {s.sourceRecordId}
                    </option>
                  ))}
                </select>
              </label>
              {technicalOpen && source && (
                <SourceInspection
                  key={`${source.sourceRecordId}:${source.observationId}`}
                  sourceId={source.sourceRecordId}
                  observationId={source.observationId}
                />
              )}
            </section>
            <section className="drawer-section">
              <h3>Current human evidence</h3>
              {d.review.evidence ? (
                <JsonFacts value={d.review.evidence} />
              ) : (
                <p>No human evidence attached.</p>
              )}
              <h4>Unresolved / current source conflicts</h4>
              <JsonFacts value={d.conflicts} />
              <details>
                <summary>Current source snapshots and previously inspected versions</summary>
                <JsonFacts value={{ current: d.currentSources, inspected: d.inspectedSources }} />
              </details>
            </section>
            <section className="drawer-section">
              <h3>Append-only review audit</h3>
              {audit.isLoading && <LoadingState />}
              {audit.isError && (
                <ErrorState message={audit.error.message} onRetry={() => void audit.refetch()} />
              )}
              {audit.data && (
                <>
                  <DataTable
                    caption="Review audit"
                    headings={['Action / time', 'Actor', 'Reason / snapshots']}
                  >
                    {audit.data.data.map((row) => (
                      <tr key={row.id}>
                        <td>
                          {row.action}
                          <small>{formatDate(row.createdAt)}</small>
                        </td>
                        <td>
                          {row.actorId}
                          <small>{row.actorOrigin}</small>
                        </td>
                        <td>
                          {row.reason}
                          <details>
                            <summary>Audit evidence and state</summary>
                            <JsonFacts
                              value={{
                                previous: row.previousState,
                                next: row.newState,
                                evidence: row.evidence,
                              }}
                            />
                          </details>
                        </td>
                      </tr>
                    ))}
                  </DataTable>
                  {audit.data.data.length === 0 && <p>No audit entries returned.</p>}
                  <Pager
                    offset={offset}
                    total={audit.data.pagination.total}
                    onChange={setOffset}
                    busy={audit.isFetching}
                  />
                </>
              )}
            </section>
          </details>
        </>
      )}
    </>
  )
}
function ParkingFacts({ record }: { record: ParkingRecord }) {
  const d = record.duration || durationInfo(null)
  return (
    <section className="drawer-section">
      <h3>Location and claimed parking rules</h3>
      <p>{record.location?.qualification}</p>
      <dl className="facts">
        {[
          ['Location', record.name],
          ['Claimed status', eligibilityLabel(record.eligibility)],
          ['Fee', record.fee || 'Unknown'],
          ['Access', record.access || 'Unknown'],
          ['Free parking duration', d.label],
          ['Duration qualification', 'Source reported; independently unverified'],
          [
            'Parking disc',
            d.disc === null ? 'Unknown' : d.disc ? 'Required' : 'Source reports no requirement',
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {d.conditions.length > 0 && (
        <>
          <h4>Time and vehicle conditions</h4>
          <ul>
            {d.conditions.map((condition, index) => (
              <li key={index}>{condition}</li>
            ))}
          </ul>
        </>
      )}
      <p className="muted">
        An absent maximum stay is unknown. “No known time limit” requires an explicit source
        statement and still does not establish legal permission to park.
      </p>
    </section>
  )
}
function ReviewComparison({ detail }: { detail: ReviewDetail }) {
  const snapshot = detail.currentSources[0]?.snapshot || {}
  const classification = object(
    snapshot.observation ||
      snapshot.classification ||
      object(object(snapshot.rawData).city).classification,
  )
  const original = durationInfo(
    classification,
    snapshot.rawData,
    typeof snapshot.side === 'string' ? snapshot.side : null,
  )
  const findings = detail.review.evidence
  const reviewed = durationInfo(findings, undefined, null, 'review')
  const location = locationInfo(snapshot.rawData, undefined)
  return (
    <section className="drawer-section">
      <h3>Original source and human findings</h3>
      <p>
        {location.label}. Imported information stays unchanged. Review findings reflect the recorded
        human evidence; current review state: {eligibilityLabel(detail.effectiveState)}.
      </p>
      <DataTable
        caption="Imported facts and human review findings"
        headings={['Information', 'Original imported source', 'Human review findings']}
      >
        <tr>
          <th scope="row">Fee</th>
          <td>{String(classification.fee || 'Unknown')}</td>
          <td>{String(object(findings?.fee).value || 'Not recorded')}</td>
        </tr>
        <tr>
          <th scope="row">Access</th>
          <td>{String(classification.access || 'Unknown')}</td>
          <td>{String(object(findings?.access).value || 'Not recorded')}</td>
        </tr>
        <tr>
          <th scope="row">Parking duration</th>
          <td>{original.label}</td>
          <td>{findings ? reviewed.label : 'Not recorded'}</td>
        </tr>
      </DataTable>
      <p>
        {typeof findings?.justification === 'string'
          ? findings.justification
          : 'No human evidence has been attached yet.'}
      </p>
    </section>
  )
}
function ReviewFacts({ detail: d }: { detail: ReviewDetail }) {
  const approval = d.history.find((row) => row.action === 'approve')
  return (
    <section className="drawer-section">
      <h3>Review status</h3>
      <dl className="facts">
        {[
          ['Review state', d.review.state],
          ['Effective state', d.effectiveState],
          ['Current version', String(d.review.version)],
          ['Geometry origin', d.review.geometryOrigin],
          ['Canonical spot', d.review.spotId || 'No canonical draft'],
          [
            'Human verification',
            d.review.lastVerifiedAt ? formatDate(d.review.lastVerifiedAt) : 'Not verified',
          ],
          ['Valid until', formatDate(d.review.validUntil)],
          [
            'Last approval audit',
            approval ? formatDate(approval.createdAt) : 'None in latest audit window',
          ],
          ['Latest workflow audit', d.history[0]?.action || 'None in latest audit window'],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="muted">
        A spot ID means a canonical draft exists. Consult current candidate status and audit for
        publication; verification and approval do not imply public visibility.
      </p>
    </section>
  )
}
