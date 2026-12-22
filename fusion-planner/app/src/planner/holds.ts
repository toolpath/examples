import {
  type DraftSetup,
  directionsOf,
  featureDirection,
  framesOf,
  type PlanDirection,
  plannedSetups,
  sameDirection,
  type Workholding,
} from '@toolpath/plan'

/*
  How the draft's setups come into Fusion one to one: each setup its own Fusion setup, named for it,
  and a 3+2 setup one Fusion setup holding all its frames, each frame's operations in a Fusion folder
  of its name, tool-oriented. Toolpath is told each direction a 3+2 setup states features from as a
  3 axis setup of its own (`statedSetupsOf`): its own direction first, then its frames', in frame
  order, the order the plan keeps them first in. So a 3+2 setup is told to the importer by those
  setups' places, as a 3+2 folder was before setups held frames. Toolpath tilting a setup itself
  (Engine API 1.53's `maxTiltDeg`) serves a setup's tilts as one setup, which the importer can't
  lay out: never asked for.
*/

type Axis = [number, number, number]

/** One setup Toolpath is told: a 3 axis setup, or one direction of a 3+2 setup's. */
export interface StatedSetup {
  /** As Toolpath is told it: 3 axis, held in this direction, with the features cut from it. */
  setup: DraftSetup
  /** The draft setup it is of. */
  holdId: string
  /** The frame it is of, by name ("Frame 2"); null for a 3 axis setup or a 3+2 setup's own direction. */
  frame: string | null
}

/**
 * The setups Toolpath is told, in order: a 3 axis setup as it is; a 3+2 setup once for each
 * direction it states features from (`directionsOf`), its own first, each a 3 axis setup held that
 * way with the features cut from it and the setup's settings.
 */
export const statedSetupsOf = (setups: ReadonlyArray<DraftSetup>): Array<StatedSetup> =>
  setups.flatMap((setup): Array<StatedSetup> => {
    if (setup.process !== '3+2') {
      return [{ setup, holdId: setup.id, frame: null }]
    }
    const frames = framesOf(setup)
    return directionsOf(setup).map((direction, at) => {
      const own = at === 0
      const frame = frames.find((each) => sameDirection(each.direction, direction))
      const { frames: _frames, ...settings } = setup
      return {
        setup: {
          ...settings,
          id: own ? setup.id : (frame?.id ?? `${setup.id}:${at}`),
          name: own ? setup.name : (frame?.name ?? setup.name),
          process: '3axis',
          direction,
          features: setup.features
            .filter((feature) => sameDirection(featureDirection(setup, feature), direction))
            .map(({ direction: _direction, ...feature }) => feature),
        },
        holdId: setup.id,
        frame: own ? null : (frame?.name ?? null),
      }
    })
  })

/** A setup held as one Fusion setup: the plan's setups it holds and their names, by place. */
interface HoldSent {
  /** The plan's setups (indices) it holds: the setup's own first, then each frame's. */
  setups: Array<number>
  /** Each one's direction, as stated: the add-in checks the plan kept them in place. */
  directions: Array<Axis>
  /** The Fusion setup's Z: the setup's own direction. */
  direction: Axis
  name: string
  /** The Fusion folder each one's operations go in: none for the setup's own direction. */
  folders: Array<string | null>
}

interface FusionLayout {
  /** The name each of the plan's first setups is stated by, by place, and its direction. */
  setupNames: Array<string>
  setupDirections: Array<Axis>
  holds: Array<HoldSent>
}

const axis = (d: { x: number; y: number; z: number }): Axis => [d.x, d.y, d.z]

/** The Fusion setups and folders the draft's setups are, as the add-in's load takes them. */
export const fusionLayoutOf = (setups: ReadonlyArray<DraftSetup>): FusionLayout => {
  const stated = statedSetupsOf(setups)
  const holds = setups.flatMap((setup): Array<HoldSent> => {
    const members = stated.flatMap((each, at) => (each.holdId === setup.id ? [{ each, at }] : []))
    if (setup.process !== '3+2' || members.length < 2) {
      return []
    }
    return [
      {
        setups: members.map(({ at }) => at),
        directions: members.map(({ each }) => axis(each.setup.direction)),
        direction: axis(setup.direction),
        name: setup.name,
        folders: members.map(({ each }) => each.frame),
      },
    ]
  })
  return {
    setupNames: stated.map((each) => each.setup.name),
    setupDirections: stated.map((each) => axis(each.setup.direction)),
    holds,
  }
}

/** Where Review lists one of the plan's setups: its folder's name, and the 3+2 setup it is a frame of. */
export interface ReviewFolder {
  name: string
  /** The draft's setup it is of: what its colour is read from (`rowColorReader`). */
  of?: string
  /** The draft's 3+2 setup it is a frame of, listed over its frames: its id, name and own direction. */
  hold: { id: string; name: string; direction: PlanDirection } | null
}

/** One of Toolpath's setups as Review reads it (`EnginePlanSetup`). */
interface PlannedForReview {
  idx: number
  direction?: PlanDirection | null
  /** The place of the setup Toolpath was told it is planned from; absent for one it added. */
  statedSetup?: number | null
  workholding?: Workholding | null
}

/**
 * Where Review lists each of Toolpath's setups, as quoting's Results tree lists a 3+2 setup's
 * frames under it. Each is matched to the setup it was planned from as quoting matches it
 * (`plannedSetups`), among the setups Toolpath was told (`statedSetupsOf`): by `statedSetup`, or on
 * a plan made before Toolpath stated it, by direction. A stated setup facing another way than it
 * was told (a plan of other setups than these) is read by its direction. A 3 axis setup is its own
 * folder, named for it; a direction of a 3+2 setup's is the frame facing it ("Frame 1" its own),
 * under the setup. Null for one Toolpath added, whichever way it faces: it loads into Fusion as a
 * setup of its own.
 */
export const reviewFoldersOf = (
  setups: ReadonlyArray<DraftSetup>,
  planned: ReadonlyArray<PlannedForReview>,
): ((setup: { idx: number }) => ReviewFolder | null) => {
  const stated = statedSetupsOf(setups)
  const matched = plannedSetups(
    stated.map((each) => each.setup),
    planned.map(({ direction, statedSetup, workholding }) => ({
      directions: direction ? [direction] : [],
      statedSetup,
      workholding,
    })),
  )
  const folderOf = (way: PlanDirection | null, told: DraftSetup | null): ReviewFolder | null => {
    const each =
      told && way && !sameDirection(told.direction, way)
        ? stated.find((one) => sameDirection(one.setup.direction, way))
        : stated.find((one) => one.setup === told)
    if (!each) {
      return null
    }
    const setup = setups.find((one) => one.id === each.holdId)
    if (setup?.process !== '3+2') {
      return { name: each.setup.name, of: each.holdId, hold: null }
    }
    const frame = framesOf(setup).find((one) => sameDirection(one.direction, each.setup.direction))
    return {
      name: frame?.name ?? each.frame ?? each.setup.name,
      of: setup.id,
      hold: { id: setup.id, name: setup.name, direction: setup.direction },
    }
  }
  const folders = new Map(
    planned.map((one, at) => [one.idx, folderOf(one.direction ?? null, matched[at] ?? null)]),
  )
  return (setup) => folders.get(setup.idx) ?? null
}
