import {
  applyDraftAction,
  type DraftAction,
  type DraftSetup,
  type DropAt,
  type PlanDirection,
  type PlanRules,
} from '@toolpath/plan'
import { assignmentOf, locate } from '@toolpath/plan/parts'

import type { PlanDraft } from '../quoting/plan/plan-draft'
import { nothingToJoinText, refusalText } from '../quoting/plan/plan-words'
import { dropRowOf, isTopDrop, setupOfRow } from '../quoting/plan/tree-rows'
import type { Carried } from '../quoting/plan/use-folder-drag'

/*
  Dragging rows and setups in Plan, as quoting's Plan Part does (`part-plan.tsx` landingFor /
  dropAction / tryDrop): a setup dropped before or after another moves there, one dropped inside a
  3+2 setup becomes its frames (`joinSetup`), and a feature dropped on a row moves into that row's
  setup, or is assigned there. Several carried land in order, each on the plan the one before made.
*/

/**
 * Where a setup dropped here lands among the setups, once it has left them: before the setup it is
 * dropped before, else after the setup of the row it is dropped on. A drop at the top is first or
 * last.
 */
const landingFor = (
  setups: ReadonlyArray<DraftSetup>,
  at: DropAt,
  movedId: string,
): number | null => {
  const others = setups.filter((each) => each.id !== movedId)
  if (isTopDrop(at)) {
    return at.zone === 'first' ? 0 : others.length
  }
  const target = locate(setups, at.id)
  if (!target) {
    return null
  }
  const index = others.findIndex((each) => each.id === target.setup.id)
  return index + (at.zone === 'before' && !target.frame ? 0 : 1)
}

type FeatureOf = (tag: string) => { direction: PlanDirection } | null | undefined

/**
 * The action dropping a setup or a feature here makes on `setups`: a setup moved, or dropped on a
 * 3+2 setup's row made its frames, or a feature moved into the setup of the row it is dropped on —
 * keeping its direction — or assigned there.
 */
const dropAction = (
  setups: ReadonlyArray<DraftSetup>,
  carried: Carried,
  at: DropAt,
  featureOf: FeatureOf,
): DraftAction | null => {
  if (carried.kind === 'folder') {
    if (
      at.zone === 'inside' &&
      setups.some((each) => each.id === at.id && each.process === '3+2')
    ) {
      return carried.id === at.id ? null : { kind: 'joinSetup', id: carried.id, setupId: at.id }
    }
    const index = dropRowOf(at) === carried.id ? null : landingFor(setups, at, carried.id)
    return index === null ? null : { kind: 'move', id: carried.id, index }
  }
  const feature = featureOf(carried.tag)
  if (!feature || isTopDrop(at)) {
    return null
  }
  const setupId = setupOfRow(setups, at.id)
  const home = assignmentOf(setups, carried.tag)
  if (home?.setupId === setupId) {
    return null
  }
  return home
    ? {
        kind: 'moveFeatures',
        features: [{ setupId: home.setupId, feature: { tag: home.tag } }],
        setupId,
      }
    : { kind: 'assignInto', tag: carried.tag, direction: feature.direction, setupId }
}

/** The actions a drop makes and the setups they make together, or why it can't land there, in words. */
export type DropTry =
  | { actions: Array<DraftAction>; landed: ReadonlyArray<DraftSetup> }
  | { refused: string }

/**
 * What dropping these setups and features here makes of the plan: the actions, each made on the
 * plan the one before it made — a setup landing after the one carried before it, so they keep their
 * order — and the plan they make together. Or why one of them can't land there; null for a drop
 * that does nothing, such as a setup onto itself.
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
      return { refused: 'Features go into a setup.' }
    }
    const action = dropAction(landed.setups, each, each.kind === 'folder' ? place : at, featureOf)
    if (!action) {
      continue
    }
    const result = applyDraftAction(landed, action, rules)
    if ('refused' in result) {
      // A setup dropped on a 3+2 setup's row, refused as no action: it states nothing to add.
      const nothing = action.kind === 'joinSetup' && result.refused.kind === 'notAnAction'
      return {
        refused: nothing
          ? nothingToJoinText(each.kind === 'folder' ? each.name : '')
          : refusalText(result.refused, { setups: landed.setups, maxTiltOf: rules.maxTiltOf }),
      }
    }
    landed = result.draft
    actions.push(action)
    if (each.kind === 'folder' && action.kind !== 'joinSetup') {
      place = { id: each.id, zone: 'after' }
    }
  }
  return actions.length > 0 ? { actions, landed: landed.setups } : null
}
