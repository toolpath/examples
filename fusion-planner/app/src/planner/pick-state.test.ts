import { describe, expect, it } from 'vitest'

import type { JobEvent } from '../backend/types'
import { pickEvent, pickButton } from './pick-state'

const event = (extra: Partial<JobEvent>): JobEvent => ({
  job: 'j1',
  kind: 'pick',
  key: 'part',
  state: 'running',
  message: null,
  progress: null,
  result: null,
  error: null,
  ...extra,
})

const BODY = { token: 't', name: 'Body1', path: 'Bladev2', visible: true }

describe('pickEvent', () => {
  it('takes the first pick event for its purpose while the job id is not known yet', () => {
    expect(pickEvent({ kind: 'picking', job: null }, 'part', event({}))).toEqual({
      state: { kind: 'picking', job: 'j1' },
    })
  })

  it('hands over the body clicked and goes idle', () => {
    const done = event({ state: 'done', result: BODY })
    expect(pickEvent({ kind: 'picking', job: 'j1' }, 'part', done)).toEqual({
      state: { kind: 'idle' },
      picked: BODY,
    })
  })

  it('reads Esc as no body, not a failure', () => {
    const done = event({ state: 'done', result: null })
    expect(pickEvent({ kind: 'picking', job: 'j1' }, 'part', done)).toEqual({
      state: { kind: 'idle' },
      picked: null,
    })
  })

  it('says why Fusion refused the selection', () => {
    const failed = event({ state: 'failed', error: 'Open a design first' })
    expect(pickEvent({ kind: 'picking', job: 'j1' }, 'part', failed)).toEqual({
      state: { kind: 'failed', error: 'Open a design first' },
    })
  })

  it('ignores another job, the other purpose’s pick, and any pick when not picking', () => {
    expect(
      pickEvent({ kind: 'picking', job: 'j1' }, 'part', event({ job: 'j2', state: 'done' })),
    ).toBeNull()
    expect(pickEvent({ kind: 'picking', job: null }, 'part', event({ key: 'stock' }))).toBeNull()
    expect(pickEvent({ kind: 'picking', job: null }, 'part', event({ kind: 'export' }))).toBeNull()
    expect(pickEvent({ kind: 'idle' }, 'part', event({ state: 'done', result: BODY }))).toBeNull()
  })
})

describe('pickButton', () => {
  it('cancels its own pick while it waits in Fusion, so the palette is never without a way out', () => {
    expect(pickButton({ kind: 'picking', job: 'j1' }, false)).toBe('cancel')
    expect(pickButton({ kind: 'picking', job: null }, false)).toBe('cancel')
  })

  it('starts no second pick while another body’s pick waits, and starts one otherwise', () => {
    expect(pickButton({ kind: 'idle' }, true)).toBe('locked')
    expect(pickButton({ kind: 'failed', error: 'x' }, true)).toBe('locked')
    expect(pickButton({ kind: 'idle' }, false)).toBe('pick')
  })
})
