import { describe, expect, it, vi } from 'vitest'

/*
  Hub and Cloud libraries are read on a worker thread: `library_index` answers `{ job }`, and the
  list is that job's result, which may come in before the answer.
*/

const bridge = vi.hoisted(() => ({
  answer: null as unknown,
  push: (_action: string, _data: unknown) => {},
}))

vi.mock('../api/fusion-bridge', () => ({
  sendToFusion: () => Promise.resolve(bridge.answer),
  onFusionPush: (callback: (action: string, data: unknown) => void) => {
    bridge.push = callback
  },
}))

const ended = (job: string, more: Record<string, unknown>) =>
  bridge.push('job', {
    job,
    kind: 'library_index',
    key: 'Cloud',
    message: null,
    progress: null,
    result: null,
    error: null,
    ...more,
  })

const { backend, JOB_WAIT_MS } = await import('./backend')

const LIST = {
  libraries: [{ url: 'cloud://Shop/Mills', name: 'Mills', path: 'Cloud / Shop' }],
  failed: 0,
  source: 'cache',
}

describe('a library list read on a worker thread', () => {
  it('is the result of the job the answer names, ending after it', async () => {
    bridge.answer = { job: 'a1' }
    const read = backend.libraryIndex('Cloud')
    await Promise.resolve()
    await Promise.resolve()
    ended('other', { state: 'done', result: { libraries: [], failed: 0 } })
    ended('a1', { state: 'running' })
    ended('a1', { state: 'done', result: LIST })
    await expect(read).resolves.toEqual(LIST)
  })

  it('is kept when the job ends before the answer is read', async () => {
    bridge.answer = { job: 'b2' }
    ended('b2', { state: 'done', result: LIST })
    await expect(backend.libraryIndex('Hub')).resolves.toEqual(LIST)
  })

  it('fails with the job’s error', async () => {
    bridge.answer = { job: 'c3' }
    ended('c3', { state: 'failed', error: 'Permission denied' })
    await expect(backend.libraryIndex('Cloud')).rejects.toThrow('Permission denied')
  })

  it('fails, to be asked again, when the job’s end never comes', async () => {
    vi.useFakeTimers()
    try {
      bridge.answer = { job: 'd4' }
      const read = backend.libraryIndex('Hub')
      const failed = expect(read).rejects.toThrow('didn’t answer')
      await vi.advanceTimersByTimeAsync(JOB_WAIT_MS)
      await failed
      // Its end after it is kept among the last few ended, for nobody: harmless.
      ended('d4', { state: 'done', result: LIST })
    } finally {
      vi.useRealTimers()
    }
  })

  it('is the answer itself for Local and a refresh through Fusion', async () => {
    bridge.answer = LIST
    await expect(backend.libraryIndex('Cloud', true)).resolves.toEqual(LIST)
  })
})
