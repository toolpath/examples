import type { DraftSetup, SpecFeature } from '@toolpath/plan'
import { REGION_PLAN_REFUSALS } from '@toolpath/quoting/inputs'
import { describe, expect, it } from 'vitest'

import type { PlanDraft } from '../quoting/plan/plan-draft'
import {
  DEFAULT_IMPLICIT_LIBRARY,
  DEFAULT_MACHINE,
  MACHINE_ID,
  MAX_TILT_DEG,
  TOOLPATH_DEFAULT_TOOLS,
} from './engine-defaults'
import { DEFAULT_INPUTS, emptyDraft } from './local-draft'
import { fusionLibrariesOf, planRequestOf, type RegionAnalysis } from './request'

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }

const FEATURES: Array<SpecFeature> = [
  { featureTag: 'pocketA', regionIdxs: [1, 2], featureType: 'pocket', machiningDirection: UP },
  { featureTag: 'holeB', regionIdxs: [3], featureType: 'hole', machiningDirection: DOWN },
]

const ANALYSIS: RegionAnalysis = { preparationId: 'prep1', kernelVersion: 'k1', features: FEATURES }

const draft = (change: Partial<PlanDraft> = {}) => ({ ...emptyDraft(), ...change })

const SIDE = { x: 1, y: 0, z: 0 }

const folder = (
  id: string,
  direction: typeof UP,
  features: Array<string>,
  extra: Partial<DraftSetup> = {},
): DraftSetup => ({
  id,
  name: id,
  direction,
  machineProfileId: MACHINE_ID,
  toolCrib: [],
  workholding: 'syntheticVise',
  process: '3axis',
  features: features.map((tag) => ({ tag })),
  ...extra,
})

const requestOf = (result: ReturnType<typeof planRequestOf>) => {
  if ('refused' in result) {
    throw new Error(`refused: ${result.refused}`)
  }
  return result.request
}

/** The setups a request's plan spec states; none without one. */
const specSetups = (request: Record<string, unknown>): Array<Record<string, unknown>> =>
  (request.planSpec as { setups?: Array<Record<string, unknown>> } | undefined)?.setups ?? []

describe('planRequestOf', () => {
  it('leaves an empty draft to Toolpath: no setupPlan, no planSpec, the default crib', () => {
    const request = requestOf(planRequestOf(draft(), ANALYSIS))
    expect(request).toEqual({
      material: 'Aluminum',
      toolCrib: [DEFAULT_IMPLICIT_LIBRARY],
      machine: expect.objectContaining({ maxRpm: 10000 }),
      stock: { mode: 'automaticFlatBar' },
      workholding: 'syntheticVise',
      fallbackTools: true,
    })
  })

  it('sends pins alone as setupPlan, which Toolpath resolves on the analysis it plans from', () => {
    const request = requestOf(
      planRequestOf(
        draft({ setups: [folder('f1', UP, ['pocketA'])], kernelVersion: 'k1' }),
        ANALYSIS,
      ),
    )
    expect(request.planSpec).toBeUndefined()
    expect(request.setupPlan).toBeDefined()
    expect(JSON.stringify(request.setupPlan)).toContain('pocketA')
  })

  it('states ignored faces by region in a plan spec', () => {
    const request = requestOf(planRequestOf(draft({ done: [3], doneKernel: 'k1' }), ANALYSIS))
    expect(request.setupPlan).toBeUndefined()
    expect(request.doneRegions).toBeUndefined()
    expect(request.planSpec).toMatchObject({ preparationId: 'prep1', skippedRegions: [3] })
  })

  it('states "Toolpath may not add setups" with the setups, by region', () => {
    const request = requestOf(
      planRequestOf(
        draft({
          setups: [folder('f1', UP, ['pocketA'])],
          mayAddSetups: false,
          kernelVersion: 'k1',
        }),
        ANALYSIS,
      ),
    )
    expect(request.planSpec).toMatchObject({ preparationId: 'prep1', additionalDirections: [] })
    expect(JSON.stringify(request.planSpec)).toContain('[1,2]')
  })

  it('refuses ignored faces numbered by another kernel', () => {
    expect(planRequestOf(draft({ done: [3], doneKernel: 'k0' }), ANALYSIS)).toEqual({
      refused: REGION_PLAN_REFUSALS.staleIgnored,
    })
  })

  it('refuses a custom feature made on another analysis', () => {
    const setups = [
      folder('f1', UP, [], { features: [{ custom: { regions: [1], preparationId: 'old' } }] }),
    ]
    expect(planRequestOf(draft({ setups, kernelVersion: 'k1' }), ANALYSIS)).toEqual({
      refused: REGION_PLAN_REFUSALS.staleCustom,
    })
  })

  it('refuses a pin the report does not list where the plan is stated by region', () => {
    const setups = [folder('f1', UP, ['gone'])]
    expect(
      planRequestOf(draft({ setups, done: [3], doneKernel: 'k1', kernelVersion: 'k1' }), ANALYSIS),
    ).toEqual({
      refused: REGION_PLAN_REFUSALS.unstatedPins,
    })
  })

  it('refuses what only a plan spec says on a report from before plan specs', () => {
    const setups = [folder('f1', UP, ['pocketA'])]
    expect(
      planRequestOf(draft({ setups, mayAddSetups: false }), {
        ...ANALYSIS,
        preparationId: null,
      }),
    ).toEqual({
      refused: REGION_PLAN_REFUSALS.notAnalyzedByRegion,
    })
  })

  it('sends a 3+2 setup as one setup on the machine tilting as far as it does, its features from their frames', () => {
    const tilted = folder('f1', UP, [], {
      process: '3+2',
      features: [{ tag: 'pocketA' }, { tag: 'holeB', direction: SIDE }],
    })
    const request = requestOf(
      planRequestOf(draft({ setups: [tilted], mayAddSetups: false, kernelVersion: 'k1' }), {
        ...ANALYSIS,
        features: [FEATURES[0]!, { ...FEATURES[1]!, machiningDirection: SIDE }],
      }),
    )
    expect(request.machine).toEqual(DEFAULT_MACHINE)
    expect(specSetups(request)).toEqual([
      {
        direction: UP,
        workholding: 'syntheticVise',
        features: [
          { regions: [1, 2], featureType: 'pocket' },
          { regions: [3], featureType: 'hole', direction: SIDE },
        ],
        machine: { ...DEFAULT_MACHINE, maxTiltDeg: MAX_TILT_DEG },
      },
    ])
  })

  it('tilts only the 3+2 setups’ machine: a 3 axis setup takes the request’s, which tilts none', () => {
    const setups = [
      folder('f1', UP, ['pocketA']),
      folder('f2', DOWN, [], { process: '3+2', features: [{ tag: 'holeB' }] }),
    ]
    const request = requestOf(
      planRequestOf(draft({ setups, mayAddSetups: false, kernelVersion: 'k1' }), ANALYSIS),
    )
    const [three, tilting] = specSetups(request)
    expect(three).not.toHaveProperty('machine')
    expect(tilting).toMatchObject({ machine: { maxTiltDeg: MAX_TILT_DEG } })
  })

  it('states a tilt direction’s feature Adopt took, by its faces, from the tilt direction', () => {
    const TILT = { x: 0, y: 0.5, z: 0.8660254037844386 }
    const tilted = folder('f1', UP, [], {
      process: '3+2',
      frames: [TILT],
      features: [
        { tag: 'pocketA' },
        {
          custom: { regions: [4, 5], preparationId: 'prep1', featureType: 'pocket' },
          direction: TILT,
        },
      ],
    })
    const request = requestOf(
      planRequestOf(
        draft({ setups: [tilted], mayAddSetups: false, kernelVersion: 'k1' }),
        ANALYSIS,
      ),
    )
    expect(specSetups(request)).toEqual([
      expect.objectContaining({
        direction: UP,
        features: [
          { regions: [1, 2], featureType: 'pocket' },
          { regions: [4, 5], featureType: 'pocket', direction: TILT },
        ],
        machine: { ...DEFAULT_MACHINE, maxTiltDeg: MAX_TILT_DEG },
      }),
    ])
  })

  it('sends a 3+2 setup only in a plan spec: on an analysis numbering no regions it is refused', () => {
    const setups = [folder('f1', UP, ['pocketA'], { process: '3+2' })]
    expect(
      planRequestOf(draft({ setups, kernelVersion: 'k1' }), { ...ANALYSIS, preparationId: null }),
    ).toEqual({ refused: REGION_PLAN_REFUSALS.notAnalyzedByRegion })
  })

  it('refuses a feature stated from a direction its setup does not reach', () => {
    const setups = [folder('f1', UP, [], { features: [{ tag: 'holeB', direction: SIDE }] })]
    expect(planRequestOf(draft({ setups, kernelVersion: 'k1' }), ANALYSIS)).toEqual({
      refused: REGION_PLAN_REFUSALS.setupBeyondTilt,
    })
  })

  it('sends every setup on the request’s machine and crib, whatever machine or crib it names', () => {
    const setups = [
      folder('f1', UP, ['pocketA'], {
        machineProfileId: 'Local/Other mill',
        toolCrib: [{ kind: 'explicit', id: 'local://Drills' }],
      }),
    ]
    const request = requestOf(
      planRequestOf(draft({ setups, mayAddSetups: false, kernelVersion: 'k1' }), ANALYSIS),
    )
    const [sent] = specSetups(request)
    expect(sent).toBeDefined()
    expect(sent).not.toHaveProperty('machine')
    expect(sent).not.toHaveProperty('toolCrib')
    expect(request.toolCrib).toEqual([DEFAULT_IMPLICIT_LIBRARY])
  })

  it('states a setup’s own workholding in a plan spec, the request keeping the part’s', () => {
    const setups = [folder('f1', UP, ['pocketA'], { workholding: 'vacuumTable' })]
    const request = requestOf(planRequestOf(draft({ setups, kernelVersion: 'k1' }), ANALYSIS))
    expect(request.setupPlan).toBeUndefined()
    expect(request.workholding).toBe('syntheticVise')
    expect(specSetups(request)[0]).toMatchObject({ workholding: 'vacuumTable' })
  })

  it('sends ignored faces as doneRegions on a report from before plan specs', () => {
    const request = requestOf(
      planRequestOf(draft({ done: [3], doneKernel: 'k1' }), { ...ANALYSIS, preparationId: null }),
    )
    expect(request.doneRegions).toEqual({ kernelVersion: 'k1', regions: [3] })
  })

  it('sends the material picked, and the crib in its rank: a Fusion library by its URL, the defaults where ranked', () => {
    const inputs = {
      ...DEFAULT_INPUTS,
      materialId: 'StainlessSteel',
      toolCrib: [
        { kind: 'implicit' as const, id: TOOLPATH_DEFAULT_TOOLS },
        { kind: 'explicit' as const, id: 'cloud://Shop/Mills' },
      ],
    }
    const request = requestOf(planRequestOf(draft({ inputs }), ANALYSIS))
    expect(request.material).toBe('StainlessSteel')
    expect(request.toolCrib).toEqual([
      DEFAULT_IMPLICIT_LIBRARY,
      { kind: 'fusion', url: 'cloud://Shop/Mills', name: 'Mills' },
    ])
    expect(fusionLibrariesOf(inputs.toolCrib)).toEqual([
      { url: 'cloud://Shop/Mills', name: 'Mills' },
    ])
  })

  it('leaves the default tools out where the crib names only Fusion libraries', () => {
    const inputs = {
      ...DEFAULT_INPUTS,
      toolCrib: [{ kind: 'explicit' as const, id: 'local://Drills' }],
    }
    expect(requestOf(planRequestOf(draft({ inputs }), ANALYSIS)).toolCrib).toEqual([
      { kind: 'fusion', url: 'local://Drills', name: 'Drills' },
    ])
  })

  it('plans with the default tools where the crib names nothing', () => {
    const inputs = { ...DEFAULT_INPUTS, toolCrib: [] }
    expect(requestOf(planRequestOf(draft({ inputs }), ANALYSIS)).toolCrib).toEqual([
      DEFAULT_IMPLICIT_LIBRARY,
    ])
  })

  it('sends the machine picked, else the default machine', () => {
    const machine = { name: 'Hurco BX40Ui', maxRpm: 12000, toolChangeSeconds: 0 }
    expect(requestOf(planRequestOf(draft({}), ANALYSIS, { machine })).machine).toEqual(machine)
    expect(requestOf(planRequestOf(draft({}), ANALYSIS)).machine).toEqual(DEFAULT_MACHINE)
  })

  it('sends the workholding chosen, else a vise', () => {
    expect(
      requestOf(planRequestOf(draft({}), ANALYSIS, { workholding: 'thinAir' })).workholding,
    ).toBe('thinAir')
    expect(
      requestOf(planRequestOf(draft({}), ANALYSIS, { workholding: 'vacuumTable' })).workholding,
    ).toBe('vacuumTable')
    expect(requestOf(planRequestOf(draft({}), ANALYSIS)).workholding).toBe('syntheticVise')
  })

  it('falls back to Aluminum for a material the Engine does not know', () => {
    const request = requestOf(
      planRequestOf(draft({ inputs: { ...DEFAULT_INPUTS, materialId: 'Unobtainium' } }), ANALYSIS),
    )
    expect(request.material).toBe('Aluminum')
  })
})
