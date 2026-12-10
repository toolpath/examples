import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { EscapeKeys } from './program-view'

describe('Escape in Review’s View program', () => {
  it('lets go of what there is to let go', () => {
    const clear = vi.fn()
    render(<EscapeKeys clear={clear} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(clear).toHaveBeenCalledTimes(1)
  })

  it('goes nowhere with nothing to let go: there is no Estimate to go back to', () => {
    const before = window.location.href
    const pushState = vi.spyOn(window.history, 'pushState')
    render(<EscapeKeys clear={null} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(window.location.href).toBe(before)
    expect(pushState).not.toHaveBeenCalled()
  })

  it('leaves the key to a field or an open popup', () => {
    const clear = vi.fn()
    render(
      <>
        <EscapeKeys clear={clear} />
        <input aria-label="Field" />
      </>,
    )
    fireEvent.keyDown(document.querySelector('input')!, { key: 'Escape' })
    expect(clear).not.toHaveBeenCalled()
    const popup = document.createElement('button')
    popup.setAttribute('data-popup-open', '')
    document.body.append(popup)
    fireEvent.keyDown(window, { key: 'Escape' })
    popup.remove()
    expect(clear).not.toHaveBeenCalled()
  })
})
