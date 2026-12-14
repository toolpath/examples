import type { Gap } from '@toolpath/tool-drawing/clearance'
import { describe, expect, it } from 'vitest'
import { orientationFor } from '@toolpath/tool-drawing'
import { minimumClearance, reachCurveOf, SHEET_BOX } from './tool-sheet'

describe('reachCurveOf', () => {
  it('reads a datasheet’s reach curve', () => {
    expect(
      reachCurveOf({ reachCurve: { horizontalOffset: [0, 1.5], verticalOffset: [0, 12] } }),
    ).toEqual({ horizontalOffset: [0, 1.5], verticalOffset: [0, 12] })
  })

  it('reads none from a datasheet without one, an empty one, or one of uneven or non-numeric offsets', () => {
    expect(reachCurveOf(null)).toBeNull()
    expect(reachCurveOf({})).toBeNull()
    expect(reachCurveOf({ reachCurve: { horizontalOffset: [], verticalOffset: [] } })).toBeNull()
    expect(
      reachCurveOf({ reachCurve: { horizontalOffset: [0, 1], verticalOffset: [0] } }),
    ).toBeNull()
    expect(
      reachCurveOf({ reachCurve: { horizontalOffset: [0, 'x'], verticalOffset: [0, 1] } }),
    ).toBeNull()
    expect(
      reachCurveOf({ reachCurve: { horizontalOffset: [0, Number.NaN], verticalOffset: [0, 1] } }),
    ).toBeNull()
  })
})

describe('minimumClearance', () => {
  const gap = (part: string, room: number, clears = true): Gap =>
    ({ part, r: 1, z: 1, gap: room, clears }) as Gap
  it('is the tighter of the two gaps, with the part and the way it was measured', () => {
    expect(
      minimumClearance({ axial: { ...gap('nose', 3), wall: 5 }, radial: gap('shank', 1.2) }),
    ).toEqual({ gap: 1.2, clears: true, part: 'shank', way: 'sideways' })
    expect(
      minimumClearance({ axial: { ...gap('flange', 0.8), wall: 5 }, radial: gap('shank', 1.2) }),
    ).toEqual({ gap: 0.8, clears: true, part: 'holder', way: 'above' })
  })

  it('does not clear where either gap falls short, and is null with neither measured', () => {
    expect(
      minimumClearance({
        axial: { ...gap('nose', 0.1, false), wall: 5 },
        radial: gap('shank', 0.05),
      })?.clears,
    ).toBe(false)
    expect(minimumClearance({ axial: null, radial: gap('neck', 0.3, false) })).toEqual({
      gap: 0.3,
      clears: false,
      part: 'neck',
      way: 'sideways',
    })
    expect(minimumClearance({ axial: null, radial: null })).toBeNull()
  })
})

describe('the tool drawing’s box', () => {
  it('stands the tool however wide the panel: never as wide as it is tall', () => {
    expect(orientationFor({ width: SHEET_BOX.maxWidth, height: SHEET_BOX.height })).toBe('vertical')
    // A panel narrower than the box's widest stands it too.
    expect(orientationFor({ width: 280, height: SHEET_BOX.height })).toBe('vertical')
  })
})
