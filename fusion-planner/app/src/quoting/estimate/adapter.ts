import type { PlanIssue, TrimmedFeature } from '@toolpath/plan'
import type { RotatingToolAssembly } from '@toolpath/tool-support'
import type { DfmTimeAdjustment } from '../common/dfm-time'

/*
  Not quoting's module: only the types View program's ported files read, copied verbatim from
  quoting's `estimate/adapter.ts`. That module builds priced
  estimate lines from quoting's server response; the add-in builds its lines from the plan and
  toolpaths files instead (`src/planner/program/program-lines.ts`).

  Also verbatim from quoting, for the rules checker (`common/dfm-flags.ts`):
  `PartEstimateResponse` (its `stock` typed `unknown`: the stock module isn't ported, and nothing
  here reads it), `planCaseOf` and `operationName`.
*/

/**
 * The kernel's synthesized tool for an action — the "syntheticTool" — as the server caches it on the
 * baseline. Only `name/key/kind/diameter/fluteLength` are always present; the rest exist only for the
 * tool kinds that have them (a drill's tip angle, a tap's pitch). `kind` is a tool-head enum
 * (`FlatEndmill`, `BallEndmill`, `DrillBit`, …); lengths are mm.
 */
export interface SyntheticTool {
  name: string
  key: string
  kind: string
  diameter: number
  fluteLength: number
  /** How many flutes it has — used to derive chip load. Absent on a tool from a pre-0.14 plan. */
  fluteCount?: number
  /** How far it reaches below its holder, mm. Absent on a tool from a pre-0.14 plan. */
  stickout?: number
  cornerRadius?: number
  roundingRadius?: number
  tipAngleDeg?: number
  threadPitch?: number
  undercutReach?: number
  /**
   * Made past the part's tool crib, for a pass no tool of its libraries could play (Engine API
   * 1.21, `fallbackTools`): its time is real, but the tool is one the libraries don't allow.
   */
  outsideCrib?: OutsideCrib
  /**
   * The shop's uploaded tool library it came from, as the plan was read: one of its entries became
   * this tool. Absent on a synthesized tool, and on a tool stored before libraries were read.
   */
  library?: ToolLibraryOf
  /**
   * The tool as it is put in the spindle, as the plan states it (Engine API 1.47, `tools`): for a
   * library tool the library's own statement of it — its holder and stickout, its T number, vendor
   * and product — which may differ from the planned numbers above. Those stay what the estimate,
   * the rows and the cut read; this draws the tool in its holder and names what it is. Absent on a
   * tool stored before plans stated it, and on one the plan states none for.
   */
  assembly?: RotatingToolAssembly
}

/** An uploaded tool library a tool came from: its name, and which version, where known. */
export interface ToolLibraryOf {
  name: string
  version: number | null
}

/** Why a tool was made past the crib: the kernel's `Rejection`s for its pass's features, each once. */
export interface OutsideCrib {
  reasons: Array<string>
}

/**
 * What an action runs at, as the Engine resolves it (`PlannedAction.feedSpeed`). Spindle speed in
 * rev/min, cutting feed in mm/min, step depths in mm. Surface speed and chip load are derived from
 * these plus the tool's diameter and flute count.
 */
export interface FeedSpeed {
  spindleSpeed: number
  cuttingFeedRate: number
  stepdown?: number
  stepover?: number
}

/** One action, as `MachiningTimeResponse` reports it. */
export interface PlanAction {
  actionId: string
  idx: number
  /**
   * What kind of pass it is — `WholePartRoughing`, `Finish`. The published contract (1.12.1) still
   * requires it, but the API now answers with {@link PlanAction.intent} in its place, so either may
   * be missing. Read through {@link planCaseOf}.
   */
  planCase?: string
  /** `Rough`, `Finish`: what the API sends where it no longer sends `planCase`. */
  intent?: string
  toolName: string
  /**
   * What this action runs at, or null when its tool carries no feeds for the pass. Absent on a
   * baseline from before the Engine served feeds & speeds — the panel omits the section.
   */
  feedSpeed?: FeedSpeed | null
  /**
   * The action's tool, referenced into {@link PartEstimateResponse.tools} by its plan-scoped key.
   * Absent on a baseline cached before tools were captured — the panel degrades to `toolName` only.
   */
  toolKey?: string | null
  /** Feature tags this action machines. Empty for whole-part roughing and facing. */
  featureTags?: Array<string>
  /**
   * The direction its tool points from, merged in from the plan by the server (Engine API 1.53): its
   * setup's, or in a 3+2 setup one of its tilts. Absent on a baseline cached before, which reads as
   * its setup's.
   */
  direction?: { x: number; y: number; z: number }
  /**
   * Calculated from the cut toolpath's programmed feeds — links and rapids included, tool change
   * excluded — or null where the runner refused the action.
   */
  machiningTime: number | null
  cuttingLength?: number | null
  pathLength?: number | null
}

export interface PlanSetup {
  idx: number
  actions: Array<PlanAction>
  /**
   * The tool direction this setup is machined from, merged in from the plan by the server. Turning
   * the model to face it is what "show me this setup" means to a machinist, so the row carries it.
   */
  direction?: { x: number; y: number; z: number }
  /**
   * Features this setup was meant to machine that no pass in it does, merged in from the plan by
   * the server. Absent on a baseline cached before it was.
   */
  unmachined?: Array<string>
}

/** `MachiningTimeResponse`. Named for what this app does with it rather than for its endpoint. */
export interface PartEstimateResponse {
  /** Where the accepted plan falls short, and why for what it left out (`PlanIssue.features`). */
  issues?: Array<PlanIssue>
  partId: string
  planId: string
  kernelVersion?: string
  totalMachiningTimeSeconds?: number
  setupCount?: number
  actionCount?: number
  /**
   * Actions the runner refused, which contribute nothing to the totals. Nonzero means the
   * machining time covers only part of the plan, so a quote built on it is short — the page says
   * so rather than presenting a partial number as the whole job.
   */
  refusedCount?: number
  /** Engine 1.21 stock envelope, or legacy geometry cached before that release. */
  stock?: unknown
  setups: Array<PlanSetup>
  /**
   * Each distinct tool the plan's actions use, stored once and keyed by its plan-scoped
   * {@link SyntheticTool.key} — actions reference it by that key rather than inlining the spec. Absent
   * on a baseline cached before tools were captured.
   */
  tools?: Record<string, SyntheticTool>
  /**
   * Toolpath's setups grouped into the holds of the part's plan, as the server grouped them: each
   * belongs to the stated setup it came from, so a 3+2 setup is one hold to charge for, however many
   * tilts or setups Toolpath planned it as. Absent, each of Toolpath's setups is a hold of its own.
   */
  holds?: Array<{
    key: string
    name: string
    setupIdxs: Array<number>
    /** The machine it runs on. Absent, its part's: on no machine, or kept before holds named one. */
    machineProfileId?: string
  }>
  /**
   * The features the plan's tags name that the report does not list — what ignored faces or a
   * pinned feature left of a report feature — merged in from the plan by the server. Absent on a
   * baseline cached before it was, which reads as none (`planFeaturesOf`, `rulesTagOf`): its
   * trimmed tags read as gaps until the part is planned again.
   */
  trimmedFeatures?: ReadonlyArray<TrimmedFeature> | null
  /**
   * The region space the plan's indices are in (`planSpec.preparationId`, Engine API 1.41), merged
   * in from the plan by the server: its stock's material-free regions name the report's faces only
   * where the report's `preparationId` is the same (`materialFreeRegions`). Absent from a plan made
   * before, or a baseline cached before it was merged, which leaves none at shape.
   */
  preparationId?: string
  /**
   * What the shop's DFM rules do to a pass's cutting time, by `actionId` — worked out by the server
   * whenever the part is priced and kept with the times, so every price read from them agrees and a
   * locked revision keeps the adjustments it was priced with. See `dfmTimeAdjustments`.
   */
  dfmAdjustments?: Record<string, DfmTimeAdjustment>
  /**
   * Priced without a plan, somebody's way past a part stuck planning (see
   * {@link blankBaseline}): these are not times Toolpath planned for the part as it stands — none
   * at all, or an earlier plan's. Gone once a plan's own times replace the baseline.
   */
  withoutPlan?: true
}

/**
 * What kind of pass an action is: its `planCase`, or the `intent` the API has started sending in its
 * place — or plain "Operation" when it says neither, rather than failing the whole estimate over a
 * name.
 */
export const planCaseOf = (action: { planCase?: string; intent?: string }): string =>
  [action.planCase, action.intent].find((name) => name !== undefined && name !== '') ?? 'Operation'

/** `WholePartRoughing` → `Whole part roughing`: a name in sentence case, not a symbol. */
const humanize = (planCase: string): string => {
  const words = planCase
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** What kind of pass an action is, as every page names it: `Adaptive rough`, `Finish wall`. */
export const operationName = (action: { planCase?: string; intent?: string }): string =>
  humanize(planCaseOf(action))

/** The setup a setup row stands for, or a hold's first, by Toolpath's `idx`; null for any other row. */
export const setupIdxOfKey = (sourceKey: string): number | null => {
  const match = /^(?:setup|hold):(\d+)$/.exec(sourceKey)
  return match ? Number(match[1]) : null
}
