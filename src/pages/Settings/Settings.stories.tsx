import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor } from 'storybook/test'
import Settings from './Settings'

const meta = {
  component: Settings,
  tags: ['ai-generated'],
  parameters: { layout: 'padded', route: '/settings' },
} satisfies Meta<typeof Settings>
export default meta
type Story = StoryObj<typeof meta>

export const Authenticated: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Connected')).toBeVisible()
    await expect(canvas.getByText('Authorized by /me')).toBeVisible()
    await expect(canvas.getByText('reviewer@storybook.invalid')).toBeVisible()
  },
}
export const ResetDensity: Story = {
  play: async ({ canvas, userEvent }) => {
    const density = canvas.getByRole('switch', { name: /Compact table density/ })
    await userEvent.click(density)
    await expect(density).toBeChecked()
    await expect(localStorage.getItem('freepark:compact')).toBe('true')
    await userEvent.click(canvas.getByRole('button', { name: 'Reset interface preferences' }))
    await expect(
      canvas.getByRole('dialog', { name: 'Reset interface preferences?' }),
    ).toHaveAttribute('open')
    await userEvent.click(canvas.getByRole('button', { name: 'Reset preferences' }))
    await expect(density).not.toBeChecked()
    await expect(localStorage.getItem('freepark:compact')).toBe('false')
    await expect(canvas.queryByRole('dialog')).not.toBeInTheDocument()
  },
}
export const DemoMode: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByText('Connected')).toBeVisible()
    await userEvent.click(canvas.getByRole('radio', { name: /Demo data/ }))
    await expect(canvas.getByRole('radio', { name: /Demo data/ })).toBeChecked()
    await waitFor(() =>
      expect(canvas.getByText('Live inventory checks paused in demo')).toBeVisible(),
    )
  },
}
