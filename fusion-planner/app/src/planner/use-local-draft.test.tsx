import { act, renderHook } from '@testing-library/react'
import type { DraftDefaults } from '@toolpath/plan'
import { describe, expect, it, vi } from 'vitest'

import type { PartInputsHeld } from '../quoting/plan/plan-draft'
import { MACHINE_ID } from './engine-defaults'
import { partInputsOf } from './part-inputs'
import { useLocalDraft } from './use-local-draft'

/*
  A setup added first takes the part's Settings — its crib, and the workholding chosen — as they
  stand when it is added (`defaultsFor`), not as they were when the page opened.
*/

vi.mock('../backend/backend', () => ({
  backend: { saveDraft: () => Promise.resolve() },
}))

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }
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
const rules = partInputsOf(report, null, null)!.rules

describe('useLocalDraft', () => {
  it('makes a setup added first with the defaults for the draft’s inputs as they stand', () => {
    let workholding: DraftDefaults['workholding'] = 'syntheticVise'
    const defaultsFor = (held: PartInputsHeld): DraftDefaults => ({
      machineProfileId: MACHINE_ID,
      toolCrib: held.toolCrib,
      workholding,
      process: '3axis',
    })
    const { result } = renderHook(() => useLocalDraft('part1', null, rules, defaultsFor))
    const toolCrib = [{ kind: 'explicit' as const, id: 'local://Drills' }]
    act(() => {
      result.current.editInputs({ ...result.current.draft.inputs, toolCrib })
    })
    workholding = 'vacuumTable'
    act(() => {
      result.current.editPlan({ kind: 'addSetup', direction: UP, id: 's1' })
    })
    expect(result.current.draft.setups[0]).toMatchObject({
      machineProfileId: MACHINE_ID,
      toolCrib,
      workholding: 'vacuumTable',
      process: '3axis',
    })
  })

  it('names the run of edits Undo takes back whole, until another edit, an Undo or a Redo ends it', () => {
    const { result } = renderHook(() => useLocalDraft('part1', null, rules))
    act(() => {
      result.current.editPlan({ kind: 'addSetup', direction: UP, id: 's1' })
    })
    expect(result.current.editRun).toBeNull()
    const before = result.current.draft.setups[0]?.viseGrip
    const settings = { kind: 'setViseGrip', setupId: 's1' } as const
    act(() => {
      result.current.editPlan({ ...settings, viseGrip: { min: 4, max: 40 } }, { coalesce: 'card' })
      result.current.editPlan({ ...settings, viseGrip: { min: 6, max: 60 } }, { coalesce: 'card' })
    })
    expect(result.current.draft.setups[0]?.viseGrip).toEqual({ min: 6, max: 60 })
    expect(result.current.editRun).toBe('card')
    // One step: Undo takes both back, and ends the run.
    act(() => result.current.undo())
    expect(result.current.editRun).toBeNull()
    expect(result.current.draft.setups[0]?.viseGrip).toEqual(before)
    act(() => {
      result.current.editPlan({ ...settings, viseGrip: { min: 4, max: 40 } }, { coalesce: 'card' })
      result.current.editPlan({ kind: 'addSetup', direction: DOWN, id: 's2' })
    })
    expect(result.current.editRun).toBeNull()
  })
})
