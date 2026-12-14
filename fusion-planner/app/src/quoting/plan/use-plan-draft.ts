// Replaces quoting's plan/use-plan-draft.ts (server drafts, assemblies, quotes). This add-in keeps
// the draft locally: see src/planner/use-local-draft.ts. Only the contract the ported region
// session names lives here.
import type { DraftFacts } from '@toolpath/plan'
import type { Intent } from './plan-draft'

/**
 * What an action came to: why it was refused, in words, or the plan before and after it, and what
 * it did.
 */
export type EditPlanResult =
  | { refused: string }
  | { before: Intent; after: Intent; facts: DraftFacts }
