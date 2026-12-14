import type { FeatureAction } from './feature-actions'
import { inMachiningOrder } from './program-cursor'

/**
 * View program's focus: a tool picked, a folder
 * picked, or a feature clicked on the part, and the operations it touches, in machining order.
 * ‹ ›, Play and a repeat click step through only those; the timeline draws the current one — the
 * one playing, while it plays — bold and the rest of them a lighter shade; the chip names it. One
 * shape for all three, so everything that reads it reads it once.
 *
 * A tool's focus is read off the selection — every operation it runs, selected (`selectedTool`) —
 * which its panel and the Tools tab read too; a folder's is the folder selected alone, which keeps
 * its paint on the part. A feature's is the feature last clicked on the part, kept while what is
 * selected is all of its operations (its whole selection) or one of them alone, whose details then
 * stay open. Each starts on its whole selection, every operation bold, and goes to one
 * operation when stepped, clicked or played to: a tool's and a folder's by the current
 * operation moving within the selection, a feature's by the selection becoming that operation.
 */
export interface ProgramFocus<Line extends Keyed> {
  kind: 'tool' | 'folder' | 'feature'
  /** The tool's key, the folder's, or the feature's tag. */
  key: string
  /**
   * What the chip calls it: the tool's number (or name); the folder's name; the feature as the
   * hover card names it.
   */
  name: string
  /** Its operations, in machining order. */
  ops: Array<Line>
  keys: ReadonlySet<string>
}

interface Keyed {
  sourceKey: string
}

/**
 * The focus, if any: the feature last clicked while what is selected is all of its operations (its
 * whole selection) or one of them alone; else a tool whose operations are what is selected; else a
 * folder selected alone (holding operations). `lines` are every operation, `order` the plan's
 * machining order.
 */
export const programFocus = <Line extends Keyed>({
  tool,
  folder = null,
  clickedTag,
  selected,
  actionsByFeature,
  lines,
  order,
  featureName,
}: {
  tool: { key: string; number: string | null; name: string; actions: ReadonlyArray<Line> } | null
  folder?: { key: string; name: string; actions: ReadonlyArray<Line> } | null
  /** The feature last clicked on the part, if any. */
  clickedTag: string | null
  selected: ReadonlySet<string>
  actionsByFeature: ReadonlyMap<string, ReadonlyArray<FeatureAction>>
  lines: ReadonlyArray<Line>
  order: ReadonlyArray<Keyed>
  featureName: (tag: string) => string
}): ProgramFocus<Line> | null => {
  // The feature clicked first: its whole selection may be one tool's operations exactly.
  if (clickedTag !== null) {
    // `featureActions` already lists them in machining order.
    const byKey = new Map(lines.map((line) => [line.sourceKey, line]))
    const ops = (actionsByFeature.get(clickedTag.toLowerCase()) ?? []).flatMap(
      (action) => byKey.get(action.sourceKey) ?? [],
    )
    const keys = new Set(ops.map((op) => op.sourceKey))
    const [one] = selected
    const whole = selected.size === keys.size && [...selected].every((key) => keys.has(key))
    if (whole || (selected.size === 1 && one !== undefined && keys.has(one))) {
      return { kind: 'feature', key: clickedTag, name: featureName(clickedTag), ops, keys }
    }
  }
  if (tool) {
    const ops = inMachiningOrder(tool.actions, order)
    return { kind: 'tool', ...keyed(ops), key: tool.key, name: tool.number ?? tool.name }
  }
  if (folder) {
    const ops = inMachiningOrder(folder.actions, order)
    if (ops.length > 0) {
      return { kind: 'folder', ...keyed(ops), key: folder.key, name: folder.name }
    }
  }
  return null
}

/** A focus's operations and their keys. */
const keyed = <Line extends Keyed>(ops: Array<Line>) => ({
  ops,
  keys: new Set(ops.map((op) => op.sourceKey)),
})

const NO_KEYS: ReadonlySet<string> = new Set()

/**
 * How the timeline draws a focus — the same for a tool, a folder and a feature, at two levels
 *: on its whole selection (no current operation) every operation of it bold; on one
 * operation — stepped, clicked or played to — that one bold and the rest of the focus the lighter
 * shade.
 */
export const focusTrack = (
  focus: ProgramFocus<Keyed>,
  current: string | null,
): { selected: ReadonlySet<string>; related: ReadonlySet<string> } =>
  current !== null && focus.keys.has(current)
    ? {
        selected: new Set([current]),
        related: new Set([...focus.keys].filter((key) => key !== current)),
      }
    : { selected: focus.keys, related: NO_KEYS }

/**
 * Where the current operation stands in the focus, counted from 1: the chip's "2 of 4". 0 on the
 * whole selection, which the chip reads as "4 ops".
 */
export const focusPlace = (focus: ProgramFocus<Keyed>, current: string | null): number =>
  focus.ops.findIndex((op) => op.sourceKey === current) + 1
