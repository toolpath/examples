import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { AddedFoldersSwitch } from './added-folders-switch'

const props = { mayAdd: true, hasFolders: true, lockedTip: null, onChange: () => {} }

const theSwitch = () => screen.getByRole('switch', { name: 'Toolpath may add folders' })

describe('Toolpath may add folders', () => {
  it('turns off to machine only the folders stated', () => {
    const onChange = vi.fn()
    const { rerender } = render(<AddedFoldersSwitch {...props} onChange={onChange} />)
    expect(theSwitch().getAttribute('aria-checked')).toBe('true')
    fireEvent.click(theSwitch())
    expect(onChange).toHaveBeenCalledWith(false)
    rerender(<AddedFoldersSwitch {...props} mayAdd={false} />)
    expect(theSwitch().getAttribute('aria-checked')).toBe('false')
    // On or off, nothing is said under it.
    expect(screen.queryByText(/every folder/)).toBeNull()
  })

  it('can’t be turned off with no folder, its tooltip saying why: Toolpath makes every folder', async () => {
    render(<AddedFoldersSwitch {...props} hasFolders={false} />)
    expect(theSwitch().getAttribute('aria-checked')).toBe('true')
    expect(theSwitch().getAttribute('aria-disabled')).toBe('true')
    // Said on the switch, not under it.
    expect(screen.queryByText(/every folder/)).toBeNull()
    fireEvent.mouseEnter(theSwitch().closest('[data-trigger]')!)
    expect(await screen.findByText('With no folder, Toolpath makes every folder')).toBeTruthy()
  })

  it('can’t be changed while the plan is locked', () => {
    render(<AddedFoldersSwitch {...props} lockedTip="Locked" />)
    expect(theSwitch().getAttribute('aria-disabled')).toBe('true')
  })
})
