import { type DraftSetup, type EnginePlan, planDetails, sameDirection } from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import { hatchPlan, paintPlan } from '../quoting/plan/plan-paint'
import { customView } from '../quoting/plan/region-view'
import type { ViewMode } from '../quoting/plan/view-mode'
import { UNANALYZED_ARROW_COLOR } from '../quoting/viewer/plan-arrows'
import { planFoldersOf } from './holds'
import { emptyDraft } from './local-draft'
import { operationsOf } from './operations'
import { partInputsOf } from './part-inputs'
import { resultIdOf, reviewColorsOf, reviewHatchesOf, reviewOpenId } from './review-paint'

/*
  Review painted as quoting's Review Plan paints it, on a part read from up and from the back, with
  hole2 cut from a way only the tilt analysis found (none of the part's directions): Setup 1 a 3+2
  setup held up (hole1 from up, hole2 from its frame on the tilt), Setup 2 a 3 axis setup held from
  the back (slot3).
*/
const UP = { x: 0, y: 0, z: 1 }
const BACK = { x: 0, y: 0.5, z: Math.sqrt(3) / 2 }
const TILT = { x: 0.5, y: 0, z: Math.sqrt(3) / 2 }

const region = (idx: number) => ({
  idx,
  splitOrigin: idx,
  shapeKind: 'Plane',
  area: 10,
  triangleStart: idx * 2,
  triangleEnd: idx * 2 + 2,
})
const report = {
  partId: 'part1',
  meshPointCount: 8,
  meshTriangleCount: 6,
  kernelVersion: '0.39.0',
  preparationId: 'prep1',
  regions: [region(0), region(1), region(2)],
  features: [
    { featureTag: 'hole1', regionIdxs: [0], featureType: 'hole', machiningDirection: UP },
    { featureTag: 'hole2', regionIdxs: [1], featureType: 'hole', machiningDirection: TILT },
    { featureTag: 'slot3', regionIdxs: [2], featureType: 'slot', machiningDirection: BACK },
  ],
  candidateDirections: [UP, BACK],
  discoveredDirections: [UP, BACK],
}
const inputs = partInputsOf(report, null, null)!
const { model } = inputs

const setup = (id: string, extra: Partial<DraftSetup>): DraftSetup => ({
  id,
  name: id,
  direction: UP,
  machineProfileId: 'default',
  toolCrib: [],
  workholding: 'syntheticVise',
  process: '3axis',
  features: [],
  ...extra,
})
const saved = {
  ...emptyDraft(),
  setups: [
    setup('a', {
      name: 'Setup 1',
      process: '3+2',
      features: [{ tag: 'hole1' }, { tag: 'hole2', direction: TILT }],
      frames: [TILT],
    }),
    setup('b', { name: 'Setup 2', direction: BACK, features: [{ tag: 'slot3' }] }),
  ],
}

const action = (idx: number, direction: typeof UP, tag: string) => ({
  idx,
  toolName: 'FlatSynth d6.35',
  intent: 'AdaptiveRough',
  featureTags: [tag],
  direction,
})
/** Toolpath's plan of the saved setups: Setup 1 one plan setup, cutting from up and the tilt. */
const enginePlan: EnginePlan = {
  planId: 'plan1',
  jobId: null,
  level: 'planned',
  kernelVersion: '0.39.0',
  issues: [],
  setupPlan: null,
  setups: [
    {
      idx: 0,
      direction: UP,
      unmachined: [],
      statedSetup: 0,
      workholding: 'syntheticVise',
      actions: [action(0, UP, 'hole1'), action(1, TILT, 'hole2')],
    },
    {
      idx: 1,
      direction: BACK,
      unmachined: [],
      statedSetup: 1,
      workholding: 'syntheticVise',
      actions: [action(0, BACK, 'slot3')],
    },
  ],
}

/** Review's page of Toolpath's `plan` as `review-plan.tsx` reads it. */
const shown = customView(saved, model.features)
const pageOf = (plan: EnginePlan) =>
  planDetails({
    draft: { ...shown.draft!, kernelVersion: model.kernelVersion },
    saved: { ...customView(saved, []).draft!, changed: false },
    plan,
    part: inputs.planPart,
    analysis: {
      regions: model.regions,
      features: shown.features,
      kernelVersion: model.kernelVersion,
      directions: inputs.directions,
    },
    planIsOfSaved: true,
  })
const page = pageOf(enginePlan)
const results = page.results
const operations = operationsOf(enginePlan, 'mm', planFoldersOf(saved.setups, enginePlan.setups))
const colors = reviewColorsOf(
  saved.setups,
  results,
  inputs.planPart.directionIndex,
  model.candidateDirections.length,
)

/** Review's paint with `key` selected alone, under `mode`: each face's colour by its region. */
const paintOf = (mode: ViewMode, key: string | null) =>
  new Map(
    paintPlan({
      coverage: results.coverage?.faces ?? null,
      setups: results.faceSetups,
      openId: reviewOpenId(key, operations, results),
      colorOf: colors.colorOf,
      mode,
      notMachined: mode === 'notMachined',
      dfm: [],
      pickedFlag: null,
      pickedFeature: false,
      showReach: false,
      results: true,
    }).map((paint) => [paint.region, paint.color]),
  )

const folderOf = (way: typeof UP) => {
  const folder = operations.find(
    (each) => each.direction !== null && sameDirection(each.direction, way),
  )
  if (!folder) throw new Error('no folder')
  return folder
}

describe('Review paint, as quoting’s Review Plan paints', () => {
  const setup1 = resultIdOf(results, 0)!
  const own = colors.rowColor(setup1)!
  const frame2 = colors.rowColor(setup1, TILT)!
  const slot = colors.rowColor(resultIdOf(results, 1)!)!

  it('reads every row’s colour, a frame on a tilt direction its own', () => {
    expect(new Set([own, frame2, slot]).size).toBe(3)
    expect([own, frame2, slot]).not.toContain(UNANALYZED_ARROW_COLOR)
  })

  it('paints a frame selected: its own faces, in its row’s colour', () => {
    const frame = folderOf(TILT)
    expect(frame.hold?.key).toBe('hold:0')
    expect(paintOf('selected', frame.key)).toEqual(new Map([[1, frame2]]))
  })

  it('paints a 3+2 setup selected: every frame’s work, each in its frame’s colour', () => {
    expect(paintOf('selected', 'hold:0')).toEqual(
      new Map([
        [0, own],
        [1, frame2],
      ]),
    )
  })

  it('paints a 3 axis setup selected: its own faces, in its colour', () => {
    expect(paintOf('selected', folderOf(BACK).key)).toEqual(new Map([[2, slot]]))
  })

  it('paints nothing under Selected with no folder selected', () => {
    expect(paintOf('selected', null).size).toBe(0)
  })

  it('paints Directions in the rows’ colours, not the directions’', () => {
    const paint = paintOf('directions', null)
    expect(paint).toEqual(
      new Map([
        [0, own],
        [1, frame2],
        [2, slot],
      ]),
    )
    // The tilted frame faces no direction of the part's: painted by direction, it would be grey.
    expect(inputs.planPart.directionIndex(TILT)).toBe(-1)
    expect(paint.get(1)).not.toBe(UNANALYZED_ARROW_COLOR)
  })

  it('paints Directions with a frame selected: it in its colour, the rest grey', () => {
    const paint = paintOf('directions', folderOf(TILT).key)
    expect(paint.get(1)).toBe(frame2)
    expect(paint.get(0)).not.toBe(own)
    expect(paint.get(2)).not.toBe(slot)
  })

  it('paints Not Machined and DFM as quoting does: what nothing machines alone', () => {
    expect(paintOf('notMachined', null).size).toBe(0)
    expect(paintOf('dfm', null).size).toBe(0)
  })

  it('hatches no face that only one row takes', () => {
    const { faces, shared } = page.faces({ tab: 'results', openId: null, everyFrame: true })
    expect(hatchPlan(faces, shared, colors.colorOf)).toEqual([])
  })
})

describe('Review hatches, as quoting’s Review Plan draws them: under Directions alone', () => {
  // Setup 1 also cuts slot3, from its frame on the back: face 2 is taken by two rows.
  const [first, second] = enginePlan.setups
  const sharing = pageOf({
    ...enginePlan,
    setups: [{ ...first!, actions: [...first!.actions, action(2, BACK, 'slot3')] }, second!],
  })
  const hatches = (mode: ViewMode, key: string | null) =>
    reviewHatchesOf(sharing, mode, reviewOpenId(key, operations, sharing.results), colors.colorOf)

  it('hatches a face two rows take under Directions', () => {
    expect(hatches('directions', null).map((hatch) => hatch.region)).toEqual([2])
  })

  it('hatches nothing under Selected, Not Machined or DFM, a folder selected or none', () => {
    for (const mode of ['selected', 'notMachined', 'dfm'] as const) {
      expect(hatches(mode, null)).toEqual([])
      expect(hatches(mode, 'hold:0')).toEqual([])
      expect(hatches(mode, folderOf(BACK).key)).toEqual([])
    }
  })
})
