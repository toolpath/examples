import {
  applyDraftAction,
  type DraftAction,
  type DraftSetup,
  type DropAt,
  type Landing,
  type PlanDirection,
  type PlanRules,
} from '@toolpath/plan'
import { findPlaced } from '@toolpath/plan/parts'

import type { PlanDraft } from '../quoting/plan/plan-draft'
import { refusalText } from '../quoting/plan/plan-words'
import { dropRowOf, isTopDrop } from '../quoting/plan/tree-rows'
import type { Carried } from '../quoting/plan/use-folder-drag'

/*
  Dragging rows and folders in Plan, as quoting's Plan Part does (`part-plan.tsx` landingFor /
  dropAction / tryDrop): a folder dropped before, after or inside another moves there — nesting it — and a row
  dropped in a folder pins its feature there. Several carried land in order, each on the plan the one
  before made.
*/

/** Where a folder dropped here lands in `setups`: among the setups, or in a folder, at a place in its list. */
const landingFor = (
  setups: ReadonlyArray<DraftSetup>,
  at: DropAt,
  movedId: string,
): Landing | null => {
  if (isTopDrop(at)) {
    return {
      parentId: null,
      index: at.zone === 'first' ? 0 : setups.filter((setup) => setup.id !== movedId).length,
    }
  }
  const target = findPlaced(setups, at.id)
  if (!target) {
    return null
  }
  if (at.zone === 'inside') {
    return {
      parentId: target.group.id,
      index: target.group.groups.filter((folder) => folder.id !== movedId).length,
    }
  }
  const siblings = (target.parent?.groups ?? setups).filter((folder) => folder.id !== movedId)
  return {
    parentId: target.parent?.id ?? null,
    index:
      siblings.findIndex((folder) => folder.id === target.group.id) + (at.zone === 'after' ? 1 : 0),
  }
}

type FeatureOf = (tag: string) => { direction: PlanDirection } | null | undefined

/** The action dropping a folder or a row here makes on `setups`: a folder moved, or a row pinned. */
const dropAction = (
  setups: ReadonlyArray<DraftSetup>,
  carried: Carried,
  at: DropAt,
  featureOf: FeatureOf,
): DraftAction | null => {
  if (carried.kind === 'folder') {
    const landing = dropRowOf(at) === carried.id ? null : landingFor(setups, at, carried.id)
    return landing ? { kind: 'moveGroup', id: carried.id, to: landing } : null
  }
  const feature = featureOf(carried.tag)
  return feature && !isTopDrop(at)
    ? { kind: 'moveFeature', tag: carried.tag, direction: feature.direction, groupId: at.id }
    : null
}

/** The actions a drop makes and the setups they make together, or why it can't land there, in words. */
type DropTry =
  | { actions: Array<DraftAction>; landed: ReadonlyArray<DraftSetup> }
  | { refused: string }

/**
 * What dropping these folders and rows here makes of the plan: the actions, each made on the plan
 * the one before it made — a folder landing after the folder carried before it, so they keep their
 * order — and the plan they make together. Or why one of them can't land there; null for a drop
 * that does nothing, such as a folder onto itself.
 */
export const planDrop = (
  draft: PlanDraft,
  carried: ReadonlyArray<Carried>,
  at: DropAt,
  rules: PlanRules,
  featureOf: FeatureOf,
): DropTry | null => {
  let landed = draft
  let place = at
  const actions: Array<DraftAction> = []
  for (const each of carried) {
    if (each.kind === 'row' && at.zone !== 'inside') {
      return { refused: 'Rows go into a folder.' }
    }
    const action = dropAction(landed.setups, each, each.kind === 'folder' ? place : at, featureOf)
    if (!action) {
      continue
    }
    const result = applyDraftAction(landed, action, rules)
    if ('refused' in result) {
      return { refused: refusalText(result.refused) }
    }
    landed = result.draft
    actions.push(action)
    if (each.kind === 'folder') {
      place = { id: each.id, zone: 'after' }
    }
  }
  return actions.length > 0 ? { actions, landed: landed.setups } : null
}
