import { matchDirection, type PlanDirection } from '@toolpath/plan'
import type { PartModel } from '@toolpath/viewer'

/**
 * Said where a Z axis picked for a new setup faces no direction analyzed: a setup is held along one
 * Toolpath analyzed, never a tilt direction.
 */
export const NOT_ANALYZED =
  'Toolpath hasn’t analyzed that direction yet: adding new directions comes next'

/**
 * The directions a 3+2 setup's frame snaps to: the part's own, then those its tilt analysis read
 * (`tiltDirections`), each exactly as served, as quoting's Plan Part snaps a frame.
 */
export const frameDirections = (
  model: Pick<PartModel, 'candidateDirections' | 'tiltDirections'>,
): Array<PlanDirection> => [...model.candidateDirections, ...(model.tiltDirections ?? [])]

/**
 * The way a frame faces for a face clicked on a 3+2 setup's card (quoting's `quickFrame`), or a
 * Tool Z picked for one: the face's own axis snapped to `frameDirections`, else the axis itself, a
 * direction the part has no features from yet. A frame asks no analysis of its own direction: its
 * features are those the part's tilt analysis reads (`useTiltAsk`), and the setup's reach refuses a
 * way its machine can't tilt to.
 */
export const frameWayOf = (
  axis: PlanDirection,
  model: Pick<PartModel, 'candidateDirections' | 'tiltDirections'>,
): PlanDirection => matchDirection(frameDirections(model), axis).direction
