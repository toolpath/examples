import {
  type DraftSetup,
  frameDirectionsOf,
  matchDirection,
  type PlanDirection,
  sameDirection,
} from '@toolpath/plan'
import type { FaceAxis, PartModel } from '@toolpath/viewer'

import { stagedDirection, type StagedFrame, stageFace } from '../quoting/plan/quick-frames'
import {
  type AxisPick,
  type ClickContext,
  hoverRegions,
  plural,
  type SessionWorld,
} from '../quoting/plan/region-session'

/*
  Add frames' decisions on a 3+2 setup's card, apart from the page's state (`plan-part.tsx` wires
  them, as quoting's `part-plan.tsx` wires its own): the way a clicked face's frame faces, what the
  click does, what hover lights, which listed frames still stand, and the card's footer.
*/

/**
 * Said where a Z axis picked for a new setup faces no direction analyzed: a setup is held along one
 * Toolpath analyzed, never a tilt direction.
 */
export const NOT_ANALYZED =
  'Toolpath hasn’t analyzed that direction yet: adding new directions comes next'

/** Said where a face clicked on a 3+2 setup's card has no axis of its own. */
export const NO_FACE_AXIS = 'Click a flat face or a round one.'

/**
 * The directions a 3+2 setup's frame snaps to: the part's own, then those its tilt analysis read
 * (`tiltDirections`), each exactly as served, as quoting's Plan Part snaps a frame.
 */
export const frameDirections = (
  model: Pick<PartModel, 'candidateDirections' | 'tiltDirections'>,
): Array<PlanDirection> => [...model.candidateDirections, ...(model.tiltDirections ?? [])]

/**
 * How far from a clicked face's own axis its frame may face to be where the face is read from
 * (`frameWayOf`): a contour or a tilt reading a few degrees off, never a wall read from the side.
 */
export const NEAR_READ_DEGREES = 10

/**
 * The way a frame faces for a face clicked on a 3+2 setup's card (quoting's `quickFrame`): the
 * face's own axis snapped to `directions` (`frameDirections`), where the face is read from there or
 * from nowhere near; else the one of `readFrom` — the directions a feature on the face is read
 * from — nearest the face's axis, within `NEAR_READ_DEGREES`.
 *
 * Quoting lists the axis itself where it snaps to none, and so would leave a frame that reads
 * nothing: Adopt in a frame offers only what is read from its own direction (`frameWorld`), and a
 * frame asks no analysis of its own. A face Toolpath read a few degrees off its axis — a contour
 * read from a setup's way, or from a tilt direction (`useTiltAsk`) — is then framed where its
 * features are. The setup's reach still refuses a way its machine can't tilt to.
 */
export const frameWayOf = (
  axis: PlanDirection,
  directions: ReadonlyArray<PlanDirection>,
  readFrom: ReadonlyArray<PlanDirection> = [],
): PlanDirection => {
  const own = matchDirection(directions, axis).direction
  if (readFrom.length === 0 || matchDirection(readFrom, own).index >= 0) {
    return own
  }
  const along = (direction: PlanDirection) =>
    (direction.x * axis.x + direction.y * axis.y + direction.z * axis.z) /
    (Math.hypot(direction.x, direction.y, direction.z) * Math.hypot(axis.x, axis.y, axis.z))
  const nearest = readFrom.reduce((best, each) => (along(each) > along(best) ? each : best))
  return along(nearest) >= Math.cos((NEAR_READ_DEGREES * Math.PI) / 180) ? nearest : own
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

/**
 * The directions Adopt reads a feature on `region` from, each once: the part's readings it could
 * offer, and the tilt directions' where the analysis numbers their faces (`preparationId`), as
 * `offeredTo` takes them.
 */
export const readFromAt = (
  world: Pick<SessionWorld, 'readings' | 'tiltReadings' | 'preparationId'>,
  region: number,
): Array<PlanDirection> =>
  [...world.readings, ...(world.preparationId ? (world.tiltReadings ?? []) : [])]
    .filter((reading) => !reading.unplannable && reading.regions.includes(region))
    .map((reading) => reading.direction)
    .filter((direction, at, all) => all.findIndex((each) => sameDirection(each, direction)) === at)

/** What a click on a face does on a 3+2 setup's card (`quickFrameStep`). */
export type QuickFrameStep =
  /** Nothing listed, and why. */
  | { kind: 'refuse'; words: string }
  /** A frame the setup has faces that way: what was clicked shows (`showClicked`). */
  | { kind: 'show'; way: PlanDirection }
  /** A setup listed to move in brings that frame: nothing listed, its row (`key`) shown. */
  | { kind: 'ignore'; key: string }
  /** A setup that could move in faces that way: asked whether to move it in or add a frame. */
  | { kind: 'prompt'; other: string; way: PlanDirection; pick: AxisPick }
  /** The list after the click: a frame facing that way listed, or, listed already, taken off. */
  | { kind: 'stage'; frames: Array<StagedFrame> }

/**
 * A click on a face of 3+2 setup `setup`'s card (quoting's `quickFrame`): the face's own axis (a
 * flat face's normal, a round one's axis) snapped to the frame `directions`, or to where the face is
 * read from (`frameWayOf`), then
 * the frame it would list checked against the frames the setup has, the setups listed to move in,
 * the setups that could, and Confirm's own check (`refusalOf`, which refuses one past the
 * machine's tilt).
 */
export const quickFrameStep = ({
  setup,
  region,
  faceAxis,
  directions,
  readFrom = [],
  staged,
  setups,
  joinableAfter,
  refusalOf,
}: {
  setup: DraftSetup
  region: number
  faceAxis: FaceAxis | null
  /** The directions a frame snaps to (`frameDirections`). */
  directions: ReadonlyArray<PlanDirection>
  /** The directions Adopt reads a feature on the clicked face from (`readFromAt`). */
  readFrom?: ReadonlyArray<PlanDirection>
  /** The frames listed (`liveStaged`). */
  staged: ReadonlyArray<StagedFrame>
  /** The draft's setups. */
  setups: ReadonlyArray<DraftSetup>
  /** The 3 axis setups that could move into `setup` once `staged` is added. */
  joinableAfter: (staged: ReadonlyArray<StagedFrame>) => ReadonlyArray<DraftSetup>
  /** Why `staged` can't be added as Confirm adds it, in words; null where it can. */
  refusalOf: (staged: ReadonlyArray<StagedFrame>) => string | null
}): QuickFrameStep => {
  if (!faceAxis) {
    return { kind: 'refuse', words: NO_FACE_AXIS }
  }
  const way = frameWayOf(faceAxis.direction, directions, readFrom)
  const facing = (direction: PlanDirection | null) =>
    direction !== null && matchDirection([direction], way).index >= 0
  const had = frameDirectionsOf(setup).find(facing)
  if (had) {
    return { kind: 'show', way: had }
  }
  const bringing = staged.find(
    (frame) => frame.kind === 'setup' && facing(stagedDirection(frame, setups)),
  )
  if (bringing?.kind === 'setup') {
    return { kind: 'ignore', key: bringing.setupId }
  }
  const pick: AxisPick = { axis: faceAxis.direction, from: faceAxis.kind, flipped: false, region }
  const listed = staged.some((frame) => frame.kind === 'face' && facing(frame.direction))
  if (!listed) {
    const other = joinableAfter(staged).find(
      (each) =>
        facing(each.direction) &&
        !staged.some((frame) => frame.kind === 'setup' && frame.setupId === each.id),
    )
    if (other) {
      return { kind: 'prompt', other: other.id, way, pick }
    }
  }
  const frames = stageFace(staged, { direction: way, pick })
  const refused = refusalOf(frames)
  return refused !== null ? { kind: 'refuse', words: refused } : { kind: 'stage', frames }
}

/**
 * Add frames' footer for the frames listed: "Add 2 frames", "Remove 1 frame", "Confirm" for both;
 * off, with a tip, for none.
 */
export const addFramesFooter = (
  staged: ReadonlyArray<StagedFrame>,
): { label: string; live: boolean; tip: string | null } => {
  const adds = staged.filter((frame) => frame.kind !== 'drop').length
  const drops = staged.length - adds
  return {
    label:
      adds > 0 && drops > 0
        ? 'Confirm'
        : adds > 0
          ? `Add ${plural(adds, 'frame')}`
          : drops > 0
            ? `Remove ${plural(drops, 'frame')}`
            : 'Confirm',
    live: staged.length > 0,
    tip: staged.length > 0 ? null : 'No frames listed',
  }
}

/**
 * What hover lights on the part. On a 3+2 setup's card (`onCard`), the face under the pointer
 * alone, as picking a Z axis lights it: a click there lists a frame facing the face's own axis
 * (`quickFrameStep`), never the feature the face is in. Elsewhere, what a click would take
 * (`hoverRegions`).
 *
 * Quoting's card reads hover as Adopt does, which lights a face alone only where more than one
 * feature reads it, as its tilt analysis usually makes so on a 3+2 setup. The add-in asks for the
 * tilt analysis only as an edit needs it, so until then a face is mostly read one way, and Adopt's
 * rule lit that one feature whole.
 */
export const hoverLit = (
  ctx: ClickContext,
  region: number,
  shift: boolean,
  alone: boolean,
  onCard: boolean,
): Array<number> => (onCard ? [region] : hoverRegions(ctx, region, shift, alone))

/**
 * What a frame's row pressed on Add frames' list does: with nothing listed, its frame opens; with
 * frames listed, the card holds (the leave rule nudges its footer), so they are added only by
 * Confirm, never on the way to another card.
 */
export const openFromList = (staged: ReadonlyArray<StagedFrame>): 'open' | 'hold' =>
  staged.length === 0 ? 'open' : 'hold'
