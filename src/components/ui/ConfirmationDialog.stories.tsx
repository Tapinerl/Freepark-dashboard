import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn } from 'storybook/test'
import { ConfirmationDialog } from './index'

const meta = {
  component: ConfirmationDialog,
  tags: ['ai-generated'],
  args: {
    title: 'Reset interface preferences?',
    children: 'This resets table density in this browser. It does not change server configuration.',
    onConfirm: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof ConfirmationDialog>
export default meta
type Story = StoryObj<typeof meta>

export const Confirm: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await expect(await canvas.findByRole('dialog', { name: args.title })).toHaveAttribute('open')
    await userEvent.click(canvas.getByRole('button', { name: 'Reset preferences' }))
    await expect(args.onConfirm).toHaveBeenCalledOnce()
    await expect(args.onClose).not.toHaveBeenCalled()
  },
}
export const Cancel: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Cancel' }))
    await expect(args.onClose).toHaveBeenCalledOnce()
    await expect(args.onConfirm).not.toHaveBeenCalled()
  },
}
export const NativeCloseRequest: Story = {
  play: async ({ canvas, args }) => {
    const dialog = (await canvas.findByRole('dialog', { name: args.title })) as HTMLDialogElement
    // Exercise the same native cancel path as Escape without synthetic keyboard defaults.
    dialog.requestClose()
    await expect(args.onClose).toHaveBeenCalledOnce()
    await expect(args.onConfirm).not.toHaveBeenCalled()
    await expect(dialog).toHaveAttribute('open')
  },
}
