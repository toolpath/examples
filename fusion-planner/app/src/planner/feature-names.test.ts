import { describe, expect, it } from 'vitest'

import { featureName, sheetsOf } from './feature-names'
import blindHole from './fixtures/blind-hole-datasheet.json'
import { partInputsOf } from './part-inputs'

/** A Ø10.795 mm blind hole 2.413 mm deep: Bladev2's, as Toolpath's staging Engine sent it. */
const BLIND_NAME = 'Blind hole Ø10.795 mm ↧2.413 mm'

const DOWN = { x: 0, y: 0, z: -1 }

const report = {
  partId: 'part1',
  meshPointCount: 8,
  meshTriangleCount: 4,
  kernelVersion: '0.39.0',
  preparationId: 'prep1',
  regions: [
    { idx: 0, splitOrigin: 0, shapeKind: 'Cylinder', area: 10, triangleStart: 0, triangleEnd: 2 },
    { idx: 1, splitOrigin: 1, shapeKind: 'Cylinder', area: 10, triangleStart: 2, triangleEnd: 4 },
  ],
  features: [
    { featureTag: 'HoleA', regionIdxs: [0], featureType: 'blind_hole', machiningDirection: DOWN },
    { featureTag: 'HoleB', regionIdxs: [1], featureType: 'blind_hole', machiningDirection: DOWN },
  ],
  candidateDirections: [DOWN],
  discoveredDirections: [DOWN],
}

describe('sheetsOf', () => {
  it('reads each datasheet by lower-cased tag and leaves out those Toolpath sent none for', () => {
    const sheets = sheetsOf({ HoleA: blindHole, HoleB: null })
    expect(Object.keys(sheets)).toEqual(['holea'])
    expect(sheets.holea!.diameter).toBeCloseTo(10.795, 3)
  })

  it('is empty for a file of another shape', () => {
    expect(sheetsOf(null)).toEqual({})
    expect(sheetsOf('nope')).toEqual({})
  })
})

describe('featureName', () => {
  it('names a hole by its size and depth, as Kennametal does', () => {
    expect(featureName('blind_hole', sheetsOf({ a: blindHole }).a, 'mm')).toBe(BLIND_NAME)
  })

  it('names a feature with no datasheet by its type', () => {
    expect(featureName('blind_hole', undefined, 'mm')).toBe('Blind hole')
  })
})

describe('partInputsOf with datasheets', () => {
  it('gives a hole its name and shape, which the Holes box groups by; one without a sheet has neither', () => {
    const inputs = partInputsOf(report, null, null, sheetsOf({ HoleA: blindHole }))!
    const a = inputs.featureOf('holea')!
    expect(a.label).toBe(BLIND_NAME)
    expect(a.bore?.hole?.kind).toBe('blind')
    expect(a.bore?.diameter).toBeCloseTo(10.795, 3)
    const b = inputs.featureOf('holeb')!
    expect(b.bore).toBeUndefined()
    expect(b.label).toBe('Blind hole')
  })

  it('names features by type alone where no datasheets are kept', () => {
    expect(partInputsOf(report, null, null)!.featureOf('holea')!.label).toBe('Blind hole')
  })
})
