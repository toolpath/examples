import type { DraftSetup, PlanDirection } from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import { arrowColorsOf, arrowOf, arrowsOf } from './setup-arrows'

const UP = { x: 0, y: 0, z: 1 }
const TILT = { x: 0.5, y: 0, z: Math.sqrt(3) / 2 }
const SIDE = { x: 1, y: 0, z: 0 }
const BACK = { x: 0, y: -1, z: 0 }
const ways = [UP, TILT, SIDE, BACK]
const directionIndex = (direction: PlanDirection) =>
  ways.findIndex(
    (each) => each.x === direction.x && each.y === direction.y && each.z === direction.z,
  )

const setup = (
  id: string,
  direction: PlanDirection,
  extra: Partial<DraftSetup> = {},
): DraftSetup => ({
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
// A 3+2 setup held up, cutting from up, 30° off it and the side; a 3 axis setup from the back.
const held = setup('a', UP, {
  process: '3+2',
  features: [
    { tag: 'hole1' },
    { tag: 'hole2', direction: TILT },
    { tag: 'slot3', direction: SIDE },
  ],
})
const plain = setup('b', BACK, { features: [{ tag: 'slot4' }] })
const row = (setupId: string, isFrame: boolean, indexes: Array<number>) => ({
  setupId,
  isFrame,
  orientations: indexes.map((directionIndex) => ({ directionIndex })),
})

describe('arrowsOf', () => {
  it('draws one arrow per setup at the top, a 3+2 setup’s its machine Z, not one per frame', () => {
    // As the tree lists them: the 3+2 setup's rows are its frames, so it has no way of its own.
    const top = [row('a', false, []), row('b', false, [3])]
    expect(arrowsOf(top, [held, plain], directionIndex)).toEqual([0, 3])
  })

  it('draws a frame’s own way, not its setup’s machine Z', () => {
    expect(arrowOf(row('a', true, [1]), [held, plain], directionIndex)).toBe(1)
  })

  it('draws none for a setup facing no direction of the part', () => {
    expect(arrowsOf([row('c', false, [])], [held, plain], directionIndex)).toEqual([])
  })
})

describe('arrowColorsOf', () => {
  const setups = [
    { id: 'a', direction: TILT },
    { id: 'b', direction: TILT },
    { id: 'c', direction: SIDE },
  ]

  it('colours a direction as the first setup held along it, else its loose colour', () => {
    expect(
      arrowColorsOf(
        ways,
        setups,
        new Map([
          ['a', 0xaa],
          ['b', 0xbb],
        ]),
        [0x01, 0x02, 0x03, 0x04],
      ),
    ).toEqual([
      { direction: UP, color: 0x01 },
      { direction: TILT, color: 0xaa },
      // `c` has no colour of its own: its direction's loose one.
      { direction: SIDE, color: 0x03 },
      { direction: BACK, color: 0x04 },
    ])
  })

  it('leaves out a direction with neither', () => {
    expect(arrowColorsOf(ways, [], new Map(), [0x01])).toEqual([{ direction: UP, color: 0x01 }])
  })
})
