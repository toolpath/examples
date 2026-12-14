import { describe, expect, it } from 'vitest'

import { partInputsOf } from './part-inputs'

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }

/** The smallest report the viewer reads: two regions, a feature from each side. */
const report = {
  partId: 'part1',
  meshPointCount: 8,
  meshTriangleCount: 4,
  kernelVersion: '0.39.0',
  preparationId: 'prep1',
  regions: [
    { idx: 0, splitOrigin: 0, shapeKind: 'Plane', area: 10, triangleStart: 0, triangleEnd: 2 },
    { idx: 1, splitOrigin: 1, shapeKind: 'Cylinder', area: 5, triangleStart: 2, triangleEnd: 4 },
  ],
  features: [
    { featureTag: 'TopFace', regionIdxs: [0], featureType: 'face', machiningDirection: UP },
    { featureTag: 'hole1', regionIdxs: [1], featureType: 'hole', machiningDirection: DOWN },
  ],
  candidateDirections: [UP, DOWN],
  discoveredDirections: [UP, DOWN],
}

describe('partInputsOf', () => {
  it('reads features by lower-cased tag, named by type, with the rules plan edits go by', () => {
    const inputs = partInputsOf(report, null, null)!
    expect(inputs.preparationId).toBe('prep1')
    expect(inputs.kernelVersion).toBe('0.39.0')
    expect(inputs.featureOf('TOPFACE')).toMatchObject({
      tag: 'TopFace',
      type: 'face',
      regions: [0],
    })
    expect(inputs.rules.regionsOf('hole1')).toEqual([1])
    expect(inputs.rules.kernel).toBe('0.39.0')
    expect(inputs.planPart.featureLabel('hole1')).toBe(inputs.featureOf('hole1')!.label)
    expect(inputs.directions.analyzed).toHaveLength(2)
  })

  it('finds a feature the plan trimmed, which the report does not list', () => {
    const plan = {
      planId: 'p',
      jobId: 'j',
      level: 'planned' as const,
      kernelVersion: '0.39.0',
      issues: [],
      setups: [],
      setupPlan: null,
      trimmedFeatures: [
        {
          featureTag: 'trim1',
          featureType: 'pocket',
          regionIdxs: [0],
          machiningDirection: UP,
          fromFeatureTag: 'TopFace',
        },
      ],
    }
    const inputs = partInputsOf(report, plan, null)!
    expect(inputs.isTrimmed('trim1')).toBe(true)
    expect(inputs.featureOf('trim1')?.regions).toEqual([0])
  })

  it('is null for a report the viewer cannot read', () => {
    expect(partInputsOf({ nope: true }, null, null)).toBeNull()
  })
})
