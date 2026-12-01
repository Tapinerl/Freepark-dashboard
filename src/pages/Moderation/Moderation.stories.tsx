import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import Moderation from './Moderation'

const meta = {
  component: Moderation,
  tags: ['ai-generated'],
  parameters: { layout: 'padded', route: '/moderation' },
} satisfies Meta<typeof Moderation>
export default meta
type Story = StoryObj<typeof meta>

export const Pending: Story = {}
export const Flagged: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Flagged' }))
    await expect(canvas.getByRole('button', { name: 'Flagged' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(
      canvas.getByRole('table', { name: 'Flagged community submissions' }),
    ).toHaveTextContent('No flagged submissions')
    await expect(canvas.getByRole('button', { name: 'Review submission' })).toBeDisabled()
  },
}
export const Approved: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Approved' }))
    await expect(
      canvas.getByRole('table', { name: 'Approved community submissions' }),
    ).toHaveTextContent('No approved submissions')
  },
}
