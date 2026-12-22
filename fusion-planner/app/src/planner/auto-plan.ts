import {
  type DraftSetup,
  matchDirection,
  type PlanDirection,
  type PlannedSetup,
  type Workholding,
} from '@toolpath/plan'

import type { PlanFiles } from '../backend/types'
import { MACHINE_ID } from './engine-defaults'

/*
  Toolpath's own plan of a part: made with nothing stated, its folders all Toolpath's. Auto plan and
  Auto folders build the draft from it, never from the last plan of the user's draft — that plan is
  of folders already edited, and Auto plan made from it carries their gaps over (Bladev2: a plan
  that had left wall 15/19 uncut gave an Auto plan without it, where quoting's had it). It is
  made, without toolpaths (`plan-page.tsx`), whenever there is none for the part's settings as they
  stand (`requestKeyOf`), and kept apart: Review, Load in Fusion and "is the plan of the draft"
  read only the user's plans (`userPlans`).

  Going into the user's Fusion setups, Toolpath's own plan is made for those setups instead: their
  folders stated, empty (`seedFoldersOf`), Toolpath free to add others only where the draft lets it.
  Plan then opens with each folder holding what Toolpath planned from its direction (`plannedForFolders`).
*/

/**
 * A request's settings, as one string: everything sent but what is stated about the part, or, with
 * `stated` (Toolpath's plan for the user's setups), everything sent.
 */
export const requestKeyOf = (
  request: unknown,
  { stated = false }: { stated?: boolean } = {},
): string => {
  const settings = { ...(request as Record<string, unknown>) }
  if (!stated) {
    delete settings.planSpec
    delete settings.setupPlan
  }
  return stableStringify(settings)
}

/**
 * The user's setups as folders to state: each facing its way, empty, held by `workholding` on the
 * add-in's machine and the part's crib (none: the request's).
 */
export const seedFoldersOf = (
  seeds: ReadonlyArray<{ name: string; direction: PlanDirection }>,
  workholding: Workholding,
): Array<DraftSetup> =>
  seeds.map((seed, at) => ({
    id: `seed-${at}`,
    name: seed.name,
    direction: seed.direction,
    machineProfileId: MACHINE_ID,
    toolCrib: [],
    workholding,
    process: '3axis',
    features: [],
  }))

const faces = (direction: PlanDirection, planned: PlannedSetup): boolean => {
  const own = planned.orientations[0]?.direction
  return own !== undefined && matchDirection([direction], own).index === 0
}

/**
 * Toolpath's planned setups in the order of `folders`: first the one facing each folder's way (an
 * empty one where it planned none from there), then those it added, as it planned them. Made into
 * folders (`fromPlan`), the user's setups still come first, each its own way (`startsWithSeeds`).
 */
export const plannedForFolders = (
  folders: ReadonlyArray<{ direction: PlanDirection }>,
  planned: ReadonlyArray<PlannedSetup>,
): Array<PlannedSetup> => {
  const used = new Set<PlannedSetup>()
  const first = folders.map((folder) => {
    const match = planned.find((each) => !used.has(each) && faces(folder.direction, each))
    if (match) {
      used.add(match)
      return match
    }
    return { orientations: [{ direction: folder.direction, features: [] }], rows: [] }
  })
  return [...first, ...planned.filter((each) => !used.has(each))]
}

const stableStringify = (value: unknown): string =>
  JSON.stringify(value, (_key, each: unknown) =>
    each && typeof each === 'object' && !Array.isArray(each)
      ? Object.fromEntries(
          Object.entries(each as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : each,
  )

/** The plans made of the user's draft, oldest first: every plan but Toolpath's own. */
export const userPlans = (plans: ReadonlyArray<PlanFiles>): Array<PlanFiles> =>
  plans.filter((plan) => plan.meta?.auto !== true)

/** The newest of Toolpath's own plans made with the settings `requestKey`; null for none. */
export const autoPlanFor = (
  plans: ReadonlyArray<PlanFiles>,
  requestKey: string | null,
): PlanFiles | null =>
  requestKey === null
    ? null
    : (plans
        .filter((plan) => plan.meta?.auto === true && plan.meta.requestKey === requestKey)
        .at(-1) ?? null)

/**
 * The plan the part's features are read with: the user's last, else Toolpath's own, with the
 * features either trimmed (`trimmedFeatures`) — Auto plan pins those of Toolpath's own plan, which
 * the user's plan may not trim again.
 */
export const planForFeatures = <
  P extends { trimmedFeatures?: ReadonlyArray<{ featureTag: string }> | null },
>(
  mine: P | null,
  auto: P | null,
): P | null => {
  const base = mine ?? auto
  if (!base || !mine || !auto) {
    return base
  }
  const tags = new Set((mine.trimmedFeatures ?? []).map((feature) => feature.featureTag))
  const more = (auto.trimmedFeatures ?? []).filter((feature) => !tags.has(feature.featureTag))
  return more.length === 0
    ? mine
    : { ...mine, trimmedFeatures: [...(mine.trimmedFeatures ?? []), ...more] }
}
