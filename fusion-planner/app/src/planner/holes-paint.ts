import type { PlanDirection } from '@toolpath/plan'
import type { RegionHighlight } from '@toolpath/viewer'
import { holePaints } from '../quoting/plan/face-colors'
import { UNANALYZED_ARROW_COLOR } from '../quoting/viewer/plan-arrows'

/**
 * The Holes box open under Directions: only its holes painted, the rest of the part bare. Each in
 * the colour of the row it is in (`homeColorOf`: its setup's, or its frame's), as the tree draws
 * that row; else, in none, its direction's; grey for a hole with no direction.
 */
export const holesInDirections = (
  rows: ReadonlyArray<{ tag: string; regions: ReadonlyArray<number> }>,
  {
    directionOf,
    homeColorOf,
    directionColorOf,
  }: {
    directionOf: (tag: string) => PlanDirection | undefined
    homeColorOf: (tag: string) => number | null
    directionColorOf: (direction: PlanDirection) => number
  },
): Array<RegionHighlight> =>
  holePaints(
    rows.map(({ tag, regions }) => {
      const direction = directionOf(tag)
      return {
        regions,
        color:
          homeColorOf(tag) ?? (direction ? directionColorOf(direction) : UNANALYZED_ARROW_COLOR),
      }
    }),
  )
