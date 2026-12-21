import { parseDirections, type PlanDirection, sameDirection } from '@toolpath/plan'

/** The direction facing the other way. Taken from 0, so a zero stays 0 rather than -0. */
export const reversed = ({ x, y, z }: PlanDirection): PlanDirection => ({
  x: 0 - x,
  y: 0 - y,
  z: 0 - z,
})

/**
 * Every direction Toolpath detected on a part, best first, as its report lists them (Engine API
 * 1.26): those it analyzed, which are the report's `candidateDirections`, and the others, which a
 * folder can face once they are analyzed too. Null from a report that does not say.
 */
export const discoveredDirectionsIn = (report: unknown): Array<PlanDirection> | null => {
  const listed =
    typeof report === 'object' && report !== null
      ? (report as { discoveredDirections?: unknown }).discoveredDirections
      : undefined
  return parseDirections(listed)
}

/**
 * The directions a plan's folders can face: those analyzed, then the others detected, each exactly
 * as served. The analyzed come first and in their own order, so a direction's index — and its
 * colour — is the same as in the report; one past them has no features until it is analyzed.
 */
export const plannableDirections = (
  analyzed: ReadonlyArray<PlanDirection>,
  report: unknown,
): Array<PlanDirection> => [
  ...analyzed,
  ...(discoveredDirectionsIn(report) ?? []).filter(
    (direction) => !analyzed.some((each) => sameDirection(each, direction)),
  ),
]

/**
 * A tilt ask's answer (`requestTilt`): the tilt the server resolved from the machines named,
 * whether the part's report is read for it or more already (`covered`), whether an analysis was
 * sent for it, and whether one is pending.
 */
export interface TiltAnswer {
  maxTiltDeg: number
  covered: boolean
  sent: boolean
  directionsPending: boolean
}
