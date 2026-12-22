import { type DraftSetup, frameDirectionsOf } from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import type { StagedFrame } from '../quoting/plan/quick-frames'
import { frameWayOf, liveStaged, NOT_ANALYZED } from './frame-way'

const up = { x: 0, y: 0, z: 1 }
const side = { x: 1, y: 0, z: 0 }
const tilt = { x: 0.5, y: 0, z: Math.sqrt(3) / 2 }
const back = { x: 0, y: -1, z: 0 }

const setup = (id: string, direction: typeof up, extra: Partial<DraftSetup> = {}): DraftSetup => ({
  id,
  name: id,
  direction,
  machineProfileId: 'default',
  toolCrib: [],
  workholding: 'syntheticVise',
  process: '3axis',
  features: [],
  ...extra,
})
/** A 3+2 setup held up, with a frame tilted 30° (`tilt`). */
const held = setup('Op 20', up, {
  process: '3+2',
  features: [{ tag: 'hole1' }, { tag: 'hole2', direction: tilt }],
})
const pick = (region: number) => ({ axis: side, from: 'plane' as const, flipped: false, region })

describe('frameWayOf', () => {
  it('snaps a face a hair off one of the part’s directions to it, exactly as served', () => {
    const result = frameWayOf({ x: 0.0005, y: 0, z: 1 }, [side, up])
    expect(result).toEqual({ way: up })
    expect('way' in result && result.way).toBe(up)
  })

  it('refuses a face facing none of the part’s directions, in Add setup’s words', () => {
    expect(frameWayOf({ x: 0, y: 1, z: 0 }, [side, up])).toEqual({ refused: NOT_ANALYZED })
  })
})

describe('liveStaged', () => {
  const plain = setup('Op 10', back, { features: [{ tag: 'hole3' }] })

  it('keeps what Confirm can still do', () => {
    expect(frameDirectionsOf(held)).toEqual([up, tilt])
    const staged: Array<StagedFrame> = [
      { kind: 'face', direction: side, pick: pick(4) },
      { kind: 'setup', setupId: 'Op 10' },
      { kind: 'drop', direction: tilt },
    ]
    expect(liveStaged(staged, held, [held, plain])).toEqual(staged)
  })

  it('lets go of a setup listed to move in that the draft lost, or that is 3 axis no longer', () => {
    const staged: Array<StagedFrame> = [{ kind: 'setup', setupId: 'Op 10' }]
    // Undone, or removed from the tree: its row went, and so does its count.
    expect(liveStaged(staged, held, [held])).toEqual([])
    expect(liveStaged(staged, held, [held, { ...plain, process: '3+2' }])).toEqual([])
  })

  it('lets go of a frame listed to remove that the setup no longer has', () => {
    const staged: Array<StagedFrame> = [{ kind: 'drop', direction: tilt }]
    const without = setup('Op 20', up, { process: '3+2', features: [{ tag: 'hole1' }] })
    expect(liveStaged(staged, without, [without])).toEqual([])
  })

  it('lets go of a new frame facing a way the setup now has a frame for', () => {
    const staged: Array<StagedFrame> = [{ kind: 'face', direction: tilt, pick: pick(4) }]
    expect(liveStaged(staged, held, [held])).toEqual([])
  })
})
