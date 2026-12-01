import { AdminError } from './admin'
import type { AdminApi, Candidate, ReviewDetail } from './admin'
import { evidenceSchema, reasonSchema } from './reviewValidation'
import type { Evidence } from './reviewValidation'
import { object } from '../utils/parkingPresentation'

export type PublishCandidate = Pick<
  Candidate,
  'kind' | 'source_record_id' | 'observation_id' | 'geometry'
>

export type PublishStep =
  | 'Inspecting review'
  | 'Creating review'
  | 'Saving evidence'
  | 'Verifying'
  | 'Approving'
  | 'Publishing'

export function isPublished(detail: ReviewDetail) {
  return (
    detail.effectiveState === 'verified' &&
    detail.history.some(
      (entry) =>
        entry.newState.version === detail.review.version &&
        object(entry.newState.spot).publicationStatus === 'published',
    )
  )
}

export function hasCurrentApproval(detail: ReviewDetail) {
  const version = (action: string) =>
    Math.max(
      0,
      ...detail.history
        .filter((entry) => entry.action === action)
        .map((entry) => (typeof entry.newState.version === 'number' ? entry.newState.version : 0)),
    )
  return (
    detail.effectiveState === 'verified' &&
    !!detail.review.spotId &&
    version('verify') > 0 &&
    version('approve') >= version('verify')
  )
}

export function reusableEvidence(detail: ReviewDetail): Evidence | null {
  const parsed = evidenceSchema.safeParse(detail.review.evidence)
  if (!parsed.success) return null
  const e = parsed.data,
    r = e.restrictions
  const checked = Date.parse(e.checkedAt),
    now = Date.now()
  const expires = Math.min(
    checked + 90 * 86400000,
    e.nextReviewAt ? Date.parse(e.nextReviewAt) : Infinity,
  )
  if (
    e.method === 'developer_test' ||
    (e.method === 'on_site_signage' &&
      !e.references.some((reference) => reference.kind === 'photo')) ||
    (e.method === 'authoritative_document' &&
      !e.references.some((reference) => reference.kind === 'document')) ||
    e.fee.value !== 'free' ||
    e.access.value !== 'public' ||
    e.availability.value !== 'unconditional' ||
    e.physicalLocation.value !== 'exact' ||
    r.maxStayMinutes !== null ||
    r.parkingDiscRequired ||
    r.timeConditions.length ||
    r.vehicleConditions.length ||
    checked > now ||
    expires <= now ||
    !detail.currentSources.length ||
    e.resolutions.some(
      (resolution) => !detail.conflicts.some((conflict) => conflict.id === resolution.conflictId),
    ) ||
    detail.conflicts.some(
      (conflict) => !e.resolutions.some((resolution) => resolution.conflictId === conflict.id),
    ) ||
    detail.currentSources.some(
      (source) =>
        !detail.inspectedSources.some(
          (saved) =>
            saved.sourceRecordId === source.sourceRecordId &&
            saved.evidenceVersion === source.evidenceVersion &&
            (saved.observationId || null) === (source.observationId || null),
        ),
    )
  )
    return null
  return e
}

export class PublishFlowError extends Error {
  constructor(
    message: string,
    public reviewId: string | undefined,
    public step: PublishStep,
  ) {
    super(message)
  }
}

export const DEFAULT_PUBLICATION_REASON =
  'Administrator confirmed free public parking, unrestricted availability and the exact location for publication.'

export function publicationReason(notes: string) {
  return notes.trim()
    ? `${DEFAULT_PUBLICATION_REASON} Note: ${notes.trim()}`
    : DEFAULT_PUBLICATION_REASON
}

// The publish click is an explicit administrator attestation, not a document inspection.
function adminConfirmation(detail: ReviewDetail, reason: string): Evidence {
  const finding = <T extends string>(value: T) => ({ value, statement: reason, references: [] })
  return evidenceSchema.parse({
    method: 'admin_confirmation',
    checkedAt: new Date().toISOString(),
    references: [],
    fee: finding('free'),
    access: finding('public'),
    availability: finding('unconditional'),
    physicalLocation: finding('exact'),
    restrictions: {
      maxStayMinutes: null,
      parkingDiscRequired: false,
      timeConditions: [],
      vehicleConditions: [],
    },
    resolutions: detail.conflicts.map((conflict) => ({
      conflictId: conflict.id,
      explanation: `Administrator confirmed publication after reviewing source conflict: ${conflict.reason}.`,
      references: [],
    })),
    justification: reason,
  })
}

// One explicit user intent, separate protected backend commands. Never retry mutations.
export async function quickPublish(
  api: AdminApi,
  input: {
    candidate?: PublishCandidate
    review?: ReviewDetail
    reason: string
    evidence?: Evidence
    adminConfirmed?: boolean
    signal: AbortSignal
    onStep: (step: PublishStep) => void
    onInspection: (detail: ReviewDetail) => void
    onCreated: (id: string) => void
  },
) {
  const reason = reasonSchema.parse(input.reason)
  const evidence = input.evidence ? evidenceSchema.parse(input.evidence) : undefined
  const owner = api.contextVersion()
  let reviewId = input.review?.review.id
  let step: PublishStep = 'Inspecting review'
  const check = () => {
    input.signal.throwIfAborted()
    if (api.contextVersion() !== owner)
      throw new AdminError('Your account or access changed. The publication sequence stopped.')
  }
  const progress = (next: PublishStep) => {
    check()
    step = next
    input.onStep(next)
  }
  try {
    if (!reviewId) {
      if (!input.candidate || input.candidate.kind === 'review')
        throw new Error('Select an imported source or an existing review.')
      progress('Creating review')
      const result = await api.create({
        reason,
        sources: [
          {
            sourceRecordId: input.candidate.source_record_id,
            ...(input.candidate.observation_id
              ? { observationId: input.candidate.observation_id }
              : {}),
          },
        ],
      })
      reviewId = result.data.id
      check()
      input.onCreated(reviewId)
    }
    progress('Inspecting review')
    const detail = await api.review(reviewId)
    check()
    input.onInspection(detail)
    if (input.review && input.review.review.version !== detail.review.version)
      throw new AdminError(
        'The review changed. Check the reloaded findings and confirm publication again.',
        409,
      )
    if (isPublished(detail)) return detail.review
    if (detail.history.some((entry) => entry.action === 'retire'))
      throw new Error('This review is retired.')
    if (detail.currentSources.some((source) => source.snapshot.syntheticFixture === true))
      throw new Error('Synthetic development records cannot be published.')
    const saved = reusableEvidence(detail)
    const supporting =
      evidence || saved || (input.adminConfirmed ? adminConfirmation(detail, reason) : null)
    if (!supporting)
      throw new Error('Add a current inspected photo or document and confirm your findings.')
    if (
      detail.conflicts.some(
        (conflict) =>
          !supporting.resolutions.some((resolution) => resolution.conflictId === conflict.id),
      )
    )
      throw new Error(
        'Explain the source conflicts shown below, then confirm publication again. Your pending review has been saved.',
      )
    let current = detail.review
    let approved = hasCurrentApproval(detail)
    const updatedEvidence = evidence || (!saved ? supporting : null)
    if (updatedEvidence) {
      progress('Saving evidence')
      current = (
        await api.act(reviewId, 'evidence', {
          expectedVersion: current.version,
          reason,
          evidence: updatedEvidence,
        })
      ).data
      check()
      approved = false
    }
    if (updatedEvidence || detail.effectiveState !== 'verified') {
      progress('Verifying')
      current = (
        await api.act(reviewId, 'decision', {
          expectedVersion: current.version,
          reason,
          state: 'verified',
        })
      ).data
      check()
      approved = false
    }
    if (!approved) {
      progress('Approving')
      current = (await api.act(reviewId, 'approve', { expectedVersion: current.version, reason }))
        .data
      check()
    }
    progress('Publishing')
    current = (await api.act(reviewId, 'publish', { expectedVersion: current.version, reason }))
      .data
    check()
    return current
  } catch (error) {
    throw new PublishFlowError((error as Error).message, reviewId, step)
  }
}
