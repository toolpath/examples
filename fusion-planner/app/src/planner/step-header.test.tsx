import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { StepFooter, StepHeader } from './step-header'

/*
  The step bar: Settings › Plan › Review across the top, and the step's own buttons in a bar at
  the bottom.
*/

describe('the step bar', () => {
  it('shows the steps, the one open marked, and no buttons of the step', () => {
    render(<StepHeader step="directions" onStep={vi.fn()} blocked={() => null} />)
    const bar = screen.getByRole('banner')
    const steps = within(bar).getByRole('navigation', { name: 'Steps' })
    expect(within(steps).getByRole('tab', { name: /Plan/ })).toHaveAttribute('aria-current', 'step')
    expect(within(bar).queryByRole('toolbar')).toBeNull()
  })

  it('puts the step’s buttons in a bar at the bottom', () => {
    render(
      <StepFooter>
        <button type="button">Confirm plan</button>
      </StepFooter>,
    )
    const bar = screen.getByRole('contentinfo')
    const actions = within(bar).getByRole('toolbar', { name: 'Step actions' })
    expect(within(actions).getByRole('button', { name: 'Confirm plan' })).toBeInTheDocument()
  })

  it('keeps a blocked step shut, and says why', () => {
    const onStep = vi.fn()
    render(
      <StepHeader
        step="settings"
        onStep={onStep}
        blocked={(step) => (step === 'review' ? 'Confirm plan first' : null)}
      />,
    )
    const review = screen.getByRole('tab', { name: /Review/ })
    expect(review).toHaveAttribute('aria-disabled', 'true')
    expect(review).toHaveAttribute('title', 'Confirm plan first')
    review.click()
    expect(onStep).not.toHaveBeenCalled()
    screen.getByRole('tab', { name: /Plan/ }).click()
    expect(onStep).toHaveBeenCalledWith('directions')
  })
})

describe('StepFooter', () => {
  it('puts `start` (Undo, Redo) before the step actions, outside their toolbar', () => {
    render(
      <StepFooter start={<button type="button">Undo</button>}>
        <button type="button">Confirm plan</button>
      </StepFooter>,
    )
    const toolbar = screen.getByRole('toolbar', { name: 'Step actions' })
    const undo = screen.getByRole('button', { name: 'Undo' })
    expect(toolbar.contains(undo)).toBe(false)
    expect(undo.compareDocumentPosition(toolbar) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(within(toolbar).getByRole('button', { name: 'Confirm plan' }).textContent).toBe(
      'Confirm plan',
    )
  })
})
