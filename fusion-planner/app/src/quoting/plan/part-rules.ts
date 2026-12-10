import {
  type PlanDirection,
  planFeaturesOf,
  type PlanRules,
  sameDirection,
  tagKey,
  type WithTrimmedFeatures,
} from '@toolpath/plan'
import { directionIndexOf, type PartModel } from '@toolpath/viewer'

import type { FaceGraph } from './face-path'
import { nameFolder } from './plan-words'

/** A feature's direction as the part's own candidate token: Toolpath compares directions bit for bit. */
export const candidateDirectionOf = (
  model: PartModel | null,
  direction: PlanDirection,
): PlanDirection =>
  (model && model.candidateDirections[directionIndexOf(model, direction)]) ?? direction

/**
 * What pins and ignored faces read of the part (`PlanRules`): each tag's faces, whatever its case,
 * the kernel they are numbered by, and the analysis its regions are (`preparationId`, the report's);
 * a new group is a folder (`nameFolder`). A tag the plan trimmed (`planFeaturesOf`) names its own
 * faces, and is read from its candidate direction (`directionOf`). `unplannable` holds the features
 * no tool cuts, by lower-cased tag (`PlanRules.unplannable`). What's left of a feature that loses
 * regions is cut along the features the report reads from its folder's direction (`readingsFrom`)
 * and, once the viewer has handed over the part's face graph, into runs of faces that touch.
 * With no part read, no tag names any face.
 */
export const partRulesOf = (
  model: PartModel | null,
  unplannable: ReadonlySet<string> = new Set(),
  plan: WithTrimmedFeatures = null,
  preparationId: string | null = null,
  faceGraph: FaceGraph | null = null,
): PlanRules => {
  const features = new Map(
    planFeaturesOf(model?.features ?? [], plan).map(
      (feature) => [tagKey(feature.tag), feature] as const,
    ),
  )
  return {
    regionsOf: (tag) => features.get(tagKey(tag))?.regionIdxs ?? [],
    directionOf: (tag) => {
      const direction = features.get(tagKey(tag))?.machiningDirection
      return direction && candidateDirectionOf(model, direction)
    },
    kernel: model?.kernelVersion ?? null,
    preparationId,
    unplannable: (tag) => unplannable.has(tag),
    readingsFrom: (direction) =>
      (model?.features ?? [])
        .filter((feature) => sameDirection(feature.machiningDirection, direction))
        .map((feature) => feature.regionIdxs),
    ...(faceGraph ? { touching: (region: number) => faceGraph.get(region)?.keys() ?? [] } : {}),
    nameGroup: nameFolder,
  }
}
