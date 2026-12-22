import {
  type DraftSetup,
  framesOf,
  type PlanDirection,
  plannedSetups,
  sameDirection,
  type Workholding,
} from '@toolpath/plan'

/*
  How Toolpath's plan of the draft comes into Review and into Fusion one to one. Toolpath plans a
  3+2 setup as one setup, its machine sent with its tilt (`request.ts`), each of its actions pointing
  from one of the setup's directions (`direction`, Engine API 1.53). Each of the plan's setups is the
  draft setup it was planned from (`plannedSetups`: its `statedSetup`), named for it; one Toolpath
  added is "Setup N". A 3+2 setup's actions are grouped into its frames by the direction each points
  from, in quoting's order (`waysOf`): the setup's Plan Part frames first (`framesOf`), each in its
  place, then each other direction an action points from, "Frame N" by place, and a frame no action
  points from left out. By the action's own direction, which Fusion orients its pass by; Review's
  paint and colours come from quoting's `resultsView`, whose rows take their feature's machining
  direction instead, so an action Toolpath cuts from another way than its feature was read from is
  listed under the frame it is cut from, its face painted in its feature's. Review lists a 3+2 setup over its
  frames (`operations.ts`); Fusion loads it as one setup whose tilted passes the importer
  tool-orients, each frame's operations in a Fusion folder of its name, but those of the setup's own
  direction, which stay in the setup (`fusionLayoutOf`, the add-in's `fusion_layout.py`).
*/

type Axis = [number, number, number]

/** The parts of one of the plan's setups this reads. */
export interface PlannedSetupIn {
  idx: number
  direction?: PlanDirection | null
  /** The draft's setup it was planned from, by its place; absent for one Toolpath added. */
  statedSetup?: number | null
  /** How it was held: what a plan made before `statedSetup` is matched by, with its direction. */
  workholding?: Workholding | null
  actions: ReadonlyArray<{ direction?: PlanDirection | null }>
}

/** A frame of one of the plan's 3+2 setups: a direction its actions point from. */
export interface PlanFrame {
  /** "Frame N", by its place among the setup's frames and the plan's other directions. */
  name: string
  direction: PlanDirection
  /** Whether it is the setup's own direction, the one it holds the part in. */
  own: boolean
  /** Its actions' places in the setup, in machining order. */
  places: Array<number>
}

/**
 * One of the plan's setups as Review lists it and Fusion loads it: one Toolpath added, with
 * neither, or one planned from a draft setup.
 */
export type PlanFolder =
  | { name: string; from: null; frames: null }
  | {
      /** The draft setup's name, or "Setup N" for one Toolpath added. */
      name: string
      /** The draft setup it was planned from, and its own direction. */
      from: { id: string; direction: PlanDirection }
      /** A 3+2 setup's frames that hold actions, in order; null for any other setup. */
      frames: Array<PlanFrame> | null
    }

/**
 * A 3+2 setup's frames as its planned setup's actions point from them (quoting's `waysOf`): the
 * setup's own frames, then the plan's other directions in the order an action first points from
 * one, an action pointing from none said taken as the setup's own.
 */
const framesFrom = (setup: DraftSetup, planned: PlannedSetupIn): Array<PlanFrame> => {
  const wayOf = (action: PlannedSetupIn['actions'][number]): PlanDirection =>
    action.direction ?? planned.direction ?? setup.direction
  const ways = [...framesOf(setup).map((frame) => frame.direction), ...planned.actions.map(wayOf)]
  return ways
    .filter((each, at) => ways.findIndex((other) => sameDirection(other, each)) === at)
    .map((direction, at) => ({
      name: `Frame ${at + 1}`,
      direction,
      own: sameDirection(direction, setup.direction),
      places: planned.actions.flatMap((action, place) =>
        sameDirection(wayOf(action), direction) ? [place] : [],
      ),
    }))
    .filter((frame) => frame.places.length > 0)
}

/**
 * Each of the plan's setups as Review lists it and Fusion loads it, in the plan's order: named for
 * the draft setup it was planned from — only where it is held that setup's way: a plan of other
 * setups than these, its places shifted, names none — and a 3+2 setup's actions in its frames.
 */
export const planFoldersOf = (
  setups: ReadonlyArray<DraftSetup>,
  planned: ReadonlyArray<PlannedSetupIn>,
): Array<PlanFolder> => {
  const matched = plannedSetups(
    setups,
    planned.map((setup) => ({
      directions: setup.direction ? [setup.direction] : [],
      statedSetup: setup.statedSetup,
      workholding: setup.workholding,
    })),
  )
  return planned.map((each, at) => {
    const setup = matched[at]
    if (!setup || (each.direction && !sameDirection(each.direction, setup.direction))) {
      return { name: `Setup ${each.idx + 1}`, from: null, frames: null }
    }
    return {
      name: setup.name,
      from: { id: setup.id, direction: setup.direction },
      frames: setup.process === '3+2' ? framesFrom(setup, each) : null,
    }
  })
}

/** One of the plan's setups as the add-in's load names it and lays it out. */
interface SetupSent {
  /** Its place in the plan and in the CAM export. */
  setup: number
  /** Its direction, as planned: the add-in checks the export has it there. */
  direction: Axis
  name: string
  /**
   * A 3+2 setup's frames but its own direction's, each a Fusion folder of its name: the operations
   * of the passes whose tool points from its direction go in it.
   */
  folders: Array<{ name: string; direction: Axis }>
}

interface FusionLayout {
  setups: Array<SetupSent>
}

const axis = (d: { x: number; y: number; z: number }): Axis => [d.x, d.y, d.z]

/**
 * The Fusion setups and folders the plan's setups are, as the add-in's load takes them: each setup
 * planned from one of the draft's, named for it, a 3+2 setup's frames as Review lists them
 * (`planFoldersOf`). A setup Toolpath added keeps the importer's name.
 */
export const fusionLayoutOf = (
  setups: ReadonlyArray<DraftSetup>,
  planned: ReadonlyArray<PlannedSetupIn>,
): FusionLayout => {
  const folders = planFoldersOf(setups, planned)
  return {
    setups: planned.flatMap((each, at): Array<SetupSent> => {
      const folder = folders[at]!
      if (!folder.from) {
        return []
      }
      return [
        {
          setup: each.idx,
          direction: axis(folder.from.direction),
          name: folder.name,
          folders: (folder.frames ?? []).flatMap((frame) =>
            frame.own ? [] : [{ name: frame.name, direction: axis(frame.direction) }],
          ),
        },
      ]
    }),
  }
}
