import type { DraftSetup, PlanDirection, PlanSetupView } from '@toolpath/plan'

/*
  The arrows standing by the part for the tree's rows, as quoting's Plan Part draws them
  (`arrowOf` in `part-plan.tsx`): one per setup, a 3+2 setup's its machine Z, the way it is held;
  a frame's its own way. Pure, so the page's rule is tested without the viewer.
*/

/** A row as its arrow reads it: its setup, whether it is a frame, and its ways. */
export type ArrowRow = Pick<PlanSetupView, 'setupId' | 'isFrame'> & {
  orientations: ReadonlyArray<{ directionIndex: number }>
}

/**
 * The one arrow a setup or frame draws, by the part's direction index: a 3+2 setup's hold; a frame
 * its own way, not its setup's machine Z; any other setup its first way. -1 for none.
 */
export const arrowOf = (
  row: ArrowRow,
  setups: ReadonlyArray<Pick<DraftSetup, 'id' | 'process' | 'direction'>>,
  directionIndex: (direction: PlanDirection) => number,
): number => {
  const setup = setups.find((each) => each.id === row.setupId)
  return setup?.process === '3+2' && !row.isFrame
    ? directionIndex(setup.direction)
    : (row.orientations[0]?.directionIndex ?? -1)
}

/**
 * The arrows for `rows`, each drawn once (`arrowOf`): with nothing open, the tree's setups, so a
 * 3+2 setup stands by its machine Z alone, its frames drawn only on its reach once it is open.
 */
export const arrowsOf = (
  rows: ReadonlyArray<ArrowRow>,
  setups: ReadonlyArray<Pick<DraftSetup, 'id' | 'process' | 'direction'>>,
  directionIndex: (direction: PlanDirection) => number,
): Array<number> =>
  rows
    .map((row) => arrowOf(row, setups, directionIndex))
    .filter((index, at, all) => index >= 0 && all.indexOf(index) === at)
