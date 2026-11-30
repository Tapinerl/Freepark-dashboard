import { describe, expect, it, vi } from 'vitest'
import { discoveryFilters, discoveryResponse, discoverySummary as summarySchema } from './discovery'
import { createAdminApi } from './admin'
import { discoveryItem, discoverySummary } from '../test/discoveryFixture'
import { toDiscoveryRecord, discoveryColor } from '../utils/discoveryPresentation'

describe('source-reported free parking', () => {
  it('finishes an active scan before starting another and skips canceled viewport reads', async () => {
    let finish!: (response: Response) => void
    const list = () =>
      Response.json({
        scope: 'admin_source_reported',
        data: [discoveryItem],
        pagination: { limit: 25, offset: 0, total: 1 },
      })
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finish = resolve
          }),
      )
      .mockImplementationOnce(async () => list())
      .mockImplementationOnce(async () => Response.json(discoverySummary))
    vi.stubGlobal('fetch', fetchMock)
    try {
      const api = createAdminApi(
        {
          token: async () => 'opaque-test-token',
          epoch: () => 1,
          canMutate: () => false,
          lost: vi.fn(),
        },
        'http://127.0.0.1:3001/api/admin/v1',
      )
      const previous = new AbortController()
      const oldList = api.freeParking({}, previous.signal).catch((error: Error) => error)
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
      const obsoleteSummary = api
        .freeParkingSummary({}, previous.signal)
        .catch((error: Error) => error)
      previous.abort()
      const currentList = api.freeParking({ access: 'customers' })
      const currentSummary = api.freeParkingSummary({ access: 'customers' })
      await Promise.resolve()
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false)
      finish(list())
      expect(await oldList).toMatchObject({ name: 'AbortError' })
      expect(await obsoleteSummary).toMatchObject({ name: 'AbortError' })
      await currentList
      await currentSummary
      expect(fetchMock).toHaveBeenCalledTimes(3)
      expect(fetchMock.mock.calls[1][0]).toContain('/free-parking?')
      expect(fetchMock.mock.calls[2][0]).toContain('/free-parking/summary?')
      expect(fetchMock.mock.calls.slice(1).every(([url]) => url.includes('access=customers'))).toBe(
        true,
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('discards an active discovery result and never sends queued reads after the account changes', async () => {
    let epoch = 1
    let finish!: (response: Response) => void
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve
        }),
    )
    vi.stubGlobal('fetch', fetchMock)
    try {
      const api = createAdminApi(
        {
          token: async () => 'opaque-test-token',
          epoch: () => epoch,
          canMutate: () => false,
          lost: vi.fn(),
        },
        'http://127.0.0.1:3001/api/admin/v1',
      )
      const active = api.freeParking({}).catch((error: Error) => error)
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
      const queued = api.freeParkingSummary({}).catch((error: Error) => error)
      epoch++
      finish(
        Response.json({
          scope: 'admin_source_reported',
          data: [discoveryItem],
          pagination: { limit: 25, offset: 0, total: 1 },
        }),
      )
      expect(await active).toMatchObject({ message: expect.stringContaining('account changed') })
      expect(await queued).toMatchObject({ message: expect.stringContaining('account changed') })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('validates exact filter names, bounds and duration semantics before any request', () => {
    expect(
      discoveryFilters.safeParse({
        access: 'customers',
        minStayMinutes: 120,
        maxStayMinutes: 120,
        bbox: [24.9, 60.1, 25.1, 60.3],
      }).success,
    ).toBe(true)
    for (const value of [
      { eligibility: 'free_candidate' },
      { verification: 'published' },
      { access: 'restricted' },
      { duration: 'unknown', minStayMinutes: 120 },
      { duration: 'unlimited', maxStayMinutes: 120 },
      { minStayMinutes: 240, maxStayMinutes: 30 },
      { minStayMinutes: 0 },
      { offset: 10001 },
      { lon: 25 },
      { bbox: [24, 59, 26, 61] },
      { bbox: [25, 60, 24, 61] },
      { bbox: [24.9, 60.1, 25.1, 60.3], lon: 25, lat: 60.2, radius: 500 },
    ])
      expect(discoveryFilters.safeParse(value).success).toBe(false)
  })
  it('uses the existing bearer transport for bounded discovery and summary reads', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          scope: 'admin_source_reported',
          data: [discoveryItem],
          pagination: { limit: 50, offset: 50, total: 425 },
        }),
      )
      .mockResolvedValueOnce(Response.json(discoverySummary))
    vi.stubGlobal('fetch', fetchMock)
    try {
      const api = createAdminApi(
        {
          token: async () => 'opaque-test-token',
          epoch: () => 1,
          canMutate: () => false,
          lost: vi.fn(),
        },
        'http://127.0.0.1:3001/api/admin/v1',
      )
      const filters = {
        access: 'customers' as const,
        duration: 'known' as const,
        bbox: [24.9, 60.1, 25.1, 60.3] as [number, number, number, number],
        minStayMinutes: 120,
        maxStayMinutes: 120,
      }
      expect(
        (await api.freeParking({ ...filters, limit: 50, offset: 50 })).data[0]
          .originalClassification?.eligibility,
      ).toBe('excluded')
      await api.freeParkingSummary(filters)
      for (const [url, init] of fetchMock.mock.calls) {
        const parsed = new URL(url)
        expect(parsed.pathname).toMatch(/\/api\/admin\/v1\/free-parking(?:\/summary)?$/)
        expect(parsed.searchParams.get('access')).toBe('customers')
        expect(parsed.searchParams.get('bbox')).toBe('24.9,60.1,25.1,60.3')
        expect(parsed.searchParams.has('eligibility')).toBe(false)
        expect(init).toMatchObject({
          method: 'GET',
          credentials: 'omit',
          cache: 'no-store',
          headers: { Authorization: 'Bearer opaque-test-token' },
        })
      }
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('keeps response scope, linked review identity and summary units explicit', () => {
    expect(
      discoveryResponse.safeParse({
        scope: 'published',
        data: [discoveryItem],
        pagination: { limit: 25, offset: 0, total: 1 },
      }).success,
    ).toBe(false)
    expect(summarySchema.parse(discoverySummary).roadsideWays.withMatchingSides).toBe(0)
    const record = toDiscoveryRecord({
      ...discoveryItem,
      reviews: [
        {
          id: '40000000-0000-4000-8000-000000000001',
          state: 'verified',
          effectiveState: 'recheck_required',
        },
      ],
    })
    expect(record.verification).toBe('Review linked')
    expect(record.tab).toBe('Candidates')
  })
  it('preserves unknown, explicit unlimited and conditional-only normalized duration', () => {
    expect(toDiscoveryRecord(discoveryItem).duration?.label).toBe('Unknown')
    expect(
      toDiscoveryRecord({ ...discoveryItem, durationStatus: 'unlimited' }).duration?.label,
    ).toBe('Explicitly unlimited')
    const conditional = toDiscoveryRecord({
      ...discoveryItem,
      durationStatus: 'known',
      durationRules: [
        {
          key: 'maxstay:conditional',
          raw: '2 h @ (Mo-Fr 09:00-17:00)',
          status: 'parsed',
          minutes: 120,
          conditional: true,
          schedule: {
            raw: 'Mo-Fr 09:00-17:00',
            supported: true,
            timezone: 'Europe/Helsinki',
            intervals: [],
          },
        },
      ],
    })
    expect(conditional.duration).toMatchObject({
      minutes: null,
      label: '2 h (conditional)',
      conditional: true,
    })
    expect(conditional.duration?.conditions[0]).toContain('Mo-Fr')
    expect(
      toDiscoveryRecord({
        ...discoveryItem,
        freeParkingConditions: [{ key: 'description:fee', value: 'First hour free' }],
      }).duration?.label,
    ).toBe('Unknown')
  })
  it('uses only supplied addresses or geometry and colors fee/access independently of verification', () => {
    const item = {
      ...discoveryItem,
      access: 'customers' as const,
      address: { ...discoveryItem.address, street: 'Kaivoshuvilankuja', city: 'Helsinki' },
    }
    expect(toDiscoveryRecord(item).name).toBe('Kaivoshuvilankuja, Helsinki')
    expect(toDiscoveryRecord(discoveryItem).name).toBe('60.17000, 24.94000')
    expect(toDiscoveryRecord({ ...discoveryItem, geometry: null }).name).toBe(
      'Location not provided',
    )
    expect(discoveryColor(item)).not.toBe(discoveryColor(discoveryItem))
    expect(discoveryColor({ ...item, feeCategory: 'ambiguous' })).toBe('#a63a39')
    expect(
      discoveryColor({
        ...discoveryItem,
        reviews: [
          {
            id: '40000000-0000-4000-8000-000000000001',
            state: 'verified',
            effectiveState: 'verified',
          },
        ],
      }),
    ).toBe(discoveryColor(discoveryItem))
  })
})
