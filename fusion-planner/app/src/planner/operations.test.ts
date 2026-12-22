import { describe, expect, it } from 'vitest'

import {
  directionLabel,
  humanizePass,
  leaveOutOf,
  numberTools,
  operationsOf,
  type PlanForOperations,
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
      operationsOf(plan, 'mm', (s) =>
        s.direction?.z === 1 ? { name: 'Folder 1', hold: null } : null,
      ),
    ).toEqual([
      {
        key: 'setup:0',
        setup: 0,
        name: 'Folder 1',
        of: null,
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
  // Toolpath's plan of a 3+2 setup held +Z, told as one setup per direction (idx 0 and 1), then a
  // 3 axis setup (idx 2): the plan's own setups, `plan`'s, and a third.
  const held = { id: 'Op 20', name: 'Setup 2', direction: { x: 0, y: 0, z: 1 } }
  const three: PlanForOperations = {
    ...plan,
    setups: [
      { ...plan.setups[0]!, statedSetup: 0 },
      { ...plan.setups[0]!, idx: 1, direction: { x: 0, y: 0.5, z: 0.866 }, statedSetup: 1 },
      { ...plan.setups[1]!, idx: 2, statedSetup: 2 },
    ],
  }
  const setups = operationsOf(three, 'mm', (setup) =>
    setup.statedSetup === 2
      ? { name: 'Setup 1', hold: null }
      : { name: `Frame ${setup.statedSetup! + 1}`, hold: held },
  )

  it('puts each frame under its 3+2 setup, keyed by the setup’s first in the plan', () => {
    expect(setups.map((setup) => [setup.key, setup.name, setup.hold?.key ?? null])).toEqual([
      ['setup:0', 'Frame 1', 'hold:0'],
      ['setup:1', 'Frame 2', 'hold:0'],
      ['setup:2', 'Setup 1', null],
    ])
    expect(setups[1]!.hold).toEqual({
      key: 'hold:0',
      name: 'Setup 2',
      direction: { x: 0, y: 0, z: 1 },
    })
  })

  it('gives a frame no direction badge, as quoting’s Results tree gives a frame’s row none', () => {
    expect(setups.map((setup) => setup.badge)).toEqual([null, null, '−Y'])
  })

  it('keeps each operation’s key by its own setup, so ticks and Load leave out the same', () => {
    expect(setups[1]!.operations.map((operation) => operation.key)).toEqual([
      'action:1:0',
      'action:1:1',
    ])
    expect(leaveOutOf(setups, new Set(['action:1:1']))).toEqual([[1, 1]])
  })

  it('keys each of two 3+2 setups by its own first frame, a 3 axis setup between them', () => {
    // Setup 2's frames (idx 0, 1), Setup 1 (idx 2, 3 axis), then Setup 3's frames (idx 3, 4).
    const other = { id: 'Op 30', name: 'Setup 3', direction: { x: 0, y: -1, z: 0 } }
    const five: PlanForOperations = {
      ...plan,
      setups: [
        ...three.setups,
        { ...plan.setups[1]!, idx: 3, statedSetup: 3 },
        { ...plan.setups[1]!, idx: 4, direction: { x: 0.5, y: -0.866, z: 0 }, statedSetup: 4 },
      ],
    }
    const both = operationsOf(five, 'mm', (setup) =>
      setup.statedSetup === 2
        ? { name: 'Setup 1', hold: null }
        : setup.statedSetup! < 2
          ? { name: `Frame ${setup.statedSetup! + 1}`, hold: held }
          : { name: `Frame ${setup.statedSetup! - 2}`, hold: other },
    )
    expect(both.map((setup) => [setup.key, setup.name, setup.hold?.key ?? null])).toEqual([
      ['setup:0', 'Frame 1', 'hold:0'],
      ['setup:1', 'Frame 2', 'hold:0'],
      ['setup:2', 'Setup 1', null],
      ['setup:3', 'Frame 1', 'hold:3'],
      ['setup:4', 'Frame 2', 'hold:3'],
    ])
    expect(both[3]!.hold).toEqual({ key: 'hold:3', name: 'Setup 3', direction: other.direction })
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
    const setups = operationsOf(plan, 'mm', () => null, {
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
