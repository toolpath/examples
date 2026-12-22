import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { JobEvent, PartFiles } from '../backend/types'
import { tiltStanding, useTiltAsk } from './use-tilt-ask'

/*
  The tilt ask, as quoting's: asked only where the report isn't read for the tilt, "Analyzing…"
  until the report read again is, and asked again after a failure only by Retry, since each ask is
  a metered analysis.
*/

const listeners = new Set<(e: JobEvent) => void>()
const addTilt = vi.fn((_key: string, _tilt: number) => Promise.resolve({ job: 't1' }))
vi.mock('../backend/backend', () => ({
  backend: { addTilt: (key: string, tilt: number) => addTilt(key, tilt) },
  onJob: (listener: (e: JobEvent) => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}))

const files = { key: 'k', report: 'http://x/report.json', plans: [] } as unknown as PartFiles
const event = (over: Partial<JobEvent>): JobEvent => ({
  job: 't1',
  kind: 'tilt',
  key: 'k',
  state: 'running',
  message: null,
  progress: null,
  result: null,
  error: null,
  ...over,
})
/** A job event, then the add-in's answer to the job's start, which may come after it. */
const send = (e: JobEvent) =>
  act(async () => {
    listeners.forEach((listener) => listener(e))
    await Promise.resolve()
  })

const UNREAD = { reportId: 'r1' }
const READ = { reportId: 'r2', maxTiltDeg: 90 }

describe('tiltStanding', () => {
  it('reads a report read for the tilt or more as analyzed, asked or not', () => {
    expect(tiltStanding(90, READ, null)).toBe('analyzed')
    expect(tiltStanding(45, READ, null)).toBe('analyzed')
    expect(tiltStanding(120, READ, null)).toBe('unanalyzed')
  })

  it('is analyzing from the ask until the report read again, failed if that one isn’t read for it', () => {
    expect(tiltStanding(90, UNREAD, { tilt: 90, state: 'out' })).toBe('analyzing')
    expect(tiltStanding(90, UNREAD, { tilt: 90, state: 'done', report: UNREAD })).toBe('analyzing')
    expect(tiltStanding(90, { ...UNREAD }, { tilt: 90, state: 'done', report: UNREAD })).toBe(
      'failed',
    )
    expect(tiltStanding(90, UNREAD, { tilt: 90, state: 'failed', refusal: 'no' })).toBe('failed')
  })
})

describe('useTiltAsk', () => {
  beforeEach(() => {
    listeners.clear()
    addTilt.mockClear()
  })

  const hook = (report: unknown, onAnalyzed = vi.fn(() => Promise.resolve())) => {
    const refuse = vi.fn()
    const rendered = renderHook(
      ({ report }) => useTiltAsk({ partKey: 'k', report, onAnalyzed, refuse }),
      { initialProps: { report } },
    )
    return { ...rendered, refuse, onAnalyzed }
  }

  it('asks nothing of a report read for the tilt already', () => {
    const { result } = hook(READ)
    act(() => result.current.ensure(90))
    expect(addTilt).not.toHaveBeenCalled()
    expect(result.current.standingOf(90)).toBe('analyzed')
  })

  it('asks once, is analyzing until the report read again is read for the tilt', async () => {
    const { result, rerender, onAnalyzed } = hook(UNREAD)
    expect(result.current.standingOf(90)).toBe('unanalyzed')
    act(() => result.current.ensure(90))
    act(() => result.current.ensure(90))
    expect(addTilt).toHaveBeenCalledTimes(1)
    expect(addTilt).toHaveBeenCalledWith('k', 90)
    expect(result.current.standingOf(90)).toBe('analyzing')
    await send(event({ message: 'Analyzing the part at its tilt' }))
    await send(event({ state: 'done', result: { covered: false, files } }))
    expect(onAnalyzed).toHaveBeenCalledWith(files)
    expect(result.current.standingOf(90)).toBe('analyzing')
    rerender({ report: READ })
    expect(result.current.standingOf(90)).toBe('analyzed')
  })

  it('fails, saying why, and asks again only by Retry', async () => {
    const { result, refuse } = hook(UNREAD)
    act(() => result.current.ensure(90))
    await send(event({ state: 'failed', error: 'Toolpath is busy' }))
    expect(refuse).toHaveBeenCalledWith('Toolpath is busy')
    expect(result.current.standingOf(90)).toBe('failed')
    expect(result.current.refusal).toBe('Toolpath is busy')
    act(() => result.current.ensure(90))
    expect(addTilt).toHaveBeenCalledTimes(1)
    act(() => result.current.retry(90))
    expect(addTilt).toHaveBeenCalledTimes(2)
    expect(result.current.standingOf(90)).toBe('analyzing')
    expect(result.current.refusal).toBeNull()
  })

  it('fails where the report read again still isn’t read for the tilt', async () => {
    const { result, rerender } = hook(UNREAD)
    act(() => result.current.ensure(90))
    await send(event({ state: 'done', result: { covered: false, files } }))
    rerender({ report: { ...UNREAD } })
    expect(result.current.standingOf(90)).toBe('failed')
  })

  it('hears only its own part’s tilt job, and only while it is out', async () => {
    const { result, onAnalyzed } = hook(UNREAD)
    await send(event({ state: 'done', result: { files } }))
    act(() => result.current.ensure(90))
    await send(event({ key: 'other', state: 'done', result: { files } }))
    await send(event({ kind: 'directions', state: 'done', result: { files } }))
    expect(onAnalyzed).not.toHaveBeenCalled()
    expect(result.current.standingOf(90)).toBe('analyzing')
  })
})
