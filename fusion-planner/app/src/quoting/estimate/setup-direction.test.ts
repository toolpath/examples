import { describe, expect, it } from 'vitest'
import { directionForSelection, toolpathActionIds } from './setup-direction'
import type { ResolvedLine } from './types'

const line = (
  sourceKey: string,
  parentSourceKey: string | null,
  metadata?: Record<string, unknown>,
): ResolvedLine => ({
  sourceKey,
  type: 'action',
  enabled: true,
  name: sourceKey,
  durationSeconds: 60,
  quantity: 1,
  ratePerHour: 150,
  unitPrice: null,
  valueMode: 'duration',
  totalScope: 'perPart',
  sortOrder: 0,
  parentSourceKey,
  metadata,
  patch: {},
  overriddenFields: [],
  total: 2.5,
  isUserCreated: false,
})

const TOP = { x: 0, y: 0, z: 1 }
const FRONT = { x: 0, y: -1, z: 0 }

/** Two setups under one group, each with a couple of actions. */
const LINES: Array<ResolvedLine> = [
  line('group:machining', null),
  line('setup:0', 'group:machining', { direction: TOP }),
  line('action:0:0', 'setup:0'),
  line('action:0:1', 'setup:0'),
  line('setup:1', 'group:machining', { direction: FRONT }),
  line('action:1:0', 'setup:1'),
]

describe('directionForSelection', () => {
  it('uses a setup its own direction', () => {
    expect(directionForSelection(LINES, new Set(['setup:0']))).toEqual(TOP)
  })

  it('turns the part for an action too, inheriting from its setup', () => {
    // The behaviour this exists for: an operation is only meaningful from the direction it is cut
    // from, so clicking one should show it that way rather than leave the camera where it was.
    expect(directionForSelection(LINES, new Set(['action:0:1']))).toEqual(TOP)
    expect(directionForSelection(LINES, new Set(['action:1:0']))).toEqual(FRONT)
  })

  it('agrees when several rows are under one setup', () => {
    expect(directionForSelection(LINES, new Set(['setup:0', 'action:0:0']))).toEqual(TOP)
    expect(directionForSelection(LINES, new Set(['action:0:0', 'action:0:1']))).toEqual(TOP)
  })

  it('leaves the camera alone when two setups disagree', () => {
    // There is no view that is both, so picking one of them would be answering a question
    // nobody asked.
    expect(directionForSelection(LINES, new Set(['setup:0', 'setup:1']))).toBeNull()
    expect(directionForSelection(LINES, new Set(['action:0:0', 'action:1:0']))).toBeNull()
  })

  it('has nothing to say about a line under no setup', () => {
    expect(directionForSelection(LINES, new Set(['group:machining']))).toBeNull()
    expect(directionForSelection(LINES, new Set())).toBeNull()
    expect(directionForSelection(LINES, new Set(['nonexistent']))).toBeNull()
  })

  it('survives a parent chain that loops', () => {
    const looped = [line('a', 'b'), line('b', 'a')]
    expect(directionForSelection(looped, new Set(['a']))).toBeNull()
  })
})

describe('toolpathActionIds', () => {
  const typed = (each: ResolvedLine, type: ResolvedLine['type']): ResolvedLine => ({
    ...each,
    type,
  })
  const withIds: Array<ResolvedLine> = [
    typed(line('group:machining', null), 'group'),
    typed(line('hold:0', 'group:machining'), 'setup'),
    typed(line('setup:0', 'hold:0', { direction: TOP }), 'setup'),
    line('action:0:0', 'setup:0', { actionId: 'a00' }),
    line('action:0:1', 'setup:0', { actionId: 'a01' }),
    typed(line('setup:1', 'group:machining', { direction: FRONT }), 'setup'),
    line('action:1:0', 'setup:1', { actionId: 'a10' }),
  ]

  it('draws each selected action, and every action of a selected setup or hold', () => {
    expect(toolpathActionIds(withIds, new Set(['action:1:0']))).toEqual(['a10'])
    expect(toolpathActionIds(withIds, new Set(['setup:0']))).toEqual(['a00', 'a01'])
    expect(toolpathActionIds(withIds, new Set(['hold:0', 'action:1:0']))).toEqual([
      'a00',
      'a01',
      'a10',
    ])
  })

  it('draws nothing for the machining group or nothing selected', () => {
    expect(toolpathActionIds(withIds, new Set(['group:machining']))).toEqual([])
    expect(toolpathActionIds(withIds, new Set())).toEqual([])
  })
})
