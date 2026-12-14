import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { JobEvent } from '../backend/types'
import { continuesWait, JobCard, stageRows } from './job-card'

/*
  The stage card: a wait shows its job's stages — done, now, to come — over the
  page, which a blocking job locks; Confirm plan's toolpaths, once Review is open on its plan, lock
  nothing.
*/

const event = (over: Partial<JobEvent>): JobEvent => ({
  job: 'j1',
  kind: 'plan',
  key: 'k',
  state: 'running',
  message: null,
  progress: null,
  result: null,
  error: null,
  ...over,
})

describe('a job’s stages', () => {
  it('are those reported, done but the last, then the kind’s still to come', () => {
    expect(stageRows('directions', ['Analyzing the new direction'])).toEqual([
      { label: 'Analyzing the new direction', state: 'current' },
    ])
    expect(stageRows('plan', [null, 'Planning'])).toEqual([
      { label: 'Matching tools', state: 'done' },
      { label: 'Creating setups', state: 'current' },
      { label: 'Creating operations', state: 'todo' },
    ])
  })

  it('leave out a stage the job skipped, never ticking it', () => {
    // Shown from Planning on: the tools were never matched in this wait.
    expect(stageRows('plan', ['Planning', 'Calculating toolpaths'])).toEqual([
      { label: 'Creating setups', state: 'done' },
      { label: 'Creating operations', state: 'current' },
    ])
  })

  it('show a message that is none of the kind’s as it is', () => {
    const rows = stageRows('prepare', ['Analyzing', 'Feature details not read: timeout'])
    expect(rows.slice(0, 2)).toEqual([
      { label: 'Analyzing part', state: 'done' },
      { label: 'Feature details not read: timeout', state: 'current' },
    ])
  })
})

describe('the way to Plan: one card, three steps', () => {
  const steps = (rows: ReturnType<typeof stageRows>) =>
    rows.map((row) => `${row.state} ${row.label}`)

  it('starts at Analyzing part as Next is pressed, the body’s export, upload and analysis all in it', () => {
    expect(steps(stageRows('export', [null]))).toEqual([
      'current Analyzing part',
      'todo Finding machining directions',
      'todo Recognizing features',
    ])
    expect(
      steps(stageRows('prepare', [null, 'Uploading', 'Analyzing', 'Reading the analysis'])),
    ).toEqual([
      'current Analyzing part',
      'todo Finding machining directions',
      'todo Recognizing features',
    ])
  })

  it('goes on in Plan with Toolpath’s own plan, the analysis done, then its feature details', () => {
    expect(steps(stageRows('autoplan', [null, 'Sending tool libraries', 'Planning']))).toEqual([
      'done Analyzing part',
      'current Finding machining directions',
      'todo Recognizing features',
    ])
    expect(steps(stageRows('autoplan', [null, 'Planning', 'Reading feature details']))).toEqual([
      'done Analyzing part',
      'done Finding machining directions',
      'current Recognizing features',
    ])
  })

  it('Review: Load in Fusion of a plan calculated already is only the load', () => {
    expect(stageRows('generate', [null])).toEqual([
      { label: 'Loading into Fusion', state: 'current' },
    ])
  })
})

describe('Confirm plan: one card from Plan to Review', () => {
  const steps = (rows: ReturnType<typeof stageRows>) =>
    rows.map((row) => `${row.state} ${row.label}`)

  it('is Matching tools, Creating setups, Creating operations: libraries, plan, toolpaths', () => {
    expect(steps(stageRows('plan', [null]))).toEqual([
      'current Matching tools',
      'todo Creating setups',
      'todo Creating operations',
    ])
    expect(
      steps(
        stageRows('plan', [
          null,
          'Reading tool libraries in Fusion',
          'Sending tool libraries',
          'Planning',
          'Calculating toolpaths',
          'Downloading toolpaths',
        ]),
      ),
    ).toEqual(['done Matching tools', 'done Creating setups', 'current Creating operations'])
  })
})

describe('one wait', () => {
  it('goes on from the body’s export into its analysis, and from Confirm plan’s stand-in into its job', () => {
    expect(
      continuesWait({ job: 'e1', kind: 'export', key: 'k' }, event({ job: 'p1', kind: 'prepare' })),
    ).toBe(true)
    expect(
      continuesWait({ job: 'confirm', kind: 'plan', key: 'k' }, event({ job: 'p2', kind: 'plan' })),
    ).toBe(true)
    expect(
      continuesWait({ job: 'p1', kind: 'plan', key: 'k' }, event({ job: 'g1', kind: 'generate' })),
    ).toBe(false)
    // The export is keyed by the body's token, the analysis by the part's cache key.
    expect(
      continuesWait(
        { job: 'e1', kind: 'export', key: 'token' },
        event({ job: 'p1', kind: 'prepare' }),
      ),
    ).toBe(true)
    expect(
      continuesWait(
        { job: 'confirm', kind: 'plan', key: 'other' },
        event({ job: 'p2', kind: 'plan' }),
      ),
    ).toBe(false)
  })
})

describe('the stage card', () => {
  it('locks the page under a blocking job, and names its stages', () => {
    render(
      <JobCard job={event({ message: 'Planning', progress: 0.5 })}>
        <button type="button">Under</button>
      </JobCard>,
    )
    const card = screen.getByRole('status', { name: 'Confirming plan' })
    expect(within(card).getByText('Creating setups')).toBeInTheDocument()
    expect(screen.getByText('Under').closest('[inert]')).not.toBeNull()
  })

  it('locks Plan while Toolpath makes its own plan, under the same card as the analysis', () => {
    render(
      <JobCard job={event({ kind: 'autoplan', message: 'Planning' })}>
        <button type="button">Under</button>
      </JobCard>,
    )
    expect(screen.getByRole('status', { name: 'Analyzing the part' })).toBeInTheDocument()
    expect(screen.getByText('Under').closest('[inert]')).not.toBeNull()
  })

  it('is the same card when Review unlocks for the toolpaths, its stages carried on, locking nothing', () => {
    const under = <button type="button">Under</button>
    const { rerender } = render(<JobCard job={event({ message: 'Planning' })}>{under}</JobCard>)
    expect(screen.getByText('Under').closest('[inert]')).not.toBeNull()
    rerender(
      <JobCard job={event({ message: 'Calculating toolpaths', progress: 0.4 })} blocking={false}>
        {under}
      </JobCard>,
    )
    expect(screen.getByText('Under').closest('[inert]')).toBeNull()
    const card = screen.getByRole('status', { name: 'Confirming plan' })
    // Shown from Planning on: a stage it never showed is left out.
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual(['Creating setups (done)', 'Creating operations (now)'])
  })

  it('stays up when the body is exported, for its analysis that follows', () => {
    render(<JobCard job={event({ kind: 'export', state: 'done' })} />)
    expect(screen.getByRole('status', { name: 'Analyzing the part' })).toBeInTheDocument()
  })

  it('is gone once the job is done, or for a job with no stages', () => {
    const { rerender } = render(<JobCard job={event({ state: 'done' })} />)
    expect(screen.queryByRole('status')).toBeNull()
    rerender(<JobCard job={event({ kind: 'pick' })} />)
    expect(screen.queryByRole('status')).toBeNull()
  })
})
