/*
  Not quoting's module: only the line types, copied verbatim from quoting's `estimate/types.ts`,
  so the ported View program files that name them resolve. The
  rest of that module (settings, totals, the stored state) is the estimate's pricing, which the
  add-in has none of: its lines are built by `src/planner/program/program-lines.ts`.
*/

/** How a line's money is arrived at. */
type LineValueMode = 'price' | 'duration' | 'weight'

/** Whether a line is charged for each part made, or once for the whole quote. */
type LineTotalScope = 'perPart' | 'quote'

type LineType = 'part' | 'group' | 'setup' | 'material' | 'action' | 'generic'

/** A line as the analysis produced it, before anybody touched it. */
interface BaselineLine {
  /**
   * Stable identity for the line across re-analyses — `setup:1`, `action:setup_1:3`. Patches are
   * keyed by it, so it must be derived from what the line *is*, never from its position.
   */
  sourceKey: string
  type: LineType
  enabled: boolean
  name: string
  durationSeconds: number | null
  quantity: number
  ratePerHour: number | null
  unitPrice: number | null
  valueMode: LineValueMode
  totalScope: LineTotalScope
  sortOrder: number
  parentSourceKey: string | null
  metadata?: Record<string, unknown>
}

/** The fields a person can override on a line. Presence is the override; absence is inherit. */
export interface LinePatch {
  enabled?: boolean
  name?: string
  durationSeconds?: number | null
  quantity?: number
  ratePerHour?: number | null
  unitPrice?: number | null
  total?: number | null
  valueMode?: LineValueMode
  totalScope?: LineTotalScope
  /** The row a hand-added line sits under. An analysis line sits where the analysis puts it. */
  parentSourceKey?: string | null
  /** Where a moved analysis line sorts among its siblings. Never set on a hand-added line. */
  sortOrder?: number
}

/** A line as the table shows it: baseline, patch applied, rolled up, totalled. */
export interface ResolvedLine extends BaselineLine {
  patch: LinePatch
  /** Which fields the person overrode — what the UI marks as edited and can reset. */
  overriddenFields: Array<keyof LinePatch>
  total: number
  isUserCreated: boolean
}
