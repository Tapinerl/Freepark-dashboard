import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { WorkspaceProvider } from './Workspace'
import { emptyPublicResponse, publicFixture } from '../test/publicFixture'
vi.mock('../components/maps/MapView', () => ({ default: () => <div aria-label="Helsinki map" /> }))
const fetchMock = vi.fn()
beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(
    async (url: string) =>
      new Response(
        JSON.stringify(url.endsWith('/health') ? { status: 'ok' } : emptyPublicResponse),
        { status: 200 },
      ),
  )
  vi.stubGlobal('fetch', fetchMock)
})
function mount(path = '/overview') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <WorkspaceProvider>
          <App />
        </WorkspaceProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
describe('dashboard workflows', () => {
  it('routes all sidebar items and updates the active navigation', async () => {
    mount()
    const user = userEvent.setup()
    const navigation = screen.getByRole('navigation', { name: 'Main navigation' })
    for (const name of [
      'Moderation',
      'Parking spots',
      'Analytics',
      'Data sources',
      'Settings',
      'Overview',
    ]) {
      const link = within(navigation).getByRole('link', { name })
      await user.click(link)
      expect(screen.getByRole('heading', { level: 1, name })).toBeInTheDocument()
      expect(link).toHaveAttribute('aria-current', 'page')
    }
    expect(screen.getByRole('button', { name: 'Log out' })).toBeDisabled()
    expect(screen.getByText('Authentication is not configured.')).toBeInTheDocument()
  })
  it('shows returned zero only for the geographic public count and never Figma sample metrics', async () => {
    mount()
    await waitFor(() =>
      expect(screen.getByText('0', { selector: '.metric-value' })).toBeInTheDocument(),
    )
    expect(screen.getAllByText('—', { selector: '.metric-value' })).toHaveLength(3)
    expect(screen.queryByText('1,248')).not.toBeInTheDocument()
    expect(screen.queryByText('84%')).not.toBeInTheDocument()
    expect(screen.queryByText('23,384')).not.toBeInTheDocument()
    expect(screen.getByText('No moderation activity yet.')).toBeInTheDocument()
  })
  it('keeps live candidate data unavailable, exposes fixtures only after explicit opt-in, and supports a drawer', async () => {
    mount('/parking-spots')
    const user = userEvent.setup()
    expect(screen.getByText('Candidate inspection is not connected')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Synthetic dedicated area 01' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Explore with demo data' }))
    expect(screen.getAllByText('Demo data').length).toBeGreaterThan(0)
    expect(screen.getByText('1–10 of 11 fixtures')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('11–11 of 11 fixtures')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Previous page' }))
    await user.click(screen.getByRole('button', { name: 'Synthetic dedicated area 01' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('fixture:osm:1')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Publish' })).toBeDisabled()
    expect(
      within(dialog).queryByText('Not provided · not assumed unlimited'),
    ).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Close details' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Search candidates' }), 'no such location')
    expect(screen.getByText('No candidates match these filters')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Return to live data' }))
    expect(screen.getByText('Candidate inspection is not connected')).toBeInTheDocument()
    expect(screen.queryByText('Demo data')).not.toBeInTheDocument()
  })
  it('hides live detail facts if publication can no longer be confirmed', async () => {
    fetchMock.mockImplementation(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes(publicFixture.id)
              ? {}
              : {
                  ...emptyPublicResponse,
                  data: [publicFixture],
                  pagination: { limit: 10, offset: 0, total: 1 },
                },
          ),
          { status: url.includes(publicFixture.id) ? 404 : 200 },
        ),
    )
    mount('/parking-spots')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Published' }))
    await user.click(await screen.findByRole('button', { name: 'Parking bfe5bffe' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('may no longer be public')
    expect(
      within(screen.getByRole('dialog')).queryByRole('heading', { name: 'Source evidence' }),
    ).not.toBeInTheDocument()
  })
  it('shows API errors without changing data mode or fabricating a zero count', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 503 }))
    mount('/parking-spots')
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Published' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('HTTP 503')
    expect(screen.queryByText('Demo data')).not.toBeInTheDocument()
    expect(screen.getAllByText('—', { selector: '.metric-value' })).toHaveLength(4)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
  it('renders the actual community empty state for every status', async () => {
    mount('/moderation')
    const user = userEvent.setup()
    for (const status of ['Flagged', 'Approved', 'Rejected', 'Pending']) {
      await user.click(screen.getByRole('button', { name: status }))
      expect(
        screen.getByText(
          'Community submissions will appear here once user contributions are enabled.',
        ),
      ).toBeInTheDocument()
    }
  })
  it('uses no backend requests in demo mode and persists only browser preferences', async () => {
    mount('/settings')
    const user = userEvent.setup()
    await user.click(screen.getByRole('radio', { name: /Demo data/ }))
    fetchMock.mockClear()
    await user.click(screen.getByRole('link', { name: 'Overview' }))
    await user.click(screen.getByRole('link', { name: 'Data sources' }))
    expect(fetchMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('link', { name: 'Settings' }))
    await user.click(screen.getByRole('switch', { name: /Compact table density/ }))
    expect(localStorage.getItem('freepark:compact')).toBe('true')
    await user.click(screen.getByRole('button', { name: 'Reset interface preferences' }))
    await user.click(screen.getByRole('button', { name: 'Reset preferences' }))
    expect(screen.getByRole('switch')).not.toBeChecked()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('has a useful unknown-route page', () => {
    mount('/missing')
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
  })
})
