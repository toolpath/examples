import type { DirectionAnalysis, PlanDirection } from '@toolpath/plan'

/*
  The colour somebody chose for one of a part's directions: its folders, its arrow and what is
  pinned from it on the part all take it in place of the viewer's own colour for that direction.
  The part's own, kept on its row (`parts.directionColors`) and copied with it when a revision is
  made; not the plan's: it is no constraint, sent to Toolpath with nothing and changing no
  fingerprint, and saved as it is chosen rather than held for Apply.
*/

/** One direction's colour (`0xRRGGBB`), the direction as Toolpath served it. */
export interface DirectionColor {
  direction: PlanDirection
  color: number
}

/** The same direction, bit for bit: Toolpath's own token, as every folder and candidate copies it. */
const sameToken = (a: PlanDirection, b: PlanDirection): boolean =>
  a.x === b.x && a.y === b.y && a.z === b.z

/** The colour chosen for a direction, or undefined where none was: it keeps the viewer's. */
export const chosenColor = (
  colors: ReadonlyArray<DirectionColor>,
  direction: PlanDirection,
): number | undefined => colors.find((each) => sameToken(each.direction, direction))?.color

/**
 * The colour a folder facing a direction is drawn in: the one chosen for it, which it keeps while
 * its features are not in; else `gray` until they are, as its arrow is; else its `own`.
 */
export const folderDirectionColor = (
  chosen: number | undefined,
  analysis: DirectionAnalysis,
  own: number,
  gray: number,
): number => chosen ?? (analysis === 'unanalyzed' || analysis === 'analyzing' ? gray : own)

/**
 * The colours a part's directions are drawn in: those chosen, and for each other direction its own
 * from `palette` by its index in `directions` — unless that is a colour chosen for another
 * direction, when it takes the first in `palette` no direction has, so no two share one. Only
 * those moved are added; the rest keep the viewer's own. Read, never saved.
 */
export const shownDirectionColors = (
  chosen: ReadonlyArray<DirectionColor>,
  directions: ReadonlyArray<PlanDirection>,
  palette: ReadonlyArray<number>,
): Array<DirectionColor> => {
  if (chosen.length === 0 || palette.length === 0) {
    return [...chosen]
  }
  const own = (index: number): number => palette[index % palette.length]!
  const left = directions
    .map((direction, index) => ({ direction, index }))
    .filter(({ direction }) => chosenColor(chosen, direction) === undefined)
  const taken = new Set([
    ...chosen.map((each) => each.color),
    ...left.map(({ index }) => own(index)),
  ])
  const moved = left.flatMap(({ direction, index }): Array<DirectionColor> => {
    if (!chosen.some((each) => each.color === own(index))) {
      return []
    }
    const free = palette.find((color) => !taken.has(color))
    if (free === undefined) {
      return []
    }
    taken.add(free)
    return [{ direction: { x: direction.x, y: direction.y, z: direction.z }, color: free }]
  })
  return [...chosen, ...moved]
}

/** The colours with a direction's set — or, with null, taken back to the viewer's. */
export const withDirectionColor = (
  colors: ReadonlyArray<DirectionColor>,
  direction: PlanDirection,
  color: number | null,
): Array<DirectionColor> => {
  const others = colors.filter((each) => !sameToken(each.direction, direction))
  return color === null
    ? others
    : [...others, { direction: { x: direction.x, y: direction.y, z: direction.z }, color }]
}

const isDirection = (value: unknown): value is PlanDirection => {
  const { x, y, z } = (value ?? {}) as Record<string, unknown>
  return [x, y, z].every((n) => typeof n === 'number' && Number.isFinite(n))
}

/** A colour as `0xRRGGBB`: a whole number in 24 bits. */
const isColor = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xffffff

/** A direction as sent, or null where it is not three numbers. */
const parseDirection = (value: unknown): PlanDirection | null => {
  if (!isDirection(value)) {
    return null
  }
  return { x: value.x, y: value.y, z: value.z }
}

/** A part's colours as stored: what is not a direction and a colour is dropped. */
export const readDirectionColors = (value: unknown): Array<DirectionColor> =>
  (Array.isArray(value) ? value : []).flatMap((entry) => {
    const { direction, color } = (entry ?? {}) as Record<string, unknown>
    const parsed = parseDirection(direction)
    return parsed && isColor(color) ? [{ direction: parsed, color }] : []
  })
