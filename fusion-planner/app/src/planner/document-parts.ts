import type { DocumentSetup, SetupBody } from '../backend/types'
import { setupKey, tickedSetups } from './settings'

/**
 * The user's setups by the part each machines (`DocumentSetup.part`, copies of one component's body
 * as one part), for Settings to show which are sent together and which apart, before anything is
 * ticked (Paul, 2026-12-11). One part is sent at a time: its setups ticked go together; another
 * part's are sent separately, by ticking them instead. Those Toolpath can't plan into are listed
 * apart with why. A part's setups stay listed once it is open: ticking another part's opens that one.
 */
export interface PartGroup {
  /** The part as its first setup machines it. */
  part: SetupBody
  setups: Array<DocumentSetup>
}

/** Usable setups by the part each machines, in browser order; the rest apart. */
export const partGroups = (
  setups: ReadonlyArray<DocumentSetup>,
): { groups: Array<PartGroup>; unusable: Array<DocumentSetup> } => {
  const groups: Array<PartGroup> = []
  const unusable: Array<DocumentSetup> = []
  for (const setup of setups) {
    // A setup Toolpath can plan into machines one body, the part.
    const part = setup.reason === null ? setup.part : null
    if (!part) {
      unusable.push(setup)
      continue
    }
    const group = groups.find((each) => each.part.component === part.component)
    if (group) {
      group.setups.push(setup)
    } else {
      groups.push({ part, setups: [setup] })
    }
  }
  return { groups, unusable }
}

/** The part sent: the first with a setup ticked; null where none has. */
export const sentGroup = (
  groups: ReadonlyArray<PartGroup>,
  leftOut: ReadonlyArray<string>,
): PartGroup | null =>
  groups.find((group) => tickedSetups(group.setups, leftOut).length > 0) ?? null

/** `leftOut` with every part's setups but `sent`'s, so two parts' ticks never mix. */
export const leftOutBut = (
  groups: ReadonlyArray<PartGroup>,
  leftOut: ReadonlyArray<string>,
  sent: PartGroup | null,
): Array<string> => [
  ...new Set([
    ...leftOut,
    ...groups.filter((group) => group !== sent).flatMap((group) => group.setups.map(setupKey)),
  ]),
]

/**
 * Ticking (`on`) or unticking `group`'s setups `ids`: ticked, that part is the one sent, and every
 * other part's are left out.
 */
export const ticked = (
  groups: ReadonlyArray<PartGroup>,
  leftOut: ReadonlyArray<string>,
  group: PartGroup,
  ids: ReadonlyArray<string>,
  on: boolean,
): Array<string> =>
  on
    ? leftOutBut(
        groups,
        leftOut.filter((id) => !ids.includes(id)),
        group,
      )
    : [...new Set([...leftOut, ...ids])]

/** The group of the part open, planned from the copy `token`; null where no setup machines it. */
export const groupOfCopy = (
  groups: ReadonlyArray<PartGroup>,
  token: string | null,
): PartGroup | null =>
  token === null
    ? null
    : (groups.find((group) =>
        group.setups.some((setup) => setup.bodies.some((body) => body.token === token)),
      ) ?? null)

/**
 * What Settings calls each part: its body's name, and with it its component's where another part's
 * body has the same name (barrel_machiningV2: the piston's "Body1" and the soft jaw's).
 */
export const partNames = (groups: ReadonlyArray<PartGroup>): Map<PartGroup, string> => {
  const count = new Map<string, number>()
  for (const group of groups) {
    count.set(group.part.name, (count.get(group.part.name) ?? 0) + 1)
  }
  return new Map(
    groups.map((group) => [
      group,
      (count.get(group.part.name) ?? 0) > 1 && group.part.componentName
        ? `${group.part.name} · ${group.part.componentName}`
        : group.part.name,
    ]),
  )
}
