import { describe, expect, it } from 'vitest'

import { frameWayOf, NOT_ANALYZED } from './frame-way'

const up = { x: 0, y: 0, z: 1 }
const side = { x: 1, y: 0, z: 0 }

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
