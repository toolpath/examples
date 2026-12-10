import { describe, expect, it } from 'vitest'
import { featureSheet } from '@toolpath/dfm/model'
import { makeRule, OUTSIDE_CRIB_RULE, type DfmRuleRef } from '../quoting/common/dfm-rule-sets'
import { UNMACHINED_METRIC } from '../quoting/common/dfm-flags'
import { checkGeometry, checkTimes, ruleFlags, type CheckPlanInput } from './rule-check'
import type { ProgramToolpaths } from './program/program-lines'
import datasheet from './fixtures/blind-hole-datasheet.json'

/*
  A plan of two setups as the Engine sends it (`plan.json`) and its toolpaths (`toolpaths.json`):
  setup 1 drills a hole with a tool made past the crib and mills a pocket; setup 0 faces.
*/
const PLAN: CheckPlanInput = {
  planId: 'plan-1',
  setups: [
    {
      idx: 1,
      direction: { x: 0, y: 0, z: -1 },
      unmachined: ['pocket-2'],
      actions: [
        {
          actionId: 'drill',
          idx: 0,
          intent: 'Drill',
          toolName: 'Drill 5',
          toolKey: 'k-drill',
          tool: {
            key: 'k-drill',
            kind: 'DrillBit',
            name: 'Drill 5',
            diameter: 5,
            fluteLength: 60,
            outsideCrib: { reasons: ['LengthOverDiameterTooHigh'] },
          } as never,
          featureTags: ['HOLE-1'],
        },
        {
          actionId: 'mill',
          idx: 1,
          planCase: 'FinishWall',
          toolName: 'Flat 6',
          toolKey: 'k-flat',
          tool: {
            key: 'k-flat',
            kind: 'FlatEndmill',
            name: 'Flat 6',
            diameter: 6,
            fluteLength: 20,
          },
          featureTags: ['pocket-1', 'pocket-1'],
        },
      ],
    },
    {
      idx: 0,
      direction: { x: 0, y: 0, z: 1 },
      actions: [
        { actionId: 'face', idx: 0, intent: 'Rough', toolName: 'Face 50', featureTags: [] },
      ],
    },
  ],
  tools: { 'k-flat': { source: { kind: 'fusion', toolLibraryId: 'lib-a' } } },
  toolLibraries: [{ toolLibraryId: 'lib-a' }],
  trimmedFeatures: [],
}

const TOOLPATHS: ProgramToolpaths = {
  setups: [
    { idx: 0, actions: [{ idx: 0, actionId: 'face', machiningTime: 30 }] },
    {
      idx: 1,
      actions: [
        { idx: 0, actionId: 'drill', machiningTime: 12, cuttingLength: 40 },
        { idx: 1, actionId: 'mill', machiningTime: 900, refusedReason: null },
      ],
    },
  ],
}

const REPORT = {
  reportId: 'r-1',
  preparationId: 'prep-1',
  features: [
    {
      featureTag: 'HOLE-1',
      featureId: 'f-1',
      featureType: 'blind_hole',
      machiningDirection: { x: 0, y: 0, z: -1 },
      regionIdxs: [3, 4],
    },
    {
      featureTag: 'pocket-1',
      featureType: 'pocket',
      machiningDirection: { x: 0, y: 0, z: -1 },
      regionIdxs: [5],
    },
    { featureTag: 'no-direction', featureType: 'wall' },
  ],
  regions: [
    { idx: 3, area: 10, shapeKind: 'Cylinder' },
    { idx: 4, area: 2, shapeKind: 'Plane' },
    { idx: 5, area: 40 },
  ],
}

const rules = (...each: ReturnType<typeof makeRule>[]): DfmRuleRef[] =>
  each.map((rule) => ({ ...rule, setId: 'set' }))

describe('the plan’s times, as quoting’s server keeps them', () => {
  const times = checkTimes(PLAN, TOOLPATHS, ['Shop mills'], 'part-1')

  it('lists the setups in order, each action with its time from its toolpaths', () => {
    expect(times).toMatchObject({ partId: 'part-1', planId: 'plan-1', trimmedFeatures: [] })
    expect(times.setups.map((setup) => setup.idx)).toEqual([0, 1])
    expect(
      times.setups[1]!.actions.map((action) => [action.actionId, action.machiningTime]),
    ).toEqual([
      ['drill', 12],
      ['mill', 900],
    ])
    expect(times.setups[1]!.unmachined).toEqual(['pocket-2'])
  })

  it('keeps each tool once by key, with its library and whether it was made past the crib', () => {
    expect(Object.keys(times.tools ?? {}).sort()).toEqual(['k-drill', 'k-flat'])
    expect(times.tools?.['k-drill']?.outsideCrib).toEqual({
      reasons: ['LengthOverDiameterTooHigh'],
    })
    expect(times.tools?.['k-flat']?.library).toEqual({ name: 'Shop mills', version: null })
    expect(times.setups[0]!.actions[0]!.toolKey).toBeNull()
  })

  it('has no time for an action refused, or one not calculated yet', () => {
    const refused = checkTimes(
      PLAN,
      { setups: [{ idx: 1, actions: [{ idx: 0, machiningTime: 5, refusedReason: 'Collision' }] }] },
      [],
      'p',
    )
    expect(refused.setups[1]!.actions.map((action) => action.machiningTime)).toEqual([null, null])
    expect(checkTimes(PLAN, null, [], 'p').setups[0]!.actions[0]!.machiningTime).toBeNull()
  })
})

describe('the part’s geometry, as the rules measure it', () => {
  const sheets = { 'hole-1': featureSheet(datasheet) }

  it('reads the report’s features and faces, leaving out a feature with no direction', () => {
    const geometry = checkGeometry(REPORT, sheets)
    expect(geometry.features.map((feature) => feature.tag)).toEqual(['HOLE-1', 'pocket-1'])
    expect(geometry.features[0]).toMatchObject({
      featureId: 'f-1',
      featureType: 'blind_hole',
      regionIdxs: [3, 4],
    })
    expect(geometry.regions).toEqual([
      { idx: 3, area: 10, shapeKind: 'Cylinder' },
      { idx: 4, area: 2, shapeKind: 'Plane' },
      { idx: 5, area: 40, shapeKind: '' },
    ])
    expect(geometry).toMatchObject({ reportId: 'r-1', preparationId: 'prep-1', sheets })
  })

  it('without datasheets has no sheets to measure, and reads a report of nothing as nothing', () => {
    expect(checkGeometry(REPORT, null).sheets).toEqual({})
    expect(checkGeometry(null, null)).toMatchObject({
      features: [],
      regions: [],
      preparationId: null,
    })
  })
})

describe('the rules the plan breaks', () => {
  const times = checkTimes(PLAN, TOOLPATHS, [], 'part-1')
  const geometry = checkGeometry(REPORT, { 'hole-1': featureSheet(datasheet) })

  it('are none with no rules chosen: not even what nothing machines', () => {
    expect(ruleFlags(times, geometry, [], ['pocket-2'])).toEqual([])
  })

  it('flag a tool made past the crib, in its rule’s colour', () => {
    const flags = ruleFlags(times, geometry, rules({ ...OUTSIDE_CRIB_RULE }), [])
    const tool = flags.find((flag) => flag.target === 'tool')
    expect(tool).toMatchObject({ color: 'red', tags: ['HOLE-1'] })
    expect(tool?.hits[0]?.reasons).toEqual(['LengthOverDiameterTooHigh'])
  })

  it('flag an operation by its time, and a feature by its share of cutting time', () => {
    const slow = makeRule('operation', 'any', 'cutTime', 'mm', {
      value: 600,
      color: 'brown',
    } as never)
    const flags = ruleFlags(times, geometry, rules(slow), [])
    expect(flags.filter((flag) => flag.target === 'operation').map((flag) => flag.key)).toEqual([
      expect.stringContaining('mill'),
    ])
  })

  it('flag what nothing machines, as Review’s coverage finds it, worst first', () => {
    const slow = makeRule('operation', 'any', 'cutTime', 'mm', {
      value: 600,
      color: 'brown',
    } as never)
    const flags = ruleFlags(times, geometry, rules(slow), ['pocket-1'])
    expect(flags[0]).toMatchObject({ unmachined: true, tags: ['pocket-1'] })
    expect(flags[0]!.hits.some((hit) => hit.metric === UNMACHINED_METRIC.key)).toBe(true)
  })
})
