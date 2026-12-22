import type { DirectionsKnown, PlanDirection } from '@toolpath/plan'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { JobEvent, PartFiles } from '../backend/types'
import { askStanding, NEAR_KNOWN, useDirectionAsks } from './use-direction-asks'

/*
  The direction asks, as quoting's: a direction a setup or frame is made facing is analyzed once,
  never one analyzed or a tilt direction's, "Analyzing…" until the report read again lists it,
  and asked again after a failure only by Retry, since each ask is a metered analysis.
*/

const listeners = new Set<(e: JobEvent) => void>()
const addDirections = vi.fn((_key: string, _directions: ReadonlyArray<PlanDirection>) =>
  Promise.resolve({ job: 'd1' }),
)
vi.mock('../backend/backend', () => ({
  backend: {
    addDirections: (key: string, directions: ReadonlyArray<PlanDirection>) =>
      addDirections(key, directions),
  },
  onJob: (listener: (e: JobEvent) => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}))

const files = { key: 'k', report: 'http://x/report.json', plans: [] } as unknown as PartFiles
const event = (over: Partial<JobEvent>): JobEvent => ({
  job: 'd1',
  kind: 'directions',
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

const UP: PlanDirection = { x: 0, y: 0, z: 1 }
const SIDE: PlanDirection = { x: 1, y: 0, z: 0 }
/** Detected, not analyzed: Paul's Frame 2, a face's own normal. */
const FACE: PlanDirection = {
  x: -0.032195722584912004,
  y: -0.9950982831201892,
  z: 0.09350316774573601,
}
/** Neither: a face's axis Toolpath never detected. */
const ODD: PlanDirection = { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2 }
const TILT: PlanDirection = { x: 0, y: -0.9945, z: 0.1045 }

const known = (analyzed: ReadonlyArray<PlanDirection>): DirectionsKnown => ({
  analyzed,
  discovered: [...analyzed, FACE],
  pending: false,
})
const BEFORE = { reportId: 'r1' }
const AFTER = { reportId: 'r2' }

describe('askStanding', () => {
  it('reads an analyzed direction as analyzed, asked or not', () => {
    expect(askStanding('analyzed', undefined, BEFORE)).toBe('analyzed')
    expect(askStanding('analyzed', { state: 'failed', refusal: 'no' }, BEFORE)).toBe('analyzed')
  })

  it('reads one never asked for as to be asked, detected or not', () => {
    expect(askStanding('unanalyzed', undefined, BEFORE)).toBe('unanalyzed')
    expect(askStanding('undetected', undefined, BEFORE)).toBe('unanalyzed')
  })

  it('is analyzing from the ask until the report read again, failed if that one doesn’t list it', () => {
    expect(askStanding('unanalyzed', { state: 'queued' }, BEFORE)).toBe('analyzing')
    expect(askStanding('unanalyzed', { state: 'out' }, BEFORE)).toBe('analyzing')
    expect(askStanding('unanalyzed', { state: 'done', report: BEFORE }, BEFORE)).toBe('analyzing')
    expect(askStanding('unanalyzed', { state: 'done', report: BEFORE }, AFTER)).toBe('failed')
    expect(askStanding('undetected', { state: 'failed', refusal: 'no' }, BEFORE)).toBe('failed')
  })
})

describe('useDirectionAsks', () => {
  beforeEach(() => {
    listeners.clear()
    addDirections.mockClear()
  })

  const hook = (onAnalyzed = vi.fn(() => Promise.resolve()), tilting = false) => {
    const refuse = vi.fn()
    const rendered = renderHook(
      ({ report, directions, tiltDirections, tilting }) =>
        useDirectionAsks({
          partKey: 'k',
          report,
          directions,
          tiltDirections,
          tilting,
          onAnalyzed,
          refuse,
        }),
      {
        initialProps: {
          report: BEFORE as unknown,
          directions: known([UP, SIDE]),
          tiltDirections: [TILT] as ReadonlyArray<PlanDirection>,
          tilting,
        },
      },
    )
    return { ...rendered, refuse, onAnalyzed }
  }

  it('asks nothing for a direction analyzed, or a tilt direction, whose features are in', () => {
    const { result } = hook()
    act(() => result.current.analyze([UP]))
    act(() => result.current.analyze([TILT]))
    expect(addDirections).not.toHaveBeenCalled()
    expect(result.current.standingOf(UP)).toBe('analyzed')
    expect(result.current.standingOf(TILT)).toBe('analyzed')
  })

  it('says where a direction stands with the part for the tree, a tilt direction’s analyzed', () => {
    const { result } = hook()
    expect(result.current.analysisOf(UP)).toBe('analyzed')
    expect(result.current.analysisOf(TILT)).toBe('analyzed')
    expect(result.current.analysisOf(FACE)).toBe('unanalyzed')
    expect(result.current.analysisOf(ODD)).toBe('undetected')
  })

  it('asks once, is analyzing until the report read again lists the direction', async () => {
    const { result, rerender, onAnalyzed } = hook()
    expect(result.current.standingOf(FACE)).toBe('unanalyzed')
    act(() => result.current.analyze([FACE]))
    act(() => result.current.analyze([FACE]))
    expect(addDirections).toHaveBeenCalledTimes(1)
    expect(addDirections).toHaveBeenCalledWith('k', [FACE])
    expect(result.current.standingOf(FACE)).toBe('analyzing')
    await send(event({ message: 'Analyzing the new direction' }))
    await send(event({ state: 'done', result: { partId: 'p', preparationId: 'prep-2', files } }))
    expect(onAnalyzed).toHaveBeenCalledWith(files)
    expect(result.current.standingOf(FACE)).toBe('analyzing')
    rerender({
      report: AFTER,
      directions: known([UP, SIDE, FACE]),
      tiltDirections: [TILT],
      tilting: false,
    })
    expect(result.current.standingOf(FACE)).toBe('analyzed')
    act(() => result.current.analyze([FACE]))
    expect(addDirections).toHaveBeenCalledTimes(1)
  })

  it('asks for every new direction of one edit in one job, as Add frames confirms two', () => {
    const { result } = hook()
    act(() => result.current.analyze([FACE, ODD, UP]))
    expect(addDirections).toHaveBeenCalledTimes(1)
    expect(addDirections).toHaveBeenCalledWith('k', [FACE, ODD])
    expect(result.current.standingOf(ODD)).toBe('analyzing')
  })

  it('asks for a direction Toolpath never detected, a face’s own axis', () => {
    const { result } = hook()
    expect(result.current.standingOf(ODD)).toBe('unanalyzed')
    act(() => result.current.analyze([ODD]))
    expect(addDirections).toHaveBeenCalledWith('k', [ODD])
    expect(result.current.standingOf(ODD)).toBe('analyzing')
  })

  it('sends what is asked while a job is out together once it ends', async () => {
    const { result } = hook()
    act(() => result.current.analyze([FACE]))
    act(() => result.current.analyze([ODD]))
    act(() => result.current.analyze([{ ...ODD, x: 1e-9 }]))
    expect(addDirections).toHaveBeenCalledTimes(1)
    expect(result.current.standingOf(ODD)).toBe('analyzing')
    await send(event({ state: 'done', result: { files } }))
    expect(addDirections).toHaveBeenCalledTimes(2)
    expect(addDirections).toHaveBeenLastCalledWith('k', [ODD, { ...ODD, x: 1e-9 }])
  })

  it('fails, saying why, and asks again only by Retry', async () => {
    const { result, refuse } = hook()
    act(() => result.current.analyze([FACE]))
    await send(event({ state: 'failed', error: 'Toolpath is busy' }))
    expect(refuse).toHaveBeenCalledWith('Toolpath is busy')
    expect(result.current.standingOf(FACE)).toBe('failed')
    expect(result.current.refusalOf(FACE)).toBe('Toolpath is busy')
    act(() => result.current.analyze([FACE]))
    expect(addDirections).toHaveBeenCalledTimes(1)
    act(() => result.current.retry(FACE))
    expect(addDirections).toHaveBeenCalledTimes(2)
    expect(result.current.standingOf(FACE)).toBe('analyzing')
    expect(result.current.refusalOf(FACE)).toBeNull()
  })

  it('fails where the report read again still doesn’t list the direction', async () => {
    const { result, rerender } = hook()
    act(() => result.current.analyze([FACE]))
    await send(event({ state: 'done', result: { files } }))
    rerender({
      report: AFTER,
      directions: known([UP, SIDE]),
      tiltDirections: [TILT],
      tilting: false,
    })
    expect(result.current.standingOf(FACE)).toBe('failed')
  })

  it('waits while the tilt analysis runs, and asks only what the tilt didn’t bring', () => {
    // FACE and ODD asked while the tilt is out; the tilt brings ODD as one of its directions.
    const { result, rerender } = hook(undefined, true)
    act(() => result.current.analyze([FACE]))
    act(() => result.current.analyze([ODD]))
    expect(addDirections).not.toHaveBeenCalled()
    expect(result.current.standingOf(FACE)).toBe('analyzing')
    rerender({
      report: AFTER,
      directions: known([UP, SIDE]),
      tiltDirections: [TILT, ODD],
      tilting: false,
    })
    expect(addDirections).toHaveBeenCalledTimes(1)
    expect(addDirections).toHaveBeenCalledWith('k', [FACE])
    expect(result.current.standingOf(ODD)).toBe('analyzed')
  })

  it('refuses a near copy of a direction the part has, asking nothing', () => {
    const { result, refuse } = hook()
    // 0.05° off FACE, which Toolpath detected.
    const near = { x: -0.032195722584912004, y: -0.9950982831201892, z: 0.0944 }
    act(() => result.current.analyze([near]))
    expect(addDirections).not.toHaveBeenCalled()
    expect(refuse).toHaveBeenCalledWith(NEAR_KNOWN)
    expect(result.current.standingOf(near)).toBe('failed')
    expect(result.current.refusalOf(near)).toBe(NEAR_KNOWN)
  })

  it('hears only the job it started: another of the part’s, ending first, is not its own', async () => {
    addDirections.mockReturnValueOnce(Promise.resolve({ job: 'd2' }))
    const { result, onAnalyzed } = hook()
    act(() => result.current.analyze([FACE]))
    // A job from before, as one left running when the palette was opened again.
    await send(event({ job: 'd1', state: 'done', result: { files } }))
    expect(onAnalyzed).not.toHaveBeenCalled()
    expect(result.current.standingOf(FACE)).toBe('analyzing')
    await send(event({ job: 'd2', state: 'done', result: { files } }))
    expect(onAnalyzed).toHaveBeenCalledWith(files)
  })

  it('hears only its own part’s directions job, and only while it is out', async () => {
    const { result, onAnalyzed } = hook()
    await send(event({ state: 'done', result: { files } }))
    act(() => result.current.analyze([FACE]))
    await send(event({ key: 'other', state: 'done', result: { files } }))
    await send(event({ kind: 'tilt', state: 'done', result: { files } }))
    expect(onAnalyzed).not.toHaveBeenCalled()
    expect(result.current.standingOf(FACE)).toBe('analyzing')
  })
})
