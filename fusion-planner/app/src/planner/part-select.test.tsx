import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BodySelect } from './part-select'

const cancelPick = vi.fn(() => Promise.resolve({ cancelled: true }))

vi.mock('../backend/backend', () => ({
  backend: {
    pickBody: () => Promise.resolve({ job: 'pick-1' }),
    cancelPick: () => cancelPick(),
  },
  onJob: () => () => {},
}))

interface Props {
  disabled?: boolean
}

const Select = ({ disabled = false }: Props) => (
  <BodySelect
    purpose="stock"
    current={null}
    disabled={disabled}
    onPicked={() => {}}
    onCleared={() => {}}
  />
)

describe('a body pick left waiting', () => {
  beforeEach(() => cancelPick.mockClear())

  it('ends when Settings is locked under it (Next), as Esc would: it holds every job of the add-in', () => {
    const { rerender } = render(<Select />)
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    expect(cancelPick).not.toHaveBeenCalled()
    rerender(<Select disabled />)
    expect(cancelPick).toHaveBeenCalledOnce()
  })

  it('ends when Settings goes away under it', () => {
    const { unmount } = render(<Select />)
    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    unmount()
    expect(cancelPick).toHaveBeenCalledOnce()
  })

  it('is no pick to end where none waits', () => {
    const { rerender, unmount } = render(<Select />)
    rerender(<Select disabled />)
    unmount()
    expect(cancelPick).not.toHaveBeenCalled()
  })
})
