import type { DocumentSetup, SetupBody } from '../backend/types'
import { setupKey } from './settings'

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
    if (setup.reason !== null || setup.part === null) {
      unusable.push(setup)
      continue
    }
    const group = groups.find((each) => each.part.component === setup.part!.component)
    if (group) {
      group.setups.push(setup)
    } else {
      groups.push({ part: setup.part, setups: [setup] })
    }
  }
  return { groups, unusable }
}

/** The setups of every part but `kept`, by id: left out, so two parts' ticks never mix. */
const othersOf = (
  groups: ReadonlyArray<PartGroup>,
  kept: PartGroup | null | undefined,
): Array<string> =>
  groups.filter((group) => group !== kept).flatMap((group) => group.setups.map(setupKey))

/** The group's setups ticked: all but those left out. */
export const tickedIn = (group: PartGroup, leftOut: ReadonlyArray<string>): Array<DocumentSetup> =>
  group.setups.filter((setup) => !leftOut.includes(setupKey(setup)))

/**
 * The part sent: the one `prefer` names (by component) where it has a setup ticked, else the first
 * with one; null where none has.
 */
export const sentGroup = (
  groups: ReadonlyArray<PartGroup>,
  leftOut: ReadonlyArray<string>,
  prefer: string | null = null,
): PartGroup | null =>
  groups.find((group) => group.part.component === prefer && tickedIn(group, leftOut).length > 0) ??
  groups.find((group) => tickedIn(group, leftOut).length > 0) ??
  null

/**
 * The setups left out with one part sent (`sentGroup`): every other part's left out too, so their
 * ticks never mix. Where nothing was unticked yet, the first part's setups are sent.
 */
export const onePartLeftOut = (
  setups: ReadonlyArray<DocumentSetup>,
  leftOut: ReadonlyArray<string>,
  prefer: string | null = null,
): Array<string> => {
  const { groups } = partGroups(setups)
  return [...new Set([...leftOut, ...othersOf(groups, sentGroup(groups, leftOut, prefer))])]
}

/**
 * Ticking (`on`) or unticking the setups `ids`, all of one part: ticked, that part is the one sent,
 * and every other part's are left out.
 */
export const ticked = (
  setups: ReadonlyArray<DocumentSetup>,
  leftOut: ReadonlyArray<string>,
  ids: ReadonlyArray<string>,
  on: boolean,
): Array<string> => {
  if (!on) {
    return [...new Set([...leftOut, ...ids])]
  }
  const { groups } = partGroups(setups)
  const mine = groups.find((group) => group.setups.some((setup) => ids.includes(setupKey(setup))))
  return [...new Set([...leftOut.filter((id) => !ids.includes(id)), ...othersOf(groups, mine)])]
}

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
