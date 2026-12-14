import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { JobEvent } from '../backend/types'
import { OpeningPage, openingJob } from './opening-page'

vi.mock('../backend/palette-width', () => ({ usePaletteWidth: () => {} }))

/* Next pressed: Plan at once, under the way-to-Plan card. */

const event = (over: Partial<JobEvent>): JobEvent => ({
  job: 'j',
  kind: 'export',
  key: 'k',
  state: 'running',
  message: null,
  progress: null,
  result: null,
  error: null,
  ...over,
})

describe('the page Next opens', () => {
  it('is Plan, under the card at Analyzing part, before any job has said anything', () => {
    render(<OpeningPage job={null} />)
    expect(screen.getByRole('tab', { name: /Plan/ })).toHaveAttribute('aria-current', 'step')
    const card = screen.getByRole('status', { name: 'Analyzing the part' })
    expect(within(card).getByText('Analyzing part').closest('li')).toHaveAttribute(
      'data-state',
      'current',
    )
    expect(within(card).getByText('Finding machining directions').closest('li')).toHaveAttribute(
      'data-state',
      'todo',
    )
  })

  it('keeps the card up while the finished analysis’s report is read', () => {
    expect(openingJob(event({ kind: 'prepare', state: 'done' }))).toMatchObject({
      state: 'running',
      message: 'Reading the analysis',
    })
    expect(openingJob(event({ kind: 'prepare', message: 'Analyzing' }))).toMatchObject({
      message: 'Analyzing',
    })
  })
})
