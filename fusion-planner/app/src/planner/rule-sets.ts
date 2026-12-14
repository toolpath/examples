import { newRuleId, parseRuleSetFile, serializeRuleSet } from '@toolpath/rules'
import {
  STANDARD_RULE_SET,
  parseDfmRules,
  rulesFor,
  vocabularyFor,
  type DfmRule,
  type DfmRuleRef,
} from '../quoting/common/dfm-rule-sets'

/*
  The user's rule sets: made and kept in the add-in, on this computer, starting
  from Toolpath's standard set (quoting's "Standard checks"); imported from and exported to
  `@toolpath/rules` files. A part checks the one set Settings chose against its plan, or none
  (the default). A rule is quoting's (`DfmRule`), so its checker reads it as it is: on or off, for
  every material (the add-in has no shop materials), with no time adjustment (no estimates here).
*/

export interface RuleSet {
  id: string
  name: string
  rules: Array<DfmRule>
}

/** Toolpath's standard set, as a user starts with it. */
export const STANDARD_SET_ID = 'standard'

export const standardSet = (): RuleSet => ({
  id: STANDARD_SET_ID,
  name: STANDARD_RULE_SET.name,
  rules: STANDARD_RULE_SET.rules.map((rule) => ({ ...rule })),
})

/** Every kind of rule the add-in checks: features, tools and operations. */
const VOCABULARIES = [vocabularyFor('feature'), vocabularyFor('tool'), vocabularyFor('operation')]

/** A new set's id: never one of these. */
const newSetId = (sets: ReadonlyArray<RuleSet>): string => {
  let id = `set-${newRuleId()}`
  while (sets.some((set) => set.id === id)) {
    id = `set-${newRuleId()}`
  }
  return id
}

/**
 * The sets as kept (`rule_sets`): read through quoting's checks, a set whose rules can't be read
 * left out. None kept yet (null): Toolpath's standard set. An empty list is the user's, and stays
 * empty.
 */
export const keptSets = (kept: unknown): Array<RuleSet> => {
  if (!Array.isArray(kept)) {
    return [standardSet()]
  }
  const sets: Array<RuleSet> = []
  for (const entry of kept) {
    const set = entry as Partial<RuleSet> | null
    if (
      !set ||
      typeof set.id !== 'string' ||
      typeof set.name !== 'string' ||
      sets.some((s) => s.id === set.id)
    ) {
      continue
    }
    const rules = parseDfmRules(set.rules)
    if (typeof rules !== 'string') {
      sets.push({ id: set.id, name: set.name, rules })
    }
  }
  return sets
}

/** A name not yet taken: "Standard checks copy", "Standard checks copy 2". */
export const freeName = (wanted: string, sets: ReadonlyArray<RuleSet>): string => {
  const taken = new Set(sets.map((set) => set.name.trim().toLowerCase()))
  if (!taken.has(wanted.trim().toLowerCase())) {
    return wanted
  }
  for (let n = 2; ; n += 1) {
    const name = `${wanted} ${n}`
    if (!taken.has(name.toLowerCase())) {
      return name
    }
  }
}

/** A new, empty set, last. */
export const addedSet = (sets: ReadonlyArray<RuleSet>): RuleSet => ({
  id: newSetId(sets),
  name: freeName('New rules', sets),
  rules: [],
})

/** A copy of a set, its rules under new ids. */
export const copiedSet = (set: RuleSet, sets: ReadonlyArray<RuleSet>): RuleSet => ({
  id: newSetId(sets),
  name: freeName(`${set.name} copy`, sets),
  rules: set.rules.map((rule) => ({ ...rule, id: newRuleId() })),
})

/** The set a file holds, as a new set: named as the file names it, else by the file's own name. */
export const importedSet = (
  file: { name: string; text: string },
  sets: ReadonlyArray<RuleSet>,
): { set: RuleSet; skipped: number } | { error: string } => {
  const read = parseRuleSetFile(file.text, VOCABULARIES)
  if ('error' in read) {
    return { error: read.error }
  }
  // Quoting's own fields at their starting values, and the rules checked as quoting checks them.
  const rules = parseDfmRules(
    read.rules.map((rule) => ({ ...rule, enabled: true, materialIds: [] })),
  )
  if (typeof rules === 'string') {
    return { error: rules }
  }
  const named = read.name?.trim() || file.name.replace(/\.json$/i, '').trim() || 'Imported rules'
  return { set: { id: newSetId(sets), name: freeName(named, sets), rules }, skipped: read.skipped }
}

/** A set as a rule-set file: its text and the file name it is offered under. */
export const exportedSet = (set: RuleSet): { fileName: string; text: string } => ({
  fileName: `${
    set.name
      .replace(/[/\\:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Rules'
  }.json`,
  text: serializeRuleSet(set.rules, { name: set.name }),
})

/** The set chosen, where it still exists; none chosen, or deleted since, is none. */
export const chosenSet = (
  sets: ReadonlyArray<RuleSet>,
  id: string | null | undefined,
): RuleSet | null => (id ? sets.find((set) => set.id === id) : undefined) ?? null

/** The rules a part is checked against: the chosen set's that are on. None chosen: none. */
export const rulesChecked = (
  sets: ReadonlyArray<RuleSet>,
  id: string | null | undefined,
): Array<DfmRuleRef> => {
  const set = chosenSet(sets, id)
  return set ? rulesFor([set], null) : []
}
