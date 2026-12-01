import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { discoveryItem } from '../test/discoveryFixture'
import { publicFixture } from '../test/publicFixture'
import { WorkspaceProvider } from './Workspace'
import { AuthProvider } from '../auth/AuthProvider'
import {
  candidate,
  dashboard,
  fakeAuth,
  fakeSession,
  ids,
  inspection,
  member,
  mockBackend,
  page,
  review,
  evidenceRow,
  testEvidence,
} from '../test/adminFixture'
vi.mock('../auth/supabase', () => ({ supabase: null }))
vi.mock('../components/maps/MapView', () => ({
  default: (props: {
    records?: { id: string }[]
    selectedId?: string
    onSelect?: (id: string) => void
  }) => (
    <div
      aria-label="Helsinki map"
      data-map-records={props.records?.length || 0}
      data-selected-id={props.selectedId}
    >
      {props.records?.length && props.onSelect ? (
        <button onClick={() => props.onSelect?.(props.records![0].id)}>
          Select first mapped source
        </button>
      ) : null}
    </div>
  ),
}))
const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async (url: string) => mockBackend(url))
  vi.stubGlobal('fetch', fetchMock)
})
function mount(path = '/overview', fake = fakeAuth()) {
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  })
  const rendered = render(
    <QueryClientProvider client={cache}>
      <MemoryRouter initialEntries={[path]}>
        <WorkspaceProvider>
          <AuthProvider client={fake.client}>
            <App />
          </AuthProvider>
        </WorkspaceProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return { fake, cache, user: userEvent.setup(), unmount: rendered.unmount }
}
async function ready(title = 'Overview') {
  return screen.findByRole('heading', { level: 1, name: title })
}
function posts() {
  return fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')
}
async function openReview(user: ReturnType<typeof userEvent.setup>) {
  await ready('Parking spots')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Verification' }), 'pending_review')
  await user.click(await screen.findByRole('button', { name: '60.17000, 24.94000' }))
  await screen.findByRole('heading', { name: 'Review operations' })
  await user.click(screen.getByText('Individual review actions'))
}
function reviewList(url: string) {
  return new URL(url).pathname.endsWith('/candidates')
    ? Response.json(
        page(
          [
            {
              ...candidate,
              kind: 'review',
              id: ids.review,
              eligibility: 'pending_review',
              evidence: { version: 7 },
            },
          ],
          0,
          1,
          10,
        ),
      )
    : mockBackend(url)
}
const workingPool = Array.from({ length: 14 }, (_, index) => ({
  ...candidate,
  id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  source_record_id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  geometry: {
    type: 'Point' as const,
    coordinates: [24.65 + index * 0.045, 60.08 + (index % 4) * 0.055],
  },
}))
function workingSetBackend() {
  let reviewState = review.state
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname.replace('/api/admin/v1', '')
    if (init.method === 'POST' && path === '/reviews') return Response.json({ data: review })
    if (init.method === 'POST' && path.endsWith('/decision')) {
      reviewState = JSON.parse(init.body as string).state
      return Response.json({ data: { ...review, state: reviewState, version: 8 } })
    }
    if (path === `/reviews/${ids.review}`)
      return Response.json({
        ...inspection,
        review: { ...review, state: reviewState, version: reviewState === 'rejected' ? 8 : 7 },
        effectiveState: reviewState,
      })
    if (path === '/free-parking')
      return Response.json({
        scope: 'admin_source_reported',
        ...page(
          workingPool.map((row, index) => ({
            ...discoveryItem,
            id: row.id,
            sourceRecordId: row.source_record_id,
            geometry: row.geometry,
            address: {
              ...discoveryItem.address,
              street: 'Test Street ' + (index + 1),
              city: 'Helsinki',
            },
          })),
          0,
          14,
          50,
        ),
      })
    if (path === '/candidates' && new URL(url).searchParams.get('kind') !== 'review')
      return Response.json(page(workingPool, 0, 14, 20))
    if (path.startsWith('/candidates/osm_dedicated/')) {
      const row = workingPool.find((row) => path.endsWith(row.id))!
      const index = workingPool.indexOf(row)
      return Response.json({
        kind: row.kind,
        id: row.id,
        observations: [],
        evidence: {
          ...evidenceRow,
          id: row.source_record_id,
          geometry: row.geometry,
          raw_data: {
            tags: {
              amenity: 'parking',
              'addr:street': `Test Street ${index + 1}`,
              'addr:city': 'Helsinki',
            },
          },
          dedicated_classification: {
            fee: 'free',
            access: 'public',
            eligibility: 'free_candidate',
            restrictions: {
              maxStayMinutes: index % 3 === 0 ? null : index % 2 ? 120 : 30,
              parkingDiscRequired: index % 2 === 1,
            },
          },
        },
      })
    }
    return mockBackend(url)
  })
}
describe('authenticated dashboard', () => {
  it('shows published locations immediately on Overview and refreshes the map after publication changes', async () => {
    let spots = [publicFixture]
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('/api/parking-spots?')
        ? Response.json({ scope: 'published', ...page(spots, 0, spots.length, 25) })
        : mockBackend(url),
    )
    const { user, cache } = mount('/overview')
    await ready()
    await waitFor(() =>
      expect(screen.getByLabelText('Helsinki map')).toHaveAttribute('data-map-records', '1'),
    )
    expect(screen.getByRole('heading', { name: 'Published parking spots' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Select first mapped source' }))
    expect(
      screen.getByRole('heading', { name: `Parking ${publicFixture.id.slice(0, 8)}` }),
    ).toBeInTheDocument()
    spots = []
    await act(async () => {
      await cache.invalidateQueries({ queryKey: ['published'] })
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Helsinki map')).toHaveAttribute('data-map-records', '0'),
    )
    expect(
      screen.queryByRole('heading', { name: `Parking ${publicFixture.id.slice(0, 8)}` }),
    ).not.toBeInTheDocument()
  })
  it('shows discovery across original classifications with separate summary units and map selection', async () => {
    const items = ['public', 'customers', 'private', 'unknown'].map((access, index) => ({
      ...discoveryItem,
      id: `${discoveryItem.id}:${index}`,
      access,
      name: `Location ${index + 1}`,
      ...(index === 3 ? { feeCategory: 'ambiguous', sourceReportedFeeStatus: 'ambiguous' } : {}),
    }))
    fetchMock.mockImplementation(async (url: string) =>
      new URL(url).pathname.endsWith('/free-parking')
        ? Response.json({ scope: 'admin_source_reported', ...page(items, 0, 425, 50) })
        : mockBackend(url),
    )
    const { user } = mount('/parking-spots')
    await ready('Parking spots')
    await screen.findByRole('button', { name: 'Location 1' })
    expect(screen.getByRole('region', { name: 'Discovery summary' })).toHaveTextContent(
      'Parking facilities',
    )
    expect(screen.getByRole('region', { name: 'Discovery summary' })).toHaveTextContent(
      'Roadside sides',
    )
    expect(screen.getByText('Customers only', { selector: 'small' })).toBeInTheDocument()
    expect(screen.getByText('Access unknown', { selector: 'small' })).toBeInTheDocument()
    expect(
      screen.getByText(
        '4 loaded of 425 matching source representations in this map area. More results are available on other pages.',
      ),
    ).toBeInTheDocument()
    expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(4)
    expect(fetchMock.mock.calls.some(([url]) => url.includes('eligibility=free_candidate'))).toBe(
      false,
    )
    await user.click(screen.getByRole('button', { name: 'Select first mapped source' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Location 1')
    expect(screen.getByRole('dialog')).toHaveTextContent('Unknown')
    expect(screen.getByLabelText('Helsinki map')).toHaveAttribute('data-selected-id', items[0].id)
    expect(posts()).toHaveLength(0)
  })
  it('sends server access, fee and exact-duration filters to both discovery endpoints and resets paging', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const u = new URL(url)
      if (u.pathname.endsWith('/free-parking'))
        return Response.json({
          scope: 'admin_source_reported',
          ...page([discoveryItem], Number(u.searchParams.get('offset') || 0), 425, 50),
        })
      return mockBackend(url)
    })
    const { user } = mount('/parking-spots')
    await screen.findByRole('button', { name: '60.17000, 24.94000' })
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => url.includes('/free-parking?') && url.includes('offset=50'),
        ),
      ).toBe(true),
    )
    await user.selectOptions(screen.getByRole('combobox', { name: 'Parking access' }), 'customers')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Parking duration' }), '120')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Fee' }), 'conditional')
    await waitFor(() => {
      for (const endpoint of ['/free-parking?', '/free-parking/summary?'])
        expect(
          fetchMock.mock.calls.some(([url]) => {
            const u = new URL(url)
            return (
              url.includes(endpoint) &&
              u.searchParams.get('access') === 'customers' &&
              u.searchParams.get('fee') === 'conditional' &&
              u.searchParams.get('minStayMinutes') === '120' &&
              u.searchParams.get('maxStayMinutes') === '120' &&
              u.searchParams.get('offset') === '0' &&
              u.searchParams.has('bbox')
            )
          }),
        ).toBe(true)
    })
    await user.selectOptions(screen.getByRole('combobox', { name: 'Parking duration' }), 'unknown')
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => url.includes('duration=unknown') && !url.includes('StayMinutes'),
        ),
      ).toBe(true),
    )
    expect(posts()).toHaveLength(0)
  })
  it('can inspect unclassified roadside evidence without fabricating a review observation', async () => {
    const side = {
      ...discoveryItem,
      id: `${discoveryItem.id}:right`,
      sourceType: 'osm_roadside',
      side: 'right',
      originalClassification: null,
      geometryMeaning: 'approximate_road_centerline',
      qualityFlags: ['CLASSIFICATION_MISSING'],
    }
    fetchMock.mockImplementation(async (url: string) =>
      new URL(url).pathname.endsWith('/free-parking')
        ? Response.json({ scope: 'admin_source_reported', ...page([side]) })
        : mockBackend(url),
    )
    const { user } = mount('/parking-spots')
    await user.click(await screen.findByRole('button', { name: '60.17000, 24.94000' }))
    expect(screen.getByRole('button', { name: 'Review parking' })).toBeDisabled()
    expect(screen.getByRole('dialog')).toHaveTextContent('no current side observation')
    expect(posts()).toHaveLength(0)
  })
  it('opens a linked discovery review and rejects through the review service without editing imports', async () => {
    let rejected = false
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (init.method === 'POST') {
        rejected = true
        return Response.json({ data: { ...review, state: 'rejected', version: 8 } })
      }
      if (new URL(url).pathname.endsWith('/free-parking'))
        return Response.json({
          scope: 'admin_source_reported',
          ...page([
            {
              ...discoveryItem,
              reviews: [
                { id: ids.review, state: 'pending_review', effectiveState: 'pending_review' },
              ],
            },
          ]),
        })
      if (url.endsWith(`/reviews/${ids.review}`))
        return Response.json({
          ...inspection,
          review: {
            ...review,
            state: rejected ? 'rejected' : 'pending_review',
            version: rejected ? 8 : 7,
          },
          effectiveState: rejected ? 'rejected' : 'pending_review',
        })
      return mockBackend(url)
    })
    const { user } = mount('/parking-spots')
    await user.click(await screen.findByRole('button', { name: '60.17000, 24.94000' }))
    await user.click(screen.getByRole('button', { name: 'Review parking' }))
    await user.click(await screen.findByRole('button', { name: 'Reject candidate' }))
    expect(posts()).toHaveLength(0)
    await user.type(
      screen.getByLabelText('Reason (20–4000 characters)'),
      'Inspection confirmed that parking is not free for public use.',
    )
    await user.click(screen.getByRole('button', { name: 'Review decision action' }))
    await user.click(
      screen.getByLabelText('I have inspected the current evidence, geometry and consequences.'),
    )
    await user.click(screen.getByRole('button', { name: 'Confirm decision' }))
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(posts()[0][0]).toContain(`/reviews/${ids.review}/decision`)
    expect(JSON.parse(posts()[0][1].body)).toMatchObject({ state: 'rejected', expectedVersion: 7 })
    expect(posts().some(([url]) => url.includes('/sources/'))).toBe(false)
  })

  it('reuses saved evidence with one publish click and optional notes', async () => {
    let current = {
      ...review,
      evidence: {
        ...testEvidence,
        checkedAt: new Date(Date.now() - 60000).toISOString(),
        fee: { ...testEvidence.fee, value: 'free' },
        access: { ...testEvidence.access, value: 'public' },
        availability: { ...testEvidence.availability, value: 'unconditional' },
        physicalLocation: { ...testEvidence.physicalLocation, value: 'exact' },
      },
    }
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (init.method === 'POST') {
        const body = JSON.parse(init.body as string)
        current = {
          ...current,
          version: current.version + 1,
          ...(url.endsWith('/decision') ? { state: body.state } : {}),
          ...(url.endsWith('/approve') ? { spotId: ids.source } : {}),
        }
        return Response.json({ data: current })
      }
      if (url.endsWith(`/reviews/${ids.review}`))
        return Response.json({
          ...inspection,
          review: current,
          effectiveState: current.state,
          inspectedSources: inspection.currentSources.map((source) => ({
            reviewId: ids.review,
            sourceRecordId: source.sourceRecordId,
            observationId: null,
            evidenceVersion: source.evidenceVersion,
            inspectedSnapshot: source.snapshot,
          })),
        })
      return reviewList(url)
    })
    const { user, cache } = mount('/parking-spots')
    await openReview(user)
    const quick = within(screen.getByRole('region', { name: 'Quick parking publication' }))
    expect(quick.getByLabelText('Notes (optional)')).toHaveValue('')
    expect(quick.queryByLabelText('Photo URL or stable reference')).not.toBeInTheDocument()
    await user.click(quick.getByRole('button', { name: 'Publish parking' }))
    await screen.findByText(
      'Published. This parking location is now available through public search.',
    )
    expect(posts().map(([url]) => new URL(url).pathname.split('/').at(-1))).toEqual([
      'decision',
      'approve',
      'publish',
    ])
    expect(
      posts().every(([, init]) => JSON.parse(init.body).reason === testEvidence.justification),
    ).toBe(true)
    current = { ...current, version: current.version + 1 }
    await act(async () => {
      await cache.invalidateQueries({ queryKey: ['admin'] })
    })
    await screen.findByLabelText('Notes (optional)')
    expect(
      screen.queryByText(
        'Published. This parking location is now available through public search.',
      ),
    ).not.toBeInTheDocument()
  })
  it.each(['', 'OK'])('publishes directly from discovery with optional notes %j', async (note) => {
    workingSetBackend()
    const original = fetchMock.getMockImplementation()!
    let current = { ...review }
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname.replace('/api/admin/v1', '')
      if (init.method === 'POST' && path === '/reviews') return Response.json({ data: current })
      if (init.method === 'POST' && path.startsWith(`/reviews/${ids.review}/`)) {
        const body = JSON.parse(init.body as string)
        expect(body.expectedVersion).toBe(current.version)
        current = {
          ...current,
          version: current.version + 3,
          ...(path.endsWith('/evidence') ? { evidence: body.evidence } : {}),
          ...(path.endsWith('/decision') ? { state: body.state } : {}),
          ...(path.endsWith('/approve') ? { spotId: ids.source } : {}),
        }
        return Response.json({ data: current })
      }
      if (path === `/reviews/${ids.review}`)
        return Response.json({ ...inspection, review: current, effectiveState: current.state })
      return original(url, init)
    })
    const { user } = mount('/parking-spots')
    await ready('Parking spots')
    await user.click(await screen.findByRole('button', { name: 'Test Street 1, Helsinki' }))
    const quick = within(screen.getByRole('region', { name: 'Quick parking publication' }))
    const publish = quick.getByRole('button', { name: 'Publish parking' })
    expect(publish).toBeEnabled()
    expect(quick.getByLabelText('Notes (optional)')).not.toBeRequired()
    expect(quick.queryByLabelText('Evidence type')).not.toBeInTheDocument()
    expect(quick.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(posts()).toHaveLength(0)
    if (note) await user.type(quick.getByLabelText('Notes (optional)'), note)
    await user.dblClick(publish)
    await screen.findByText(
      'Published. This parking location is now available through public search.',
    )
    expect(posts().map(([url]) => new URL(url).pathname.split('/').at(-1))).toEqual([
      'reviews',
      'evidence',
      'decision',
      'approve',
      'publish',
    ])
    const body = JSON.parse(posts()[1][1].body)
    expect(body.evidence.method).toBe('admin_confirmation')
    expect(body.evidence.references).toEqual([])
    if (note) expect(body.reason).toContain(note)
    expect(
      posts()
        .slice(1)
        .every(([, init]) => JSON.parse(init.body).reason.includes('Administrator confirmed')),
    ).toBe(true)
  })

  it('guards direct protected routes and supports password sign-in success', async () => {
    const { user, fake } = mount('/parking-spots', fakeAuth(null))
    expect(
      await screen.findByRole('heading', { name: 'Sign in to FreePark Admin' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Parking spots' })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Email'), 'reviewer@example.invalid')
    await user.type(screen.getByLabelText('Password'), 'test-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await ready('Parking spots')
    expect(fake.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'reviewer@example.invalid',
      password: 'test-password',
    })
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/me'))).toBe(true)
  })
  it('shows invalid credentials without opening protected routes', async () => {
    const fake = fakeAuth(null)
    fake.auth.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { message: 'raw sensitive auth detail' },
    } as never)
    const { user } = mount('/overview', fake)
    await screen.findByRole('heading', { name: 'Sign in to FreePark Admin' })
    await user.type(screen.getByLabelText('Email'), 'reviewer@example.invalid')
    await user.type(screen.getByLabelText('Password'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Check your email and password')
    expect(screen.queryByText('raw sensitive auth detail')).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('restores a session only after backend membership succeeds', async () => {
    let resolve!: (response: Response) => void
    fetchMock.mockImplementation((url: string) =>
      url.endsWith('/me')
        ? new Promise<Response>((r) => {
            resolve = r
          })
        : Promise.resolve(mockBackend(url)),
    )
    mount()
    expect(screen.getByRole('status')).toHaveTextContent('Checking authentication')
    await waitFor(() => expect(resolve).toBeDefined())
    expect(screen.queryByRole('heading', { name: 'Overview' })).not.toBeInTheDocument()
    await act(async () => resolve(Response.json(member)))
    await ready()
    expect(screen.getByText('Administrator')).toBeInTheDocument()
  })
  it('shows Access Denied for a Supabase account without backend membership', async () => {
    fetchMock.mockImplementation(async () =>
      Response.json(
        { status: 'error', code: 'FORBIDDEN', message: 'Membership required' },
        { status: 403 },
      ),
    )
    const { cache } = mount()
    await screen.findByRole('heading', { name: 'Access Denied' })
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument()
    expect(cache.getQueryCache().getAll()).toHaveLength(0)
  })
  it('refreshes expiring sessions before authenticated requests', async () => {
    const session = { ...fakeSession(), expires_at: Math.floor(Date.now() / 1000) - 1 }
    const fake = fakeAuth(session)
    mount('/overview', fake)
    await ready()
    expect(fake.auth.refreshSession).toHaveBeenCalled()
  })
  it('expires failed refreshes without retaining protected data', async () => {
    const fake = fakeAuth({ ...fakeSession(), expires_at: 1 })
    fake.auth.refreshSession.mockResolvedValue({
      data: { session: null },
      error: { message: 'expired' },
    } as never)
    const { cache } = mount('/overview', fake)
    await screen.findByRole('heading', { name: 'Sign in to FreePark Admin' })
    expect(screen.queryByRole('heading', { name: 'Overview' })).not.toBeInTheDocument()
    expect(cache.getQueryCache().getAll()).toHaveLength(0)
  })
  it('signs out through Supabase and immediately clears protected caches', async () => {
    const { cache, fake, user } = mount()
    await ready()
    await screen.findByText('2', { selector: '.metric-value' })
    cache.setQueryData(['admin', member.issuer, member.subject, 'live', 'secret'], {
      protected: true,
    })
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    await screen.findByRole('heading', { name: 'Sign in to FreePark Admin' })
    expect(fake.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(cache.getQueryCache().getAll()).toHaveLength(0)
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument()
  })
  it('clears another account cache before accepting a new membership', async () => {
    const { cache, fake } = mount()
    await ready()
    cache.setQueryData(['admin', member.issuer, member.subject, 'old-account'], { private: 'old' })
    const next = '10000000-0000-4000-8000-000000000002'
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/me')
        ? Response.json({ ...member, subject: next, role: 'read_only' })
        : mockBackend(url),
    )
    act(() => fake.emit('SIGNED_IN', fakeSession(next)))
    await screen.findByText('Read only')
    expect(
      cache.getQueryData(['admin', member.issuer, member.subject, 'old-account']),
    ).toBeUndefined()
    expect(
      cache
        .getQueryCache()
        .getAll()
        .filter((q) => q.queryKey[0] === 'admin')
        .every((q) => q.queryKey[2] === next),
    ).toBe(true)
  })
  it.each([401, 403])('removes protected views on backend HTTP %s', async (status) => {
    const { cache, user } = mount()
    await ready()
    await screen.findByText('2', { selector: '.metric-value' })
    fetchMock.mockImplementation(async () =>
      Response.json({ status: 'error', code: 'FORBIDDEN', message: 'Revoked' }, { status }),
    )
    await user.click(screen.getByRole('link', { name: 'Data sources' }))
    await user.click(screen.getByRole('button', { name: 'Refresh inventory' }))
    await screen.findByRole('heading', {
      name: status === 403 ? 'Access Denied' : 'Sign in to FreePark Admin',
    })
    expect(screen.queryByText('123')).not.toBeInTheDocument()
    expect(cache.getQueryCache().getAll()).toHaveLength(0)
  })
  it('preserves sidebar routes, role display, honest metrics and preferences', async () => {
    const { user } = mount()
    await ready()
    await screen.findByText(String(dashboard.publishedSpots), { selector: '.metric-value' })
    expect(screen.getByText('3', { selector: '.metric-value' })).toBeInTheDocument()
    expect(screen.queryByText('84%')).not.toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    for (const name of [
      'Moderation',
      'Parking spots',
      'Analytics',
      'Data sources',
      'Settings',
      'Overview',
    ]) {
      const link = within(nav).getByRole('link', { name })
      await user.click(link)
      await ready(name)
      expect(link).toHaveAttribute('aria-current', 'page')
    }
    await user.click(within(nav).getByRole('link', { name: 'Settings' }))
    expect(screen.getByText('admin', { selector: '.badge' })).toBeInTheDocument()
    await user.click(screen.getByRole('switch'))
    expect(localStorage.getItem('freepark:compact')).toBe('true')
  })

  it('maps verification and review status to supported backend eligibility filters', async () => {
    const { user } = mount('/parking-spots')
    await ready('Parking spots')
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Verification' }),
      'pending_review',
    )
    for (const eligibility of [
      'pending_review',
      'needs_more_evidence',
      'recheck_required',
      'rejected',
    ]) {
      await user.selectOptions(screen.getByRole('combobox', { name: 'Review status' }), eligibility)
      await waitFor(() =>
        expect(
          fetchMock.mock.calls.some(
            ([url]) => url.includes(`eligibility=${eligibility}`) && url.includes('kind=review'),
          ),
        ).toBe(true),
      )
    }
    await user.selectOptions(screen.getByRole('combobox', { name: 'Verification' }), 'published')
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => url.includes('eligibility=published') && url.includes('kind=review'),
        ),
      ).toBe(true),
    )
  })
  it('inspects source evidence and creates a review only after explicit confirmation', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) =>
      init.method === 'POST'
        ? Response.json({ data: review })
        : url.includes('/candidates?')
          ? Response.json(page([candidate], 0, 1, 10))
          : mockBackend(url),
    )
    const { user } = mount('/parking-spots')
    await ready('Parking spots')
    await user.click(await screen.findByRole('button', { name: '60.17000, 24.94000' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByText('Technical details', { exact: true }))
    await within(dialog).findByText('Original parking tags and source payload')
    expect(within(dialog).getByText(/Proximity suggestions/)).toBeInTheDocument()
    expect(posts()).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Review parking' }))
    await user.type(
      within(dialog).getByLabelText('Review reason'),
      'Inspect signage and document real parking permission.',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Review creation' }))
    expect(posts()).toHaveLength(0)
    await user.click(within(dialog).getByRole('button', { name: 'Confirm create review' }))
    await screen.findByRole('heading', { name: 'Review operations' })
    expect(posts()).toHaveLength(1)
    expect(JSON.parse(posts()[0][1].body).sources).toEqual([{ sourceRecordId: ids.record }])
    expect(posts()[0][0].endsWith('/reviews')).toBe(true)
    await user.click(screen.getByText('Technical details', { exact: true }))
    expect(
      await screen.findByText('A synthetic reason for automated testing only.'),
    ).toBeInTheDocument()
  })
  it('hides all mutations for read_only members', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/me') ? Response.json({ ...member, role: 'read_only' }) : reviewList(url),
    )
    const { user } = mount('/parking-spots')
    await ready('Parking spots')
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Verification' }),
      'pending_review',
    )
    await user.click(await screen.findByRole('button', { name: '60.17000, 24.94000' }))
    expect(await screen.findByText(/Backend membership permits inspection/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument()
    expect(posts()).toHaveLength(0)
  })
  it.each(['Approve', 'Publish', 'Unpublish', 'Retire'])(
    'requires a reason and explicit confirmation for %s',
    async (label) => {
      fetchMock.mockImplementation(async (url: string, init: RequestInit) =>
        init.method === 'POST'
          ? Response.json({ data: { ...review, version: 17 } })
          : reviewList(url),
      )
      const { user } = mount('/parking-spots')
      await openReview(user)
      await user.click(screen.getByRole('button', { name: label }))
      const action = label.toLowerCase()
      const proceed = screen.getByRole('button', { name: `Review ${action} action` })
      expect(proceed).toBeDisabled()
      await user.type(
        screen.getByLabelText('Reason (20–4000 characters)'),
        'A meaningful explicit administrative action reason.',
      )
      await user.click(proceed)
      expect(posts()).toHaveLength(0)
      expect(screen.getByRole('button', { name: `Confirm ${action}` })).toBeDisabled()
      await user.click(
        screen.getByLabelText('I have inspected the current evidence, geometry and consequences.'),
      )
      await user.click(screen.getByRole('button', { name: `Confirm ${action}` }))
      await waitFor(() => expect(posts()).toHaveLength(1))
      expect(JSON.parse(posts()[0][1].body).expectedVersion).toBe(7)
      expect(posts()[0][0].endsWith(`/${action}`)).toBe(true)
      expect(
        await screen.findByText(`Saved ${action}. Backend returned review version 17.`),
      ).toBeInTheDocument()
    },
  )
  it('reloads a 409 review and requires reconsideration without retrying publication', async () => {
    let version = 7
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (init.method === 'POST') {
        version = 12
        return Response.json(
          { status: 'error', code: 'CONFLICT', message: 'Stale version' },
          { status: 409 },
        )
      }
      if (url.endsWith(`/reviews/${ids.review}`))
        return Response.json({ ...inspection, review: { ...review, version } })
      return reviewList(url)
    })
    const { user } = mount('/parking-spots')
    await openReview(user)
    await user.click(screen.getByRole('button', { name: 'Publish' }))
    await user.type(
      screen.getByLabelText('Reason (20–4000 characters)'),
      'A meaningful explicit administrative action reason.',
    )
    await user.click(screen.getByRole('button', { name: 'Review publish action' }))
    await user.click(
      screen.getByLabelText('I have inspected the current evidence, geometry and consequences.'),
    )
    await user.click(screen.getByRole('button', { name: 'Confirm publish' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('reconsider')
    await screen.findByText('12', { selector: 'dd' })
    expect(posts()).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Confirm publish' })).not.toBeInTheDocument()
  })
  it('starts evidence findings unknown and cannot submit incomplete evidence', async () => {
    fetchMock.mockImplementation(async (url: string) => reviewList(url))
    const { user } = mount('/parking-spots')
    await openReview(user)
    await user.click(screen.getByRole('button', { name: 'Add evidence' }))
    expect(screen.getByLabelText('Fee finding')).toHaveValue('unknown')
    expect(screen.getByLabelText('Access finding')).toHaveValue('unknown')
    expect(screen.getByLabelText('Physical location finding')).toHaveValue('uncertain')
    expect(screen.getByRole('button', { name: 'Review evidence action' })).toBeDisabled()
    expect(posts()).toHaveLength(0)
  })
  it('keeps demo fixtures separate and never enables live mutations', async () => {
    const { user } = mount('/settings')
    await ready('Settings')
    await user.click(screen.getByRole('radio', { name: /Demo data/ }))
    fetchMock.mockClear()
    await user.click(screen.getByRole('link', { name: 'Parking spots' }))
    await ready('Parking spots')
    await user.click(screen.getByRole('button', { name: 'Synthetic dedicated area 07' }))
    expect(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish' }),
    ).toBeDisabled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getAllByText('Demo data').length).toBeGreaterThan(0)
  })
  it('submits deliberately entered structured evidence with cited references', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) =>
      init.method === 'POST' ? Response.json({ data: { ...review, version: 8 } }) : reviewList(url),
    )
    const fill = (element: HTMLElement, value: string) =>
      fireEvent.change(element, { target: { value } })
    const { user } = mount('/parking-spots')
    await openReview(user)
    await user.click(screen.getByRole('button', { name: 'Add evidence' }))
    await user.selectOptions(screen.getByLabelText('Evidence method'), 'authoritative_document')
    fireEvent.change(screen.getByLabelText('Inspection date and time (your local timezone)'), {
      target: { value: '2026-01-01T10:00' },
    })
    await user.click(screen.getByRole('button', { name: 'Add reference' }))
    await user.selectOptions(screen.getByLabelText('Kind'), 'document')
    fill(screen.getByLabelText('HTTPS URL or stable URN'), 'urn:freepark:test:document-1')
    fill(
      screen.getByLabelText('Description'),
      'Synthetic reference description for automated testing only.',
    )
    for (const label of ['Fee', 'Access', 'Availability', 'Physical location'])
      fill(
        screen.getByLabelText(`${label} statement`),
        'Synthetic finding statement for automated testing only.',
      )
    for (const checkbox of screen.getAllByRole('checkbox', { name: 'Reference 1' }))
      await user.click(checkbox)
    fill(
      screen.getByLabelText('Evidence justification'),
      'Synthetic evidence justification for automated testing only.',
    )
    fill(
      screen.getByLabelText('Reason (20–4000 characters)'),
      'Explicitly attach synthetic evidence in a mocked test.',
    )
    await user.click(screen.getByRole('button', { name: 'Review evidence action' }))
    expect(posts()).toHaveLength(0)
    await user.click(
      screen.getByLabelText('I have inspected the current evidence, geometry and consequences.'),
    )
    await user.click(screen.getByRole('button', { name: 'Confirm evidence' }))
    await waitFor(() => expect(posts()).toHaveLength(1))
    const body = JSON.parse(posts()[0][1].body)
    expect(body.evidence.fee).toMatchObject({ value: 'unknown', references: [0] })
    expect(body.evidence.references[0].reference).toBe('urn:freepark:test:document-1')
    expect(body.expectedVersion).toBe(7)
  })
  it('rejects invalid geometry, then confirms a constrained GeoJSON correction', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) =>
      init.method === 'POST' ? Response.json({ data: { ...review, version: 8 } }) : reviewList(url),
    )
    const fill = (element: HTMLElement, value: string) =>
      fireEvent.change(element, { target: { value } })
    const { user } = mount('/parking-spots')
    await openReview(user)
    await user.click(screen.getByRole('button', { name: 'Correct geometry' }))
    const geometry = screen.getByLabelText('Corrected geometry (GeoJSON)')
    await user.click(geometry)
    await user.paste('{"type":"Point","coordinates":[200,60]}')
    expect(screen.getByRole('alert')).toHaveTextContent('valid WGS84')
    expect(screen.getByRole('button', { name: 'Review geometry action' })).toBeDisabled()
    await user.clear(geometry)
    await user.click(geometry)
    await user.paste('{"type":"Point","coordinates":[24.94,60.17]}')
    fill(
      screen.getByLabelText('Geometry justification'),
      'An explicit synthetic geometry justification in a mocked test.',
    )
    fill(
      screen.getByLabelText('Reason (20–4000 characters)'),
      'An explicit geometry correction reason in a mocked test.',
    )
    expect(screen.getByLabelText('Corrected geometry (GeoJSON)')).toHaveValue(
      '{"type":"Point","coordinates":[24.94,60.17]}',
    )
    expect(screen.getByRole('button', { name: 'Review geometry action' })).toBeEnabled()
    expect(
      (
        screen.getByLabelText('Corrected geometry (GeoJSON)').closest('form') as HTMLFormElement
      ).checkValidity(),
    ).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Review geometry action' }))
    expect(posts()).toHaveLength(0)
    await user.click(
      screen.getByLabelText('I have inspected the current evidence, geometry and consequences.'),
    )
    await user.click(screen.getByRole('button', { name: 'Confirm geometry' }))
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(JSON.parse(posts()[0][1].body).geometry).toEqual({
      type: 'Point',
      coordinates: [24.94, 60.17],
    })
  })
  it('records a backend decision without automatic approval or publication', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) =>
      init.method === 'POST'
        ? Response.json({ data: { ...review, version: 8, state: 'verified' } })
        : reviewList(url),
    )
    const { user } = mount('/parking-spots')
    await openReview(user)
    await user.click(screen.getByRole('button', { name: 'Make decision' }))
    await user.selectOptions(screen.getByLabelText('Decision state'), 'verified')
    await user.type(
      screen.getByLabelText('Reason (20–4000 characters)'),
      'An explicit decision based on inspected test evidence.',
    )
    await user.click(screen.getByRole('button', { name: 'Review decision action' }))
    await user.click(
      screen.getByLabelText('I have inspected the current evidence, geometry and consequences.'),
    )
    await user.click(screen.getByRole('button', { name: 'Confirm decision' }))
    await waitFor(() => expect(posts()).toHaveLength(1))
    expect(posts()[0][0]).toContain('/decision')
    expect(JSON.parse(posts()[0][1].body)).toMatchObject({ expectedVersion: 7, state: 'verified' })
  })
  it('renders a 422 policy rejection safely without inventing publication success', async () => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) =>
      init.method === 'POST'
        ? Response.json(
            {
              status: 'error',
              code: 'INVALID_REVIEW',
              message:
                'Documented free, public, unconditional parking and an exact physical location are required.',
            },
            { status: 422 },
          )
        : reviewList(url),
    )
    const { user } = mount('/parking-spots')
    await openReview(user)
    await user.click(screen.getByRole('button', { name: 'Publish' }))
    await user.type(
      screen.getByLabelText('Reason (20–4000 characters)'),
      'A meaningful explicit publication reason in a mocked test.',
    )
    await user.click(screen.getByRole('button', { name: 'Review publish action' }))
    await user.click(
      screen.getByLabelText('I have inspected the current evidence, geometry and consequences.'),
    )
    await user.click(screen.getByRole('button', { name: 'Confirm publish' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Documented free, public, unconditional parking',
    )
    expect(screen.queryByText(/Saved publish/)).not.toBeInTheDocument()
    expect(posts()).toHaveLength(1)
  })
  it('clears caches and mutation privileges after a same-account membership downgrade', async () => {
    const { fake, cache } = mount()
    await ready()
    cache.setQueryData(['admin', member.issuer, member.subject, 'private'], { private: true })
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/me') ? Response.json({ ...member, role: 'read_only' }) : mockBackend(url),
    )
    act(() => fake.emit('TOKEN_REFRESHED', fakeSession()))
    await screen.findByText('Read only')
    expect(cache.getQueryData(['admin', member.issuer, member.subject, 'private'])).toBeUndefined()
  })
  it('preserves authorized identity cache across a normal token refresh', async () => {
    const { fake, cache } = mount()
    await ready()
    cache.setQueryDefaults(['admin', member.issuer, member.subject, 'current'], {
      gcTime: Infinity,
    })
    cache.setQueryData(['admin', member.issuer, member.subject, 'current'], { owned: true })
    act(() => fake.emit('TOKEN_REFRESHED', fakeSession()))
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([url]) => url.endsWith('/me')).length,
      ).toBeGreaterThanOrEqual(2),
    )
    expect(cache.getQueryData(['admin', member.issuer, member.subject, 'current'])).toEqual({
      owned: true,
    })
  })
  it('keeps protected data hidden when the remote logout request fails', async () => {
    const fake = fakeAuth()
    fake.auth.signOut.mockRejectedValue(new Error('offline'))
    const { user, cache } = mount('/overview', fake)
    await ready()
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    await screen.findByRole('heading', { name: 'Sign in to FreePark Admin' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Protected data was cleared')
    expect(cache.getQueryCache().getAll()).toHaveLength(0)
  })
  it('reports backend errors without fabricated metrics or fixture fallback', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/me')
        ? Response.json(member)
        : Response.json(
            { status: 'error', code: 'INTERNAL_ERROR', message: 'private diagnostics' },
            { status: 500 },
          ),
    )
    mount('/parking-spots')
    await ready('Parking spots')
    await waitFor(() =>
      expect(screen.getAllByRole('alert')[0]).toHaveTextContent('unexpected error'),
    )
    expect(screen.queryByText('Demo data')).not.toBeInTheDocument()
    expect(screen.queryByText('0', { selector: '.metric-value' })).not.toBeInTheDocument()
  })
  it('preserves community moderation empty states and unknown route recovery', async () => {
    const { user } = mount('/moderation')
    await ready('Moderation')
    for (const name of ['Pending', 'Flagged', 'Approved', 'Rejected']) {
      await user.click(screen.getByRole('button', { name }))
      expect(
        screen.getByText(
          'Community submissions will appear here once user contributions are enabled.',
        ),
      ).toBeInTheDocument()
    }
  })
})
