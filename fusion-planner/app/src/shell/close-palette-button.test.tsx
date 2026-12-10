import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

/*
  Fusion's own Close is off: the page's × is the only way to close the palette, so it must ask
  Python to hide it.
*/

const sent = vi.hoisted(() =>
  vi.fn(async (_action: string, _data?: unknown): Promise<unknown> => ({ ok: true })),
)
vi.mock('../api/fusion-bridge', () => ({ sendToFusion: sent, onFusionPush: () => {} }))

const { ClosePaletteButton } = await import('./close-palette-button')

describe('the palette’s ×', () => {
  it('asks Fusion to hide the palette', async () => {
    render(<ClosePaletteButton />)
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(sent).toHaveBeenCalledTimes(1)
    expect(sent.mock.calls[0]![0]).toBe('close_palette')
  })
})
