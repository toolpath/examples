import { type FC, type ReactNode, useEffect, useState } from 'react'

import { ResizablePanel } from '../../quoting/common/resizable-panel'
import { UnitsToggle } from '../../quoting/common/units-toggle'
import type { ResolvedLine } from '../../quoting/estimate/types'
import type { ViewMode } from '../../quoting/plan/view-mode'
import { ViewModeToggle } from '../../quoting/plan/view-mode-toggle'
import { LEFT_COLUMN } from '../left-column'
import { RIGHT_COLUMN, RightColumnFrame } from '../right-column-frame'
import { OperationDetailsPanel } from './operation-details-panel'
import { ProgramPanel } from './program-panel'
import type { RowRules } from './program-rules'
import { ToolDetailsPanel } from './tool-details-panel'
import type { ProgramState } from './use-program'
import {
  reachFeature,
  selectedTool,
  toolSelection,
  type ToolRow,
} from '../../quoting/estimate/tool-list'

/*
  View program as Review: quoting's `estimate/program-view.tsx` —
  the part across the whole room, the view-mode toggle at the top, the program's operations and
  tools on the left, an operation's or a tool's details on the right (a tool with its drawing), the
  in/mm switch in the corner. Adapted at these seams:
  - No simulation: no timeline at the foot, no tool playing along the path and so no tool look
    (keep Review light). An operation pressed is selected, its toolpath drawn.
  - The page (`review-plan.tsx`) paints the part and builds the viewer: the add-in's views are
    worked out from its own plan (`planDetails`), as Review painted them before. This takes the
    viewer as a function of the part's look, which is kept here as quoting keeps it; its
    button sits over the part's top right (quoting puts it on its viewer's toolbar, which the
    add-in doesn't have).
  - The tool's sheet reads its feature's datasheet from the part's kept sheets (`sheets`).
  - No estimate or money: the panels are the add-in's adaptations (see each). The rules of the set
    chosen in Settings mark the rows and an operation's details (`program-rules.ts`), as the rules
    prototype's View program marks them; the page works them out and paints them.
  - Escape lets go a level at a time, as quoting's does, but never leaves: there is no Estimate to go
    back to.
  - The Not machined list, when open, is shown on the right in place of the details panel.
  - Laid out as the add-in's Plan step (`plan-part.tsx`), not quoting's floating cards: the left
    panel docked at Plan's width, the details over the part's right side at Plan's right column's
    width, the step's actions under them. No part look button.
*/

export interface ProgramViewProps {
  lines: ReadonlyArray<ResolvedLine>
  program: ProgramState
  unticked: ReadonlySet<string>
  onUnticked: (keys: ReadonlySet<string>) => void
  cycleSeconds: number
  mode: ViewMode
  modes: ReadonlyArray<ViewMode>
  onMode: (mode: ViewMode) => void
  notMachined: { count: number; showing: boolean; onToggle: () => void }
  ignored: { count: number; showing: boolean; onToggle: () => void }
  /** The Not machined list, beside the part while it is open. */
  notMachinedPanel: ReactNode
  /** A folder's colour, as CSS. */
  folderColor: (folder: ResolvedLine) => string
  /** The part with the program on it, as the page draws it. */
  viewer: ReactNode
  /** The part's features' datasheets, by lower-cased tag; null where none are kept. */
  sheets: Readonly<Record<string, unknown>> | null
  notice?: ReactNode
  status: string | null
  /** The part's name, on the tree's top row. */
  partName: string
  /** The rules' marks, of the set chosen in Settings; null with none chosen. */
  rules?: RowRules | null
  /** A rule's mark pressed: the features it is about, shown on the part. */
  onShowRule?: (tags: Array<string>) => void
}

export const ProgramView: FC<ProgramViewProps> = ({
  lines,
  program,
  unticked,
  onUnticked,
  cycleSeconds,
  mode,
  modes,
  onMode,
  notMachined,
  ignored,
  notMachinedPanel,
  folderColor,
  viewer,
  sheets,
  notice,
  status,
  partName,
  rules = null,
  onShowRule,
}) => {
  const [rightWidth, setRightWidth] = useState<number>(RIGHT_COLUMN.defaultWidth)
  const { selected, tools, focus, active } = program
  const onSelect = program.pickInProgram
  const focusKind = focus?.kind ?? null
  const focusOnOne = program.focusOp !== null
  /*
    Each panel is kept with the selection it was opened on, by that very selection: anything
    selected since and it is gone.
  */
  const [toolPick, setToolPick] = useState<{ key: string; selection: ReadonlySet<string> } | null>(
    null,
  )
  const [toolOfOp, setToolOfOp] = useState<{
    sourceKey: string
    selection: ReadonlySet<string>
  } | null>(null)
  const pickedTool =
    (toolPick?.selection === selected
      ? tools.find((tool) => tool.key === toolPick.key)
      : undefined) ?? (focusKind === 'feature' ? null : selectedTool(tools, selected))
  const opTool =
    active && toolOfOp?.sourceKey === active.line.sourceKey && toolOfOp.selection === selected
      ? (tools.find((tool) =>
          tool.actions.some((action) => action.sourceKey === active.line.sourceKey),
        ) ?? null)
      : null
  // How deep a feature is, from its sheet: what the tool's sheet draws the material beside.
  const sheetOf = (tag: string) =>
    sheets?.[tag.toLowerCase()] as { zMin?: number; zMax?: number } | null | undefined
  const depthOf = (tag: string) => {
    const sheet = sheetOf(tag)
    return sheet?.zMax !== undefined && sheet.zMin !== undefined ? sheet.zMax - sheet.zMin : null
  }
  const toolPanel = (row: ToolRow, back?: () => void) => {
    const reachTag = reachFeature(row, program.currentOp?.sourceKey ?? null, depthOf)
    return (
      <ToolDetailsPanel
        row={row}
        reachTag={reachTag}
        datasheet={reachTag ? (sheetOf(reachTag) ?? null) : null}
        onSelectAction={(sourceKey) => {
          setToolOfOp(null)
          onSelect(new Set([sourceKey]))
        }}
        onClose={() => onSelect(new Set())}
        {...(back ? { onBack: back } : {})}
      />
    )
  }
  const details = opTool ? (
    toolPanel(opTool, () => setToolOfOp(null))
  ) : pickedTool && !focusOnOne ? (
    toolPanel(pickedTool)
  ) : active ? (
    <OperationDetailsPanel
      line={active.line}
      toolpath={active.toolpath}
      onOpenTool={() => setToolOfOp({ sourceKey: active.line.sourceKey, selection: selected })}
      rules={rules?.operation(active.line.sourceKey) ?? []}
      onClose={() => (focusOnOne && program.escape ? program.escape() : onSelect(new Set()))}
    />
  ) : null
  const right = notMachined.showing ? notMachinedPanel : details

  return (
    <div className="flex h-full min-h-0">
      {/* Left: as the Plan step's, docked — the program's tree, its cycle time and the step's status. */}
      <div className="flex h-full min-h-0 shrink-0">
        <ResizablePanel id="left-column" side="left" {...LEFT_COLUMN} widthOnly>
          <aside className="pointer-events-auto flex h-full min-h-0 w-full flex-col border-r border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <ProgramPanel
              lines={lines}
              tools={tools}
              selected={selected}
              onSelect={onSelect}
              unticked={unticked}
              onUnticked={onUnticked}
              cycleSeconds={cycleSeconds}
              notMachined={notMachined}
              ignored={ignored}
              onShowAction={program.show}
              pickedTool={pickedTool?.key ?? null}
              toolMarks={program.toolMarks}
              onSelectTool={(tool) => {
                const next = tool ? toolSelection(tool) : new Set<string>()
                setToolPick(tool ? { key: tool.key, selection: next } : null)
                program.pickToolInProgram(next)
              }}
              currentKey={program.currentOp?.sourceKey ?? null}
              folderColor={folderColor}
              rules={rules}
              onShowRule={onShowRule}
              notice={notice}
              status={status}
              partName={partName}
            />
          </aside>
        </ResizablePanel>
      </div>

      {/* Middle and right: the part across the rest, the view toggle over it, and over its right side
          the details (the step's actions are in the step bar) — as the Plan step lays them out. */}
      <div className="relative min-w-0 flex-1">
        <div className="absolute inset-0">{viewer}</div>
        <EscapeKeys clear={program.escape} />
        <div
          className="pointer-events-none absolute top-0 left-0 z-30 flex justify-center pt-3"
          style={{ right: rightWidth }}
        >
          <div className="pointer-events-auto">
            <ViewModeToggle mode={mode} modes={[...modes]} onChoose={onMode} />
          </div>
        </div>
        <div className="absolute bottom-3 left-3 z-30">
          <UnitsToggle />
        </div>
        <RightColumnFrame onWidth={setRightWidth}>{right}</RightColumnFrame>
      </div>
    </div>
  )
}

export interface EscapeKeysProps {
  clear: (() => void) | null
}

/**
 * Escape in View program: quoting's `EscapeTo` without its way out. A level of the focus let go
 * first, then what is selected; with nothing to let go, nothing happens — there is no Estimate here
 * to go back to. A field, a dialog or an open popup keeps the key.
 */
export const EscapeKeys: FC<EscapeKeysProps> = ({ clear }) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        document.querySelector('[data-popup-open]') !== null ||
        (target instanceof Element &&
          target.closest('input, textarea, select, [role="dialog"], [contenteditable="true"]'))
      ) {
        return
      }
      clear?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [clear])
  return null
}
