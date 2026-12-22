import { matchDirection, type PlanDirection } from '@toolpath/plan'

/** Said where a Z axis is picked, or a face clicked for a frame, that faces no direction analyzed. */
export const NOT_ANALYZED =
  'Toolpath hasn’t analyzed that direction yet: adding new directions comes next'

/**
 * The way a frame faces for a face clicked on a 3+2 setup's card (quoting's `quickFrame`): the
 * face's own axis snapped to the part's directions, or why there is none. Quoting snaps to its tilt
 * directions too, asking Toolpath to analyze the part at the setup's tilt; the add-in has no tilt
 * analysis, so a frame faces one of the part's directions (`candidateDirections`), as a Z axis
 * picked for Add setup or Add frame does.
 */
export const frameWayOf = (
  axis: PlanDirection,
  directions: ReadonlyArray<PlanDirection>,
): { way: PlanDirection } | { refused: string } => {
  const match = matchDirection(directions, axis)
  return match.index < 0 ? { refused: NOT_ANALYZED } : { way: match.direction }
}
