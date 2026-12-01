import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { ErrorState } from './index'

const meta = {
  component: ErrorState,
  tags: ['ai-generated'],
  args: { message: 'Cannot reach the public API. Check the backend connection.', onRetry: fn() },
} satisfies Meta<typeof ErrorState>
export default meta
type Story = StoryObj<typeof meta>

export const Retryable: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(args.message)
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }))
    await expect(args.onRetry).toHaveBeenCalledOnce()
  },
}
export const WithoutRetry: Story = { args: { onRetry: undefined } }
export const InvalidContract: Story = {
  args: { message: 'The API response did not match the published parking contract.' },
}
