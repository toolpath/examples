import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { UnitsProvider } from '../../quoting/common/units-context'
import { makeRule, OUTSIDE_CRIB_RULE, type DfmRuleRef } from '../../quoting/common/dfm-rule-sets'
import { toolsOf } from '../../quoting/estimate/tool-list'
import { operationsOf } from '../operations'
import { checkGeometry, checkTimes, ruleFlags } from '../rule-check'
import { OperationDetailsPanel } from './operation-details-panel'
import { ProgramPanel } from './program-panel'
import { programLines, type ProgramPlanInput } from './program-lines'
import { rowRules } from './program-rules'

/*
  A folder of two operations: a long drill made past the crib drills HOLE-1, a flat mill finishes
  the pocket for 15 minutes; and POCKET-2, which the folder leaves unmachined.
*/
const drill = {
  key: 'drill',
  kind: 'DrillBit',
  name: 'Drill 2',
  diameter: 2,
  fluteLength: 40,
  outsideCrib: { reasons: ['LengthOverDiameterTooHigh'] },
}
const flat = { key: 'flat', kind: 'FlatEndmill', name: 'Flat 6', diameter: 6, fluteLength: 12 }
const plan: ProgramPlanInput = {
  setups: [
    {
      idx: 0,
      direction: { x: 0, y: 0, z: 1 },
      unmachined: ['POCKET-2'],
      actions: [
        {
          actionId: 'a-0',
          idx: 0,
          intent: 'Drill',
          toolName: 'Drill 2',
          toolKey: 'drill',
          tool: drill as never,
          featureTags: ['HOLE-1'],
        },
        {
          actionId: 'a-1',
          idx: 1,
          intent: 'FinishWall',
          toolName: 'Flat 6',
          toolKey: 'flat',
          tool: flat,
          featureTags: ['POCKET-1'],
        },
      ],
    },
  ],
  tools: { drill: { source: { kind: 'synthesized' } }, flat: { source: { kind: 'synthesized' } } },
}
const toolpaths = {
  setups: [
    {
      idx: 0,
      actions: [
        { actionId: 'a-0', idx: 0, machiningTime: 20 },
        { actionId: 'a-1', idx: 1, machiningTime: 900 },
      ],
    },
  ],
}
const report = {
  features: [
    {
      featureTag: 'HOLE-1',
      featureType: 'blind_hole',
      machiningDirection: { x: 0, y: 0, z: 1 },
      regionIdxs: [1],
    },
    {
      featureTag: 'POCKET-1',
      featureType: 'pocket',
      machiningDirection: { x: 0, y: 0, z: 1 },
      regionIdxs: [2],
    },
    {
      featureTag: 'POCKET-2',
      featureType: 'pocket',
      machiningDirection: { x: 0, y: 0, z: 1 },
      regionIdxs: [3],
    },
  ],
  regions: [],
}
const SLOW = makeRule('operation', 'any', 'cutTime', 'mm', { value: 600, color: 'brown' } as never)
const RULES: DfmRuleRef[] = [OUTSIDE_CRIB_RULE, SLOW].map((rule) => ({ ...rule, setId: 'shop' }))

const folders = operationsOf(
  plan,
  'mm',
  [{ name: 'Folder 1', from: { id: 'f1', direction: { x: 0, y: 0, z: 1 } }, frames: null }],
  toolpaths,
)
const { lines } = programLines(folders, plan, toolpaths, new Set())
const flags = ruleFlags(
  checkTimes(plan, toolpaths, [], 'part'),
  checkGeometry(report, null),
  RULES,
  ['POCKET-2'],
)
const marks = rowRules(lines, flags, 'mm')

describe('the rules’ marks on Review’s rows', () => {
  it('give an operation its tool’s rule and its own', () => {
    expect(marks.operation('action:0:0').map((reason) => reason.text)).toEqual([
      expect.stringContaining('not in your tool libraries'),
    ])
    expect(marks.operation('action:0:1').map((reason) => [reason.color, reason.text])).toEqual([
      ['brown', expect.stringContaining('This operation')],
    ])
  })

  it('give a folder every reason of its operations, and what it leaves unmachined, without quoting’s price', () => {
    const reasons = marks.folder('setup:0')
    expect(reasons.map((reason) => reason.color).sort()).toEqual(['brown', 'red', 'red'])
    const uncut = reasons.find((reason) => reason.unmachined)
    expect(uncut).toMatchObject({ tags: ['POCKET-2'] })
    expect(uncut?.text).toMatch(/not machined$/)
    expect(reasons.some((reason) => reason.text.includes('price'))).toBe(false)
  })

  it('give a tool its own, by its name, and a tool that breaks none nothing', () => {
    expect(marks.tool('Drill 2')).toHaveLength(1)
    expect(marks.tool('Flat 6')).toEqual([])
  })

  it('give a feature the rules of what cuts it', () => {
    expect(marks.feature('HOLE-1').map((reason) => reason.color)).toEqual(['red'])
  })
})

interface Props {
  rules: typeof marks | null
  onShowRule?: (tags: string[]) => void
}

const Panel = ({ rules, onShowRule }: Props) => (
  <UnitsProvider>
    <ProgramPanel
      lines={lines}
      tools={toolsOf(lines)}
      selected={new Set()}
      onSelect={() => {}}
      unticked={new Set()}
      onUnticked={() => {}}
      cycleSeconds={0}
      notMachined={{ count: 0, showing: false, onToggle: () => {} }}
      ignored={{ count: 0, showing: false, onToggle: () => {} }}
      folderColor={() => '#3b82f6'}
      status=""
      partName="Bracket"
      rules={rules}
      {...(onShowRule ? { onShowRule } : {})}
    />
  </UnitsProvider>
)

describe('Review’s program panel with rules', () => {
  it('marks the folder and each operation that breaks one, and a press shows its features', () => {
    const onShowRule = vi.fn()
    render(<Panel rules={marks} onShowRule={onShowRule} />)
    fireEvent.click(screen.getByRole('button', { name: 'Expand Folder 1' }))
    const shows = screen.getAllByRole('button', { name: /^Show on the part/ })
    expect(shows).toHaveLength(3)
    // The folder's mark leads with what nothing machines.
    expect(shows[0]!.getAttribute('aria-label')).toMatch(/^Show on the part — Not machined:/)
    fireEvent.click(shows[0]!)
    // What nothing machines first, then what the operations under it are about.
    expect(onShowRule).toHaveBeenCalledWith(['POCKET-2', 'HOLE-1', 'POCKET-1'])
  })

  it('marks a tool past the crib with its rule in the tools list, in place of the dot', () => {
    render(<Panel rules={marks} />)
    fireEvent.click(screen.getByRole('tab', { name: /Tools/ }))
    const table = screen.getByRole('table', { name: 'Tools' })
    expect(
      within(table).getAllByRole('img', { name: /^Rules: .*not in your tool libraries/ }),
    ).toHaveLength(1)
    expect(within(table).queryByRole('img', { name: 'Outside tool library' })).toBeNull()
  })

  it('with no rules chosen, has no marks, and a tool past the crib keeps its dot', () => {
    render(<Panel rules={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Expand Folder 1' }))
    expect(screen.queryAllByRole('button', { name: /^Show on the part/ })).toEqual([])
    fireEvent.click(screen.getByRole('tab', { name: /Tools/ }))
    expect(screen.getByRole('img', { name: 'Outside tool library' })).toBeTruthy()
  })
})

describe('an operation’s details with rules', () => {
  const slowLine = lines.find((line) => line.sourceKey === 'action:0:1')!

  it('list the rules it breaks, each in its rule’s words', () => {
    render(
      <UnitsProvider>
        <OperationDetailsPanel
          line={slowLine}
          onClose={() => {}}
          rules={marks.operation('action:0:1')}
        />
      </UnitsProvider>,
    )
    expect(screen.getByText('Rules')).toBeTruthy()
    expect(screen.getByText(/This operation/)).toBeTruthy()
  })

  it('have no Rules section where it breaks none', () => {
    render(
      <UnitsProvider>
        <OperationDetailsPanel line={slowLine} onClose={() => {}} />
      </UnitsProvider>,
    )
    expect(screen.queryByText('Rules')).toBeNull()
  })
})
