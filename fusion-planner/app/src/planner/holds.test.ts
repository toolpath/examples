import { type DraftSetup, framesOf, sameDirection } from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import { folderNameOf, fusionLayoutOf, statedSetupsOf } from './holds'

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }
const TILT = { x: 0.5, y: 0, z: Math.sqrt(3) / 2 }
const SIDE = { x: 1, y: 0, z: 0 }

const setup = (id: string, direction: typeof UP, extra: Partial<DraftSetup> = {}): DraftSetup => ({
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

/** A 3+2 setup held `UP`, cutting `hole1` from its own direction, `hole2` tilted and `hole3` from the side. */
const tilted = (id: string) =>
  setup(id, UP, {
    process: '3+2',
    features: [
      { tag: 'hole1' },
      { tag: 'hole2', direction: TILT },
      { tag: 'hole3', direction: SIDE },
    ],
  })

describe('statedSetupsOf', () => {
  it('tells a 3 axis setup as it is', () => {
    const plain = setup('Op 10', DOWN, { features: [{ tag: 'hole1' }] })
    expect(statedSetupsOf([plain])).toEqual([{ setup: plain, holdId: 'Op 10', frame: null }])
  })

  it('tells a 3+2 setup as a 3 axis setup per direction, each with the features cut from it', () => {
    const op = tilted('Op 20')
    const frames = framesOf(op)
    const stated = statedSetupsOf([op])
    expect(stated.map((each) => each.setup.process)).toEqual(['3axis', '3axis', '3axis'])
    expect(stated.map((each) => each.setup.direction)).toEqual([UP, TILT, SIDE])
    expect(stated.map((each) => each.setup.features)).toEqual([
      [{ tag: 'hole1' }],
      [{ tag: 'hole2' }],
      [{ tag: 'hole3' }],
    ])
    // Its own direction keeps its id and name; each other is its frame's.
    expect(stated.map((each) => each.setup.id)).toEqual(['Op 20', frames[1]!.id, frames[2]!.id])
    expect(stated.map((each) => each.frame)).toEqual([null, frames[1]!.name, frames[2]!.name])
    expect(stated.every((each) => each.holdId === 'Op 20' && !('frames' in each.setup))).toBe(true)
  })

  it('keeps a 3+2 setup’s settings on each direction told', () => {
    const op = { ...tilted('Op 20'), workholding: 'vacuumTable' as const }
    expect(statedSetupsOf([op]).every((each) => each.setup.workholding === 'vacuumTable')).toBe(
      true,
    )
  })
})

describe('fusionLayoutOf', () => {
  it('names each of the plan’s first setups for its setup, and holds none for 3 axis setups', () => {
    expect(fusionLayoutOf([setup('Op 10', UP), setup('Op 20', DOWN)])).toEqual({
      setupNames: ['Op 10', 'Op 20'],
      setupDirections: [
        [0, 0, 1],
        [0, 0, -1],
      ],
      holds: [],
    })
  })

  it('holds a 3+2 setup’s own direction and its frames as one Fusion setup, a Fusion folder per frame', () => {
    const op = tilted('Op 20')
    const frames = framesOf(op)
    const layout = fusionLayoutOf([setup('Op 10', DOWN), op])
    expect(layout.setupNames).toEqual(['Op 10', 'Op 20', frames[1]!.name, frames[2]!.name])
    expect(layout.holds).toEqual([
      {
        setups: [1, 2, 3],
        directions: [
          [0, 0, 1],
          [TILT.x, TILT.y, TILT.z],
          [1, 0, 0],
        ],
        direction: [0, 0, 1],
        name: 'Op 20',
        folders: [null, frames[1]!.name, frames[2]!.name],
      },
    ])
  })

  it('holds nothing for a 3+2 setup cutting from its own direction alone: it is a setup like any other', () => {
    const op = setup('Op 10', UP, { process: '3+2', features: [{ tag: 'hole1' }] })
    expect(fusionLayoutOf([op]).holds).toEqual([])
  })

  it('tells no empty frame: Toolpath has nothing to cut from it', () => {
    const op = setup('Op 10', UP, { process: '3+2', frames: [UP, SIDE] })
    const layout = fusionLayoutOf([op])
    expect(layout.setupDirections).toEqual([[0, 0, 1]])
    expect(layout.holds).toEqual([])
  })
})

describe('folderNameOf', () => {
  it('names a plan setup for the setup or frame facing its way, and none where none does', () => {
    const op = setup('Op 20', UP, { process: '3+2', features: [{ tag: 'hole2', direction: TILT }] })
    const name = folderNameOf([setup('Op 10', DOWN), op])
    expect(name(DOWN)).toBe('Op 10')
    expect(name(UP)).toBe('Op 20')
    expect(name(TILT)).toBe(
      framesOf(op).find((frame) => sameDirection(frame.direction, TILT))?.name,
    )
    expect(name(SIDE)).toBeNull()
  })
})
