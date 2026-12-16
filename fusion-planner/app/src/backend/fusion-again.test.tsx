import { act, renderHook } from '@testing-library/react'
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
  it('counts the toolbar button showing the palette again, and the palette clicked into', () => {
    const { result, unmount } = renderHook(() => useFusionAgain())
    expect(result.current).toBe(0)
    act(() => pushes.get('shown')!())
    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(result.current).toBe(2)
    unmount()
    expect(pushes.has('shown')).toBe(false)
  })
})
