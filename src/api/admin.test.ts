import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminError, adminOrigin, createAdminApi } from './admin'
import {
  candidate,
  ids,
  inspection,
  member,
  page,
  review,
  testEvidence,
  evidenceRow,
} from '../test/adminFixture'
const fetchMock = vi.fn()
const lost = vi.fn()
let epoch = 0
let canMutate = true
const api = () =>
  createAdminApi(
    {
      token: async () => 'opaque-test-token',
      canMutate: () => canMutate,
      epoch: () => epoch,
      lost,
    },
    'http://127.0.0.1:3001/api/admin/v1',
  )
beforeEach(() => {
  fetchMock.mockReset()
  lost.mockReset()
  epoch = 0
  canMutate = true
  vi.stubGlobal('fetch', fetchMock)
})
describe('authenticated admin transport', () => {
  it('sends bearer authorization to the direct origin and omits cookies', async () => {
    fetchMock.mockResolvedValue(Response.json(member))
    await api().me()
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:3001/api/admin/v1/me',
      expect.objectContaining({
        method: 'GET',
        credentials: 'omit',
        cache: 'no-store',
        headers: { Authorization: 'Bearer opaque-test-token' },
      }),
    )
    expect(fetchMock.mock.calls[0][0]).not.toContain('token')
  })
  it.each([400, 401, 403, 404, 409, 429, 500])(
    'handles HTTP %s safely without retry',
    async (status) => {
      fetchMock.mockResolvedValue(
        Response.json(
          { status: 'error', code: 'INTERNAL_ERROR', message: 'private database diagnostic' },
          { status },
        ),
      )
      await expect(api().me()).rejects.toMatchObject({ status })
      await expect(api().me()).rejects.not.toThrow('private database diagnostic')
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(lost).toHaveBeenCalledTimes([401, 403].includes(status) ? 2 : 0)
    },
  )
  it('displays the safe 422 policy message as plain text', async () => {
    fetchMock.mockResolvedValue(
      Response.json(
        {
          status: 'error',
          code: 'INVALID_REVIEW',
          message: 'Unresolved source fee/access/restriction conflicts require cited explanations.',
        },
        { status: 422 },
      ),
    )
    await expect(
      api().act(ids.review, 'publish', {
        expectedVersion: 7,
        reason: 'A meaningful publication reason for a test.',
      }),
    ).rejects.toThrow('Unresolved source')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('validates responses and bounds query construction before fetching', async () => {
    fetchMock.mockResolvedValue(Response.json({ role: 'admin' }))
    await expect(api().me()).rejects.toThrow('contract')
    expect(() => api().candidates({ limit: 101 })).toThrow()
    expect(() =>
      api().candidates({ bbox: [24, 60, 25, 61], lon: 24.9, lat: 60.1, radius: 50 }),
    ).toThrow()
    expect(() => api().candidates({ radius: 25 })).toThrow()
    expect(() => api().candidates({ search: 'unsupported' } as never)).toThrow()
    expect(() => api().candidate('city', 'not-a-uuid')).toThrow()
    expect(() => adminOrigin('/backend')).toThrow()
    expect(() => adminOrigin('https://user:password@example.invalid')).toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('preserves pagination and candidate kind in paths and identities', async () => {
    fetchMock.mockResolvedValue(Response.json(page([candidate], 25, 51)))
    const response = await api().candidates({
      limit: 25,
      offset: 25,
      kind: 'osm_roadside',
      sourceType: 'osm',
    })
    expect(response.pagination.total).toBe(51)
    expect(fetchMock.mock.calls[0][0]).toContain('offset=25')
    expect(fetchMock.mock.calls[0][0]).toContain('kind=osm_roadside')
  })
  it('uses the source record and correct observation for evidence', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: evidenceRow }))
    await api().evidence(ids.record, ids.observation)
    expect(fetchMock.mock.calls[0][0]).toContain(
      `/sources/${ids.record}/evidence?observationId=${ids.observation}`,
    )
  })
  it('blocks read_only mutations before a request is made', async () => {
    canMutate = false
    await expect(
      api().create({
        sources: [{ sourceRecordId: ids.record }],
        reason: 'An explicit review creation reason.',
      }),
    ).rejects.toMatchObject({ status: 403 })
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('creates only an explicit pending review and uses the server-returned version', async () => {
    fetchMock.mockResolvedValue(Response.json({ data: review }))
    const result = await api().create({
      sources: [{ sourceRecordId: ids.record, observationId: ids.observation }],
      reason: 'An explicit review creation reason.',
    })
    expect(result.data.state).toBe('pending_review')
    expect(result.data.spotId).toBeNull()
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      sources: [{ sourceRecordId: ids.record, observationId: ids.observation }],
      reason: 'An explicit review creation reason.',
    })
  })
  it.each([
    'decision',
    'approve',
    'publish',
    'unpublish',
    'retire',
    'evidence',
    'geometry',
  ] as const)('sends versioned %s without automatic retry', async (action) => {
    fetchMock.mockResolvedValue(Response.json({ data: { ...review, version: 19 } }))
    const extra =
      action === 'decision'
        ? { state: 'verified' as const }
        : action === 'evidence'
          ? { evidence: testEvidence }
          : action === 'geometry'
            ? {
                geometry: {
                  type: 'Point' as const,
                  coordinates: [24.94, 60.17] as [number, number],
                },
                justification: 'A meaningful geometry explanation.',
              }
            : {}
    const result = await api().act(ids.review, action, {
      expectedVersion: 7,
      reason: 'A meaningful administrative test reason.',
      ...extra,
    } as never)
    expect(result.data.version).toBe(19)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).expectedVersion).toBe(7)
    expect(fetchMock.mock.calls[0][0].endsWith(`/${action}`)).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('rejects delayed responses from an earlier account', async () => {
    let finish!: (response: Response) => void
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    )
    const request = api().review(ids.review)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    epoch++
    finish(Response.json(inspection))
    await expect(request).rejects.toThrow('account changed')
  })
  it('passes cancellation and never retries an uncertain publication', async () => {
    const controller = new AbortController()
    fetchMock.mockImplementation(async (_url, init) => {
      expect(init.signal).toBeInstanceOf(AbortSignal)
      throw new TypeError('network')
    })
    await expect(api().me(controller.signal)).rejects.toBeInstanceOf(AdminError)
    await expect(
      api().act(ids.review, 'publish', {
        expectedVersion: 7,
        reason: 'A meaningful administrative test reason.',
      }),
    ).rejects.toThrow('audit history')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
