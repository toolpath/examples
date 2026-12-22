import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { UnitsProvider } from '../../quoting/common/units-context'
import { toolsOf } from '../../quoting/estimate/tool-list'
import type { ResolvedLine } from '../../quoting/estimate/types'
import { operationsOf } from '../operations'
import { ProgramPanel, type ProgramPanelProps } from './program-panel'
import { programLines, type ProgramPlanInput } from './program-lines'

const flat = { key: 'flat', kind: 'FlatEndmill', name: 'Flat', diameter: 6, fluteLength: 12 }
const plan: ProgramPlanInput = {
  setups: [
    {
      idx: 0,
      direction: { x: 0, y: -1, z: 0 },
      actions: [
        {
          actionId: 'a-0',
          idx: 0,
          intent: 'FinishWall',
          toolName: 'flat',
          toolKey: 'flat',
          tool: flat,
        },
        {
          actionId: 'a-1',
          idx: 1,
          intent: 'FinishFloor',
          toolName: 'flat',
          toolKey: 'flat',
          tool: flat,
        },
      ],
    },
  ],
  tools: { flat: { source: { kind: 'synthesized' } } },
}
const toolpaths = {
  setups: [
    {
      idx: 0,
      actions: [
        { actionId: 'a-0', idx: 0, machiningTime: 3, file: '0-0.json' },
        { actionId: 'a-1', idx: 1, machiningTime: 4, file: '0-1.json' },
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

interface Props extends Partial<ProgramPanelProps> {
  unticked?: ReadonlySet<string>
}

const Panel = (props: Props) => {
  const unticked = props.unticked ?? new Set<string>()
  const { lines } = programLines(folders, plan, toolpaths, unticked)
  return (
    <UnitsProvider>
      <ProgramPanel
        lines={lines}
        tools={toolsOf(lines)}
        selected={new Set()}
        onSelect={() => {}}
        onUnticked={() => {}}
        cycleSeconds={0}
        notMachined={{ count: 0, showing: false, onToggle: () => {} }}
        ignored={{ count: 0, showing: false, onToggle: () => {} }}
        folderColor={() => '#3b82f6'}
        status="Loads 2 operations into Fusion."
        partName="Bracket"
        {...props}
        unticked={unticked}
      />
    </UnitsProvider>
  )
}

const folderTick = () => screen.getByRole('checkbox', { name: 'Load Folder 1' })
const openFolder = () => fireEvent.click(screen.getByRole('button', { name: 'Expand Folder 1' }))

describe('Review’s program panel: ticks', () => {
  it('shows a folder with some operations unticked as partly ticked, and says how many load', () => {
    render(<Panel unticked={new Set(['action:0:1'])} />)
    expect(folderTick().getAttribute('aria-checked')).toBe('mixed')
    expect(screen.getByText('1 of 2 to load')).toBeTruthy()
  })

  it('shows a folder with every operation ticked as ticked, and one with none as not', () => {
    const { unmount } = render(<Panel />)
    expect(folderTick().getAttribute('aria-checked')).toBe('true')
    unmount()
    render(<Panel unticked={new Set(['action:0:0', 'action:0:1'])} />)
    expect(folderTick().getAttribute('aria-checked')).toBe('false')
  })

  it('tells the page which operation was unticked', () => {
    const onUnticked = vi.fn()
    render(<Panel onUnticked={onUnticked} />)
    openFolder()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Load Folder 1 Finish Floor' }))
    expect(onUnticked).toHaveBeenCalledWith(new Set(['action:0:1']))
  })

  it('ticks a partly ticked folder whole by its tick', () => {
    const onUnticked = vi.fn()
    render(<Panel unticked={new Set(['action:0:1'])} onUnticked={onUnticked} />)
    fireEvent.click(folderTick())
    expect(onUnticked).toHaveBeenCalledWith(new Set())
  })

  it('ticks and clears with Space on a row, as quoting’s estimate rows do', () => {
    const onUnticked = vi.fn()
    render(<Panel onUnticked={onUnticked} />)
    openFolder()
    fireEvent.keyDown(screen.getByRole('button', { name: /Finish Wall/ }), { key: ' ' })
    expect(onUnticked).toHaveBeenLastCalledWith(new Set(['action:0:0']))
    fireEvent.keyDown(screen.getByRole('button', { name: /^Folder 1/ }), { key: ' ' })
    expect(onUnticked).toHaveBeenLastCalledWith(new Set(['action:0:0', 'action:0:1']))
  })
})

describe('Review’s program panel: the list', () => {
  it('opens and folds a folder with Right and Left, and starts it folded', () => {
    render(<Panel />)
    expect(screen.queryByRole('button', { name: /Finish Wall/ })).toBeNull()
    const folder = screen.getByRole('button', { name: /^Folder 1/ })
    fireEvent.keyDown(folder, { key: 'ArrowRight' })
    expect(screen.getByRole('button', { name: /Finish Wall/ })).toBeTruthy()
    fireEvent.keyDown(folder, { key: 'ArrowLeft' })
    expect(screen.queryByRole('button', { name: /Finish Wall/ })).toBeNull()
  })

  it('opens the folder holding the selection, and selects the next row with Down', () => {
    const onSelect = vi.fn()
    render(<Panel selected={new Set(['action:0:0'])} onSelect={onSelect} />)
    fireEvent.keyDown(screen.getByRole('button', { name: /Finish Wall/ }), { key: 'ArrowDown' })
    expect(onSelect).toHaveBeenCalledWith(new Set(['action:0:1']))
  })

  it('goes on down from an operation shown in a selected folder, not back to its first', () => {
    // An operation pressed in a selected folder is shown; the folder stays selected.
    const onSelect = vi.fn()
    render(<Panel selected={new Set(['setup:0'])} currentKey="action:0:0" onSelect={onSelect} />)
    fireEvent.keyDown(screen.getByRole('button', { name: /Finish Wall/ }), { key: 'ArrowDown' })
    expect(onSelect).toHaveBeenLastCalledWith(new Set(['action:0:1']))
  })

  it('lights the operation shown, not its folder as well', () => {
    render(<Panel selected={new Set(['setup:0'])} currentKey="action:0:0" />)
    expect(screen.getByRole('button', { name: /^Folder 1/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('moves through the list with Down and Up from the page or the 3D view, the focus on no control', () => {
    const onSelect = vi.fn()
    const { container } = render(<Panel selected={new Set(['action:0:0'])} onSelect={onSelect} />)
    fireEvent.keyDown(document.body, { key: 'ArrowDown' })
    expect(onSelect).toHaveBeenLastCalledWith(new Set(['action:0:1']))
    const canvas = document.createElement('canvas')
    container.appendChild(canvas)
    fireEvent.keyDown(canvas, { key: 'ArrowUp' })
    expect(onSelect).toHaveBeenLastCalledWith(new Set(['setup:0']))
  })

  it('leaves Down and Up to a field or another control, and to a list that took them already', () => {
    const onSelect = vi.fn()
    const { container } = render(<Panel selected={new Set(['action:0:0'])} onSelect={onSelect} />)
    const field = document.createElement('input')
    container.appendChild(field)
    fireEvent.keyDown(field, { key: 'ArrowDown' })
    const other = document.createElement('button')
    container.appendChild(other)
    fireEvent.keyDown(other, { key: 'ArrowDown' })
    fireEvent.keyDown(document.body, { key: 'ArrowDown', metaKey: true })
    expect(onSelect).not.toHaveBeenCalled()
    // On a row, the list's own handler moves once, not twice.
    fireEvent.keyDown(screen.getByRole('button', { name: /Finish Wall/ }), { key: 'ArrowDown' })
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('shows an operation pressed whole, as its timeline block does', () => {
    const onShowAction = vi.fn()
    render(<Panel onShowAction={onShowAction} />)
    openFolder()
    fireEvent.click(screen.getByRole('button', { name: /Finish Floor/ }))
    expect(onShowAction).toHaveBeenCalledWith('action:0:1')
  })

  it('lists the tools on their tab, with what their ticked operations take', () => {
    render(<Panel unticked={new Set(['action:0:1'])} />)
    fireEvent.click(screen.getByRole('tab', { name: /^Tools/ }))
    const row = screen.getAllByRole('row')[1]!
    expect(row.textContent).toContain('3s')
  })

  it('keeps the step’s status at its foot, as the Plan step does', () => {
    render(<Panel />)
    expect(screen.getByText('Loads 2 operations into Fusion.')).toBeTruthy()
  })

  it('heads the folders with the part, as the Plan step’s tree does: pressed, it lets go of the selection', () => {
    const onSelect = vi.fn()
    render(<Panel selected={new Set(['setup:0'])} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: 'Bracket' }))
    expect(onSelect).toHaveBeenCalledWith(new Set())
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Bracket' }))
    expect(screen.queryByRole('button', { name: /^Folder 1/ })).toBeNull()
  })
})

describe('Review’s program panel: a 3+2 setup’s frames', () => {
  const action = (id: string, idx: number, intent: string) => ({
    actionId: id,
    idx,
    intent,
    toolName: 'flat',
    toolKey: 'flat',
    tool: flat,
  })
  // A 3+2 setup held −Y, planned as one setup, its third operation tilted; then a 3 axis setup.
  const TILT = { x: 0, y: -0.5, z: 0.866 }
  const held: ProgramPlanInput = {
    setups: [
      {
        idx: 0,
        direction: { x: 0, y: -1, z: 0 },
        actions: [
          action('a-0', 0, 'AdaptiveRough'),
          action('a-1', 1, 'FinishFloor'),
          action('a-2', 2, 'Rough'),
        ],
      },
      { idx: 1, direction: { x: 0, y: 0, z: 1 }, actions: [action('a-3', 0, 'FinishWall')] },
    ],
    tools: plan.tools,
  }
  const own = { x: 0, y: -1, z: 0 }
  const heldFolders = operationsOf(held, 'mm', [
    {
      name: 'Setup 2',
      from: { id: 'Op 20', direction: own },
      frames: [
        { name: 'Frame 1', direction: own, own: true, places: [0, 1] },
        { name: 'Frame 2', direction: TILT, own: false, places: [2] },
      ],
    },
    { name: 'Setup 1', from: { id: 'Op 10', direction: { x: 0, y: 0, z: 1 } }, frames: null },
  ])
  const HeldPanel = (props: Props) => {
    const unticked = props.unticked ?? new Set<string>()
    const { lines } = programLines(heldFolders, held, null, unticked)
    return <Panel lines={lines} tools={toolsOf(lines)} {...props} unticked={unticked} />
  }

  it('lists the setup over its frames, as quoting’s Results tree does: folded, then each frame in it', () => {
    render(<HeldPanel />)
    expect(screen.getByRole('button', { name: /^Setup 2/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /^Setup 1/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Frame/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Expand Setup 2' }))
    expect(screen.getByRole('button', { name: /^Frame 1/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Expand Frame 2' }))
    expect(screen.getByRole('checkbox', { name: 'Load Setup 2 Frame 2 Rough' })).toBeTruthy()
  })

  it('gives a frame no direction of its own and its own colour, as quoting’s tree does', () => {
    const folderColor = vi.fn((_line: ResolvedLine) => '#3b82f6')
    render(<HeldPanel folderColor={folderColor} />)
    fireEvent.click(screen.getByRole('button', { name: 'Expand Setup 2' }))
    expect(screen.getByRole('button', { name: /^Setup 2/ }).textContent).toBe('Setup 2−Y')
    expect(screen.getByRole('button', { name: /^Frame 1/ }).textContent).toBe('Frame 1')
    expect(screen.getByRole('button', { name: /^Frame 2/ }).textContent).toBe('Frame 2')
    const painted = new Set(folderColor.mock.calls.map(([line]) => line.sourceKey))
    expect([...painted].sort()).toEqual(['hold:0', 'setup:0:0', 'setup:0:1', 'setup:1'])
  })

  it('ticks every frame’s operations by a partly ticked setup’s tick', () => {
    const onUnticked = vi.fn()
    render(<HeldPanel unticked={new Set(['action:0:2'])} onUnticked={onUnticked} />)
    const tick = screen.getByRole('checkbox', { name: 'Load Setup 2' })
    expect(tick.getAttribute('aria-checked')).toBe('mixed')
    fireEvent.click(tick)
    expect(onUnticked).toHaveBeenCalledWith(new Set())
  })

  it('clears its frames’ operations by the setup’s tick, and no other setup’s', () => {
    const onUnticked = vi.fn()
    render(<HeldPanel onUnticked={onUnticked} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Load Setup 2' }))
    expect(onUnticked).toHaveBeenCalledWith(new Set(['action:0:0', 'action:0:1', 'action:0:2']))
  })

  it('ticks one frame’s operations by its own tick, and no other frame’s', () => {
    const onUnticked = vi.fn()
    const all = new Set(['action:0:0', 'action:0:1', 'action:0:2', 'action:1:0'])
    render(<HeldPanel unticked={all} onUnticked={onUnticked} />)
    fireEvent.click(screen.getByRole('button', { name: 'Expand Setup 2' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Load Setup 2 Frame 2' }))
    expect(onUnticked).toHaveBeenCalledWith(new Set(['action:0:0', 'action:0:1', 'action:1:0']))
  })

  it('selects the setup by its row, as a folder is selected', () => {
    const onSelect = vi.fn()
    render(<HeldPanel onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: /^Setup 2/ }))
    expect(onSelect).toHaveBeenCalledWith(new Set(['hold:0']))
  })

  it('opens the setup and the frame holding the selection, and moves through them with Down', () => {
    const onSelect = vi.fn()
    render(<HeldPanel selected={new Set(['action:0:1'])} onSelect={onSelect} />)
    fireEvent.keyDown(screen.getByRole('button', { name: /^Finish Floor/ }), { key: 'ArrowDown' })
    expect(onSelect).toHaveBeenCalledWith(new Set(['setup:0:1']))
  })
})
