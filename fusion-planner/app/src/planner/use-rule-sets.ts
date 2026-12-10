import { useCallback, useSyncExternalStore } from 'react'
import { backend } from '../backend/backend'
import { log } from '../backend/diagnostics'
import { keptSets, type RuleSet } from './rule-sets'

/*
  The user's rule sets, one copy for the palette: read from this computer once a palette session
  (`rule_sets`), and each change kept at once, whole (`save_rule_sets`). Settings edits them; Review
  checks the plan against the one chosen.
*/

interface Store {
  sets: Array<RuleSet> | null
  /** Why the sets couldn't be read or kept, until the next change is kept. */
  problem: string | null
}

let store: Store = { sets: null, problem: null }
let reading: Promise<void> | null = null
const listeners = new Set<() => void>()

const set = (next: Store) => {
  store = next
  listeners.forEach((listener) => listener())
}

const read = () => {
  // A call that throws reads as one refused: the standard set, and why.
  reading ??= Promise.resolve()
    .then(() => backend.ruleSets())
    .then(
      (kept) => set({ sets: keptSets(kept), problem: null }),
      (e: Error) => {
        // The standard set to check with, though the user's own couldn't be read: nothing is kept
        // over them until a change is made.
        log('error', `rule sets not read: ${e.message}`)
        set({ sets: keptSets(null), problem: `Your rule sets couldn’t be read: ${e.message}` })
      },
    )
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  read()
  return () => listeners.delete(listener)
}

/** The sets as they now stand (null while read), and `save` to change them. */
export const useRuleSets = (): Store & { save: (sets: Array<RuleSet>) => void } => {
  const current = useSyncExternalStore(subscribe, () => store)
  const save = useCallback((sets: Array<RuleSet>) => {
    set({ sets, problem: null })
    backend.saveRuleSets(sets).catch((e: Error) => {
      log('error', `rule sets not kept: ${e.message}`)
      set({ ...store, problem: `Your rule sets couldn’t be kept: ${e.message}` })
    })
  }, [])
  return { ...current, save }
}

/** For tests: forget the sets read, so the next hook reads them again. */
export const resetRuleSets = () => {
  store = { sets: null, problem: null }
  reading = null
}
