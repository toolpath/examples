import {
  type DraftSetup,
  directionsOf,
  featureDirection,
  framesOf,
  sameDirection,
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

/** The name of the draft's setup or frame facing `direction`, by which Review names the plan's setup; null for none. */
export const folderNameOf =
  (setups: ReadonlyArray<DraftSetup>) =>
  (direction: { x: number; y: number; z: number }): string | null =>
    statedSetupsOf(setups).find((each) => sameDirection(each.setup.direction, direction))?.setup
      .name ?? null
