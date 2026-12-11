import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useFusionAgain } from './fusion-again'

const pushes = vi.hoisted(() => new Map<string, () => void>())
vi.mock('./backend', () => ({
  onPush: (action: string, handler: () => void) => {
    pushes.set(action, handler)
    return () => pushes.delete(action)
  },
}))

describe('useFusionAgain', () => {
  it('reads Fusion again as the toolbar button shows the palette again, or it is clicked into', () => {
    const again = vi.fn()
    const { unmount } = renderHook(() => useFusionAgain(again))
    pushes.get('shown')!()
    window.dispatchEvent(new Event('focus'))
    expect(again).toHaveBeenCalledTimes(2)
    unmount()
    window.dispatchEvent(new Event('focus'))
    expect(again).toHaveBeenCalledTimes(2)
    expect(pushes.has('shown')).toBe(false)
  })
})
