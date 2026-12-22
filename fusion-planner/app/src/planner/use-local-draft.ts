import type { DraftAction, DraftDefaults, DraftFacts, PlanRules } from '@toolpath/plan'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { backend } from '../backend/backend'
import { log } from '../backend/diagnostics'
import type { HoleSplit } from '../quoting/common/hole-splits'
import {
  intentOf,
  type IntentEvent,
  type IntentSession,
  quotingPlan,
} from '../quoting/plan/intent-session'
import type { Intent, PartInputsHeld, PlanDraft } from '../quoting/plan/plan-draft'
import { NO_DEFAULTS } from '../quoting/plan/part-rules'
import { refusalText } from '../quoting/plan/plan-words'
import type { EditPlanResult } from '../quoting/plan/use-plan-draft'
import type { Workholding } from './engine-defaults'
import { applyIntent, parseStoredDraft, type SetupMode, type StoredDraft } from './local-draft'

/*
  The Plan page's draft, held in the palette and kept with the part's cache (`draft.json`): quoting's
  `usePlanDraft` without a server. Edits go through the plan session (`quotingPlan`) — Undo, Redo,
  Discard — and are written a moment after the last (Settings reads the part's inputs from what is
  written; Plan opens fresh: `freshDraft`). Apply makes them the saved draft, which a plan is then
  requested from.
*/

const NO_PART: PlanRules = { kernel: null, regionsOf: () => [], defaults: NO_DEFAULTS }

const NO_FACTS: DraftFacts = { replaced: [], unmarked: [], unassigned: [], added: false }

/** How long after the last edit the edits are written. */
const STORE_MS = 400

interface Held {
  saved: PlanDraft
  session: IntentSession
  setupMode: SetupMode | null
  stock: StockBody | null
  leftOutSetups: Array<string>
  workholding: Workholding | null
  ruleSetId: string | null
}

type StockBody = NonNullable<StoredDraft['stock']>

export interface EditOptions {
  /** Edits with the same key, one after another, are one step for Undo. */
  coalesce?: string
  /** The name of the machine a `setMachine` chooses: its refusal names it. */
  machine?: string
}

/** An edit's `coalesce` run, as a session event carries it: left out where there is none. */
const coalesceOf = ({ coalesce }: EditOptions): { coalesce?: string } =>
  coalesce === undefined ? {} : { coalesce }

export interface LocalDraft {
  /** The draft as edited, with the saved draft's stamps. */
  draft: PlanDraft
  /** The draft as applied. */
  saved: Intent
  savedDraft: PlanDraft
  unsaved: boolean
  canUndo: boolean
  canRedo: boolean
  /**
   * The `coalesce` key of the run of edits Undo now takes back whole; null for none. Any other
   * edit, an Undo or a Redo ends the run.
   */
  editRun: string | null
  editPlan: (
    action: DraftAction | ((draft: PlanDraft) => DraftAction),
    options?: EditOptions,
  ) => EditPlanResult | null
  editInputs: (inputs: PartInputsHeld, options?: EditOptions) => boolean
  editHoleSplits: (
    change: (splits: ReadonlyArray<HoleSplit>) => Array<HoleSplit>,
    options?: EditOptions,
  ) => boolean
  undo: () => void
  redo: () => void
  discard: () => void
  /** Make the edits the saved draft (one version on) and keep it; answers the draft applied. */
  apply: (kernel: string | null) => Promise<PlanDraft>
  /** Where generated CAM goes, as chosen; null where never chosen. Not an edit: no Undo. */
  setupMode: SetupMode | null
  setSetupMode: (mode: SetupMode) => void
  /** The stock body picked in Settings; null for Toolpath's automatic stock. Not an edit: no Undo. */
  stock: StockBody | null
  setStock: (stock: StockBody | null) => void
  /** Ids of the user's setups unticked in Settings. Not an edit: no Undo. */
  leftOutSetups: Array<string>
  setLeftOutSetups: (ids: Array<string>) => void
  /** How Toolpath holds the part in setups it creates; null where never chosen. Not an edit: no Undo. */
  workholding: Workholding | null
  setWorkholding: (workholding: Workholding) => void
  /** The rule set Review checks against; null for none. Not part of the plan: changing it plans nothing. */
  ruleSetId: string | null
  setRuleSetId: (id: string | null) => void
}

/**
 * The draft of part `key`, from what its cache keeps (`stored`, `draft.json` as read), edited by the
 * part's `rules` (null while its model is read: then only its inputs are edited). A setup added
 * first is made with `defaultsFor` the draft's inputs as they stand (`PlanRules.defaults`), read as
 * each edit is made; left out, the rules' own.
 */
export const useLocalDraft = (
  key: string,
  stored: unknown,
  rules: PlanRules | null,
  defaultsFor?: (inputs: PartInputsHeld) => DraftDefaults,
): LocalDraft => {
  const [held, setHeldState] = useState<Held>(() => {
    const kept = parseStoredDraft(stored)
    return {
      saved: kept.saved,
      session: quotingPlan.start(kept.saved, kept.edits),
      setupMode: kept.setupMode ?? null,
      stock: kept.stock ?? null,
      leftOutSetups: kept.leftOutSetups ?? [],
      workholding: kept.workholding ?? null,
      ruleSetId: kept.ruleSetId ?? null,
    }
  })
  /** The draft as the last edit left it, before React has drawn it. */
  const latest = useRef(held)
  const setHeld = useCallback((next: Held) => {
    latest.current = next
    setHeldState(next)
  }, [])
  const rulesNow = useRef(rules)
  rulesNow.current = rules
  const defaultsNow = useRef(defaultsFor)
  defaultsNow.current = defaultsFor

  const unsaved = quotingPlan.hasEdits(held.session)

  /** The write not made yet: made at once as the page goes away. */
  const pending = useRef<(() => void) | null>(null)
  useEffect(() => {
    const write = () => {
      pending.current = null
      const kept: StoredDraft = {
        saved: held.saved,
        edits: unsaved ? held.session.draft : null,
        setupMode: held.setupMode,
        stock: held.stock,
        leftOutSetups: held.leftOutSetups,
        workholding: held.workholding,
        ruleSetId: held.ruleSetId,
      }
      backend.saveDraft(key, kept).catch((e: Error) => log('error', `draft not kept: ${e.message}`))
    }
    pending.current = write
    const timer = setTimeout(() => pending.current?.(), STORE_MS)
    return () => clearTimeout(timer)
  }, [key, held, unsaved])
  useEffect(() => {
    const flush = () => pending.current?.()
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [key])

  /** The session moved on by `event`; null where nothing could be (a plan edit with no rules yet). */
  const send = useCallback(
    (event: IntentEvent): Held | null => {
      const current = latest.current
      const partRules = rulesNow.current
      if (!partRules && event.type === 'action') {
        return null
      }
      const defaults = defaultsNow.current?.(current.session.draft.inputs)
      const withDefaults = partRules && defaults ? { ...partRules, defaults } : partRules
      const session = quotingPlan.update(current.session, event, withDefaults ?? NO_PART)
      const next = { ...current, session }
      if (session.draft !== current.session.draft) {
        setHeld(next)
      }
      return next
    },
    [setHeld],
  )

  const editPlan = useCallback(
    (
      action: DraftAction | ((draft: PlanDraft) => DraftAction),
      options: EditOptions = {},
    ): EditPlanResult | null => {
      const current = latest.current
      const before = current.session.draft
      const chosen = typeof action === 'function' ? action({ ...current.saved, ...before }) : action
      const next = send({ type: 'action', action: chosen, ...coalesceOf(options) })
      if (!next) {
        return null
      }
      const { session } = next
      return session.refused !== null
        ? {
            refused: refusalText(session.refused, {
              machine: options.machine,
              setups: before.setups,
              maxTiltOf: rulesNow.current?.maxTiltOf,
            }),
          }
        : { before, after: session.draft, facts: session.facts ?? NO_FACTS }
    },
    [send],
  )

  const editInputs = useCallback(
    (inputs: PartInputsHeld, options: EditOptions = {}) =>
      send({ type: 'editFields', change: () => ({ inputs }), ...coalesceOf(options) }) !== null,
    [send],
  )

  const editHoleSplits = useCallback(
    (change: (splits: ReadonlyArray<HoleSplit>) => Array<HoleSplit>, options: EditOptions = {}) =>
      send({
        type: 'editFields',
        change: (draft) => ({ holeSplits: change(draft.holeSplits) }),
        ...coalesceOf(options),
      }) !== null,
    [send],
  )

  const setSetupMode = useCallback(
    (setupMode: SetupMode) => setHeld({ ...latest.current, setupMode }),
    [setHeld],
  )
  const setStock = useCallback(
    (stock: StockBody | null) => setHeld({ ...latest.current, stock }),
    [setHeld],
  )
  const setLeftOutSetups = useCallback(
    (leftOutSetups: Array<string>) => setHeld({ ...latest.current, leftOutSetups }),
    [setHeld],
  )
  const setWorkholding = useCallback(
    (workholding: Workholding) => setHeld({ ...latest.current, workholding }),
    [setHeld],
  )

  const setRuleSetId = useCallback(
    (ruleSetId: string | null) => setHeld({ ...latest.current, ruleSetId }),
    [setHeld],
  )

  const undo = useCallback(() => void send({ type: 'undo' }), [send])
  const redo = useCallback(() => void send({ type: 'redo' }), [send])
  const discard = useCallback(() => void send({ type: 'discard' }), [send])

  const apply = useCallback(
    async (kernel: string | null) => {
      const current = latest.current
      const saved = applyIntent(current.saved, current.session.draft, kernel)
      const session = quotingPlan.update(
        current.session,
        { type: 'saved', sent: intentOf(saved), version: saved.version },
        rulesNow.current ?? NO_PART,
      )
      const next = { ...current, saved, session }
      setHeld(next)
      pending.current = null
      await backend.saveDraft(key, {
        saved,
        edits: null,
        setupMode: current.setupMode,
        stock: current.stock,
        leftOutSetups: current.leftOutSetups,
        workholding: current.workholding,
        ruleSetId: current.ruleSetId,
      } satisfies StoredDraft)
      return saved
    },
    [key, setHeld],
  )

  return useMemo(
    (): LocalDraft => ({
      draft: { ...held.saved, ...held.session.draft },
      saved: intentOf(held.saved),
      savedDraft: held.saved,
      unsaved,
      canUndo: held.session.past.length > 0,
      canRedo: held.session.future.length > 0,
      editRun: held.session.coalescing?.key ?? null,
      editPlan,
      editInputs,
      editHoleSplits,
      undo,
      redo,
      discard,
      apply,
      setupMode: held.setupMode,
      setSetupMode,
      stock: held.stock,
      setStock,
      leftOutSetups: held.leftOutSetups,
      setLeftOutSetups,
      workholding: held.workholding,
      setWorkholding,
      ruleSetId: held.ruleSetId,
      setRuleSetId,
    }),
    [
      held,
      unsaved,
      editPlan,
      editInputs,
      editHoleSplits,
      undo,
      redo,
      discard,
      apply,
      setSetupMode,
      setStock,
      setLeftOutSetups,
      setWorkholding,
      setRuleSetId,
    ],
  )
}
