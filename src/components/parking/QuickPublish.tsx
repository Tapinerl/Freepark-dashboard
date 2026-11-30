import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { useWorkspace } from '../../app/Workspace'
import { useRefreshAdmin } from '../../hooks/useAdmin'
import type { Candidate, ReviewDetail } from '../../api/admin'
import { evidenceSchema, reasonSchema, correctedGeometrySchema } from '../../api/reviewValidation'
import type { Evidence } from '../../api/reviewValidation'
import {
  isPublished,
  PublishFlowError,
  quickPublish,
  reusableEvidence,
} from '../../api/quickPublish'
import type { PublishStep } from '../../api/quickPublish'
import { ewkbToGeoJSON } from '../../utils/ewkb'

const localNow = () => {
  const date = new Date()
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export default function QuickPublish({
  candidate,
  detail,
  refreshing = false,
  onCreated,
  onOpenReview,
  onBusyChange,
  reload,
}: {
  candidate?: Candidate
  detail?: ReviewDetail
  refreshing?: boolean
  onCreated?: (id: string) => void
  onOpenReview?: (id: string) => void
  onBusyChange?: (busy: boolean) => void
  reload?: () => Promise<unknown>
}) {
  const auth = useAuth(),
    { mode } = useWorkspace(),
    refresh = useRefreshAdmin()
  const [inspection, setInspection] = useState<ReviewDetail>()
  const current =
    inspection && (!detail || inspection.review.version >= detail.review.version)
      ? inspection
      : detail
  const [reviewId, setReviewId] = useState(detail?.review.id)
  const [method, setMethod] = useState<'on_site_signage' | 'authoritative_document'>(
    'on_site_signage',
  )
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [checkedAt, setCheckedAt] = useState(localNow)
  const [confirmed, setConfirmed] = useState(false)
  const [resolutions, setResolutions] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<PublishStep>('Inspecting review')
  const [error, setError] = useState('')
  const [needsReload, setNeedsReload] = useState(false)
  const [publishedVersion, setPublishedVersion] = useState<number | null>(null)
  const flight = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      flight.current?.abort()
    },
    [auth.member?.issuer, auth.member?.subject, auth.member?.role, mode],
  )
  if (auth.member?.role !== 'admin' || mode !== 'live') return null
  const saved = current ? reusableEvidence(current) : null
  const geometry = current
    ? ewkbToGeoJSON(current.review.geometry) ||
      (current.review.geometryOrigin === 'source'
        ? current.currentSources.find(
            (source) => source.sourceRecordId === current.review.primarySourceRecordId,
          )?.snapshot.geometry
        : null)
    : candidate?.geometry
  const exactGeometry = correctedGeometrySchema.safeParse(geometry).success
  const retired = current?.history.some((entry) => entry.action === 'retire')
  const published =
    (publishedVersion !== null && (!current || current.review.version <= publishedVersion)) ||
    (current && isPublished(current))
  const evidence = evidenceSchema.safeParse({
    method,
    checkedAt:
      checkedAt && Number.isFinite(Date.parse(checkedAt)) ? new Date(checkedAt).toISOString() : '',
    references: [
      {
        kind: method === 'on_site_signage' ? 'photo' : 'document',
        reference: reference.trim(),
        description: notes.trim(),
      },
    ],
    fee: { value: 'free', statement: notes.trim(), references: [0] },
    access: { value: 'public', statement: notes.trim(), references: [0] },
    availability: { value: 'unconditional', statement: notes.trim(), references: [0] },
    physicalLocation: { value: 'exact', statement: notes.trim(), references: [0] },
    restrictions: {
      maxStayMinutes: null,
      parkingDiscRequired: false,
      timeConditions: [],
      vehicleConditions: [],
    },
    resolutions: (current?.conflicts || []).map((conflict) => ({
      conflictId: conflict.id,
      explanation: resolutions[conflict.id] || '',
      references: [0],
    })),
    justification: notes.trim(),
  } satisfies Evidence)
  const valid =
    confirmed &&
    reasonSchema.safeParse(notes.trim() || saved?.justification || '').success &&
    (saved || evidence.success) &&
    exactGeometry &&
    !retired
  async function submit() {
    if (!valid || busy || refreshing || needsReload || flight.current) return
    const controller = new AbortController()
    flight.current = controller
    setBusy(true)
    onBusyChange?.(true)
    setError('')
    try {
      const result = await quickPublish(auth.api, {
        candidate,
        review: current,
        reason: notes.trim() || saved?.justification || '',
        ...(saved ? {} : evidence.success ? { evidence: evidence.data } : {}),
        signal: controller.signal,
        onStep: setStep,
        onInspection: setInspection,
        onCreated: (id) => {
          setReviewId(id)
          onCreated?.(id)
        },
      })
      if (!controller.signal.aborted) {
        setPublishedVersion(result.version)
        await refresh()
        await reload?.()
      }
    } catch (failure) {
      if (controller.signal.aborted) return
      if (failure instanceof PublishFlowError && failure.reviewId) setReviewId(failure.reviewId)
      setError(
        `${failure instanceof PublishFlowError ? `${failure.step} stopped. ` : ''}${(failure as Error).message}`,
      )
      setNeedsReload(true)
      setConfirmed(false)
      await refresh()
    } finally {
      setBusy(false)
      onBusyChange?.(false)
      flight.current = null
    }
  }
  async function reloadCurrent() {
    const id = reviewId || current?.review.id
    if (!id || busy) return
    setBusy(true)
    try {
      setInspection(await auth.api.review(id))
      await reload?.()
      setNeedsReload(false)
      setError('')
      setConfirmed(false)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="quick-publish safeguard-panel" aria-label="Quick parking publication">
      <h3>Review &amp; publish</h3>
      {published ? (
        <p role="status" className="publication-success">
          Published. This parking location is now available through public search.
        </p>
      ) : retired ? (
        <p>This review has been retired.</p>
      ) : !exactGeometry ? (
        <p>
          Check the parking location with the detailed geometry tools first. Road centerlines cannot
          be published as parking spots.
        </p>
      ) : (
        <form
          className="review-form"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <p>
            {saved
              ? 'Your saved evidence is ready to reuse. Confirm publication; a new note is optional.'
              : 'Add one inspected photo or document and write your findings once.'}{' '}
            Verification and approval run when you publish.
          </p>
          <fieldset disabled={busy || refreshing || needsReload}>
            <legend className="sr-only">Publication evidence and confirmation</legend>
            {saved ? (
              <div className="saved-publication-evidence">
                <strong>Saved evidence</strong>
                <p>{saved.justification}</p>
                <p>
                  Checked {new Date(saved.checkedAt).toLocaleString()} · {saved.references.length}{' '}
                  cited reference{saved.references.length === 1 ? '' : 's'}
                </p>
              </div>
            ) : (
              <>
                <label>
                  Evidence type
                  <select
                    value={method}
                    onChange={(event) => setMethod(event.target.value as typeof method)}
                  >
                    <option value="on_site_signage">Signage photo</option>
                    <option value="authoritative_document">Official document</option>
                  </select>
                </label>
                <label>
                  {method === 'on_site_signage'
                    ? 'Photo URL or stable reference'
                    : 'Document URL or stable reference'}
                  <input
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    required
                    maxLength={2000}
                    placeholder="https://… or urn:…"
                  />
                </label>
                <label>
                  When did you inspect it?
                  <input
                    type="datetime-local"
                    value={checkedAt}
                    onChange={(event) => setCheckedAt(event.target.value)}
                    required
                    max={localNow()}
                  />
                </label>
              </>
            )}
            <label>
              {saved ? 'Publication note (optional)' : 'Inspection notes'}
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                required={!saved}
                minLength={saved ? 20 : 30}
                maxLength={4000}
                placeholder={
                  saved
                    ? 'Leave blank to reuse the saved evidence notes as the audit reason.'
                    : 'What does your evidence show about cost, public access, restrictions and the exact location? (30+ characters)'
                }
              />
            </label>
            {!saved && (
              <p className="muted">
                These notes and your citation are saved with all four findings and reused as the
                audit reason.
              </p>
            )}
            {!saved &&
              current?.conflicts.map((conflict) => (
                <label key={conflict.id}>
                  Explain source conflict: {conflict.reason}
                  <textarea
                    required
                    minLength={30}
                    maxLength={4000}
                    value={resolutions[conflict.id] || ''}
                    onChange={(event) =>
                      setResolutions((value) => ({ ...value, [conflict.id]: event.target.value }))
                    }
                  />
                  <small>Explain how the cited evidence resolves this conflict.</small>
                </label>
              ))}
            <label className="publication-confirmation">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              {saved
                ? 'I have checked the saved evidence and exact geometry. I authorize verification, approval and public publication.'
                : 'I checked the cited evidence and exact geometry: parking is free, public, available at all times, with no time, disc or vehicle restrictions. I authorize verification, approval and publication.'}
            </label>
            <button
              type="submit"
              className="button button-primary"
              disabled={!valid || busy || refreshing || needsReload}
            >
              {busy ? `${step}…` : 'Verify, approve & publish'}
            </button>
          </fieldset>
        </form>
      )}
      {busy && <p role="status">{step}… Keep this review open until the sequence finishes.</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <p>Completed steps are saved. Nothing is retried automatically.</p>
          {reviewId || current ? (
            <button className="button" disabled={busy} onClick={() => void reloadCurrent()}>
              Reload review to continue
            </button>
          ) : (
            <p>
              Check <Link to="/parking-spots">Under review</Link> before creating another review;
              the creation outcome could not be confirmed.
            </p>
          )}
        </div>
      )}
      {reviewId && onOpenReview && (
        <button className="text-link" disabled={busy} onClick={() => onOpenReview(reviewId)}>
          Open saved review
        </button>
      )}
    </section>
  )
}
