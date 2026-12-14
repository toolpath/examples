import type { ResolvedLine } from './types'

/** An action row of the estimate table that cuts a feature: the row, and what the card calls it. */
export interface FeatureAction {
  sourceKey: string
  /** The row's name under its setup's: `Setup 1 · Finish pocket`. */
  name: string
}

type Line = Pick<ResolvedLine, 'type' | 'sourceKey' | 'name' | 'parentSourceKey' | 'metadata'>

/**
 * Lower-cased feature tag → the action rows that cut it, in the plan's machining order — setups in
 * order, then the actions within each (`machiningOrder`), with any row the plan's order does not
 * reach after them, as the table lists it. The one rule the estimate page's hover card and its
 * click on the part both read.
 */
export const featureActions = (
  lines: ReadonlyArray<Line>,
  order: ReadonlyArray<{ sourceKey: string }>,
): Map<string, Array<FeatureAction>> => {
  const byKey = new Map(lines.map((line) => [line.sourceKey, line]))
  const ordered = order.flatMap(({ sourceKey }) => {
    const line = byKey.get(sourceKey)
    return line ? [line] : []
  })
  const reached = new Set(ordered.map((line) => line.sourceKey))
  const rows = [...ordered, ...lines.filter((line) => !reached.has(line.sourceKey))]
  const actions = new Map<string, Array<FeatureAction>>()
  for (const line of rows) {
    const tags = line.metadata?.featureTags
    if (line.type !== 'action' || !Array.isArray(tags)) {
      continue
    }
    const parent = line.parentSourceKey ? byKey.get(line.parentSourceKey) : undefined
    const name = parent ? `${parent.name} · ${line.name}` : line.name
    for (const tag of new Set(tags)) {
      if (typeof tag === 'string') {
        const key = tag.toLowerCase()
        const list = actions.get(key)
        if (list) {
          list.push({ sourceKey: line.sourceKey, name })
        } else {
          actions.set(key, [{ sourceKey: line.sourceKey, name }])
        }
      }
    }
  }
  return actions
}

/**
 * The feature a click on the part means here: of the features under it, most likely first, the
 * first an action cuts. Null where none is.
 */
export const clickedFeature = (
  ranked: ReadonlyArray<string>,
  actions: ReadonlyMap<string, ReadonlyArray<FeatureAction>>,
): string | null => ranked.find((tag) => (actions.get(tag.toLowerCase())?.length ?? 0) > 0) ?? null

/**
 * The features a face under the pointer reads as here, most likely first: the report's that hold
 * it (`ranked`), with each of the plan's trimmed features that holds it — a folder's own feature
 * among them, which the report does not list though the plan's actions cut it — right after the
 * feature it was trimmed from, else after them all.
 */
export const featuresAt = (
  at: { ranked: ReadonlyArray<string>; region: number },
  trimmed: ReadonlyArray<{ tag: string; regions: ReadonlyArray<number>; from: string | null }>,
): Array<string> => {
  const holding = trimmed.filter((feature) => feature.regions.includes(at.region))
  if (holding.length === 0) {
    return [...at.ranked]
  }
  const ranked = new Set(at.ranked.map((tag) => tag.toLowerCase()))
  const fromOf = (feature: (typeof holding)[number]) => feature.from?.toLowerCase() ?? null
  const placed = at.ranked.flatMap((tag) => [
    tag,
    ...holding.filter((feature) => fromOf(feature) === tag.toLowerCase()).map((each) => each.tag),
  ])
  const rest = holding.filter((feature) => {
    const from = fromOf(feature)
    return from === null || !ranked.has(from)
  })
  return [...placed, ...rest.map((feature) => feature.tag)]
}
