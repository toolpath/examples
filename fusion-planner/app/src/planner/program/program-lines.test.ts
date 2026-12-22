import { describe, expect, it } from 'vitest'

import type { PlanFolder } from '../holds'
import { operationsOf } from '../operations'
import {
  cycleSeconds,
  type ProgramPlanInput,
  type ProgramToolpaths,
  programLines,
  UNKNOWN_LIBRARY,
} from './program-lines'

// Shaped as the add-in keeps a plan (`plan.json`) and its toolpaths (`toolpaths.json`): small
// excerpts, the ids and numbers made up.
const flat = {
  key: 'synth-flat',
  kind: 'FlatEndmill',
  name: 'FlatSynth d6.35',
  diameter: 6.35,
  fluteLength: 19,
  stickout: 30,
}
const ball = {
  key: 'shop-ball',
  kind: 'BallEndmill',
  name: 'Skookum 1/8" Ball',
  diameter: 3.175,
  fluteLength: 9,
}
const plan: ProgramPlanInput = {
  setups: [
    {
      idx: 0,
      direction: { x: 0, y: 0, z: 1 },
      unmachined: ['f-9'],
      actions: [
        {
          actionId: 'a-0',
          idx: 0,
          intent: 'AdaptiveRough',
          toolName: 'synth-flat',
          toolKey: 'synth-flat',
          tool: flat,
          featureTags: ['f-1'],
        },
        {
          actionId: 'a-1',
          idx: 1,
          intent: 'FinishFloor',
          toolName: 'synth-flat',
          toolKey: 'synth-flat',
          tool: flat,
        },
        {
          actionId: 'a-2',
          idx: 2,
          intent: 'Finish',
          toolName: 'shop-ball',
          toolKey: 'shop-ball',
          tool: ball,
        },
      ],
    },
    {
      idx: 1,
      direction: { x: 0, y: -1, z: 0 },
      actions: [
        {
          actionId: 'a-3',
          idx: 0,
          intent: 'FinishWall',
          toolName: 'synth-flat',
          toolKey: 'synth-flat',
          tool: flat,
        },
      ],
    },
  ],
  tools: {
    'synth-flat': {
      source: { kind: 'synthesized' },
      outsideCrib: { reasons: ['no 6.35 mm flat in the crib'] },
    },
    'shop-ball': { source: { kind: 'fusion', toolLibraryId: 'lib-b' } },
  },
  toolLibraries: [{ toolLibraryId: 'lib-a' }, { toolLibraryId: 'lib-b' }],
}
const toolpaths: ProgramToolpaths = {
  setups: [
    {
      idx: 0,
      actions: [
        {
          actionId: 'a-0',
          idx: 0,
          machiningTime: 120,
          cuttingLength: 900,
          pathLength: 1500,
          file: '0-0.json',
        },
        { actionId: 'a-1', idx: 1, machiningTime: 30, empty: true, file: '0-1.json' },
        {
          actionId: 'a-2',
          idx: 2,
          machiningTime: null,
          refusedReason: 'no tool reaches',
          file: null,
        },
      ],
    },
    { idx: 1, actions: [{ actionId: 'a-3', idx: 0, machiningTime: 45, file: '1-0.json' }] },
  ],
}
const folders = operationsOf(plan, 'mm', [], toolpaths)

describe('programLines', () => {
  it('makes a folder line per setup and an action line per operation, keyed as the Review list keys them', () => {
    const { lines } = programLines(folders, plan, toolpaths, new Set())
    expect(lines.map((line) => [line.type, line.sourceKey, line.parentSourceKey])).toEqual([
      ['setup', 'setup:0', 'group:machining'],
      ['action', 'action:0:0', 'setup:0'],
      ['action', 'action:0:1', 'setup:0'],
      ['action', 'action:0:2', 'setup:0'],
      ['setup', 'setup:1', 'group:machining'],
      ['action', 'action:1:0', 'setup:1'],
    ])
    // Nothing of the estimate's money.
    expect(
      lines.every(
        (line) => line.total === 0 && line.ratePerHour === null && line.unitPrice === null,
      ),
    ).toBe(true)
  })

  it('carries what the panels read in each action’s metadata', () => {
    const { lines } = programLines(folders, plan, toolpaths, new Set(), ['Shop A', 'Shop B'])
    const first = lines.find((line) => line.sourceKey === 'action:0:0')!
    expect(first.metadata).toMatchObject({
      actionId: 'a-0',
      setupNumber: 1,
      operationNumber: 1,
      toolChange: true,
      toolNumber: '@st-01',
      planCase: 'AdaptiveRough',
      machiningTime: 120,
      cuttingLength: 900,
      pathLength: 1500,
      featureTags: ['f-1'],
      calculated: true,
      tool: {
        key: 'synth-flat',
        kind: 'FlatEndmill',
        outsideCrib: { reasons: ['no 6.35 mm flat in the crib'] },
      },
    })
    // The same tool again is no tool change; another tool is.
    expect(lines.find((line) => line.sourceKey === 'action:0:1')!.metadata?.toolChange).toBe(false)
    const third = lines.find((line) => line.sourceKey === 'action:0:2')!
    expect(third.metadata).toMatchObject({
      toolChange: true,
      calculated: false,
      refusedReason: 'no tool reaches',
    })
    // A library tool is named by its library's place in the plan, the crib's Fusion libraries in order.
    expect(third.metadata?.tool).toMatchObject({ library: { name: 'Shop B', version: null } })
    expect(lines.find((line) => line.sourceKey === 'setup:0')!.metadata).toEqual({
      direction: { x: 0, y: 0, z: 1 },
      unmachined: ['f-9'],
    })
  })

  it('names a library it has no name for as quoting does', () => {
    const { lines } = programLines(folders, plan, toolpaths, new Set())
    expect(lines.find((line) => line.sourceKey === 'action:0:2')!.metadata?.tool).toMatchObject({
      library: { name: UNKNOWN_LIBRARY },
    })
  })

  it('makes an unticked operation a disabled line, out of its folder’s time and the cycle', () => {
    const all = programLines(folders, plan, toolpaths, new Set())
    expect(cycleSeconds(all.lines)).toBe(195)
    const some = programLines(folders, plan, toolpaths, new Set(['action:0:0']))
    expect(some.lines.find((line) => line.sourceKey === 'action:0:0')!.enabled).toBe(false)
    expect(some.lines.find((line) => line.sourceKey === 'setup:0')).toMatchObject({
      enabled: true,
      durationSeconds: 30,
    })
    expect(cycleSeconds(some.lines)).toBe(75)
  })

  it('disables a folder whose operations are all unticked', () => {
    const { lines } = programLines(folders, plan, toolpaths, new Set(['action:1:0']))
    expect(lines.find((line) => line.sourceKey === 'setup:1')).toMatchObject({
      enabled: false,
      durationSeconds: 0,
    })
  })

  it('gives each action its toolpath file, none for an empty or refused one', () => {
    const { files, setups } = programLines(folders, plan, toolpaths, new Set())
    expect([...files]).toEqual([
      ['a-0', '0-0.json'],
      ['a-1', null],
      ['a-2', null],
      ['a-3', '1-0.json'],
    ])
    expect(setups.map((setup) => setup.actions.map((action) => action.actionId))).toEqual([
      ['a-0', 'a-1', 'a-2'],
      ['a-3'],
    ])
  })

  it('leaves times out before the toolpaths are in', () => {
    const { lines, files } = programLines(operationsOf(plan, 'mm'), plan, null, new Set())
    expect(lines.find((line) => line.sourceKey === 'setup:0')!.durationSeconds).toBeNull()
    expect(lines.find((line) => line.sourceKey === 'action:0:0')!.metadata?.calculated).toBe(false)
    expect(files.get('a-0')).toBeNull()
  })
})

describe('programLines: a 3+2 setup’s frames', () => {
  // The first setup a 3+2 setup held +Z, planned as one setup: its second operation tilted.
  const UP = { x: 0, y: 0, z: 1 }
  const TILT = { x: 0, y: 0.5, z: 0.866 }
  const held: Array<PlanFolder> = [
    {
      name: 'Setup 2',
      from: { id: 'Op 20', direction: UP },
      frames: [
        { name: 'Frame 1', direction: UP, own: true, places: [0, 2] },
        { name: 'Frame 2', direction: TILT, own: false, places: [1] },
      ],
    },
    { name: 'Setup 1', from: { id: 'Op 10', direction: { x: 0, y: -1, z: 0 } }, frames: null },
  ]
  const frames = operationsOf(plan, 'mm', held, toolpaths)

  it('puts a line for the setup over its frames’ folders, as quoting’s estimate puts a hold over its setups', () => {
    const { lines } = programLines(frames, plan, toolpaths, new Set())
    expect(lines.map((line) => [line.type, line.sourceKey, line.parentSourceKey])).toEqual([
      ['setup', 'hold:0', 'group:machining'],
      ['setup', 'setup:0:0', 'hold:0'],
      ['action', 'action:0:0', 'setup:0:0'],
      ['action', 'action:0:2', 'setup:0:0'],
      ['setup', 'setup:0:1', 'hold:0'],
      ['action', 'action:0:1', 'setup:0:1'],
      ['setup', 'setup:1', 'group:machining'],
      ['action', 'action:1:0', 'setup:1'],
    ])
    expect(lines[0]).toMatchObject({
      name: 'Setup 2',
      durationSeconds: 150,
      enabled: true,
      metadata: { direction: UP },
    })
    expect(lines.filter((line) => line.type === 'setup').map((line) => line.name)).toEqual([
      'Setup 2',
      'Frame 1',
      'Frame 2',
      'Setup 1',
    ])
    // The setup's line is no operation: the cycle is the operations' alone.
    expect(cycleSeconds(lines)).toBe(195)
  })

  it('plays the setup’s operations in machining order, whatever frame lists them', () => {
    const { setups } = programLines(frames, plan, toolpaths, new Set())
    expect(
      setups.map((setup) => [setup.idx, setup.actions.map((action) => action.actionId)]),
    ).toEqual([
      [0, ['a-0', 'a-1', 'a-2']],
      [1, ['a-3']],
    ])
    expect(setups[0]!.direction).toEqual(UP)
  })

  it('times the setup by its frames’ ticked operations, and disables it with none ticked', () => {
    const some = programLines(frames, plan, toolpaths, new Set(['action:0:0']))
    expect(some.lines[0]).toMatchObject({ enabled: true, durationSeconds: 30 })
    const none = programLines(
      frames,
      plan,
      toolpaths,
      new Set(['action:0:0', 'action:0:1', 'action:0:2']),
    )
    expect(none.lines[0]).toMatchObject({ enabled: false, durationSeconds: 0 })
  })

  it('has no time for the setup before the toolpaths are in', () => {
    const { lines } = programLines(operationsOf(plan, 'mm', held), plan, null, new Set())
    expect(lines[0]).toMatchObject({ sourceKey: 'hold:0', durationSeconds: null })
  })

  it('puts each of two 3+2 setups over its own frames, a 3 axis setup between them', () => {
    // Setup 2's frame (idx 0), Setup 1 (idx 1, 3 axis), Setup 3's frame (idx 2), each with
    // `plan`'s second setup's one operation.
    const one = plan.setups[1]!
    const five: ProgramPlanInput = {
      setups: [
        { ...one, idx: 0 },
        { ...one, idx: 1 },
        { ...one, idx: 2 },
      ],
    }
    const one3 = (name: string, id: string, direction: typeof UP): PlanFolder => ({
      name,
      from: { id, direction },
      frames: [{ name: 'Frame 1', direction, own: true, places: [0] }],
    })
    const SIDE = { x: 0, y: -1, z: 0 }
    const folders = operationsOf(five, 'mm', [
      one3('Setup 2', 'Op 20', UP),
      { name: 'Setup 1', from: { id: 'Op 10', direction: SIDE }, frames: null },
      one3('Setup 3', 'Op 30', SIDE),
    ])
    const { lines } = programLines(folders, five, null, new Set())
    expect(lines.map((line) => [line.type, line.sourceKey, line.parentSourceKey])).toEqual([
      ['setup', 'hold:0', 'group:machining'],
      ['setup', 'setup:0:0', 'hold:0'],
      ['action', 'action:0:0', 'setup:0:0'],
      ['setup', 'setup:1', 'group:machining'],
      ['action', 'action:1:0', 'setup:1'],
      ['setup', 'hold:2', 'group:machining'],
      ['setup', 'setup:2:0', 'hold:2'],
      ['action', 'action:2:0', 'setup:2:0'],
    ])
    expect(lines.filter((line) => line.type === 'setup').map((line) => line.name)).toEqual([
      'Setup 2',
      'Frame 1',
      'Setup 1',
      'Setup 3',
      'Frame 1',
    ])
  })
})
