import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { http, HttpResponse } from 'msw'
import { apiUrls } from '../../../.storybook/msw-handlers'
import Overview from './Overview'

const meta = {
  component: Overview,
  tags: ['ai-generated'],
  parameters: { layout: 'padded', route: '/overview' },
} satisfies Meta<typeof Overview>
export default meta
type Story = StoryObj<typeof meta>

export const PublishedLocations: Story = {
  play: async ({ canvas, userEvent }) => {
    // The real map is lazy-loaded; allow its first module load on a cold test run.
    await expect(
      await canvas.findByText(/1 published location · 5 km search area/, {}, { timeout: 10000 }),
    ).toBeVisible()
    await expect(await canvas.findByText(/2 geometry issues/)).toBeVisible()
    await expect(await canvas.findByText('Admin API responding')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Show coverage view' }))
    await expect(canvas.getByRole('button', { name: 'Show published locations' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(canvas.getByText('Coverage analysis is not available yet')).toBeVisible()
  },
}
export const EmptyInventory: Story = {
  beforeEach({ msw }) {
    msw.use(
      http.get(apiUrls.published, () =>
        HttpResponse.json({
          scope: 'published',
          data: [],
          pagination: { limit: 25, offset: 0, total: 0 },
        }),
      ),
    )
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/0 published locations · 5 km search area/)).toBeVisible()
  },
}
export const PublicApiUnavailable: Story = {
  beforeEach({ msw }) {
    msw.use(http.get(apiUrls.published, () => new HttpResponse(null, { status: 503 })))
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Published locations could not be loaded')).toBeVisible()
  },
}
