import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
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
  await user.click(screen.getByRole('button', { name: 'Under review' }))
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
  it('shows three scoped metrics and requires an explicit advanced choice for unknown imports', async () => {
    workingSetBackend()
    const original = fetchMock.getMockImplementation()!
    const unknownId = '30000000-0000-4000-8000-000000000099'
    const unknown = {
      ...candidate,
      id: unknownId,
      source_record_id: unknownId,
      eligibility: 'needs_review',
      evidence: { fee: 'unknown', access: 'unknown' },
    }
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      const u = new URL(url)
      if (
        u.pathname.endsWith('/candidates') &&
        u.searchParams.get('eligibility') === 'needs_review'
      )
        return Response.json(page([unknown]))
      if (u.pathname.endsWith(`/candidates/osm_dedicated/${unknownId}`))
        return Response.json({
          kind: unknown.kind,
          id: unknownId,
          observations: [],
          evidence: {
            ...evidenceRow,
            id: unknownId,
            raw_data: { tags: { 'addr:street': 'Unconfirmed Street' } },
            dedicated_classification: unknown.evidence,
          },
        })
      return original(url, init)
    })
    const { user } = mount('/parking-spots')
    await ready('Parking spots')
    await screen.findByRole('button', { name: 'Test Street 1, Helsinki' })
    const summary = screen.getByRole('region', { name: 'Parking summary' })
    expect(summary.querySelectorAll('.metric')).toHaveLength(3)
    expect(within(summary).getByText('Potentially free').closest('.metric')).toHaveTextContent('14')
    expect(within(summary).getByText('Under review').closest('.metric')).toHaveTextContent('3')
    expect(within(summary).getByText('Published').closest('.metric')).toHaveTextContent('2')
    expect(screen.queryByText(/Matching candidates/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Candidates' })).not.toBeInTheDocument()
    expect(
      screen.getByRole('combobox', { name: 'Browse candidates' }).closest('details'),
    ).not.toHaveAttribute('open')
    expect(fetchMock.mock.calls.some(([url]) => url.includes('eligibility=needs_review'))).toBe(
      false,
    )
    await user.click(screen.getByText('Advanced filters'))
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Browse candidates' }),
      'needs_review',
    )
    await screen.findByRole('button', { name: 'Unconfirmed Street' })
    expect(
      screen.getByText(
        'Unknown imported records. These locations have not been classified as free.',
      ),
    ).toBeInTheDocument()
    expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(1)
    expect(within(summary).getByText('Potentially free').closest('.metric')).toHaveTextContent('14')
  })
  it('shows unavailable metrics instead of inventory totals or invented zeroes when counts fail', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('/candidates?') || url.endsWith('/dashboard')
        ? Response.json({ status: 'error' }, { status: 500 })
        : mockBackend(url),
    )
    mount('/parking-spots')
    await ready('Parking spots')
    const summary = screen.getByRole('region', { name: 'Parking summary' })
    await waitFor(() => expect(within(summary).getAllByText('Unavailable')).toHaveLength(3))
    expect(
      Array.from(summary.querySelectorAll('.metric-value'), (node) => node.textContent),
    ).toEqual(['—', '—', '—'])
  })
  it('reuses saved evidence with a confirmation and publish click, without retyping notes', async () => {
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
    expect(quick.getByLabelText('Publication note (optional)')).toHaveValue('')
    expect(quick.queryByLabelText('Photo URL or stable reference')).not.toBeInTheDocument()
    await user.click(quick.getByLabelText(/^I have checked the saved evidence and exact geometry/))
    await user.click(quick.getByRole('button', { name: 'Verify, approve & publish' }))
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
    await screen.findByLabelText('Publication note (optional)')
    expect(
      screen.queryByText(
        'Published. This parking location is now available through public search.',
      ),
    ).not.toBeInTheDocument()
  })
  it('publishes from one compact evidence form with one explicit publication intent', async () => {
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
    const publish = quick.getByRole('button', { name: 'Verify, approve & publish' })
    expect(publish).toBeDisabled()
    await user.type(
      quick.getByLabelText('Photo URL or stable reference'),
      'https://example.invalid/inspected-sign.jpg',
    )
    const note =
      'Mocked inspection notes documenting fee, public access, restrictions and exact location.'
    await user.type(quick.getByLabelText('Inspection notes'), note)
    expect(publish).toBeDisabled()
    expect(posts()).toHaveLength(0)
    await user.click(quick.getByLabelText(/^I checked the cited evidence and exact geometry/))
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
    expect(body.evidence.fee.statement).toBe(note)
    expect(body.evidence.access.statement).toBe(note)
    expect(body.evidence.references[0].reference).toBe('https://example.invalid/inspected-sign.jpg')
    expect(posts().every(([, init]) => JSON.parse(init.body).reason === note)).toBe(true)
  })
  it('starts with ten mapped claims, preserves removals on reload and replenishes explicitly', async () => {
    workingSetBackend()
    let mounted = mount('/parking-spots')
    await ready('Parking spots')
    await mounted.user.click(screen.getByText('Advanced filters'))
    await mounted.user.selectOptions(
      screen.getByRole('combobox', { name: 'Browse candidates' }),
      'shortlist',
    )
    await waitFor(() =>
      expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(10),
    )
    await screen.findByRole('button', { name: 'Test Street 1, Helsinki' })
    const before = Array.from(document.querySelectorAll('tr[data-candidate-key]'), (row) =>
      row.getAttribute('data-candidate-key'),
    )
    const first = document.querySelector('tr[data-candidate-key]')!
    const removed = first.getAttribute('data-candidate-key')!
    await mounted.user.click(
      within(first as HTMLElement).getByRole('button', { name: /Remove .* from shortlist/ }),
    )
    await waitFor(() => expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(9))
    expect(posts()).toHaveLength(0)
    mounted.unmount()
    mounted = mount('/parking-spots')
    await ready('Parking spots')
    await mounted.user.click(screen.getByText('Advanced filters'))
    await mounted.user.selectOptions(
      screen.getByRole('combobox', { name: 'Browse candidates' }),
      'shortlist',
    )
    await waitFor(() => expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(9))
    expect(
      Array.from(document.querySelectorAll('tr[data-candidate-key]'), (row) =>
        row.getAttribute('data-candidate-key'),
      ),
    ).toEqual(before.filter((key) => key !== removed))
    await mounted.user.click(screen.getByRole('button', { name: 'Replenish shortlist' }))
    await waitFor(() =>
      expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(10),
    )
    expect(document.querySelector(`tr[data-candidate-key="${removed}"]`)).not.toBeInTheDocument()
    expect(posts()).toHaveLength(0)
  })
  it('keeps a removal made while replenishment is in flight after reload', async () => {
    workingSetBackend()
    let mounted = mount('/parking-spots')
    await ready('Parking spots')
    await mounted.user.click(screen.getByText('Advanced filters'))
    await mounted.user.selectOptions(
      screen.getByRole('combobox', { name: 'Browse candidates' }),
      'shortlist',
    )
    await screen.findByRole('button', { name: 'Test Street 1, Helsinki' })
    const removeFirst = async () => {
      const row = document.querySelector('tr[data-candidate-key]')!
      const key = row.getAttribute('data-candidate-key')!
      await mounted.user.click(
        within(row as HTMLElement).getByRole('button', { name: /Remove .* from shortlist/ }),
      )
      return key
    }
    await removeFirst()
    const original = fetchMock.getMockImplementation()!
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    let waiting = 0
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (new URL(url).pathname.endsWith('/candidates')) {
        waiting++
        await pending
      }
      return original(url, init)
    })
    await mounted.user.click(screen.getByRole('button', { name: 'Replenish shortlist' }))
    await waitFor(() => expect(waiting).toBeGreaterThan(0))
    const removed = await removeFirst()
    await act(async () => {
      release()
    })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Replenish shortlist' })).toBeEnabled(),
    )
    mounted.unmount()
    mounted = mount('/parking-spots')
    await ready('Parking spots')
    await mounted.user.click(screen.getByText('Advanced filters'))
    await mounted.user.selectOptions(
      screen.getByRole('combobox', { name: 'Browse candidates' }),
      'shortlist',
    )
    await waitFor(() => expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(9))
    expect(document.querySelector(`tr[data-candidate-key="${removed}"]`)).not.toBeInTheDocument()
    expect(posts()).toHaveLength(0)
  })
  it('filters only the loaded shortlist by known duration and connects map selection to details', async () => {
    workingSetBackend()
    const mounted = mount('/parking-spots')
    const { user } = mounted
    await ready('Parking spots')
    await mounted.user.click(screen.getByText('Advanced filters'))
    await mounted.user.selectOptions(
      screen.getByRole('combobox', { name: 'Browse candidates' }),
      'shortlist',
    )
    await screen.findByRole('button', { name: 'Test Street 1, Helsinki' })
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Free parking duration (loaded results only)' }),
      '120',
    )
    await waitFor(() =>
      expect(document.querySelectorAll('tr[data-candidate-key]').length).toBeGreaterThan(0),
    )
    for (const row of document.querySelectorAll('tr[data-candidate-key]'))
      expect(row.querySelectorAll('td')[1]).not.toHaveTextContent('Unknown')
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Free parking duration (loaded results only)' }),
      'any',
    )
    await user.click(screen.getByRole('button', { name: 'Select first mapped source' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { name: 'Location and claimed parking rules' }),
    ).toBeInTheDocument()
  })
  it('remembers a started review and keeps formal rejection separate from source data', async () => {
    workingSetBackend()
    let mounted = mount('/parking-spots')
    await ready('Parking spots')
    await mounted.user.click(screen.getByText('Advanced filters'))
    await mounted.user.selectOptions(
      screen.getByRole('combobox', { name: 'Browse candidates' }),
      'shortlist',
    )
    await screen.findByRole('button', { name: 'Test Street 1, Helsinki' })
    const first = document.querySelector('tr[data-candidate-key]') as HTMLElement
    const key = first.getAttribute('data-candidate-key')!
    await mounted.user.click(within(first).getByRole('button', { name: 'Review & publish' }))
    await mounted.user.click(screen.getByRole('button', { name: 'Start review' }))
    await mounted.user.type(
      await screen.findByLabelText('Review reason'),
      'Inspect genuine signs and confirm whether parking is actually free.',
    )
    await mounted.user.click(screen.getByRole('button', { name: 'Review creation' }))
    await mounted.user.click(screen.getByRole('button', { name: 'Confirm create review' }))
    await screen.findByRole('heading', { name: 'Review operations' })
    mounted.unmount()
    mounted = mount('/parking-spots')
    await ready('Parking spots')
    await mounted.user.click(screen.getByText('Advanced filters'))
    await mounted.user.selectOptions(
      screen.getByRole('combobox', { name: 'Browse candidates' }),
      'shortlist',
    )
    const resume = await screen.findAllByRole('button', { name: 'Resume review' })
    await mounted.user.click(resume[0])
    await screen.findByRole('heading', { name: 'Review operations' })
    await mounted.user.click(screen.getByRole('button', { name: 'Reject candidate' }))
    expect(screen.getByLabelText('Decision state')).toHaveValue('rejected')
    await mounted.user.type(
      screen.getByLabelText('Reason (20–4000 characters)'),
      'Inspected signs require payment; source claim is unsuitable.',
    )
    await mounted.user.click(screen.getByRole('button', { name: 'Review decision action' }))
    await mounted.user.click(
      screen.getByLabelText('I have inspected the current evidence, geometry and consequences.'),
    )
    await mounted.user.click(screen.getByRole('button', { name: 'Confirm decision' }))
    await waitFor(() =>
      expect(document.querySelector(`tr[data-candidate-key="${key}"]`)).not.toBeInTheDocument(),
    )
    expect(JSON.parse(posts().at(-1)![1].body).state).toBe('rejected')
    expect(workingPool[0].eligibility).toBe('free_candidate')
    expect(
      fetchMock.mock.calls.every(([, init]) => !['PUT', 'PATCH', 'DELETE'].includes(init.method)),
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
  it('defaults to all 425 free candidates and pages beyond the saved shortlist', async () => {
    const inventory = Array.from({ length: 425 }, (_, index) => ({
      ...candidate,
      id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
      source_record_id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
    }))
    fetchMock.mockImplementation(async (url: string) => {
      const u = new URL(url)
      if (u.pathname.endsWith('/candidates')) {
        expect(u.searchParams.get('eligibility')).toBe('free_candidate')
        expect(u.searchParams.has('bbox')).toBe(false)
        const offset = Number(u.searchParams.get('offset'))
        const limit = Number(u.searchParams.get('limit'))
        return Response.json(
          page(inventory.slice(offset, offset + limit), offset, inventory.length, limit),
        )
      }
      const row = inventory.find((item) => u.pathname.endsWith(`/osm_dedicated/${item.id}`))
      if (row)
        return Response.json({
          kind: row.kind,
          id: row.id,
          observations: [],
          evidence: { ...evidenceRow, id: row.id },
        })
      return mockBackend(url)
    })
    const { user } = mount('/parking-spots')
    await ready('Parking spots')
    await waitFor(() =>
      expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(25),
    )
    const summary = screen.getByRole('region', { name: 'Parking summary' })
    expect(within(summary).getByText('Potentially free').closest('.metric')).toHaveTextContent(
      '425',
    )
    expect(
      screen.getByText('425 matching free candidates \u00b7 25 shown on this page'),
    ).toBeInTheDocument()
    expect(screen.getByText('Page 1 of 17')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Replenish shortlist' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() =>
      expect(document.querySelector('tr[data-candidate-key]')).toHaveAttribute(
        'data-candidate-key',
        `osm_dedicated:${inventory[25].id}`,
      ),
    )
    expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(25)
    expect(screen.getByText('Page 2 of 17')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Previous page' }))
    await waitFor(() =>
      expect(document.querySelector('tr[data-candidate-key]')).toHaveAttribute(
        'data-candidate-key',
        `osm_dedicated:${inventory[0].id}`,
      ),
    )
    expect(posts()).toHaveLength(0)
  })
  it('uses bounded server candidate pages and distinguishes same id by kind', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.includes('/candidates?')
        ? Response.json(
            page(
              [{ ...candidate }, { ...candidate, kind: 'city' }],
              Number(new URL(url).searchParams.get('offset')),
              30,
              10,
            ),
          )
        : mockBackend(url),
    )
    const { user } = mount('/parking-spots')
    await ready('Parking spots')
    await user.click(screen.getByText('Advanced filters'))
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Browse candidates' }),
      'free_candidate',
    )
    expect(
      (await screen.findAllByRole('button', { name: '60.17000, 24.94000' }))[0],
    ).toBeInTheDocument()
    expect(document.querySelectorAll('tr[data-candidate-key]')).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) => url.includes('/candidates?') && url.includes('offset=25'),
        ),
      ).toBe(true),
    )
    expect(screen.queryByRole('textbox', { name: 'Search candidates' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Sort candidates' })).not.toBeInTheDocument()
  })
  it('maps status tabs to supported backend eligibility filters', async () => {
    const { user } = mount('/parking-spots')
    await ready('Parking spots')
    await user.click(screen.getByRole('button', { name: 'Under review' }))
    for (const eligibility of [
      'pending_review',
      'needs_more_evidence',
      'recheck_required',
      'verified',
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
    await user.click(screen.getByRole('button', { name: 'Published' }))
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
    await user.click(within(dialog).getByRole('button', { name: 'Start review' }))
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
    await user.click(screen.getByRole('button', { name: 'Under review' }))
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
    expect(await screen.findByRole('alert')).toHaveTextContent('unexpected error')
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
