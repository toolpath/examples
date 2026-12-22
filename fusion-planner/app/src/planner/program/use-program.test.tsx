import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { operationsOf } from '../operations'
import { type ProgramPlanInput, programLines } from './program-lines'
import { useProgram } from './use-program'

const flat = { key: 'flat', kind: 'FlatEndmill', name: 'Flat', diameter: 6, fluteLength: 12 }
const ball = { key: 'ball', kind: 'BallEndmill', name: 'Ball', diameter: 3, fluteLength: 6 }
const plan: ProgramPlanInput = {
  setups: [
    {
      idx: 0,
      direction: { x: 0, y: 0, z: 1 },
      actions: [
        {
          actionId: 'a-0',
          idx: 0,
          intent: 'Rough',
          toolName: 'flat',
          toolKey: 'flat',
          tool: flat,
          featureTags: ['pocket'],
        },
        {
          actionId: 'a-1',
          idx: 1,
          intent: 'Finish',
          toolName: 'ball',
          toolKey: 'ball',
          tool: ball,
          featureTags: ['pocket'],
        },
        {
          actionId: 'a-2',
          idx: 2,
          intent: 'Wall',
          toolName: 'flat',
          toolKey: 'flat',
          tool: flat,
          featureTags: ['slot'],
        },
      ],
    },
  ],
}
const toolpaths = {
  setups: [
    {
      idx: 0,
      actions: [
        { actionId: 'a-0', idx: 0, machiningTime: 10, file: '0-0.json' },
        { actionId: 'a-1', idx: 1, machiningTime: 20, file: '0-1.json' },
        { actionId: 'a-2', idx: 2, machiningTime: 30, file: '0-2.json' },
      ],
    },
  ],
}
const folders = operationsOf(
  plan,
  'mm',
  [{ name: 'Folder 1', from: { id: 'f1', direction: { x: 0, y: 0, z: 1 } }, frames: null }],
  toolpaths,
)

const programOf = (unticked: ReadonlySet<string> = new Set()) => {
  const { lines, setups, files } = programLines(folders, plan, toolpaths, unticked)
  // No folder: nothing is read, so the hook runs without the files.
  return renderHook(() =>
    useProgram({ lines, setups, files, base: null, featureName: (tag) => tag, trimmed: [] }),
  )
}

describe('useProgram', () => {
  it('puts a folder selected alone in focus, its operations in order, and turns the part to it', () => {
    const { result } = programOf()
    act(() => result.current.pickInProgram(new Set(['setup:0'])))
    expect(result.current.focus).toMatchObject({ kind: 'folder', name: 'Folder 1' })
    expect(result.current.focus?.ops.map((op) => op.sourceKey)).toEqual([
      'action:0:0',
      'action:0:1',
      'action:0:2',
    ])
    expect(result.current.viewDirection).toEqual({ x: 0, y: 0, z: 1 })
    expect(result.current.litTags).toEqual(['pocket', 'slot'])
  })

  it('makes an operation of the focus pressed in the list its current one, the folder still selected', () => {
    const { result } = programOf()
    act(() => result.current.pickInProgram(new Set(['setup:0'])))
    act(() => result.current.pickInProgram(new Set(['action:0:2'])))
    expect(result.current.currentOp?.sourceKey).toBe('action:0:2')
    expect(result.current.focusOp?.sourceKey).toBe('action:0:2')
    expect(result.current.active?.line.sourceKey).toBe('action:0:2')
    expect(result.current.selected).toEqual(new Set(['setup:0']))
  })

  it('selects an operation outside any focus alone', () => {
    const { result } = programOf()
    act(() => result.current.show('action:0:1'))
    expect(result.current.selected).toEqual(new Set(['action:0:1']))
    expect(result.current.active?.line.sourceKey).toBe('action:0:1')
  })

  it('goes back a level with Escape, then lets go', () => {
    const { result } = programOf()
    act(() => result.current.pickInProgram(new Set(['setup:0'])))
    act(() => result.current.pickInProgram(new Set(['action:0:0'])))
    expect(result.current.focusOp?.sourceKey).toBe('action:0:0')
    act(() => result.current.escape?.())
    expect(result.current.currentOp).toBeNull()
    expect(result.current.selected).toEqual(new Set(['setup:0']))
    act(() => result.current.escape?.())
    expect(result.current.selected).toEqual(new Set())
    expect(result.current.escape).toBeNull()
  })

  it('puts a tool picked in focus, its panel’s operations being the tool’s', () => {
    const { result } = programOf()
    act(() => result.current.pickToolInProgram(new Set(['action:0:0', 'action:0:2'])))
    expect(result.current.focus).toMatchObject({ kind: 'tool' })
    expect(result.current.focus?.ops.map((op) => op.sourceKey)).toEqual([
      'action:0:0',
      'action:0:2',
    ])
  })

  it('puts a feature clicked on the part in focus over the operations that cut it', () => {
    const { result } = programOf()
    const pick = { region: 4, ranked: ['pocket'], modifiers: { secondary: false }, doubled: false }
    act(() => result.current.onPickFeature(pick as never))
    expect(result.current.focus).toMatchObject({ kind: 'feature', key: 'pocket' })
    expect(result.current.selected).toEqual(new Set(['action:0:0', 'action:0:1']))
    expect(result.current.toolMarks?.label).toBe('Cuts pocket')
  })
})

describe('useProgram: a 3+2 setup’s frames', () => {
  const action = (actionId: string, intent: string, tag: string) => ({
    actionId,
    idx: 0,
    intent,
    toolName: 'flat',
    toolKey: 'flat',
    tool: flat,
    featureTags: [tag],
  })
  // A 3+2 setup held up, planned as one setup cutting from its own way and a frame 30° off, then
  // a 3 axis setup below.
  const UP = { x: 0, y: 0, z: 1 }
  const TILT = { x: 0.5, y: 0, z: 0.866 }
  const held: ProgramPlanInput = {
    setups: [
      {
        idx: 0,
        direction: UP,
        actions: [action('a-0', 'Rough', 'pocket'), { ...action('a-1', 'Drill', 'hole'), idx: 1 }],
      },
      { idx: 1, direction: { x: 0, y: 0, z: -1 }, actions: [action('a-2', 'Wall', 'slot')] },
    ],
  }
  const heldFolders = operationsOf(held, 'mm', [
    {
      name: 'Setup 2',
      from: { id: 'Op 20', direction: UP },
      frames: [
        { name: 'Frame 1', direction: UP, own: true, places: [0] },
        { name: 'Frame 2', direction: TILT, own: false, places: [1] },
      ],
    },
    { name: 'Setup 1', from: { id: 'Op 10', direction: { x: 0, y: 0, z: -1 } }, frames: null },
  ])

  it('puts a 3+2 setup selected in focus over its frames’ operations, lighting all they cut', () => {
    const { lines, setups, files } = programLines(heldFolders, held, null, new Set())
    const { result } = renderHook(() =>
      useProgram({ lines, setups, files, base: null, featureName: (tag) => tag, trimmed: [] }),
    )
    act(() => result.current.pickInProgram(new Set(['hold:0'])))
    expect(result.current.focus).toMatchObject({ kind: 'folder', name: 'Setup 2' })
    expect(result.current.focus?.ops.map((op) => op.sourceKey)).toEqual([
      'action:0:0',
      'action:0:1',
    ])
    expect(result.current.litTags).toEqual(['pocket', 'hole'])
    // Turned to the way the setup is held, as its Fusion setup is.
    expect(result.current.viewDirection).toEqual({ x: 0, y: 0, z: 1 })
  })
})
