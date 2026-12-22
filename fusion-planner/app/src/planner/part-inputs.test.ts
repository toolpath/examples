import { applyDraftAction, type DraftAction } from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import { MACHINE_ID, MAX_TILT_DEG } from './engine-defaults'
import { emptyDraft } from './local-draft'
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

  it('makes a setup added first with the defaults given: Settings’ crib and workholding', () => {
    const toolCrib = [{ kind: 'explicit' as const, id: 'local://Drills' }]
    const defaults = {
      machineProfileId: MACHINE_ID,
      toolCrib,
      workholding: 'vacuumTable' as const,
      process: '3axis' as const,
    }
    const inputs = partInputsOf(report, null, null, null, 'mm', defaults)!
    const done = applyDraftAction(
      emptyDraft(),
      { kind: 'addSetup', direction: UP, id: 's1' },
      inputs.rules,
    )
    expect('draft' in done && done.draft.setups[0]).toMatchObject({
      machineProfileId: MACHINE_ID,
      toolCrib,
      workholding: 'vacuumTable',
      process: '3axis',
    })
  })

  it('puts a setup on the add-in’s one machine, which tilts a 3+2 setup to its frames', () => {
    const inputs = partInputsOf(report, null, null)!
    expect(inputs.rules.defaults.machineProfileId).toBe(MACHINE_ID)
    expect(inputs.rules.maxTiltOf?.(MACHINE_ID)).toBe(MAX_TILT_DEG)
    const actions: Array<DraftAction> = [
      { kind: 'addSetup', direction: UP, id: 's1' },
      { kind: 'setProcess', setupId: 's1', process: '3+2', processes: ['3axis', '3+2'] },
      { kind: 'addFrame', setupId: 's1', direction: { x: 1, y: 0, z: 0 } },
    ]
    let draft = emptyDraft()
    for (const action of actions) {
      const done = applyDraftAction(draft, action, inputs.rules)
      expect('refused' in done ? done.refused : null).toBeNull()
      if ('draft' in done) {
        draft = done.draft
      }
    }
    expect(draft.setups[0]?.frames).toEqual([{ x: 1, y: 0, z: 0 }])
  })

  it('keeps a tilt direction’s features out of the part, for a 3+2 setup’s Adopt alone', () => {
    const TILT = { x: 0, y: 0.5, z: 0.8660254037844386 }
    const tilted = {
      ...report,
      maxTiltDeg: MAX_TILT_DEG,
      tiltDirections: [TILT],
      features: [
        ...report.features,
        {
          featureTag: 'TiltPocket',
          regionIdxs: [0],
          featureType: 'pocket',
          machiningDirection: TILT,
        },
      ],
    }
    const inputs = partInputsOf(tilted, null, null)!
    expect(inputs.model.features.map((feature) => feature.tag)).toEqual(['TopFace', 'hole1'])
    expect(inputs.tiltFeatures.map((feature) => feature.tag)).toEqual(['TiltPocket'])
    expect(inputs.viewerWithout).toEqual(['tiltpocket'])
    // Frames still snap to it: the model keeps the report's tilt directions.
    expect(inputs.model.tiltDirections).toEqual([TILT])
    expect(inputs.featureOf('TiltPocket')).toBeNull()
  })

  it('keeps every feature in the part with no tilt read', () => {
    const inputs = partInputsOf(report, null, null)!
    expect(inputs.tiltFeatures).toEqual([])
    expect(inputs.viewerWithout).toEqual([])
  })

  it('is null for a report the viewer cannot read', () => {
    expect(partInputsOf({ nope: true }, null, null)).toBeNull()
  })
})
