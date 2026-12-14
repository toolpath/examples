import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { UnitsProvider } from '../../quoting/common/units-context'
import type { SyntheticTool } from '../../quoting/estimate/adapter'
import type { ToolRow } from '../../quoting/estimate/tool-list'
import type { ResolvedLine } from '../../quoting/estimate/types'
import { OperationDetailsPanel } from './operation-details-panel'
import { ToolDetailsPanel } from './tool-details-panel'

/*
  Review's tool drawings, drawn by the real `@toolpath/tool-drawing`: the tool's panel has its
  sheet, and an operation's tool is a thumbnail of it that opens that panel.
*/

const flat: SyntheticTool = {
  name: 'Flat',
  key: 'flat',
  kind: 'FlatEndmill',
  diameter: 6,
  fluteLength: 12,
  fluteCount: 3,
  stickout: 30,
}
const threadMill: SyntheticTool = { ...flat, key: 'tm', name: 'Thread mill', kind: 'ThreadMill' }

const lineWith = (tool: SyntheticTool): ResolvedLine =>
  ({
    sourceKey: 'action:0:0',
    parentSourceKey: 'setup:0',
    type: 'action',
    name: 'Adaptive Rough',
    enabled: true,
    durationSeconds: 60,
    metadata: { tool, toolNumber: '@st-01', featureTags: ['pocket'] },
  }) as unknown as ResolvedLine

const rowOf = (tool: SyntheticTool): ToolRow => ({
  key: tool.key,
  number: '@st-01',
  tool,
  name: tool.name,
  actions: [lineWith(tool)],
  seconds: 60,
  outside: false,
})

const wrap = (children: ReactNode) => render(<UnitsProvider>{children}</UnitsProvider>)

const REACH = { reachCurve: { horizontalOffset: [0, 1.5, 4], verticalOffset: [0, 8, 20] } }

describe('the tool’s panel in Review', () => {
  it('draws the tool, the Holder layer off where no holder is stated', () => {
    wrap(
      <ToolDetailsPanel
        row={rowOf(flat)}
        reachTag={null}
        datasheet={null}
        onSelectAction={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: 'Drawing' })).toBeInTheDocument()
    expect(document.querySelector('aside svg')).not.toBeNull()
    expect(screen.getByRole('button', { name: /Holder/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Part/ })).toBeDisabled()
  })

  it('draws the material beside the deepest feature from its kept datasheet', () => {
    wrap(
      <ToolDetailsPanel
        row={rowOf(flat)}
        reachTag="pocket"
        datasheet={REACH}
        onSelectAction={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    const part = screen.getByRole('button', { name: /Part/ })
    expect(part).toBeEnabled()
    expect(part).toHaveAttribute('aria-pressed', 'true')
  })

  it('has no Drawing where the plan states no tool', () => {
    wrap(
      <ToolDetailsPanel
        row={{ ...rowOf(flat), tool: null }}
        reachTag={null}
        datasheet={null}
        onSelectAction={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Drawing' })).toBeNull()
  })
})

describe('an operation’s tool in Review', () => {
  it('is a thumbnail of its drawing that opens the tool’s panel', () => {
    const onOpenTool = vi.fn()
    wrap(<OperationDetailsPanel line={lineWith(flat)} onClose={vi.fn()} onOpenTool={onOpenTool} />)
    const thumbnail = screen.getByRole('button', { name: 'View full tool drawing for @st-01' })
    expect(thumbnail.querySelector('svg')).not.toBeNull()
    fireEvent.click(thumbnail)
    expect(onOpenTool).toHaveBeenCalledTimes(1)
  })

  it('keeps the way to the tool’s panel for a kind the drawing can’t draw honestly', () => {
    const onOpenTool = vi.fn()
    wrap(
      <OperationDetailsPanel
        line={lineWith(threadMill)}
        onClose={vi.fn()}
        onOpenTool={onOpenTool}
      />,
    )
    expect(screen.queryByRole('button', { name: /View full tool drawing/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open the tool @st-01' }))
    expect(onOpenTool).toHaveBeenCalledTimes(1)
  })
})
