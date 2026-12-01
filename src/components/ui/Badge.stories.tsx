import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { Badge } from './index'

const meta = {
  component: Badge,
  tags: ['ai-generated'],
  args: { children: 'Data quality' },
} satisfies Meta<typeof Badge>
export default meta
type Story = StoryObj<typeof meta>

export const Neutral: Story = {}
export const Verified: Story = { args: { tone: 'success', children: 'Verified · published' } }
export const NeedsEvidence: Story = { args: { tone: 'warning', children: 'Needs evidence' } }
export const Failed: Story = { args: { tone: 'error', children: 'Import failed' } }
export const Information: Story = { args: { tone: 'blue', children: 'Read only' } }
export const CssCheck: Story = {
  args: { tone: 'success', children: 'Verified · published' },
  play: async ({ canvas }) => {
    const badge = canvas.getByText('Verified · published')
    // src/styles/index.css: .badge-success uses #e9f3ed and #25613e.
    await expect(getComputedStyle(badge).backgroundColor).toBe('rgb(233, 243, 237)')
    await expect(getComputedStyle(badge).color).toBe('rgb(37, 97, 62)')
  },
}
