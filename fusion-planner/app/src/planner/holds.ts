import { type DraftSetup, placedGroups, sameDirection } from '@toolpath/plan'

/*
  How the draft's folders come into Fusion one to one: each folder its own Fusion setup, named for
  it, and a 3+1 or 3+2 folder one Fusion setup holding all its tilts, each sub-folder's operations in
  a Fusion folder of its name, tool-oriented. Toolpath plans a setup per direction — the folder's
  own, then each tilt's, in the tree's order (`framesOf`), the order a plan spec states them in and
  the plan keeps them first in — so a folder is told to the importer by those setups' places.
*/

type Axis = [number, number, number]

/** A folder held as one Fusion setup: the plan's setups it holds and their names, by place. */
interface HoldSent {
  /** The plan's setups (indices) it holds: the folder's own first, then each tilt's. */
  setups: Array<number>
  /** Each one's direction, as stated: the add-in checks the plan kept them in place. */
  directions: Array<Axis>
  /** The Fusion setup's Z: the folder's own direction. */
  direction: Axis
  name: string
  /** The Fusion folder each one's operations go in: none for the folder's own direction. */
  folders: Array<string | null>
}

interface FusionLayout {
  /** The folder each of the plan's first setups is stated by, by place, and its direction. */
  setupNames: Array<string>
  setupDirections: Array<Axis>
  holds: Array<HoldSent>
}

/**
 * The plan's frames, in tree order: each setup's direction, then its orientations' — `framesOf` of
 * `@toolpath/plan` (view.ts), which the package doesn't export, from what it does.
 */
const framesOf = (setups: ReadonlyArray<DraftSetup>) =>
  placedGroups(setups)
    .filter((each) => each.frameId === each.group.id)
    .map((each) => ({
      id: each.group.id,
      name: each.group.name,
      holdId: each.setup.id,
      direction: each.direction,
    }))

const axis = (d: { x: number; y: number; z: number }): Axis => [d.x, d.y, d.z]

/** The Fusion setups and folders the draft's folders are, as the add-in's load takes them. */
export const fusionLayoutOf = (setups: ReadonlyArray<DraftSetup>): FusionLayout => {
  const frames = framesOf(setups)
  const holds = setups.flatMap((setup): Array<HoldSent> => {
    const members = frames.flatMap((frame, at) =>
      frame.holdId === setup.id ? [{ frame, at }] : [],
    )
    if (!setup.process || members.length < 2) {
      return []
    }
    return [
      {
        setups: members.map(({ at }) => at),
        directions: members.map(({ frame }) => axis(frame.direction)),
        direction: axis(setup.direction),
        name: setup.name,
        folders: members.map(({ frame }) => (frame.id === setup.id ? null : frame.name)),
      },
    ]
  })
  return {
    setupNames: frames.map((frame) => frame.name),
    setupDirections: frames.map((frame) => axis(frame.direction)),
    holds,
  }
}

/** The name of the draft's folder facing `direction`, by which Review names the plan's setup; null for none. */
export const folderNameOf =
  (setups: ReadonlyArray<DraftSetup>) =>
  (direction: { x: number; y: number; z: number }): string | null =>
    framesOf(setups).find((frame) => sameDirection(frame.direction, direction))?.name ?? null
