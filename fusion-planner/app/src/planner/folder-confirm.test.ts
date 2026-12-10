import { describe, expect, it, vi } from 'vitest'

import { confirmThenClose } from './folder-confirm'

describe('Confirm in a folder (and Create feature) or in the Ignore and Leave to Toolpath trays', () => {
  it('closes the box once the edit is made', () => {
    const close = vi.fn()
    const confirm = vi.fn()
    confirmThenClose(confirm, () => 0, close)
    expect(confirm).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
  })

  it('leaves it open where the edit was refused, the selection still there to change', () => {
    let refused = 3
    const close = vi.fn()
    confirmThenClose(
      () => (refused += 1),
      () => refused,
      close,
    )
    expect(close).not.toHaveBeenCalled()
  })

  it('closes only after the edit: never before Confirm has made it', () => {
    const order: Array<string> = []
    confirmThenClose(
      () => order.push('confirm'),
      () => 0,
      () => order.push('close'),
    )
    expect(order).toEqual(['confirm', 'close'])
  })
})
