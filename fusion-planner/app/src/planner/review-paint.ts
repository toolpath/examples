import {
  type DraftSetup,
  type PlanDetails,
  type PlanDirection,
  type PlanSetupView,
  type ResultsSetupView,
  sameDirection,
} from '@toolpath/plan'
import { DIRECTION_COLORS } from '@toolpath/viewer'

import type { DirectionColorOf } from '../quoting/plan/face-colors'
import { hatchPlan } from '../quoting/plan/plan-paint'
import { reviewRowSetups, rowColorReader, type RowColorReader } from '../quoting/plan/row-colors'
import type { ViewMode } from '../quoting/plan/view-mode'
import type { RegionHatchInput } from '../quoting/viewer/region-hatch'
import type { SetupOperations } from './operations'

/*
  Review's colours and what its list shows open on the part, as quoting's Review Plan reads them
  (`part-plan.tsx`: rowSetups, rowColorReader, openResultId). Every setup and frame of Toolpath's
  plan is painted in its row's colour, the tree's, the panel's and the part's alike; a 3+2 setup
  is one of Toolpath's setups, its frames the ways its actions point from (`faceSetups`).
*/

/** What of Toolpath's plan laid out for Review (`planDetails`' `results`) this reads. */
export interface ReviewResults {
  /** Toolpath's setups, by their place in the plan (`idx`). */
  setups: ReadonlyArray<ResultsSetupView>
  /** The Results tree's setups: the saved ones listed, then each Toolpath added. */
  tree: ReadonlyArray<{ id: string }>
  /** Toolpath's setups as their faces show, one to one with `setups`: a 3+2 one in its frames. */
  faceSetups: ReadonlyArray<PlanSetupView>
}

/** The part's colours as the person picked them: none, in the add-in. */
const NO_PICKS = { rows: [], directions: [] }

/**
 * Review's row colours (`rowColorReader`, as quoting's Review Plan reads them): the saved setups the
 * Results tree lists, each 3+2 setup with the ways Toolpath tilted it to (`reviewRowSetups`), then
 * each setup Toolpath added; Toolpath's setups read as the saved setup each was planned from, so a
 * face Toolpath machines is coloured by the row it is cut in.
 */
export const reviewColorsOf = (
  saved: ReadonlyArray<DraftSetup>,
  results: Pick<ReviewResults, 'setups' | 'tree'>,
  directionIndex: (direction: PlanDirection) => number,
  directionCount: number,
): RowColorReader =>
  rowColorReader({
    rowSetups: reviewRowSetups(saved, new Set(results.tree.map((view) => view.id)), results.setups),
    resultSetups: results.setups,
    picks: NO_PICKS,
    palette: DIRECTION_COLORS,
    directionIndex,
    directionCount,
  })

/** The folder of Review's list keyed `key`: a setup's or frame's, or a 3+2 setup's line (`hold:`). */
export const folderOfKey = <F extends Pick<SetupOperations, 'key' | 'hold'>>(
  operations: ReadonlyArray<F>,
  key: string | null | undefined,
): F | undefined =>
  key == null ? undefined : operations.find((each) => each.key === key || each.hold?.key === key)

/**
 * What a folder of Review's list selected alone shows open on the part (quoting's
 * `openResultId`): a frame's own faces (`faceSetups`' frame facing its way), else Toolpath's
 * setup — a 3+2 setup's line (`hold:`) its every frame. Null for no folder, or one the plan's
 * faces have no setup for.
 */
export const reviewOpenId = (
  key: string | null,
  operations: ReadonlyArray<Pick<SetupOperations, 'key' | 'setup' | 'direction' | 'hold'>>,
  results: Pick<ReviewResults, 'setups' | 'faceSetups'>,
): string | null => {
  const folder = folderOfKey(operations, key)
  if (!folder) {
    return null
  }
  const at = results.setups.findIndex((setup) => setup.idx === folder.setup)
  const setup = results.faceSetups[at]
  if (!setup) {
    return null
  }
  if (folder.hold?.key === key || !folder.hold) {
    return setup.id
  }
  const way = folder.direction
  const frame = way
    ? setup.frames.find((each) =>
        each.orientations.some((orientation) => sameDirection(orientation.direction, way)),
      )
    : undefined
  return frame?.id ?? setup.id
}

/** Toolpath's setup a folder of Review's list is of, by its place: its colour is that row's. */
export const resultIdOf = (
  results: Pick<ReviewResults, 'setups'>,
  setup: number,
): string | undefined => results.setups.find((each) => each.idx === setup)?.id

/**
 * Review's hatches, as quoting's Review Plan draws them: under Directions alone, each other row that
 * takes a face, as lines across it in that row's colour (`hatchPlan`). Selected, Not Machined and
 * DFM draw none (quoting's D-63: Selected paints no folder but the open one's, plain). Said here
 * rather than left to the plan package, which lists no shared face but for every frame.
 */
export const reviewHatchesOf = (
  page: Pick<PlanDetails, 'faces'>,
  mode: ViewMode,
  openId: string | null,
  colorOf: DirectionColorOf,
): Array<RegionHatchInput> => {
  if (mode !== 'directions') {
    return []
  }
  const { faces, shared } = page.faces({ tab: 'results', openId, everyFrame: true })
  return hatchPlan(faces, shared, colorOf)
}
