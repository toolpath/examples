import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { JobEvent, PartFiles } from '../backend/types'
import { usePartJob } from './use-part-job'

/*
  Confirm plan's job sends the part's files twice: once its plan is made (Review opens on it), and
  when it ends, its toolpaths in. Toolpath's own plan, and Load in Fusion, only when they end.
*/

const listeners = new Set<(e: JobEvent) => void>()
vi.mock('../backend/backend', () => ({
  onJob: (listener: (e: JobEvent) => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}))

const files = { key: 'k', plans: [] } as unknown as PartFiles
const event = (over: Partial<JobEvent>): JobEvent => ({
  job: 'p1',
  kind: 'plan',
  key: 'k',
  state: 'running',
  message: null,
  progress: null,
  result: null,
  error: null,
  ...over,
})
const send = (e: JobEvent) => act(() => listeners.forEach((listener) => listener(e)))

describe('a part’s job', () => {
  beforeEach(() => listeners.clear())

  it('hands on the files a running Confirm plan sends, and names it as having made its plan', () => {
    const onFiles = vi.fn()
    const { result } = renderHook(() => usePartJob('k', ['plan', 'generate'], onFiles))
    send(event({ message: 'Planning' }))
    expect(onFiles).not.toHaveBeenCalled()
    expect(result.current.planMade).toBeNull()
    send(event({ message: 'Calculating toolpaths', result: { files } }))
    expect(onFiles).toHaveBeenCalledWith(files)
    expect(result.current).toMatchObject({
      planMade: 'p1',
      job: { message: 'Calculating toolpaths' },
    })
    send(event({ state: 'done', result: { files } }))
    expect(onFiles).toHaveBeenCalledTimes(2)
    expect(result.current.job?.state).toBe('done')
  })

  it('hears only its own part’s jobs of its kinds', () => {
    const onFiles = vi.fn()
    const { result } = renderHook(() => usePartJob('k', ['autoplan'], onFiles))
    send(event({ kind: 'plan', state: 'done', result: { files } }))
    send(event({ kind: 'autoplan', key: 'other', state: 'done', result: { files } }))
    expect(onFiles).not.toHaveBeenCalled()
    expect(result.current.job).toBeNull()
    send(event({ kind: 'autoplan', state: 'done', result: { files } }))
    expect(onFiles).toHaveBeenCalledOnce()
    // Its files came as it ended: no plan made early.
    expect(result.current.planMade).toBeNull()
  })
})
