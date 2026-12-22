import { describe, expect, it } from 'vitest'
import { UNANALYZED_ARROW_COLOR } from '../quoting/viewer/plan-arrows'
import { holesInDirections } from './holes-paint'

const up = { x: 0, y: 0, z: 1 }
const side = { x: 1, y: 0, z: 0 }

describe('holesInDirections', () => {
  // hole1 is in a frame coloured 0x111111, cut from up, whose loose colour is 0x222222; hole2,
  // from the side, is in no row; hole3 has no direction.
  const paints = holesInDirections(
    [
      { tag: 'hole1', regions: [1, 2] },
      { tag: 'hole2', regions: [3] },
      { tag: 'hole3', regions: [4] },
    ],
    {
      directionOf: (tag) => ({ hole1: up, hole2: side })[tag],
      homeColorOf: (tag) => (tag === 'hole1' ? 0x111111 : null),
      directionColorOf: (direction) => (direction === up ? 0x222222 : 0x333333),
    },
  )

  it('paints a hole in the colour of the row it is in, as the tree draws it', () => {
    expect(paints.filter((paint) => paint.region <= 2).map((paint) => paint.color)).toEqual([
      0x111111, 0x111111,
    ])
  })

  it('paints a hole in no row in its direction’s colour, and one with none grey', () => {
    expect(paints.find((paint) => paint.region === 3)?.color).toBe(0x333333)
    expect(paints.find((paint) => paint.region === 4)?.color).toBe(UNANALYZED_ARROW_COLOR)
  })
})
