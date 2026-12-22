import type { PartPick } from '@toolpath/viewer'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'

import type { ActionToolpath } from '../../quoting/api'
import type { PlanSetup } from '../../quoting/estimate/adapter'
import { clickedFeature, featureActions, featuresAt } from '../../quoting/estimate/feature-actions'
import { currentOperation, stepFrom } from '../../quoting/estimate/program-cursor'
import { programFocus, type ProgramFocus } from '../../quoting/estimate/program-focus'
import {
  type Direction,
  directionForSelection,
  toolpathActionIds,
} from '../../quoting/estimate/setup-direction'
import { actionsUnder, selectedTool, toolsOf, type ToolRow } from '../../quoting/estimate/tool-list'
import type { ResolvedLine } from '../../quoting/estimate/types'
import { machiningOrder } from '../../quoting/viewer/playback'
import { useActionToolpaths } from './use-action-toolpaths'

/*
  View program's state: what is selected, the focus (a tool, a folder or a feature),
  the current operation. Quoting keeps all of it in its
  estimate page (`quotes/part-estimate.tsx`, the part of it that
  runs while View program is open); here it is a hook of its own, the same rules in the same order.
  Cut at the seams:
  - No Not machined lines or DFM badges to pick (`linePick`, `shown`): the add-in's Not machined
    list is its own, beside the part.
  - No timeline, no playback and no stock or material removal (keep Review
    light): an operation shown is the operation selected, its whole toolpath drawn.
  - No hover card: its notes are left out.
  - Toolpaths are read from the plan's kept files (`use-action-toolpaths.ts`), not fetched by run.
*/

/** A trimmed feature as a click on the part reads it (`featuresAt`). */
interface TrimmedAt {
  tag: string
  regions: ReadonlyArray<number>
  from: string | null
}

export interface ProgramState {
  selected: ReadonlySet<string>
  tools: ReadonlyArray<ToolRow>
  focus: ProgramFocus<ResolvedLine> | null
  /** The current operation, and a folder's or tool's focus on it. */
  currentOp: ResolvedLine | null
  focusOp: ResolvedLine | null
  /** The one operation whose details are open, and its toolpath. */
  active: { line: ResolvedLine; toolpath: ActionToolpath | null } | null
  /** The toolpaths drawn on the part. */
  drawnToolpaths: ReadonlyArray<ActionToolpath>
  /** The setup direction the part is turned to: the selection's, where it agrees on one. */
  viewDirection: Direction | null
  /** The features the selection lights on the part. */
  litTags: ReadonlyArray<string>
  /** A person's pick in the list or a panel; a tool picked from the Tools tab. */
  pickInProgram: (next: ReadonlySet<string>) => void
  pickToolInProgram: (next: ReadonlySet<string>) => void
  /** A click on the part: its feature in focus, or stepped through. */
  onPickFeature: (pick: PartPick) => void
  /** Escape: back a level of the focus, else let go; null with nothing to let go. */
  escape: (() => void) | null
  /** An operation shown whole: pressed in the list. */
  show: (sourceKey: string) => void
  toolMarks: { label: string; keys: ReadonlySet<string> } | null
}

export const useProgram = ({
  lines,
  setups,
  files,
  base,
  featureName,
  trimmed,
}: {
  lines: ReadonlyArray<ResolvedLine>
  setups: ReadonlyArray<PlanSetup>
  files: ReadonlyMap<string, string | null>
  /** Where the plan's toolpath files are; null before they are kept. */
  base: string | null
  /** A feature as the focus names it. */
  featureName: (tag: string) => string
  trimmed: ReadonlyArray<TrimmedAt>
}): ProgramState => {
  /** The rows selected. Their features are what the model lights up. */
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  /** Where steps left a picked tool's or folder's current operation; let go with the selection. */
  const [cursor, setCursor] = useState<string | null>(null)
  /** The feature last clicked on the part: the feature focus while its operations are selected. */
  const [clicked, setClicked] = useState<string | null>(null)
  const select = (next: ReadonlySet<string>) => {
    setCursor(null)
    setClicked(null)
    setSelected(next)
  }

  const pathActionIds = useMemo(() => toolpathActionIds(lines, selected), [lines, selected])
  const { toolpaths: actionToolpaths, toolpathOf } = useActionToolpaths(base, files, pathActionIds)

  const activeAction =
    selected.size === 1
      ? (lines.find((line) => line.type === 'action' && selected.has(line.sourceKey)) ?? null)
      : null

  const order = useMemo(() => machiningOrder(setups, lines), [setups, lines])
  const actionsByFeature = useMemo(() => featureActions(lines, order), [lines, order])
  const tools = useMemo(() => toolsOf(lines), [lines])
  const pickedTool = useMemo(() => selectedTool(tools, selected), [tools, selected])
  const pickedFolder = useMemo(() => {
    const [key] = selected
    // A folder: a setup's, or a 3+2 setup's over its frames' (`hold:`).
    if (
      selected.size !== 1 ||
      key === undefined ||
      !(key.startsWith('setup:') || key.startsWith('hold:'))
    ) {
      return null
    }
    const under = new Set(actionsUnder(lines, key))
    return {
      key,
      name: lines.find((line) => line.sourceKey === key)?.name ?? 'Folder',
      actions: lines.filter((line) => under.has(line.sourceKey)),
    }
  }, [selected, lines])
  const focus = useMemo(
    () =>
      programFocus({
        tool: pickedTool,
        folder: pickedFolder,
        clickedTag: clicked,
        selected,
        actionsByFeature,
        lines: lines.filter((line) => line.type === 'action'),
        order,
        featureName,
      }),
    [pickedTool, pickedFolder, clicked, selected, actionsByFeature, lines, order, featureName],
  )
  const currentOp = currentOperation({
    selectedOne: activeAction,
    focusOps: focus?.ops ?? [],
    cursor,
  })
  const activeActionId = currentOp?.metadata?.actionId
  const focusOp =
    (focus?.kind === 'folder' || focus?.kind === 'tool') &&
    cursor !== null &&
    focus.keys.has(cursor)
      ? currentOp
      : null
  /** The current operation moved within the focus, which stays. */
  const moveInFocus = (sourceKey: string) => {
    if (focus?.kind === 'tool' || focus?.kind === 'folder') {
      setCursor(sourceKey)
      return
    }
    setCursor(null)
    setSelected(new Set([sourceKey]))
  }
  /** An operation shown whole: within the focus, its current operation; else selected alone. */
  const show = (sourceKey: string) => {
    if (focus?.keys.has(sourceKey)) {
      moveInFocus(sourceKey)
      return
    }
    select(new Set([sourceKey]))
  }
  const pickInProgram = (next: ReadonlySet<string>) => {
    const [only] = next
    if (focus && next.size === 1 && only !== undefined && focus.keys.has(only)) {
      show(only)
      return
    }
    select(next)
  }
  const pickToolInProgram = (next: ReadonlySet<string>) => select(next)
  /** From one operation of the focus back to its whole selection; null with no level to go back. */
  const toWholeFocus =
    focus && currentOp && focus.keys.has(currentOp.sourceKey) && focus.ops.length > 1
      ? () => {
          setCursor(null)
          if (focus.kind === 'feature') {
            setSelected(new Set(focus.keys))
          }
        }
      : null
  const escape =
    selected.size > 0 || cursor !== null
      ? () => (toWholeFocus ? toWholeFocus() : pickInProgram(new Set()))
      : null

  // A focus's whole selection draws every one of its paths; on one operation only that one's.
  const onOneOp = focus !== null && currentOp !== null && focus.keys.has(currentOp.sourceKey)
  const oneOpPath =
    onOneOp && typeof activeActionId === 'string' ? toolpathOf(activeActionId) : null
  const drawnToolpaths = useMemo(
    () => (onOneOp ? actionToolpaths.filter((path) => path === oneOpPath) : actionToolpaths),
    [onOneOp, oneOpPath, actionToolpaths],
  )

  /** The features the selected rows machine: a folder's are its operations'. */
  const selectedFeatureTags = useMemo(() => {
    const tags = new Set<string>()
    const collect = (sourceKey: string) => {
      for (const line of lines) {
        if (line.sourceKey !== sourceKey && line.parentSourceKey !== sourceKey) {
          continue
        }
        const own = line.metadata?.featureTags
        if (Array.isArray(own)) {
          for (const tag of own) {
            if (typeof tag === 'string') {
              tags.add(tag)
            }
          }
        }
        if (line.parentSourceKey === sourceKey) {
          collect(line.sourceKey)
        }
      }
    }
    for (const sourceKey of selected) {
      collect(sourceKey)
    }
    return [...tags]
  }, [lines, selected])
  const wholeFeature = focus?.kind === 'feature' && currentOp === null ? focus.key : null
  const litTags = useMemo(
    () => (wholeFeature !== null ? [wholeFeature] : selectedFeatureTags),
    [wholeFeature, selectedFeatureTags],
  )
  const viewDirection = useMemo(
    () => directionForSelection([...lines], selected),
    [lines, selected],
  )

  /*
    A click on a feature puts it in focus on its whole selection; clicked again it
    steps through its operations, passing over a disabled one. A feature cut by one action alone
    goes straight to it. The second click of a double click and a right click do nothing; a feature
    no action cuts leaves the selection as it is.
  */
  const pickFeatureNow = (pick: PartPick) => {
    if (pick.doubled || pick.modifiers.secondary) {
      return
    }
    const tag = clickedFeature(featuresAt(pick, trimmed), actionsByFeature)
    if (tag === null) {
      return
    }
    const again = focus?.kind === 'feature' && focus.key.toLowerCase() === tag.toLowerCase()
    const cutting = actionsByFeature.get(tag.toLowerCase()) ?? []
    if (!again && cutting.length > 1) {
      select(new Set(cutting.map((action) => action.sourceKey)))
      setClicked(tag)
      return
    }
    const target = again
      ? (stepFrom(focus.ops, currentOp?.sourceKey ?? null, 1, (line) => line.enabled) ??
        focus.ops.find((line) => line.enabled))
      : cutting[0]
    if (!target) {
      return
    }
    select(new Set([target.sourceKey]))
    setClicked(tag)
  }
  const pickFeatureRef = useRef(pickFeatureNow)
  useLayoutEffect(() => {
    pickFeatureRef.current = pickFeatureNow
  })
  const onPickFeature = useCallback((pick: PartPick) => pickFeatureRef.current(pick), [])

  const active = focusOp
    ? {
        line: focusOp,
        toolpath:
          typeof focusOp.metadata?.actionId === 'string'
            ? (toolpathOf(focusOp.metadata.actionId) ?? null)
            : null,
      }
    : activeAction
      ? { line: activeAction, toolpath: actionToolpaths[0] ?? null }
      : null

  return {
    selected,
    tools,
    focus,
    currentOp,
    focusOp,
    active,
    drawnToolpaths,
    viewDirection,
    litTags,
    pickInProgram,
    pickToolInProgram,
    onPickFeature,
    escape,
    show,
    toolMarks:
      focus?.kind === 'feature'
        ? { label: `Cuts ${focus.name}`, keys: focus.keys }
        : focus?.kind === 'folder'
          ? { label: `In ${focus.name}`, keys: focus.keys }
          : null,
  }
}
