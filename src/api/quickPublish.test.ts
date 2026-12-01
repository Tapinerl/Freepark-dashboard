import { describe, expect, it, vi } from 'vitest'
import { AdminError } from './admin'
import type { AdminApi, ReviewDetail } from './admin'
import { candidate, ids, inspection, review, testEvidence } from '../test/adminFixture'
import type { Evidence } from './reviewValidation'
import { hasCurrentApproval, isPublished, quickPublish, reusableEvidence } from './quickPublish'

const genuineShape = (): Evidence => ({
  ...testEvidence,
  checkedAt: new Date(Date.now() - 60000).toISOString(),
  fee: { ...testEvidence.fee, value: 'free' },
  access: { ...testEvidence.access, value: 'public' },
  availability: { ...testEvidence.availability, value: 'unconditional' },
  physicalLocation: { ...testEvidence.physicalLocation, value: 'exact' },
})
const detailWithEvidence = (): ReviewDetail => ({
  ...inspection,
  review: { ...review, evidence: genuineShape() },
  inspectedSources: inspection.currentSources.map((source) => ({
    reviewId: ids.review,
    sourceRecordId: source.sourceRecordId,
    observationId: null,
    evidenceVersion: source.evidenceVersion,
    inspectedSnapshot: source.snapshot,
  })),
})
function setup(detail = detailWithEvidence()) {
  const versions = [11, 16, 23, 31]
  const api = {
    contextVersion: vi.fn(() => 1),
    create: vi.fn(async () => ({ data: review })),
    review: vi.fn(async () => detail),
    act: vi.fn(async () => ({ data: { ...review, version: versions.shift()! } })),
  } as unknown as AdminApi
  const input = {
    reason: 'A documented inspection reason used only in these mocked tests.',
    signal: new AbortController().signal,
    onStep: vi.fn(),
    onInspection: vi.fn(),
    onCreated: vi.fn(),
  }
  return { api, input }
}
const audit = (action: string, version: number, publicationStatus = 'unpublished') => ({
  id: ids.audit,
  reviewId: ids.review,
  actorId: ids.user,
  actorOrigin: 'authenticated_admin',
  action,
  previousState: null,
  newState: { version, spot: { publicationStatus } },
  reason: 'A synthetic audit entry for tests only.',
  evidence: {},
  createdAt: new Date().toISOString(),
})
describe('single-intent protected publication', () => {
  it('creates, saves real user-supplied evidence and chains authoritative versions without retries', async () => {
    const { api, input } = setup()
    const evidence = genuineShape()
    await quickPublish(api, { ...input, candidate, evidence })
    expect(api.create).toHaveBeenCalledWith({
      reason: input.reason,
      sources: [{ sourceRecordId: ids.record }],
    })
    const calls = vi.mocked(api.act).mock.calls
    expect(calls.map((call) => call[1])).toEqual(['evidence', 'decision', 'approve', 'publish'])
    expect(calls.map((call) => call[2].expectedVersion)).toEqual([7, 11, 16, 23])
    expect(calls[0][2]).toMatchObject({ evidence })
    expect(calls.every((call) => call[2].reason === input.reason)).toBe(true)
    expect(input.onCreated).toHaveBeenCalledWith(ids.review)
  })
  it('reuses current saved evidence and approval without repeating verification or attachment', async () => {
    const detail = detailWithEvidence()
    detail.review = { ...detail.review, state: 'verified', spotId: ids.source, version: 12 }
    detail.effectiveState = 'verified'
    detail.history = [audit('approve', 12), audit('verify', 11)]
    const { api, input } = setup(detail)
    expect(hasCurrentApproval(detail)).toBe(true)
    await quickPublish(api, { ...input, review: detail })
    expect(vi.mocked(api.act).mock.calls.map((call) => call[1])).toEqual(['publish'])
    expect(api.create).not.toHaveBeenCalled()
  })
  it('records an explicit admin confirmation without citations and acknowledges current source conflicts', async () => {
    const detail: ReviewDetail = {
      ...inspection,
      conflicts: [
        { id: 'current-source-conflict', sourceRecordId: ids.record, reason: 'access:unknown' },
      ],
    }
    const { api, input } = setup(detail)
    await quickPublish(api, { ...input, candidate, adminConfirmed: true })
    const calls = vi.mocked(api.act).mock.calls
    expect(calls.map((call) => call[1])).toEqual(['evidence', 'decision', 'approve', 'publish'])
    expect(calls[0][2]).toMatchObject({
      expectedVersion: review.version,
      evidence: {
        method: 'admin_confirmation',
        references: [],
        resolutions: [{ conflictId: 'current-source-conflict', references: [] }],
      },
    })
  })
  it('requires explicit admin intent when there are no saved findings or supplied evidence', async () => {
    const { api, input } = setup(inspection)
    await expect(quickPublish(api, { ...input, review: inspection })).rejects.toThrow(
      'inspected photo or document',
    )
    expect(api.act).not.toHaveBeenCalled()
  })
  it('does not republish or unpublish an already published current review', async () => {
    const detail = detailWithEvidence()
    detail.effectiveState = 'verified'
    detail.history = [audit('publish', detail.review.version, 'published')]
    const { api, input } = setup(detail)
    expect(isPublished(detail)).toBe(true)
    await quickPublish(api, { ...input, review: detail })
    expect(api.act).not.toHaveBeenCalled()
  })
  it.each([409, 422, undefined])(
    'stops on %s without approving, publishing or retrying a failed decision',
    async (status) => {
      const detail = detailWithEvidence()
      const { api, input } = setup(detail)
      vi.mocked(api.act).mockRejectedValueOnce(
        new AdminError('Backend refused or could not confirm the decision.', status),
      )
      await expect(quickPublish(api, { ...input, review: detail })).rejects.toMatchObject({
        reviewId: ids.review,
        step: 'Verifying',
      })
      expect(api.act).toHaveBeenCalledTimes(1)
    },
  )
  it('stops before another command if the authenticated account changes', async () => {
    const { api, input } = setup()
    let epoch = 1
    vi.mocked(api.contextVersion).mockImplementation(() => epoch)
    vi.mocked(api.act).mockImplementationOnce(async () => {
      epoch = 2
      return { data: { ...review, version: 11 } }
    })
    await expect(
      quickPublish(api, { ...input, candidate, evidence: genuineShape() }),
    ).rejects.toThrow('account or access changed')
    expect(api.act).toHaveBeenCalledTimes(1)
  })
  it('stops after an in-flight command if the drawer closes', async () => {
    const { api, input } = setup()
    const controller = new AbortController()
    vi.mocked(api.act).mockImplementationOnce(async () => {
      controller.abort()
      return { data: review }
    })
    await expect(
      quickPublish(api, {
        ...input,
        signal: controller.signal,
        candidate,
        evidence: genuineShape(),
      }),
    ).rejects.toBeInstanceOf(Error)
    expect(api.act).toHaveBeenCalledTimes(1)
  })
  it('keeps a newly created review when fresh source conflicts require a cited explanation', async () => {
    const detail = detailWithEvidence()
    detail.conflicts = [
      { id: 'server-current-conflict', sourceRecordId: ids.record, reason: 'access:unknown' },
    ]
    const { api, input } = setup(detail)
    await expect(
      quickPublish(api, { ...input, candidate, evidence: genuineShape() }),
    ).rejects.toMatchObject({ reviewId: ids.review, step: 'Inspecting review' })
    expect(api.create).toHaveBeenCalledTimes(1)
    expect(api.act).not.toHaveBeenCalled()
  })
  it('requires reconfirmation if the review changed since the form was displayed', async () => {
    const detail = detailWithEvidence(),
      { api, input } = setup({ ...detail, review: { ...detail.review, version: 19 } })
    await expect(quickPublish(api, { ...input, review: detail })).rejects.toThrow('review changed')
    expect(api.act).not.toHaveBeenCalled()
  })
  it('does not reuse missing, stale, unknown or changed-source evidence', () => {
    expect(reusableEvidence(inspection)).toBeNull()
    const detail = detailWithEvidence()
    expect(reusableEvidence(detail)).not.toBeNull()
    detail.review.evidence = { ...genuineShape(), checkedAt: '2020-01-01T00:00:00Z' }
    expect(reusableEvidence(detail)).toBeNull()
    detail.review.evidence = testEvidence
    expect(reusableEvidence(detail)).toBeNull()
    detail.review.evidence = genuineShape()
    detail.inspectedSources[0].evidenceVersion = 'previous-source'
    expect(reusableEvidence(detail)).toBeNull()
  })
})
