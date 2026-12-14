import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useActionToolpaths } from './use-action-toolpaths'

const path = (x: number) => ({
  points: [x, 0, 0, x, 0, 1],
  sections: [{ start: 0, end: 2, kind: 'cut' }],
})

/** Answers `fetch` from `served` by URL; a URL not served fails, as a missing file does. */
const serve = (served: Record<string, unknown>) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    return url in served
      ? new Response(JSON.stringify(served[url]), { status: 200 })
      : new Response('', { status: 404 })
  })

afterEach(() => vi.restoreAllMocks())

describe('useActionToolpaths', () => {
  it('reads each wanted action’s file, undefined until it is in', async () => {
    serve({ '/one/0-0.json': path(1), '/one/0-1.json': path(2) })
    const files = new Map([
      ['a', '0-0.json'],
      ['b', '0-1.json'],
    ])
    const { result } = renderHook(() => useActionToolpaths('/one/', files, ['a', 'b']))
    expect(result.current.toolpathOf('a')).toBeUndefined()
    await waitFor(() => expect(result.current.toolpaths).toHaveLength(2))
    expect(result.current.toolpathOf('a')).toEqual(path(1))
    expect(result.current.toolpaths.map((p) => p.points[0])).toEqual([1, 2])
  })

  it('answers none for an action with no file, and for a path with no points', async () => {
    serve({ '/two/0-0.json': { points: [], sections: [] } })
    const files = new Map<string, string | null>([
      ['a', '0-0.json'],
      ['refused', null],
    ])
    const { result } = renderHook(() => useActionToolpaths('/two/', files, ['a', 'refused']))
    expect(result.current.toolpathOf('refused')).toBeNull()
    await waitFor(() => expect(result.current.toolpathOf('a')).toBeNull())
    expect(result.current.toolpaths).toEqual([])
  })

  it('says a read failed rather than answering none, and reads it again when next wanted', async () => {
    const fetch = serve({})
    const files = new Map([['a', '0-0.json']])
    const { result, rerender } = renderHook(
      ({ ids }) => useActionToolpaths('/three/', files, ids),
      {
        initialProps: { ids: ['a'] },
      },
    )
    await waitFor(() => expect(result.current.failedOf('a')).toBe(true))
    expect(result.current.toolpathOf('a')).toBeUndefined()
    fetch.mockImplementation(async () => new Response(JSON.stringify(path(3)), { status: 200 }))
    rerender({ ids: [] })
    rerender({ ids: ['a'] })
    await waitFor(() => expect(result.current.toolpathOf('a')).toEqual(path(3)))
    expect(result.current.failedOf('a')).toBe(false)
  })

  it('reads nothing without a folder', () => {
    const fetch = serve({})
    const { result } = renderHook(() =>
      useActionToolpaths(null, new Map([['a', '0-0.json']]), ['a']),
    )
    expect(fetch).not.toHaveBeenCalled()
    expect(result.current.toolpaths).toEqual([])
  })
})
