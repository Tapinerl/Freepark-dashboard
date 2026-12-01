import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { Badge, DetailDrawer } from './index'

const meta = {
  component: DetailDrawer,
  tags: ['ai-generated'],
  args: {
    title: 'Parking source details',
    subtitle: 'OpenStreetMap',
    onClose: fn(),
    children: (
      <>
        <Badge tone="success">Verified · published</Badge>
        <p>Free public surface parking.</p>
      </>
    ),
  },
} satisfies Meta<typeof DetailDrawer>
export default meta
type Story = StoryObj<typeof meta>

export const SourceDetails: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(await canvas.findByRole('dialog', { name: args.title })).toHaveAttribute('open')
    await userEvent.click(canvas.getByRole('button', { name: 'Close details' }))
    await expect(args.onClose).toHaveBeenCalledOnce()
  },
}
export const WithoutSubtitle: Story = { args: { subtitle: undefined } }
export const NativeCloseRequest: Story = {
  play: async ({ canvas, args }) => {
    const dialog = (await canvas.findByRole('dialog', { name: args.title })) as HTMLDialogElement
    // Escape and requestClose() use the native cancel event. Synthetic keypresses do not.
    dialog.requestClose()
    await expect(args.onClose).toHaveBeenCalledOnce()
    // The parent owns dismissal; the cancel handler prevents an independent native close.
    await expect(dialog).toHaveAttribute('open')
  },
}
