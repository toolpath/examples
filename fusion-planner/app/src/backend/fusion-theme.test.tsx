import { act, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { setDark, useDark } from './fusion-theme'

/* What draws its own colours (a tool's drawing) is drawn again as Fusion turns dark or light. */

const Shown = () => <p>{useDark() ? 'dark' : 'light'}</p>

describe('Fusion’s theme', () => {
  it('draws again in the theme Fusion changes to', () => {
    act(() => setDark(false))
    render(<Shown />)
    expect(screen.getByText('light')).toBeInTheDocument()
    act(() => setDark(true))
    expect(screen.getByText('dark')).toBeInTheDocument()
    expect(document.documentElement).toHaveClass('dark')
    act(() => setDark(false))
    expect(screen.getByText('light')).toBeInTheDocument()
  })
})
