import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { usePaletteWidth } from './palette-width'

const paletteWidth = vi.hoisted(() =>
  vi.fn((_mode: string, _screen?: unknown) => Promise.resolve({ ok: true })),
)
vi.mock('./backend', () => ({ backend: { paletteWidth } }))

/*
  The palette narrow on Settings, beside the Fusion canvas, and wide on Plan and Review.
*/

describe('the palette’s width', () => {
  it('is asked for once a step, as the step changes', () => {
    const { rerender } = renderHook(({ mode }) => usePaletteWidth(mode), {
      initialProps: { mode: 'narrow' as 'narrow' | 'wide' },
    })
    rerender({ mode: 'narrow' })
    rerender({ mode: 'wide' })
    expect(paletteWidth.mock.calls.map(([mode]) => mode)).toEqual(['narrow', 'wide'])
  })

  it('says which screen the page is on, and where its window is on it', () => {
    renderHook(() => usePaletteWidth('wide'))
    const screen = paletteWidth.mock.calls.at(-1)![1] as Record<string, number>
    expect(Object.keys(screen).sort()).toEqual([
      'screenLeft',
      'screenWidth',
      'windowLeft',
      'windowWidth',
    ])
  })
})
