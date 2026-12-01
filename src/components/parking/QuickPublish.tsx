import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthProvider'
import { useWorkspace } from '../../app/Workspace'
import { useRefreshAdmin } from '../../hooks/useAdmin'
import type { ReviewDetail } from '../../api/admin'
import { correctedGeometrySchema } from '../../api/reviewValidation'
import {
  isPublished,
  PublishFlowError,
  quickPublish,
  publicationReason,
  reusableEvidence,
} from '../../api/quickPublish'
import type { PublishCandidate, PublishStep } from '../../api/quickPublish'
import { ewkbToGeoJSON } from '../../utils/ewkb'

export default function QuickPublish({
  candidate,
  detail,
  refreshing = false,
  onCreated,
  onOpenReview,
  onBusyChange,
  reload,
}: {
  candidate?: PublishCandidate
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
  const [notes, setNotes] = useState('')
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
  const valid = exactGeometry && !retired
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
        reason: notes.trim()
          ? publicationReason(notes)
          : saved?.justification || publicationReason(''),
        adminConfirmed: true,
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
              ? 'Saved findings will be reused when you publish.'
              : 'Publishing confirms your admin review: parking is free, public and unrestricted, and the location is exact.'}{' '}
            Verification and approval are included.
          </p>
          <fieldset disabled={busy || refreshing || needsReload}>
            <legend className="sr-only">Publish parking</legend>
            <label>
              Notes (optional)
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={3800}
                placeholder="Add a note if needed"
              />
            </label>
            <button
              type="submit"
              className="button button-primary"
              disabled={!valid || busy || refreshing || needsReload}
            >
              {busy ? `${step}…` : 'Publish parking'}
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
