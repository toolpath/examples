import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { type ListMoves, moveInList } from './list-keys'

/*
  Arrow keys in every list: ↑ ↓ Home End between the rows that can take the focus; → ← and ↑ past
  the top are the list's own.
*/

const draw = (moves: ListMoves = {}) =>
  render(
    <ul aria-label="Rows" onKeyDown={(e) => moveInList(e, moves)}>
      <li>
        <button type="button" data-row>
          One
        </button>
      </li>
      <li>
        <button type="button" data-row disabled>
          Two (added)
        </button>
      </li>
      <li>
        <button type="button" data-row>
          Three
        </button>
      </li>
      <li>
        <button type="button" data-row>
          Four
        </button>
      </li>
    </ul>,
  )

const press = (key: string, more: Partial<KeyboardEventInit> = {}) =>
  fireEvent.keyDown(document.activeElement as HTMLElement, { key, ...more })

describe('moving through a list with the keys', () => {
  it('goes down and up a row at a time, past rows that can’t be chosen, and stops at the ends', () => {
    draw()
    screen.getByRole('button', { name: 'One' }).focus()
    press('ArrowDown')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Three' }))
    press('ArrowDown')
    press('ArrowDown')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Four' }))
    press('ArrowUp')
    press('ArrowUp')
    press('ArrowUp')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'One' }))
  })

  it('jumps to the first and last rows with Home and End', () => {
    draw()
    screen.getByRole('button', { name: 'Three' }).focus()
    press('End')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Four' }))
    press('Home')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'One' }))
  })

  it('hands → and ← to the list with the row focused, and ↑ past the first row', () => {
    const moves = { onRight: vi.fn(), onLeft: vi.fn(), onTop: vi.fn() }
    draw(moves)
    screen.getByRole('button', { name: 'Three' }).focus()
    press('ArrowRight')
    expect(moves.onRight).toHaveBeenCalledWith(screen.getByRole('button', { name: 'Three' }))
    press('ArrowLeft')
    expect(moves.onLeft).toHaveBeenCalledWith(screen.getByRole('button', { name: 'Three' }))
    screen.getByRole('button', { name: 'One' }).focus()
    press('ArrowUp')
    expect(moves.onTop).toHaveBeenCalled()
  })

  it('moves along a row of chips with → and ← too', () => {
    draw({ across: true })
    screen.getByRole('button', { name: 'One' }).focus()
    press('ArrowRight')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Three' }))
    press('ArrowLeft')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'One' }))
  })

  it('leaves keys with Alt, ⌘ or Ctrl to the row (Alt+↑ re-ranks a library)', () => {
    draw()
    screen.getByRole('button', { name: 'One' }).focus()
    press('ArrowDown', { altKey: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'One' }))
  })
})
