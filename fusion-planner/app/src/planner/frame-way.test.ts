import { describe, expect, it } from 'vitest'

import { frameDirections, frameWayOf } from './frame-way'

const up = { x: 0, y: 0, z: 1 }
const side = { x: 1, y: 0, z: 0 }
const tilted = { x: 0, y: 0.5, z: 0.8660254037844386 }

describe('frameWayOf', () => {
  it('snaps a face a hair off one of the part’s directions to it, exactly as served', () => {
    const way = frameWayOf({ x: 0.0005, y: 0, z: 1 }, { candidateDirections: [side, up] })
    expect(way).toBe(up)
  })

  it('snaps to a tilt direction the part was read at its tilt for, as quoting’s quickFrame does', () => {
    const model = { candidateDirections: [side, up], tiltDirections: [tilted] }
    expect(frameWayOf({ x: 0, y: 0.5001, z: 0.866 }, model)).toBe(tilted)
    expect(frameDirections(model)).toEqual([side, up, tilted])
  })

  it('faces a face no direction is read from yet by the face’s own axis: a frame asks no analysis', () => {
    const way = frameWayOf({ x: 0, y: 2, z: 0 }, { candidateDirections: [side, up] })
    expect(way).toEqual({ x: 0, y: 1, z: 0 })
  })
})
