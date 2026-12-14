import {
  CaretDownIcon,
  CaretUpIcon,
  CubeIcon,
  FolderIcon,
  FolderOpenIcon,
} from '@phosphor-icons/react'
import { Checkbox, cn, Tabs } from '@toolpath/ui'
import { type FC, type ReactNode, useEffect, useRef, useState } from 'react'

import { formatDuration } from '../../quoting/estimate/duration'
import { LibraryFilter } from '../../quoting/estimate/library-filter'
import { rowKeyAction } from '../../quoting/estimate/row-keys'
import { type Direction, isDirection } from '../../quoting/estimate/setup-direction'
import {
  isToolSelected,
  sortTools,
  toolLibrary,
  type ToolRow,
  toolRowName,
  toolSelection,
  type ToolSort,
  type ToolSortKey,
} from '../../quoting/estimate/tool-list'
import type { ResolvedLine } from '../../quoting/estimate/types'
import {
  CaretButton,
  NESTED,
  PART_TRAY,
  ROW,
  ROW_ACTIVE,
  ROW_IDLE,
} from '../../quoting/plan/plan-tree'
import { DfmBadge } from '../../quoting/estimate/dfm/dfm-badge'
import { directionLabel } from '../operations'
import type { RowRules } from './program-rules'
import { ToolIcon } from '../tool-icon'

/*
  View program's left card: quoting's `estimate/program-panel.tsx` — the Operations tab (what Toolpath leaves, what is ignored, then the folders and the
  operations in them) and the Tools tab (the plan's tools, sorted and filtered by library), the
  cycle time at the foot. Adapted at these seams:
  - A tick on each folder and operation: what Load in Fusion brings in. An operation unticked is a
    disabled line (dimmed, out of the times); a folder's tick shows all, some or none of its
    operations ticked, and ticks or clears them all. The keys are the add-in's (`operationsOf`), so
    `unticked` is what the load leaves out (`leaveOutOf`).
  - Times are read, not typed: no `TimeInput`, no patches (the Estimate's alone).
  - No DFM badges or time chips: the add-in has no DFM checks.
  - No money: no estimate total at the foot, no tools charged for (the Tools tab's ticks and +).
  - The Not machined row opens the add-in's own list beside the part (quoting's list lines are its
    estimate's); its count is that list's.
  - No router: the panel opens on Operations.
  - Laid out as the Plan step's tree (`quoting/plan/plan-tree.tsx`, its row styles and caret): the
    part's row on top, its trays (Not machined, Ignore) and folders under it, each folder with its
    coloured folder glyph, a row's tick at its end where Plan's radio is. The foot is the cycle time
    and the step's status, as Plan's; the step's actions are the page's, under the right column.
  - Quoting's estimate row keys (`row-keys.ts`) work on the list's rows too: Space ticks or clears
    the row's tick, Enter opens or folds a folder and selects or lets go of an operation, Right and
    Left open and fold a folder. Up and Down move as quoting's list moves.
*/

/** The tool list's columns: name, library, cut time. */
const TOOL_COLUMNS = 'grid grid-cols-[minmax(0,1fr)_5.5rem_3.75rem] gap-x-2'

/** A folder of the program: its setup line and the operations under it, in machining order. */
interface Folder {
  line: ResolvedLine
  actions: Array<ResolvedLine>
}

const foldersOf = (lines: ReadonlyArray<ResolvedLine>): Array<Folder> =>
  lines
    .filter((line) => line.type === 'setup' && line.sourceKey.startsWith('setup:'))
    .map((line) => ({
      line,
      actions: lines.filter(
        (each) => each.type === 'action' && each.parentSourceKey === line.sourceKey,
      ),
    }))

interface Props {
  label: string
}

const ErrorDot: FC<Props> = ({ label }) => (
  <span
    role="img"
    aria-label={label}
    className="inline-flex size-3 shrink-0 items-center justify-center rounded-full bg-danger text-[8px] font-bold text-white"
  >
    !
  </span>
)

/** How many of a folder's operations are ticked: all, some or none. */
const ticksOf = (folder: Folder, unticked: ReadonlySet<string>): 'all' | 'some' | 'none' => {
  const off = folder.actions.filter((action) => unticked.has(action.sourceKey)).length
  return off === 0 ? 'all' : off === folder.actions.length ? 'none' : 'some'
}

/** A key press as the list reads it: from a row, or from the page with the focus on no control. */
type ListKey = { key: string; target: EventTarget | null; preventDefault: () => void }

export interface ProgramPanelProps {
  lines: ReadonlyArray<ResolvedLine>
  tools: ReadonlyArray<ToolRow>
  selected: ReadonlySet<string>
  onSelect: (next: Set<string>) => void
  /** The operations not to load, by key; a tick changes them. */
  unticked: ReadonlySet<string>
  onUnticked: (keys: ReadonlySet<string>) => void
  cycleSeconds: number
  /** The add-in's Not machined list, beside the part: the row opens and closes it. */
  notMachined: { count: number; showing: boolean; onToggle: () => void }
  /** The faces ignored: pressed, they are painted on the part. */
  ignored: { count: number; showing: boolean; onToggle: () => void }
  /** A tool picked from the list — its panel, whatever its operations number; null lets it go. */
  onSelectTool?: (tool: ToolRow | null) => void
  /** The tool in tool mode, by key, where the view keeps it; else read off the selection. */
  pickedTool?: string | null
  /** A feature or folder in focus: each tool with an operation among `keys` is lit. */
  toolMarks?: { label: string; keys: ReadonlySet<string> } | null
  /** An operation pressed: selected with its whole toolpath shown. */
  onShowAction?: (sourceKey: string) => void
  /** The current operation of a tool's or a folder's focus: its row lit. */
  currentKey?: string | null
  /** A folder's colour, as CSS: Review Plan's for its direction. */
  folderColor: (folder: ResolvedLine) => string
  /** Over the foot: a note on the plan (it is out of date). */
  notice?: ReactNode
  /** What Load in Fusion does, or why it can't now. */
  status: string | null
  /** The part's name, on the tree's top row as Plan has it. */
  partName: string
  /**
   * The rules' marks on the rows, of the set chosen in Settings; null with none chosen (a tool
   * made past the crib keeps its dot).
   */
  rules?: RowRules | null
  /** A mark pressed: the features it is about, shown on the part. */
  onShowRule?: (tags: Array<string>) => void
}

export const ProgramPanel: FC<ProgramPanelProps> = ({
  lines,
  tools,
  selected,
  onSelect,
  unticked,
  onUnticked,
  cycleSeconds,
  notMachined,
  ignored,
  onSelectTool,
  pickedTool,
  toolMarks = null,
  onShowAction,
  currentKey = null,
  folderColor,
  rules = null,
  onShowRule,
  notice = null,
  status,
  partName,
}) => {
  const isPicked = (tool: ToolRow) =>
    pickedTool !== undefined ? tool.key === pickedTool : isToolSelected(tool, selected)
  const [toolSort, setToolSort] = useState<ToolSort | null>(null)
  const [tab, setTab] = useState<'operations' | 'tools'>('operations')
  const folders = foldersOf(lines)
  const operationCount = lines.filter((line) => line.type === 'action').length
  const tickedCount = lines.filter(
    (line) => line.type === 'action' && !unticked.has(line.sourceKey),
  ).length
  const tick = (keys: ReadonlyArray<string>, on: boolean) => {
    const next = new Set(unticked)
    for (const key of keys) {
      if (on) {
        next.delete(key)
      } else {
        next.add(key)
      }
    }
    onUnticked(next)
  }

  /*
    Every folder starts folded, and one holding the selection opens itself. A folder opened or
    folded by hand stays as the person left it until the selection moves into it again.
  */
  const [turned, setTurned] = useState<ReadonlyMap<string, boolean>>(new Map())
  const holds = (folder: Folder) =>
    folder.actions.some(
      (action) => selected.has(action.sourceKey) || action.sourceKey === currentKey,
    )
  const isOpen = (folder: Folder) => turned.get(folder.line.sourceKey) ?? holds(folder)
  const toggleFolder = (folder: Folder) =>
    setTurned((current) => new Map(current).set(folder.line.sourceKey, !isOpen(folder)))
  const [selectionSeen, setSelectionSeen] = useState(selected)
  const [currentSeen, setCurrentSeen] = useState(currentKey)
  if (selected !== selectionSeen || currentKey !== currentSeen) {
    setSelectionSeen(selected)
    setCurrentSeen(currentKey)
    const landed = folders.filter(holds).map((folder) => folder.line.sourceKey)
    if (landed.some((key) => turned.has(key))) {
      const next = new Map(turned)
      for (const key of landed) {
        next.delete(key)
      }
      setTurned(next)
    }
  }

  const [libraryShown, setLibraryShown] = useState<ReadonlySet<string> | null>(null)
  const libraries = [
    ...tools
      .reduce((counts, tool) => {
        const name = toolLibrary(tool)
        return name === null ? counts : counts.set(name, (counts.get(name) ?? 0) + 1)
      }, new Map<string, number>())
      .entries(),
  ].map(([name, count]) => ({ name, count }))
  const shownTools = sortTools(tools, toolSort).filter((tool) => {
    const library = toolLibrary(tool)
    return libraryShown === null || (library !== null && libraryShown.has(library))
  })

  const pressAction = (action: ResolvedLine) => {
    const on = selected.has(action.sourceKey)
    if (on && selected.size === 1) {
      onSelect(new Set())
    } else if (onShowAction) {
      onShowAction(action.sourceKey)
    } else {
      onSelect(new Set([action.sourceKey]))
    }
  }

  /*
    Up and Down through the list on show: the folders and the operations of those open, or
    the tools in their order. The row moved to is selected, focused and kept in view.
  */
  const listRef = useRef<HTMLDivElement>(null)
  const focusRow = (key: string) =>
    requestAnimationFrame(() => {
      const row = listRef.current?.querySelector<HTMLElement>(`[data-nav-key="${CSS.escape(key)}"]`)
      row?.focus()
      row?.scrollIntoView?.({ block: 'nearest' })
    })
  const onRowKeys = (event: ListKey): boolean => {
    const target = event.target as HTMLElement
    const key = target.getAttribute('data-nav-key')
    if (tab !== 'operations' || key === null) {
      return false
    }
    const folder = folders.find((each) => each.line.sourceKey === key)
    const action = folder
      ? null
      : lines.find((line) => line.type === 'action' && line.sourceKey === key)
    const what = rowKeyAction(event.key, {
      onRow: true,
      hasChildren: folder !== undefined && folder.actions.length > 0,
      expanded: folder ? isOpen(folder) : false,
    })
    if (what === null) {
      return false
    }
    event.preventDefault()
    if (what === 'toggleOpen' && folder) {
      toggleFolder(folder)
    } else if (what === 'toggleEnabled') {
      if (folder) {
        tick(
          folder.actions.map((each) => each.sourceKey),
          ticksOf(folder, unticked) !== 'all',
        )
      } else if (action) {
        tick([action.sourceKey], unticked.has(action.sourceKey))
      }
    } else if (what === 'toggleSelected') {
      if (action) {
        pressAction(action)
      } else if (folder) {
        onSelect(selected.has(key) && selected.size === 1 ? new Set() : new Set([key]))
      }
    }
    return true
  }
  const onListKeys = (event: ListKey) => {
    if ((event.target as HTMLElement).closest('input, textarea, select')) {
      return
    }
    if (onRowKeys(event)) {
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return
    }
    const step = event.key === 'ArrowDown' ? 1 : -1
    const keys =
      tab === 'tools'
        ? shownTools.map((tool) => tool.key)
        : folders.flatMap((folder) => [
            folder.line.sourceKey,
            ...(isOpen(folder) ? folder.actions.map((action) => action.sourceKey) : []),
          ])
    // From the row with the focus, else the operation shown, else the one row selected: with a
    // folder selected, an operation pressed in it is shown while the folder stays selected.
    const onRow = (event.target as HTMLElement).getAttribute?.('data-nav-key') ?? null
    const from =
      onRow !== null && keys.includes(onRow)
        ? onRow
        : currentKey && keys.includes(currentKey)
          ? currentKey
          : selected.size === 1
            ? [...selected][0]!
            : null
    const current =
      tab === 'tools' ? shownTools.findIndex(isPicked) : from === null ? -1 : keys.indexOf(from)
    const at = Math.min(keys.length - 1, Math.max(0, current === -1 ? 0 : current + step))
    const key = keys[at]
    if (key === undefined) {
      return
    }
    event.preventDefault()
    if (tab === 'tools') {
      const tool = shownTools[at]!
      if (onSelectTool) {
        onSelectTool(tool)
      } else {
        onSelect(toolSelection(tool))
      }
    } else {
      onSelect(new Set([key]))
    }
    focusRow(key)
  }
  /*
    ↑ ↓ with the focus on no control: the page itself, or the 3D view. They move through the list
    all the same, and the row moved to takes the focus, so the keys go on through the list's own
    handler. A field, a button or a popup keeps its own keys; the list's handled one first.
  */
  const listKeys = useRef(onListKeys)
  listKeys.current = onListKeys
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      const nowhere =
        target === document.body ||
        target === document.documentElement ||
        target instanceof HTMLCanvasElement
      if (
        (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') ||
        event.defaultPrevented ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey ||
        !nowhere ||
        document.querySelector('[data-popup-open]') !== null
      ) {
        return
      }
      listKeys.current(event)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const [partOpen, setPartOpen] = useState(true)
  const toolHead = (key: ToolSortKey, label: string, right = false) => {
    const on = toolSort?.key === key
    const Arrow = toolSort?.direction === 'desc' ? CaretDownIcon : CaretUpIcon
    return (
      <span
        role="columnheader"
        aria-sort={on ? (toolSort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
        className={cn('flex min-w-0', right && 'justify-end')}
      >
        <button
          type="button"
          onClick={() =>
            setToolSort(
              toolSort?.key !== key
                ? { key, direction: 'asc' }
                : toolSort.direction === 'asc'
                  ? { key, direction: 'desc' }
                  : null,
            )
          }
          className={cn(
            'flex min-w-0 items-center gap-0.5 rounded hover:text-gray-600 focus-visible:ring-2 focus-visible:ring-info/75 focus-visible:outline-none dark:hover:text-zinc-100',
            on ? 'text-gray-600 dark:text-zinc-100' : 'text-gray-300 dark:text-zinc-400',
          )}
        >
          <span className="truncate">{label}</span>
          {on ? <Arrow weight="bold" className="size-2.5 shrink-0" aria-hidden /> : null}
        </button>
      </span>
    )
  }
  const tray = (label: string, children: ReactNode) => (
    <li>
      <ul className={PART_TRAY} aria-label={label}>
        {children}
      </ul>
    </li>
  )

  return (
    <section aria-label="Program" className="flex min-h-0 flex-1 flex-col text-sm">
      <Tabs
        size="md"
        value={tab}
        onValueChange={(next) => setTab(next as 'operations' | 'tools')}
        className="shrink-0"
      >
        <Tabs.List className="h-9 px-2">
          <Tabs.Tab value="operations">Operations ({operationCount})</Tabs.Tab>
          <Tabs.Tab value="tools">Tools ({tools.length})</Tabs.Tab>
        </Tabs.List>
      </Tabs>

      <div ref={listRef} onKeyDown={onListKeys} className="min-h-0 flex-1 overflow-y-auto p-2">
        {tab === 'operations' ? (
          <ul className="flex flex-col gap-0.5">
            <li>
              <div className={cn(ROW, selected.size === 0 ? ROW_ACTIVE : ROW_IDLE)}>
                <CaretButton
                  open={partOpen}
                  label={partName}
                  onToggle={() => setPartOpen((was) => !was)}
                />
                <CubeIcon
                  weight="duotone"
                  className="size-4 shrink-0 text-gray dark:text-zinc-300"
                  aria-hidden
                />
                <button
                  type="button"
                  aria-pressed={selected.size === 0}
                  onClick={() => onSelect(new Set())}
                  className="min-w-0 flex-1 truncate rounded text-left text-sm font-semibold text-gray-600 outline-none dark:text-zinc-100"
                >
                  {partName}
                </button>
              </div>
              {partOpen ? (
                <ul className={NESTED}>
                  {tray(
                    'Left by the plan',
                    <>
                      <li>
                        <button
                          type="button"
                          onClick={notMachined.onToggle}
                          aria-expanded={notMachined.showing}
                          className={cn(
                            ROW,
                            'w-full gap-1.5 px-1.5 py-0.5 text-left text-xs',
                            notMachined.showing ? ROW_ACTIVE : ROW_IDLE,
                          )}
                        >
                          {notMachined.count > 0 ? (
                            <ErrorDot label="Not machined" />
                          ) : (
                            <span className="size-3" />
                          )}
                          <span className="flex-1 text-gray dark:text-zinc-200">
                            Not machined by Toolpath
                          </span>
                          <span className="text-xs text-gray-300 tabular-nums dark:text-zinc-400">
                            {notMachined.count}
                          </span>
                        </button>
                      </li>
                      <li>
                        <button
                          type="button"
                          onClick={ignored.onToggle}
                          aria-pressed={ignored.showing}
                          disabled={ignored.count === 0 && !ignored.showing}
                          className={cn(
                            ROW,
                            'w-full gap-1.5 px-1.5 py-0.5 text-left text-xs disabled:opacity-60',
                            ignored.showing ? ROW_ACTIVE : ROW_IDLE,
                          )}
                        >
                          <span
                            className="size-3 shrink-0 rounded-sm bg-slate-500 dark:bg-zinc-500"
                            aria-hidden
                          />
                          <span className="flex-1 text-gray dark:text-zinc-200">Ignore</span>
                          <span className="text-xs text-gray-300 tabular-nums dark:text-zinc-400">
                            {ignored.count}
                          </span>
                        </button>
                      </li>
                    </>,
                  )}
                  {folders.map((folder) => {
                    const direction = isDirection(folder.line.metadata?.direction)
                      ? (folder.line.metadata?.direction as Direction)
                      : null
                    const badge = directionLabel(direction)
                    // Lit only while none of its operations is the one shown or selected.
                    const childOn = folder.actions.some(
                      (action) => action.sourceKey === currentKey || selected.has(action.sourceKey),
                    )
                    const folderSelected = selected.has(folder.line.sourceKey) && !childOn
                    const open = isOpen(folder)
                    const ticks = ticksOf(folder, unticked)
                    const Glyph = open ? FolderOpenIcon : FolderIcon
                    return (
                      <li key={folder.line.sourceKey}>
                        <div
                          className={cn(
                            ROW,
                            folderSelected ? ROW_ACTIVE : ROW_IDLE,
                            !folder.line.enabled && 'opacity-50',
                          )}
                        >
                          <CaretButton
                            open={open}
                            label={folder.line.name}
                            onToggle={() => toggleFolder(folder)}
                          />
                          <Glyph
                            weight="fill"
                            className="size-4 shrink-0"
                            style={{ color: folderColor(folder.line) }}
                            aria-hidden
                          />
                          <button
                            type="button"
                            data-nav-key={folder.line.sourceKey}
                            aria-pressed={folderSelected}
                            onClick={() =>
                              onSelect(
                                folderSelected && selected.size === 1
                                  ? new Set()
                                  : new Set([folder.line.sourceKey]),
                              )
                            }
                            className={cn(
                              'flex min-w-0 flex-1 items-center gap-1.5 rounded text-left text-sm font-medium outline-none',
                              folderSelected
                                ? 'text-gray-600 dark:text-zinc-50'
                                : 'text-gray dark:text-zinc-200',
                            )}
                          >
                            <span className="truncate">{folder.line.name}</span>
                            {badge ? (
                              <span className="rounded bg-gray-100 px-1 text-xs font-semibold text-gray dark:bg-zinc-800 dark:text-zinc-200">
                                {badge}
                              </span>
                            ) : null}
                            {folder.line.enabled ? null : (
                              <span className="sr-only"> (not loaded)</span>
                            )}
                          </button>
                          <DfmBadge
                            reasons={rules?.folder(folder.line.sourceKey)}
                            onShow={onShowRule}
                          />
                          <span className="shrink-0 text-xs text-gray-300 tabular-nums dark:text-zinc-400">
                            {folder.line.durationSeconds !== null
                              ? formatDuration(folder.line.durationSeconds)
                              : `${folder.actions.length} ${folder.actions.length === 1 ? 'op' : 'ops'}`}
                          </span>
                          <Checkbox
                            name={`tick-${folder.line.sourceKey}`}
                            aria-label={`Load ${folder.line.name}`}
                            size="sm"
                            className="p-0.5"
                            // Never checked and indeterminate together: the Checkbox refuses that.
                            checked={ticks === 'all'}
                            indeterminate={ticks === 'some'}
                            disabled={folder.actions.length === 0}
                            onChange={(checked) =>
                              tick(
                                folder.actions.map((action) => action.sourceKey),
                                checked,
                              )
                            }
                          />
                        </div>
                        {open && folder.actions.length > 0 ? (
                          <ul className={NESTED}>
                            {folder.actions.map((action) => {
                              const on = selected.has(action.sourceKey)
                              const loaded = !unticked.has(action.sourceKey)
                              return (
                                <li
                                  key={action.sourceKey}
                                  className={cn(
                                    ROW,
                                    'pl-1.5',
                                    on || action.sourceKey === currentKey ? ROW_ACTIVE : ROW_IDLE,
                                    !action.enabled && 'opacity-50',
                                  )}
                                >
                                  <button
                                    type="button"
                                    data-nav-key={action.sourceKey}
                                    aria-pressed={on}
                                    onClick={() => pressAction(action)}
                                    className="flex min-w-0 flex-1 items-center gap-1.5 rounded text-left outline-none"
                                  >
                                    <span className="truncate text-sm text-gray dark:text-zinc-200">
                                      {action.name}
                                    </span>
                                    {action.enabled ? null : (
                                      <span className="sr-only"> (not loaded)</span>
                                    )}
                                  </button>
                                  <DfmBadge
                                    reasons={rules?.operation(action.sourceKey)}
                                    onShow={onShowRule}
                                  />
                                  <span className="shrink-0 text-xs text-gray-300 tabular-nums dark:text-zinc-400">
                                    {formatDuration(action.durationSeconds)}
                                  </span>
                                  <Checkbox
                                    name={`tick-${action.sourceKey}`}
                                    aria-label={`Load ${folder.line.name} ${action.name}`}
                                    size="sm"
                                    className="p-0.5"
                                    checked={loaded}
                                    onChange={(checked) => tick([action.sourceKey], checked)}
                                  />
                                </li>
                              )
                            })}
                          </ul>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              ) : null}
            </li>
          </ul>
        ) : (
          <div role="table" aria-label="Tools" className="text-xs">
            <div
              role="row"
              className={cn(
                TOOL_COLUMNS,
                'sticky top-0 z-[1] items-center border-b border-gray-100 bg-white px-1.5 pb-1 font-semibold dark:border-zinc-800 dark:bg-zinc-900',
              )}
            >
              {toolHead('name', 'Tool')}
              <span className="flex min-w-0 items-center gap-1">
                {toolHead('library', 'Library')}
                {libraries.length > 0 ? (
                  <LibraryFilter
                    libraries={libraries}
                    shown={libraryShown}
                    onChange={setLibraryShown}
                  />
                ) : null}
              </span>
              {toolHead('time', 'Cut time', true)}
            </div>
            <div className="mt-0.5 flex flex-col gap-0.5">
              {shownTools.map((tool) => {
                const on = isPicked(tool)
                const cutsFocus =
                  toolMarks !== null &&
                  tool.actions.some((action) => toolMarks.keys.has(action.sourceKey))
                const pick = () =>
                  onSelectTool
                    ? onSelectTool(on ? null : tool)
                    : onSelect(on ? new Set() : toolSelection(tool))
                const library = toolLibrary(tool)
                return (
                  <div
                    key={tool.key}
                    role="row"
                    data-marked={cutsFocus || undefined}
                    onClick={pick}
                    className={cn(
                      ROW,
                      TOOL_COLUMNS,
                      'w-full cursor-pointer px-1.5 text-left',
                      on ? ROW_ACTIVE : ROW_IDLE,
                      cutsFocus && !on && 'bg-info/10 dark:bg-info/15',
                    )}
                  >
                    <span role="cell" className="flex min-w-0 items-center gap-1.5">
                      <ToolIcon
                        kind={tool.tool?.kind}
                        size={14}
                        className="shrink-0 text-gray-300 dark:text-zinc-400"
                      />
                      <button
                        data-nav-key={tool.key}
                        type="button"
                        aria-pressed={on}
                        className="block min-w-0 truncate rounded text-left text-sm font-medium text-gray-600 outline-none dark:text-zinc-50"
                      >
                        {toolRowName(tool)}
                        {cutsFocus ? <span className="sr-only"> ({toolMarks.label})</span> : null}
                      </button>
                      {rules ? (
                        <DfmBadge reasons={rules.tool(tool.name)} onShow={onShowRule} />
                      ) : tool.outside ? (
                        <span
                          role="img"
                          aria-label="Outside tool library"
                          title="Outside tool library · not in your tool libraries"
                          className="size-2 shrink-0 rounded-full bg-warning"
                        />
                      ) : null}
                    </span>
                    <span role="cell" className="truncate text-gray dark:text-zinc-300">
                      {library ?? '—'}
                    </span>
                    <span
                      role="cell"
                      className="text-right text-gray-300 tabular-nums dark:text-zinc-400"
                    >
                      {formatDuration(tool.seconds)}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
      {notice ? (
        <div className="shrink-0 border-t border-gray-100 px-3 py-2 dark:border-zinc-800">
          {notice}
        </div>
      ) : null}
      <div className="flex shrink-0 items-baseline gap-2 border-t border-gray-100 px-3 py-2 dark:border-zinc-800">
        <span className="font-semibold text-gray-600 dark:text-zinc-50">Cycle time</span>
        <span className="text-xs text-gray-300 dark:text-zinc-400">
          {tickedCount < operationCount
            ? `${tickedCount} of ${operationCount} to load`
            : 'per part'}
        </span>
        <span className="ml-auto font-semibold text-gray-600 tabular-nums dark:text-zinc-50">
          {formatDuration(cycleSeconds)}
        </span>
      </div>
      {status ? (
        <div className="shrink-0 border-t border-gray-100 px-3 py-2 text-xs text-gray-500 dark:border-zinc-800 dark:text-zinc-400">
          {status}
        </div>
      ) : null}
    </section>
  )
}
