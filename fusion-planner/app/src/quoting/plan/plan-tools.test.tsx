import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { UnitsProvider } from '../common/units-context'
import { NotMachinedPanel } from './plan-tools'
import '../../test/helpers/ui-matchers'

describe('NotMachinedPanel', () => {
  it('counts the features, and nothing more, and closes', () => {
    const onClose = vi.fn()
    render(
      <UnitsProvider>
        <NotMachinedPanel features={2} onClose={onClose}>
          <p>rows</p>
        </NotMachinedPanel>
      </UnitsProvider>,
    )
    expect(screen.getByRole('heading', { name: 'Not machined · 2' })).toBeInTheDocument()
    expect(screen.queryByText(/nothing machines/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close Not machined · 2' }))
    expect(onClose).toHaveBeenCalled()
  })
})
