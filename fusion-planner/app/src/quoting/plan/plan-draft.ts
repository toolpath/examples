import type { Constraints } from '@toolpath/plan'
import type { PlanStock, ToolCrib } from '@toolpath/quoting/inputs'
import type { HoleSplit } from '../common/hole-splits'

/*
  This app's plan draft: plan mode's constraints (`@toolpath/plan`), and what the app keeps beside
  them on each part — the inputs held with them until Apply, and how the draft was saved.
  `applyDraftAction` from `@toolpath/plan` takes this draft and hands these fields back as they were.
*/

/**
 * The plan's inputs as held with the constraints: what the part is cut from, on, with and out of.
 * Held on the Plan page until Apply, as the constraints are; the part's row is where they are kept.
 */
export interface PartInputsHeld {
  materialId: string | null
  machineProfileId: string | null
  toolCrib: ToolCrib
  /**
   * The machining stock asked for — a policy, or a body of the part's file (`BodyStock`) — and the
   * automatic profile it was copied from, if any.
   */
  stock: { policy: PlanStock | null; profileId: string | null }
  /**
   * The DFM rule sets the part is checked against, sorted; none is every set.
   * Held and applied with the rest, but not planned from: it changes no fingerprint.
   */
  dfmRuleSetIds: Array<string>
  /**
   * The process the inputs were last started from, picked in Plan Part or at upload; null for none.
   * Provenance only: held and applied with the rest, never planned from — it changes no fingerprint.
   */
  processId: string | null
}

export interface PlanDraft extends Constraints {
  /** The kernel whose tags the assignments name; null until something is assigned. */
  kernelVersion: string | null
  /** When somebody last changed it; null before the first save. */
  editedAt: string | null
  /** How many times it has been saved: a save names the version it edits (0 before the first). */
  version: number
  /**
   * Changed since the part's times were planned: its setups are not the plan Toolpath last made.
   * Until the edits are applied, everything priced from those times is out of date.
   */
  changed: boolean
  /** The part's inputs as applied: its material, machine, tool crib and stock. */
  inputs: PartInputsHeld
  /** Holes taken out of their group by hand: the page's grouping only, never sent. */
  holeSplits: Array<HoleSplit>
}

/**
 * What an edit changes, and undo puts back: the constraints, the part's inputs as held, and the
 * holes taken out of their groups.
 */
export type Intent = Constraints & Pick<PlanDraft, 'inputs' | 'holeSplits'>
