import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { Tabs } from './index'

const meta = {
  component: Tabs,
  tags: ['ai-generated'],
  args: {
    options: ['Pending', 'Flagged', 'Approved', 'Rejected'],
    value: 'Pending',
    label: 'Submission status',
    onChange: fn(),
  },
} satisfies Meta<typeof Tabs>
export default meta
type Story = StoryObj<typeof meta>

export const Pending: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('button', { name: 'Pending' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(canvas.getByRole('button', { name: 'Flagged' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await userEvent.click(canvas.getByRole('button', { name: 'Flagged' }))
    await expect(args.onChange).toHaveBeenCalledWith('Flagged')
  },
}
export const Flagged: Story = { args: { value: 'Flagged' } }
export const Approved: Story = { args: { value: 'Approved' } }
