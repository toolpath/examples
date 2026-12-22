import {
  type DraftSetup,
  frameDirectionsOf,
  framesOf,
  matchDirection,
  type PlanDirection,
  sameDirection,
} from '@toolpath/plan'
import type { FaceAxis, PartModel } from '@toolpath/viewer'

import {
  frameNameIn,
  stagedDirection,
  type StagedFrame,
  stageFace,
} from '../quoting/plan/quick-frames'
import {
  type AxisPick,
  type ClickContext,
  hoverRegions,
  plural,
} from '../quoting/plan/region-session'

/*
  Add frames' decisions on a 3+2 setup's card, apart from the page's state (`plan-part.tsx` wires
  them, as quoting's `part-plan.tsx` wires its own): the way a clicked face's frame faces, what the
  click does, what hover lights, which listed frames still stand, and the card's footer.
*/

/** Said on a frame's Confirm while the part's tilt directions, which frames snap to, are on their way. */
export const TILT_PENDING = 'Waiting for the tilt analysis: frames snap to the directions it finds'

/**
 * A frame's Confirm (Add frames', Add frame's) held while the part's tilt analysis is on its way
 * (`pending`): a frame added then would face a face's own axis, and have it analyzed (billed), where
 * the tilt analysis may bring a direction it snaps to. A footer already off keeps its own reason.
 */
export const heldForTilt = <F extends { live: boolean; tip: string | null }>(
  footer: F,
  pending: boolean,
): F => (pending && footer.live ? { ...footer, live: false, tip: TILT_PENDING } : footer)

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
 * The frames listed on 3+2 setup `setup`'s card that still stand on the draft's `setups`: a setup
 * to move in that is still there and 3 axis, a frame to remove that the setup still has, a new
 * frame facing a way it still has none. One the draft lost under the list (an undo, a row removed
 * from the tree) is let go, so the list, its footer and Confirm count only what Confirm can do.
 *
 * Each new frame faces its way snapped again to `directions` (`frameDirections`), where given: one
 * listed by a face's own axis before the tilt analysis landed faces the tilt direction it brought,
 * once, rather than a near copy of it that Toolpath would analyze apart (billed).
 */
export const liveStaged = (
  staged: ReadonlyArray<StagedFrame>,
  setup: DraftSetup,
  setups: ReadonlyArray<DraftSetup>,
  directions?: ReadonlyArray<PlanDirection>,
): Array<StagedFrame> => {
  const had = frameDirectionsOf(setup)
  /** A new frame's way, snapped where it now matches one of `directions`; else as listed. */
  const snap = (frame: StagedFrame): StagedFrame => {
    if (!directions || frame.kind !== 'face') {
      return frame
    }
    const match = matchDirection(directions, frame.direction)
    return match.index >= 0 ? { ...frame, direction: match.direction } : frame
  }
  const snapped = staged.map(snap)
  const once = snapped.filter(
    (frame, at) =>
      frame.kind !== 'face' ||
      snapped.findIndex(
        (other) => other.kind === 'face' && sameDirection(other.direction, frame.direction),
      ) === at,
  )
  return once.filter((frame) => {
    if (frame.kind === 'setup') {
      const other = setups.find((each) => each.id === frame.setupId)
      return other !== undefined && other.id !== setup.id && other.process === '3axis'
    }
    const has = matchDirection(had, frame.direction).index >= 0
    return frame.kind === 'drop' ? has : !has
  })
}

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
 * flat face's normal, a round one's axis) snapped to the frame `directions`, exactly as served, else
 * the axis itself, a direction the part has no features from yet (asked for as the frame is added,
 * `useDirectionAsks`); then
 * the frame it would list checked against the frames the setup has, the setups listed to move in,
 * the setups that could, and Confirm's own check (`refusalOf`, which refuses one past the
 * machine's tilt).
 */
export const quickFrameStep = ({
  setup,
  region,
  faceAxis,
  directions,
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
  const way = matchDirection(directions, faceAxis.direction).direction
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
 * alone, as picking a Z axis lights it: what a click there mostly does is list a frame facing the
 * face's own axis (`quickFrameStep`). Where the setup has that frame already, though, a click
 * selects the feature it holds there (`showClicked`), lit whole, which hover doesn't foretell: the
 * viewer reads a face's axis on a click only, never on a hover, so hover can't tell the two apart.
 * Elsewhere, what a click would take (`hoverRegions`).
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

/** A listed frame's key on Add frames' list: the setup it moves in, or its direction. */
export const stagedKey = (frame: StagedFrame): string =>
  frame.kind === 'setup' ? frame.setupId : JSON.stringify(frame.direction)

/**
 * Add frames' list as the 3+2 setup's reach draws it: the frames listed, and the setup shown from
 * Move Setups to Frames (`shown`) as if listed too, where it isn't already.
 */
export const reachListed = (
  staged: ReadonlyArray<StagedFrame>,
  shown: string | null,
): ReadonlyArray<StagedFrame> =>
  shown !== null && !staged.some((frame) => frame.kind === 'setup' && frame.setupId === shown)
    ? [...staged, { kind: 'setup', setupId: shown }]
    : staged

/**
 * The frames `listed` adds to 3+2 setup `setup`, as its reach draws them among the frames it has
 * (`withAdded`): each a face's way or a moved setup's, named as the frame it becomes in `after`
 * (the setup once they are added), else "New frame". None for a frame listed to go, nor for one
 * the setup has already, which is drawn as it is.
 */
export const stagedReachFrames = (
  setup: DraftSetup,
  listed: ReadonlyArray<StagedFrame>,
  setups: ReadonlyArray<DraftSetup>,
  after: DraftSetup | undefined,
): Array<{ id: string; name: string; direction: PlanDirection }> => {
  const existing = framesOf(setup)
  return listed.flatMap((frame) => {
    const direction = frame.kind === 'drop' ? null : stagedDirection(frame, setups)
    return direction && !existing.some((each) => sameDirection(each.direction, direction))
      ? [{ id: stagedKey(frame), name: frameNameIn(after, direction) ?? 'New frame', direction }]
      : []
  })
}

/**
 * What a frame's row pressed on Add frames' list does: with nothing listed, its frame opens; with
 * frames listed, the card holds (the leave rule nudges its footer), so they are added only by
 * Confirm, never on the way to another card.
 */
export const openFromList = (staged: ReadonlyArray<StagedFrame>): 'open' | 'hold' =>
  staged.length === 0 ? 'open' : 'hold'
