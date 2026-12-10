import {
  customFeaturesOf,
  customLabel,
  featureTypeLabel,
  placedGroups,
  sameDirection,
  type DraftGroup,
  type DraftSetup,
} from '@toolpath/plan'
import type { PartModelFeature } from '@toolpath/viewer'

import { regionsWords } from './plan-words'

/*
  A folder's own features — region lists, beside the features it pins by
  tag — shown on the Plan page as if they were part features of their own, so the tree, the
  coverage bar and the paint read them as they read a pin. Each is keyed `custom:<folder>:<n>`
  (`customKey`), read from its folder's frame, and typed `custom`. Nothing here is stored or sent:
  the draft keeps them as `custom`, and only the plan spec carries them.
*/

/** The feature type a folder's own feature is shown as. */
export const CUSTOM_TYPE = 'custom'

/**
 * A folder's own feature's name: the type of the part feature read from its
 * direction that is exactly its regions, else that holds most of them, marked custom — "Wall
 * (custom)", "Pocket (custom)" — or "Custom feature" when no reading from that direction holds any of
 * them. Ties go to the first read.
 */
export const customName = (
  regions: ReadonlyArray<number>,
  direction: PartModelFeature['machiningDirection'],
  features: ReadonlyArray<PartModelFeature>,
): string => {
  const own = new Set(regions)
  let best: { type: string; held: number } | null = null
  for (const feature of features) {
    if (feature.featureType === CUSTOM_TYPE) {
      continue
    }
    if (!sameDirection(feature.machiningDirection, direction)) {
      continue
    }
    const held = feature.regionIdxs.filter((region) => own.has(region)).length
    if (held === own.size && feature.regionIdxs.length === own.size) {
      return customLabel(featureTypeLabel(feature.featureType))
    }
    if (held > 0 && (!best || held > best.held)) {
      best = { type: feature.featureType, held }
    }
  }
  return best ? customLabel(featureTypeLabel(best.type)) : 'Custom feature'
}

/**
 * The folders' own features' names, by lower-cased key (`customKey`): each its `customName`, and
 * where two in a folder would read the same, each with its regions added — "Profile (custom) ·
 * regions 41–43".
 */
export const customNames = (
  custom: ReadonlyArray<Pick<PartModelFeature, 'tag' | 'regionIdxs' | 'machiningDirection'>>,
  features: ReadonlyArray<PartModelFeature>,
): Map<string, string> =>
  namedApart(
    custom.map((feature) => ({
      key: feature.tag.toLowerCase(),
      group: customRef(feature.tag)?.groupId ?? null,
      regions: feature.regionIdxs,
      name: customName(feature.regionIdxs, feature.machiningDirection, features),
    })),
  )

/**
 * Names by key, each as given, but where two in a group (a folder, a setup) would read the same:
 * those add their regions — "Profile (custom) · regions 41–43".
 */
export const namedApart = (
  named: ReadonlyArray<{
    key: string
    group: string | null
    name: string
    regions: ReadonlyArray<number>
  }>,
): Map<string, string> => {
  const alike = (a: (typeof named)[number]) =>
    named.filter((b) => b.group === a.group && b.name === a.name).length > 1
  return new Map(
    named.map((each) => [
      each.key,
      alike(each) ? `${each.name} · ${regionsWords(each.regions)}` : each.name,
    ]),
  )
}

/** Whether a tag is one of a folder's own features, as `customView` keys them. */
export const isCustomKey = (tag: string): boolean => tag.startsWith('custom:')

/** A folder's own feature's place, from its key; null for any other tag. */
const customRef = (tag: string): { groupId: string; index: number } | null => {
  const match = /^custom:(.+):(\d+)$/.exec(tag)
  return match ? { groupId: match[1]!, index: Number(match[2]) } : null
}

/**
 * The draft's folders with each one's own features listed by key beside its pins, and the part's
 * features with one for each: what `planDetails` reads to show them.
 */
export const customView = <T extends { setups: Array<DraftSetup> }>(
  draft: T | null,
  features: ReadonlyArray<PartModelFeature>,
): { draft: T | null; features: ReadonlyArray<PartModelFeature> } => {
  if (!draft) {
    return { draft, features }
  }
  const custom = customFeaturesOf(draft.setups)
  if (custom.length === 0) {
    return { draft, features }
  }
  const frameDirection = new Map(
    placedGroups(draft.setups).map((placed) => [placed.group.id, placed.direction] as const),
  )
  const shown = custom.map(
    (each): PartModelFeature => ({
      tag: each.key as PartModelFeature['tag'],
      featureType: CUSTOM_TYPE as PartModelFeature['featureType'],
      machiningDirection: frameDirection.get(each.groupId)!,
      axis: null,
      regionIdxs: each.regions,
    }),
  )
  const listed = (group: DraftGroup): DraftGroup => ({
    ...group,
    features: [
      ...group.features,
      ...custom.filter((each) => each.groupId === group.id).map((each) => each.key),
    ],
    groups: group.groups.map(listed),
  })
  return {
    draft: { ...draft, setups: draft.setups.map((setup) => listed(setup) as DraftSetup) },
    features: [...features, ...shown],
  }
}
