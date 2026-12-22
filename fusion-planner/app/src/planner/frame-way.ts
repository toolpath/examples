import {
  type DraftSetup,
  frameDirectionsOf,
  matchDirection,
  type PlanDirection,
} from '@toolpath/plan'

import type { StagedFrame } from '../quoting/plan/quick-frames'

/*
  Add frames' decisions on a 3+2 setup's card, apart from the page's state (`plan-part.tsx` wires
  them, as quoting's `part-plan.tsx` wires its own): the way a clicked face's frame faces, and
  which listed frames still stand.
*/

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

/**
 * The frames listed on 3+2 setup `setup`'s card that still stand on the draft's `setups`: a setup
 * to move in that is still there and 3 axis, a frame to remove that the setup still has, a new
 * frame facing a way it still has none. One the draft lost under the list (an undo, a row removed
 * from the tree) is let go, so the list, its footer and Confirm count only what Confirm can do.
 */
export const liveStaged = (
  staged: ReadonlyArray<StagedFrame>,
  setup: DraftSetup,
  setups: ReadonlyArray<DraftSetup>,
): Array<StagedFrame> => {
  const had = frameDirectionsOf(setup)
  return staged.filter((frame) => {
    if (frame.kind === 'setup') {
      const other = setups.find((each) => each.id === frame.setupId)
      return other !== undefined && other.id !== setup.id && other.process === '3axis'
    }
    const has = matchDirection(had, frame.direction).index >= 0
    return frame.kind === 'drop' ? has : !has
  })
}
