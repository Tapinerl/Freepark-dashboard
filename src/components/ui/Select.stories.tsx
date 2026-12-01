import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { Select } from './index'

const meta = {
  component: Select,
  tags: ['ai-generated'],
  args: {
    label: 'Parking source',
    defaultValue: 'all',
    onChange: fn(),
    children: (
      <>
        <option value="all">All sources</option>
        <option value="osm">OpenStreetMap</option>
        <option value="city">City of Helsinki</option>
      </>
    ),
  },
} satisfies Meta<typeof Select>
export default meta
type Story = StoryObj<typeof meta>

export const SourceFilter: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const select = canvas.getByRole('combobox', { name: 'Parking source' })
    await userEvent.selectOptions(select, 'osm')
    await expect(select).toHaveValue('osm')
    await expect(args.onChange).toHaveBeenCalledOnce()
  },
}
export const CitySelected: Story = { args: { defaultValue: 'city' } }
export const CurrentSnapshot: Story = {
  args: {
    label: 'Overview date range',
    disabled: true,
    children: <option>Current snapshot</option>,
  },
}
