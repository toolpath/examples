import { describe, expect, it } from 'vitest'

import { planFromResults, type PlannedSetup } from '@toolpath/plan'
import { NO_DEFAULTS } from '../quoting/plan/part-rules'

import type { PlanFiles } from '../backend/types'
import {
  autoPlanFor,
  planForFeatures,
  plannedForFolders,
  requestKeyOf,
  seedFoldersOf,
  userPlans,
} from './auto-plan'
import { MACHINE_ID } from './engine-defaults'
import { emptyDraft } from './local-draft'
import { planRequestOf } from './request'
import { startsWithSeeds } from './settings'

const plan = (planId: string, meta: PlanFiles['meta']): PlanFiles => ({
  planId,
  plan: `${planId}/plan.json`,
  request: `${planId}/request.json`,
  cam: true,
  toolpaths: null,
  toolpathFiles: `${planId}/toolpaths/`,
  meta,
})

describe('Toolpath’s own plan, for Auto plan', () => {
  it('is keyed by the settings asked, not by what is stated or the order keys came in', () => {
    const a = {
      material: 'Aluminum',
      toolCrib: [{ kind: 'implicit', id: 'toolpath-default' }],
      planSpec: { setups: [1] },
    }
    const b = { toolCrib: [{ id: 'toolpath-default', kind: 'implicit' }], material: 'Aluminum' }
    expect(requestKeyOf(a)).toBe(requestKeyOf(b))
    expect(requestKeyOf({ ...b, material: 'Steel' })).not.toBe(requestKeyOf(b))
  })

  it('is the newest made with the settings as they stand, never a plan of the user’s draft', () => {
    const plans = [
      plan('auto-old', { draftVersion: null, auto: true, requestKey: 'alu' }),
      plan('mine', { draftVersion: 3 }),
      plan('auto-steel', { draftVersion: null, auto: true, requestKey: 'steel' }),
      plan('auto-new', { draftVersion: null, auto: true, requestKey: 'alu' }),
      plan('mine-later', { draftVersion: 4 }),
    ]
    expect(autoPlanFor(plans, 'alu')?.planId).toBe('auto-new')
    expect(autoPlanFor(plans, 'copper')).toBeNull()
    expect(autoPlanFor(plans, null)).toBeNull()
  })

  it('is left out of the user’s plans, which Review and the draft’s plan read; older plans count as theirs', () => {
    const plans = [
      plan('old', null),
      plan('auto', { draftVersion: null, auto: true, requestKey: 'k' }),
      plan('mine', { draftVersion: 2 }),
    ]
    expect(userPlans(plans).map((each) => each.planId)).toEqual(['old', 'mine'])
  })
})

describe('the plan features are read with', () => {
  const trimmed = (...tags: Array<string>) => ({
    trimmedFeatures: tags.map((featureTag) => ({ featureTag })),
  })
  it('is the user’s plan, with the features only Toolpath’s own plan trimmed added', () => {
    const out = planForFeatures(
      { planId: 'mine', ...trimmed('a') },
      { planId: 'auto', ...trimmed('a', 'b') },
    )
    expect(out?.planId).toBe('mine')
    expect(out?.trimmedFeatures?.map((f) => f.featureTag)).toEqual(['a', 'b'])
  })
  it('is Toolpath’s own plan before the user has one, and nothing before either', () => {
    expect(planForFeatures(null, { planId: 'auto', ...trimmed('b') })?.planId).toBe('auto')
    expect(planForFeatures(null, null)).toBeNull()
  })
})

describe('Toolpath’s plan for the user’s Fusion setups', () => {
  const up = { x: 0, y: 0, z: 1 }
  const down = { x: 0, y: 0, z: -1 }
  const side = { x: 1, y: 0, z: 0 }
  const theirs = [
    { name: 'Setup1', direction: up },
    { name: 'Setup2', direction: down },
  ]
  const analysis = { preparationId: 'prep', kernelVersion: 'k', features: [] }
  const planned = (
    direction: { x: number; y: number; z: number },
    tags: Array<string>,
  ): PlannedSetup => ({
    orientations: [{ direction, features: tags.map((tag) => ({ tag })) }],
    rows: tags.map((tag) => ({ tag })),
  })

  it('states their setups, empty, so Toolpath plans from them; free to add others only where the draft lets it', () => {
    const asked = (mayAddSetups: boolean) =>
      planRequestOf(
        {
          ...emptyDraft(),
          setups: seedFoldersOf(theirs, 'syntheticVise'),
          mayAddSetups,
          kernelVersion: 'k',
        },
        analysis,
      )
    expect(asked(true)).toMatchObject({
      request: {
        setupPlan: {
          setups: [{ orientations: [{ direction: up }] }, { orientations: [{ direction: down }] }],
        },
      },
    })
    expect(asked(false)).toMatchObject({
      request: {
        planSpec: { setups: [{ direction: up }, { direction: down }], additionalDirections: [] },
      },
    })
  })

  it('is keyed by what is stated too: other setups are another plan', () => {
    const a = { material: 'Aluminum', setupPlan: { setups: [up] } }
    const b = { material: 'Aluminum', setupPlan: { setups: [down] } }
    expect(requestKeyOf(a, { stated: true })).not.toBe(requestKeyOf(b, { stated: true }))
    expect(requestKeyOf(a)).toBe(requestKeyOf(b))
  })

  it('fills their folders in their order, an empty one where Toolpath planned nothing, and its own after', () => {
    const order = plannedForFolders(
      [...theirs, { name: 'Setup3', direction: side }],
      [planned(down, ['b']), planned({ x: 0, y: 1, z: 0 }, ['c']), planned(up, ['a'])],
    )
    expect(
      order.map((each) => [each.orientations[0]!.direction, each.rows?.map((row) => row.tag)]),
    ).toEqual([
      [up, ['a']],
      [down, ['b']],
      [side, []],
      [{ x: 0, y: 1, z: 0 }, ['c']],
    ])
    let id = 0
    const defaults = { ...NO_DEFAULTS, machineProfileId: MACHINE_ID }
    const folders = planFromResults(order, () => `f${id++}`, defaults, {
      setups: seedFoldersOf(theirs, 'syntheticVise'),
      own: { machineProfileId: MACHINE_ID, toolCrib: [] },
    })
    // Their folders still come first, each its own way: Directions doesn't seed them again over the plan.
    expect(startsWithSeeds(folders, [...theirs, { name: 'Setup3', direction: side }])).toBe(true)
    expect(folders.map((folder) => folder.features)).toEqual([
      [{ tag: 'a' }],
      [{ tag: 'b' }],
      [],
      [{ tag: 'c' }],
    ])
  })

  it('seeds their setups empty, each on the add-in’s machine, held as Settings holds the part', () => {
    expect(seedFoldersOf(theirs, 'vacuumTable')).toEqual([
      {
        id: 'seed-0',
        name: 'Setup1',
        direction: up,
        machineProfileId: MACHINE_ID,
        toolCrib: [],
        workholding: 'vacuumTable',
        process: '3axis',
        features: [],
      },
      expect.objectContaining({ id: 'seed-1', name: 'Setup2', direction: down }),
    ])
  })
})
