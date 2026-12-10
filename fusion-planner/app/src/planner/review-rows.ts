import {
  type Coverage,
  type EnginePlan,
  type FaceGroup,
  facesByRegion,
  notFinishedOf,
} from '@toolpath/plan'

import { NOT_MACHINED_REASONS, type NotMachinedReason } from '../quoting/plan/plan-words'

/*
  The Review step's Not machined rows, as quoting's Review Plan (`part-plan.tsx`) works them out:
  the faces nothing machines, gathered under the features that would machine them, then each
  feature the plan roughs but never finishes, by its faces. Not quoting's module: quoting keeps
  this inline in its page.
*/

/** A row of the list: faces nothing machines, or a feature roughed in a setup and never finished. */
export type ListRow = FaceGroup & { roughedIn?: number }

/**
 * The list's rows: what nothing machines, then each feature roughed but never finished — listed,
 * not counted as not machined: its faces are cut. A roughed feature with no face in the coverage
 * is not listed.
 */
export const listRowsOf = (
  notMachined: ReadonlyArray<FaceGroup>,
  coverage: Coverage | null,
  setups: EnginePlan['setups'] | undefined,
  regionsOf: (tag: string) => ReadonlyArray<number> | undefined,
): ReadonlyArray<ListRow> => {
  const byRegion = facesByRegion(coverage)
  const unfinished = notFinishedOf(setups ?? []).flatMap(({ tag, setup }) => {
    const faces = (regionsOf(tag) ?? []).flatMap((region) => {
      const face = byRegion.get(region)?.face
      return face ? [face] : []
    })
    return faces.length > 0
      ? [{ tag, faces, area: faces.reduce((sum, face) => sum + face.area, 0), roughedIn: setup }]
      : []
  })
  return [...notMachined, ...unfinished]
}

/** How many rows each reason leaves, in the reasons' order; a reason with none is not listed. */
export const reasonTallyOf = (
  reasons: ReadonlyArray<{ reason: NotMachinedReason }>,
): Array<{ reason: NotMachinedReason; count: number }> =>
  NOT_MACHINED_REASONS.flatMap((reason) => {
    const count = reasons.filter((each) => each.reason === reason).length
    return count > 0 ? [{ reason, count }] : []
  })

/** The row a face of the part is listed under, or -1: a face picked opens its row. */
export const rowOfRegion = (rows: ReadonlyArray<FaceGroup>, region: number): number =>
  rows.findIndex((row) => row.faces.some((face) => face.region === region))

/** Why the Review step can't open yet, or null: it reviews Toolpath's plan, so it waits for one. */
export const reviewBlocked = (planRead: boolean): string | null =>
  planRead ? null : "Review opens once Toolpath's plan is read"
