import type { SyntheticTool } from './adapter'
import { humanizeKind } from './tool-format'
import type { ResolvedLine } from './types'

/**
 * One tool of the plan, with the operations it runs.
 *
 * Read off the operation lines rather than the plan, so it is the estimate's own view: the same
 * times the table bills (the feed override and any typed time included), the same order the part
 * is machined in, and an operation switched off still listed but not counted.
 */
export interface ToolRow {
  /** The plan's key for the tool (`SyntheticTool.key`), or its name on a baseline without tools. */
  key: string
  /** Its number in the plan — `T3`, `@st-01` — or null where none was assigned. */
  number: string | null
  /** The full tool, or null on a baseline from before tools were captured. */
  tool: SyntheticTool | null
  name: string
  /** Its operations, in machining order. */
  actions: Array<ResolvedLine>
  /** What its enabled operations bill, in seconds per part. */
  seconds: number
  /** Made past the shop's libraries: the DFM flag "Outside tool library". */
  outside: boolean
}

const toolOf = (line: ResolvedLine): SyntheticTool | null =>
  (line.metadata?.tool as SyntheticTool | null | undefined) ?? null

/** The operations' tools, each once, in the order the part first reaches for them. */
export const toolsOf = (lines: ReadonlyArray<ResolvedLine>): Array<ToolRow> => {
  const rows = new Map<string, ToolRow>()
  for (const line of lines) {
    if (line.type !== 'action') {
      continue
    }
    const tool = toolOf(line)
    const name = (line.metadata?.toolName as string | undefined) ?? 'Tool'
    const key = tool?.key ?? name
    const row = rows.get(key) ?? {
      key,
      number: (line.metadata?.toolNumber as string | null | undefined) ?? null,
      tool,
      name,
      actions: [],
      seconds: 0,
      outside: Boolean(tool?.outsideCrib),
    }
    row.actions.push(line)
    if (line.enabled) {
      row.seconds += line.durationSeconds ?? 0
    }
    rows.set(key, row)
  }
  return [...rows.values()]
}

/** The selection that is a tool: every one of its operations, and nothing else. */
export const toolSelection = (row: ToolRow): Set<string> =>
  new Set(row.actions.map((action) => action.sourceKey))

/** Whether the selection is exactly this tool's operations. */
export const isToolSelected = (row: ToolRow, selected: ReadonlySet<string>): boolean =>
  selected.size === row.actions.length &&
  row.actions.every((action) => selected.has(action.sourceKey))

/** Every operation under a line — a folder's, a hold's — in the estimate's order. */
export const actionsUnder = (
  lines: ReadonlyArray<ResolvedLine>,
  sourceKey: string,
): Array<string> => {
  const under = new Set([sourceKey])
  const out: Array<string> = []
  for (const line of lines) {
    if (line.parentSourceKey && under.has(line.parentSourceKey)) {
      under.add(line.sourceKey)
      if (line.type === 'action') {
        out.push(line.sourceKey)
      }
    }
  }
  return out
}
/** A column of View program's tool list to sort by. */
export type ToolSortKey = 'name' | 'library' | 'time'

export interface ToolSort {
  key: ToolSortKey
  direction: 'asc' | 'desc'
}

/**
 * A tool's name as the Tools tab gives it, and the line it is charged on starts as: its
 * number, then its library name, or its kind for a tool Toolpath made.
 */
export const toolRowName = (row: ToolRow): string =>
  [
    row.number,
    row.tool?.library ? row.tool.name : row.tool ? humanizeKind(row.tool.kind) : row.name,
  ]
    .filter(Boolean)
    .join(' · ')

/**
 * Where a tool came from: the shop's library it was picked from, by name, or Toolpath for
 * one it made; null on a baseline from before tools were captured.
 */
export const toolLibrary = (row: ToolRow): string | null =>
  row.tool ? (row.tool.library?.name ?? 'Toolpath') : null

/** Each column's figure, or null where a tool has none (it then sorts last, either way). */
const FIGURE: Record<ToolSortKey, (row: ToolRow) => number | string | null> = {
  name: toolRowName,
  library: toolLibrary,
  time: (row) => row.seconds,
}

/**
 * The tool list in a column's order — names as numbers read, T2 before T10 — or in the order the
 * part first reaches for each tool with no sort. A tool with nothing in the column goes last, and
 * ties keep the plan's order.
 */
export const sortTools = (rows: ReadonlyArray<ToolRow>, sort: ToolSort | null): Array<ToolRow> => {
  if (!sort) {
    return [...rows]
  }
  const sign = sort.direction === 'asc' ? 1 : -1
  const figure = FIGURE[sort.key]
  return rows
    .map((row, index) => ({ row, index, value: figure(row) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) {
        return a.value === b.value ? a.index - b.index : a.value === null ? 1 : -1
      }
      const order =
        typeof a.value === 'string' && typeof b.value === 'string'
          ? a.value.localeCompare(b.value, undefined, { numeric: true, sensitivity: 'base' })
          : Number(a.value) - Number(b.value)
      return sign * order || a.index - b.index
    })
    .map(({ row }) => row)
}

/**
 * The tool the selection is, for View program's tool mode: one whose operations, more than one, are
 * exactly what is selected. A tool with a single operation is that operation, and reads as it.
 */
export const selectedTool = (
  rows: ReadonlyArray<ToolRow>,
  selected: ReadonlySet<string>,
): ToolRow | null =>
  rows.find((row) => row.actions.length > 1 && isToolSelected(row, selected)) ?? null

/**
 * The deepest feature some operations cut, by how deep its sheet says it is: the material a tool's
 * sheet draws beside it. The first one cut where no sheet says how deep; null for none.
 */
const deepestFeature = (
  actions: ReadonlyArray<{ metadata?: Record<string, unknown> | null }>,
  depthOf: (tag: string) => number | null,
): string | null => {
  const tags = [
    ...new Set(
      actions.flatMap((action) => {
        const own = action.metadata?.featureTags
        return Array.isArray(own) ? own.filter((tag): tag is string => typeof tag === 'string') : []
      }),
    ),
  ]
  const depth = (tag: string) => depthOf(tag) ?? -1
  return tags.reduce<string | null>(
    (best, tag) => (best === null || depth(tag) > depth(best) ? tag : best),
    null,
  )
}

/**
 * The feature a tool's sheet draws the material beside: the deepest the operation it is on
 * cuts, as its steps and Play move it; the deepest of all its operations where it is on none
 * of its own.
 */
export const reachFeature = (
  tool: Pick<ToolRow, 'actions'>,
  currentKey: string | null,
  depthOf: (tag: string) => number | null,
): string | null => {
  const on = tool.actions.filter((action) => action.sourceKey === currentKey)
  return deepestFeature(on.length > 0 ? on : tool.actions, depthOf)
}
