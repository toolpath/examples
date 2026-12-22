import { type DraftSetup, sameDirection } from '@toolpath/plan'
import { DIRECTION_COLORS } from '@toolpath/viewer'
import { describe, expect, it } from 'vitest'

import { rowColorReader } from '../quoting/plan/row-colors'
import { UNANALYZED_ARROW_COLOR } from '../quoting/viewer/plan-arrows'
import {
  directionLabel,
  humanizePass,
  leaveOutOf,
  numberTools,
  operationsOf,
  type PlanForOperations,
  reviewRowSetups,
  ticksOf,
  toolpathActionsByKey,
} from './operations'

const flat = { kind: 'FlatEndmill', name: 'FlatSynth d6.35', diameter: 6.35 }
const plan: PlanForOperations = {
  setups: [
    {
      idx: 0,
      direction: { x: 0, y: 0, z: 1 },
      actions: [
        {
          idx: 0,
          intent: 'AdaptiveRough',
          toolKey: 'synth-flat',
          tool: flat,
          featureTags: ['a', 'b'],
        },
        {
          idx: 1,
          intent: 'Finish',
          toolKey: 'shop-ball',
          tool: { kind: 'BallEndmill', name: 'Skookum 1/8" 4F Ball', diameter: 3.175 },
        },
      ],
    },
    {
      idx: 1,
      direction: { x: 0, y: -1, z: 0 },
      actions: [{ idx: 0, intent: 'FinishWall', toolKey: 'synth-flat', tool: flat }],
    },
  ],
  tools: {
    'synth-flat': { source: { kind: 'synthesized' } },
    'shop-ball': { source: { kind: 'fusion' } },
  },
}

describe('operationsOf', () => {
  it('lists each setup as its folder, and its operations, named as quoting’s estimate names them', () => {
    expect(
      operationsOf(plan, 'mm', [
        { name: 'Folder 1', from: { id: 'f1', direction: { x: 0, y: 0, z: 1 } }, frames: null },
        { name: 'Setup 2', from: null, frames: null },
      ]),
    ).toEqual([
      {
        key: 'setup:0',
        setup: 0,
        name: 'Folder 1',
        // The draft's setup it is of: Review reads its colour from it.
        of: 'f1',
        direction: { x: 0, y: 0, z: 1 },
        badge: '+Z',
        hold: null,
        seconds: null,
        operations: [
          {
            key: 'action:0:0',
            place: 0,
            name: 'Adaptive Rough',
            number: '@st-01',
            tool: 'Flat endmill · Ø6.35 mm',
            featureTags: ['a', 'b'],
            seconds: null,
            toolpathFile: null,
          },
          {
            key: 'action:0:1',
            place: 1,
            name: 'Finish',
            number: '@lt-02',
            tool: 'Skookum 1/8" 4F Ball',
            featureTags: [],
            seconds: null,
            toolpathFile: null,
          },
        ],
      },
      {
        key: 'setup:1',
        setup: 1,
        // No folder faces it: named by its place.
        name: 'Setup 2',
        of: null,
        direction: { x: 0, y: -1, z: 0 },
        badge: '−Y',
        hold: null,
        // A tool used again keeps the number it was first given.
        operations: [
          {
            key: 'action:1:0',
            place: 0,
            name: 'Finish Wall',
            number: '@st-01',
            tool: 'Flat endmill · Ø6.35 mm',
            featureTags: [],
            seconds: null,
            toolpathFile: null,
          },
        ],
        seconds: null,
      },
    ])
  })

  it('says a tool made past the crib is outside the tool library', () => {
    const outside = {
      ...plan,
      tools: { ...plan.tools, 'synth-flat': { source: { kind: 'synthesized' }, outsideCrib: {} } },
    }
    expect(operationsOf(outside, 'mm')[0]!.operations[0]!.tool).toBe(
      'Flat endmill · Ø6.35 mm · outside tool library',
    )
  })
})

describe('numberTools', () => {
  it('numbers a library tool by its own number where no other library tool shares it', () => {
    const numbered = {
      ...plan,
      tools: {
        ...plan.tools,
        'shop-ball': { source: { kind: 'fusion' }, assembly: { number: 9 } },
      },
    }
    expect([...numberTools(numbered)]).toEqual([
      ['synth-flat', '@st-01'],
      ['shop-ball', 'T9'],
    ])
  })
})

describe('humanizePass', () => {
  it('reads a pass as words', () => {
    expect(humanizePass('WholePartRoughing')).toBe('Whole Part Roughing')
    expect(humanizePass('Rough3d')).toBe('Rough3d')
  })
})

describe('a 3+2 setup’s frames', () => {
  // Toolpath's plan of a 3+2 setup held +Z (idx 0), planned as one setup, its second and fourth
  // actions tilted; then a 3 axis setup (idx 1).
  const UP = { x: 0, y: 0, z: 1 }
  const TILT = { x: 0, y: 0.5, z: 0.866 }
  const action = (idx: number, direction: typeof UP) => ({
    idx,
    intent: 'Finish',
    toolKey: 'synth-flat',
    tool: flat,
    direction,
  })
  const native: PlanForOperations = {
    ...plan,
    setups: [
      {
        idx: 0,
        direction: UP,
        statedSetup: 0,
        actions: [action(0, UP), action(1, TILT), action(2, UP), action(3, TILT)],
      },
      { ...plan.setups[1]!, statedSetup: 1 },
    ],
  }
  const setups = operationsOf(native, 'mm', [
    {
      name: 'Setup 2',
      from: { id: 'Op 20', direction: UP },
      frames: [
        { name: 'Frame 1', direction: UP, own: true, places: [0, 2] },
        { name: 'Frame 2', direction: TILT, own: false, places: [1, 3] },
      ],
    },
    { name: 'Setup 1', from: { id: 'Op 10', direction: { x: 0, y: -1, z: 0 } }, frames: null },
  ])

  it('puts each frame under its 3+2 setup, keyed by the setup’s place in the plan', () => {
    expect(setups.map((setup) => [setup.key, setup.name, setup.hold?.key ?? null])).toEqual([
      ['setup:0:0', 'Frame 1', 'hold:0'],
      ['setup:0:1', 'Frame 2', 'hold:0'],
      ['setup:1', 'Setup 1', null],
    ])
    expect(setups[1]!.hold).toEqual({ key: 'hold:0', name: 'Setup 2', direction: UP })
    expect(setups[1]!.direction).toEqual(TILT)
  })

  it('gives a frame no direction badge, as quoting’s Results tree gives a frame’s row none', () => {
    expect(setups.map((setup) => setup.badge)).toEqual([null, null, '−Y'])
  })

  it('lists each frame’s operations, keyed by their place in the setup, so ticks and Load leave out the same', () => {
    expect(setups[1]!.operations.map((operation) => operation.key)).toEqual([
      'action:0:1',
      'action:0:3',
    ])
    expect(leaveOutOf(setups, new Set(['action:0:3', 'action:0:2']))).toEqual([
      [0, 2],
      [0, 3],
    ])
  })

  it('keys each of two 3+2 setups by its place in the plan, a 3 axis setup between them', () => {
    // Setup 2 (idx 0, 3+2), Setup 1 (idx 1, 3 axis), then Setup 3 (idx 2, 3+2 held −Y), each
    // 3+2 setup cutting from its own way and one frame.
    const SIDE = { x: 0, y: -1, z: 0 }
    const AWAY = { x: 0.5, y: -0.866, z: 0 }
    const five: PlanForOperations = {
      ...plan,
      setups: [
        { idx: 0, direction: UP, statedSetup: 0, actions: [action(0, UP), action(1, TILT)] },
        { ...plan.setups[1]!, statedSetup: 1 },
        { idx: 2, direction: SIDE, statedSetup: 2, actions: [action(0, SIDE), action(1, AWAY)] },
      ],
    }
    const framed = (name: string, id: string, own: typeof UP, other: typeof UP) => ({
      name,
      from: { id, direction: own },
      frames: [
        { name: 'Frame 1', direction: own, own: true, places: [0] },
        { name: 'Frame 2', direction: other, own: false, places: [1] },
      ],
    })
    const both = operationsOf(five, 'mm', [
      framed('Setup 2', 'Op 20', UP, TILT),
      { name: 'Setup 1', from: { id: 'Op 10', direction: SIDE }, frames: null },
      framed('Setup 3', 'Op 30', SIDE, AWAY),
    ])
    expect(both.map((setup) => [setup.key, setup.name, setup.hold?.key ?? null])).toEqual([
      ['setup:0:0', 'Frame 1', 'hold:0'],
      ['setup:0:1', 'Frame 2', 'hold:0'],
      ['setup:1', 'Setup 1', null],
      ['setup:2:0', 'Frame 1', 'hold:2'],
      ['setup:2:1', 'Frame 2', 'hold:2'],
    ])
    expect(both[3]!.hold).toEqual({ key: 'hold:2', name: 'Setup 3', direction: SIDE })
    expect(both[4]!.operations.map((operation) => operation.key)).toEqual(['action:2:1'])
  })
})

describe('directionLabel', () => {
  it('names an axis direction and calls any other tilted', () => {
    expect(directionLabel({ x: -1, y: 0, z: 0 })).toBe('−X')
    expect(directionLabel({ x: 0, y: 0.9986, z: 0.0523 })).toBe('Tilted')
    expect(directionLabel(null)).toBeNull()
  })
})

describe('ticks and leaving out', () => {
  const setups = operationsOf(plan, 'mm')
  it('reads a setup as all, some or none ticked', () => {
    expect(ticksOf(setups[0]!, new Set())).toBe('all')
    expect(ticksOf(setups[0]!, new Set(['action:0:1']))).toBe('some')
    expect(ticksOf(setups[0]!, new Set(['action:0:0', 'action:0:1']))).toBe('none')
  })
  it('names each unticked operation by its setup and its place in it, as the CAM export does', () => {
    expect(leaveOutOf(setups, new Set(['action:1:0', 'action:0:1']))).toEqual([
      [0, 1],
      [1, 0],
    ])
  })
  it('ignores ticks of operations this plan does not have', () => {
    expect(leaveOutOf(setups, new Set(['action:5:0']))).toEqual([])
  })
})

describe('times and toolpaths', () => {
  it('takes each operation’s time and toolpath file by its setup and index, and sums its setup’s', () => {
    const setups = operationsOf(plan, 'mm', [], {
      setups: [
        {
          idx: 0,
          actions: [
            { idx: 0, machiningTime: 30, file: '0-0.json' },
            { idx: 1, machiningTime: 12.5, file: null },
          ],
        },
      ],
    })
    expect(setups[0]!.operations.map((o) => [o.seconds, o.toolpathFile])).toEqual([
      [30, '0-0.json'],
      [12.5, null],
    ])
    expect(setups[0]!.seconds).toBe(42.5)
    // A setup the toolpaths say nothing of has no time, not zero.
    expect(setups[1]!.seconds).toBeNull()
  })
})

describe('toolpathActionsByKey', () => {
  it('keys each action by its setup and its own index, not its place in the list', () => {
    const byKey = toolpathActionsByKey({
      setups: [
        { idx: 0, actions: [{ idx: 0 }, { idx: 2 }] },
        { idx: 3, actions: [{ idx: 1 }] },
      ],
    })
    expect([...byKey.keys()]).toEqual(['0:0', '0:2', '3:1'])
    expect(byKey.get('3:1')).toEqual({ idx: 1 })
  })

  it('has nothing for no toolpaths', () => {
    expect(toolpathActionsByKey(null).size).toBe(0)
  })
})

describe('reviewRowSetups', () => {
  // A part read from up and the side; a 3+2 setup held up with a frame on a tilt direction (no
  // direction of the part's), planned with one more way Toolpath tilted it to.
  const UP = { x: 0, y: 0, z: 1 }
  const SIDE = { x: 1, y: 0, z: 0 }
  const TILTED = { x: 0, y: 0.5, z: 0.8660254037844386 }
  const AWAY = { x: 0, y: -0.5, z: 0.8660254037844386 }
  const candidates = [UP, SIDE]
  const directionIndex = (way: typeof UP) => candidates.findIndex((one) => sameDirection(one, way))
  const held: DraftSetup = {
    id: 'a',
    name: 'Setup 1',
    direction: UP,
    machineProfileId: 'default',
    toolCrib: [],
    workholding: 'syntheticVise',
    process: '3+2',
    features: [{ tag: 'hole1' }, { tag: 'hole2', direction: TILTED }],
  }
  const hold = { key: 'hold:0', name: 'Setup 1', direction: UP }
  const folders = [
    { of: 'a', hold, direction: UP },
    { of: 'a', hold, direction: TILTED },
    { of: 'a', hold, direction: AWAY },
    { of: null, hold: null, direction: SIDE },
  ]

  it('adds the ways Toolpath tilted a 3+2 setup to that it has no frame for, once each', () => {
    const [row] = reviewRowSetups([held], [...folders, { of: 'a', hold, direction: AWAY }])
    expect(row).toMatchObject({ id: 'a', frames: [UP, TILTED], tilted: [AWAY] })
  })

  it('colours a frame on a tilt direction, and a way tilted to, each its own, never grey', () => {
    const colors = rowColorReader({
      rowSetups: reviewRowSetups([held], folders),
      resultSetups: [],
      picks: { rows: [], directions: [] },
      palette: DIRECTION_COLORS,
      directionIndex,
      directionCount: candidates.length,
    })
    const [own, tilted, away] = [UP, TILTED, AWAY].map((way) =>
      colors.colorOf({ direction: way, directionIndex: directionIndex(way), setupId: 'a' }),
    )
    expect(new Set([own, tilted, away]).size).toBe(3)
    expect([own, tilted, away]).not.toContain(UNANALYZED_ARROW_COLOR)
  })
})
