import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RIGHT_COLUMN, RightColumnFrame } from './right-column-frame'

/*
  Plan's and Review's right column: sized from its left edge, one width remembered for both steps.
*/

const draw = () =>
  render(
    <RightColumnFrame onWidth={vi.fn()}>
      <section aria-label="Folder card">card</section>
    </RightColumnFrame>,
  )

const frameOf = () =>
  screen.getByRole('separator', { name: 'Resize width' }).parentElement as HTMLElement

describe('the right column', () => {
  afterEach(() => localStorage.clear())

  it('starts at its default width with its boxes, and no actions: those are in the step bar', () => {
    draw()
    expect(frameOf().style.width).toBe(`${RIGHT_COLUMN.defaultWidth}px`)
    expect(screen.getByRole('region', { name: 'Folder card' })).toBeInTheDocument()
    expect(screen.queryByRole('toolbar')).toBeNull()
  })

  it('widens toward the middle from its left edge, and opens at that width next time', () => {
    const first = draw()
    fireEvent.keyDown(screen.getByRole('separator', { name: 'Resize width' }), { key: 'ArrowLeft' })
    const wider = `${RIGHT_COLUMN.defaultWidth + 16}px`
    expect(frameOf().style.width).toBe(wider)
    first.unmount()
    draw()
    expect(frameOf().style.width).toBe(wider)
  })

  it('goes back to the default on a double-click', () => {
    localStorage.setItem(
      'toolpath.panel.right-column',
      JSON.stringify({ width: 500, height: null }),
    )
    draw()
    expect(frameOf().style.width).toBe('500px')
    fireEvent.doubleClick(screen.getByRole('separator', { name: 'Resize width' }))
    expect(frameOf().style.width).toBe(`${RIGHT_COLUMN.defaultWidth}px`)
  })

  it('reports its width while it shows a box, and 0 while it shows none, so the toggle recentres', async () => {
    // jsdom lays nothing out: the column is as wide as its panel says.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: RIGHT_COLUMN.defaultWidth,
    } as DOMRect)
    const onWidth = vi.fn()
    const view = render(
      <RightColumnFrame onWidth={onWidth}>
        <section aria-label="Folder card">card</section>
      </RightColumnFrame>,
    )
    expect(onWidth).toHaveBeenLastCalledWith(RIGHT_COLUMN.defaultWidth)
    view.rerender(<RightColumnFrame onWidth={onWidth}>{null}</RightColumnFrame>)
    await act(async () => {})
    expect(onWidth).toHaveBeenLastCalledWith(0)
    view.rerender(
      <RightColumnFrame onWidth={onWidth}>
        <section aria-label="Holes">holes</section>
      </RightColumnFrame>,
    )
    await act(async () => {})
    expect(onWidth).toHaveBeenLastCalledWith(RIGHT_COLUMN.defaultWidth)
    vi.restoreAllMocks()
  })
})
