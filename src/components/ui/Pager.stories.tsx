import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { Pager } from './index'

const meta = {
  component: Pager,
  tags: ['ai-generated'],
  args: { offset: 0, total: 67, limit: 25, onChange: fn() },
} satisfies Meta<typeof Pager>
export default meta
type Story = StoryObj<typeof meta>

export const FirstPage: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByRole('button', { name: 'Previous page' })).toBeDisabled()
    await userEvent.click(canvas.getByRole('button', { name: 'Next page' }))
    await expect(args.onChange).toHaveBeenCalledWith(25)
  },
}
export const MiddlePage: Story = { args: { offset: 25 } }
export const LastPage: Story = { args: { offset: 50 } }
export const Empty: Story = { args: { total: 0 } }
export const Busy: Story = { args: { offset: 25, busy: true } }
