import type { FeatureSheets } from '@toolpath/dfm/model'
import type { PlanIssue, TrimmedFeature } from '@toolpath/plan'
import {
  dfmFlags,
  type DfmFlag,
  type FeatureGeometry,
  type GeometryFeature,
} from '../quoting/common/dfm-flags'
import type { DfmRuleRef } from '../quoting/common/dfm-rule-sets'
import type {
  PartEstimateResponse,
  PlanAction,
  PlanSetup,
  SyntheticTool,
} from '../quoting/estimate/adapter'
import { toolpathActionsByKey } from './operations'
import { toolOf, type ProgramPlanInput, type ProgramToolpaths } from './program/program-lines'

/*
  Checking a plan against the rule set chosen in Settings, in the palette. Quoting checks on its
  server, when a part is priced (`server/lib/part-dfm.ts`), with `dfmFlags` from its
  `common/dfm-flags.ts`, ported here unchanged; this builds what that reads from what the add-in
  keeps of the part:
  - the times (`PartEstimateResponse`): the plan's setups and actions, their tools as Review reads
    them (`toolOf`, outside the crib included), and each action's time from its toolpaths;
  - the geometry (`FeatureGeometry`): the report's features and faces with their datasheets' sheets,
    as quoting's server reads them (`getFeatureGeometry`, `server/lib/engine.ts`).
  With no rules chosen nothing is checked: Review shows what nothing machines on its own.
*/

/** The parts of the plan a check reads, beyond Review's. */
export interface CheckPlanInput extends ProgramPlanInput {
  planId?: string
  issues?: Array<PlanIssue>
  trimmedFeatures?: ReadonlyArray<TrimmedFeature> | null
}

type RawAction = ProgramPlanInput['setups'][number]['actions'][number]

/** The plan's times as quoting's server keeps them, from the plan and its toolpaths. */
export const checkTimes = (
  plan: CheckPlanInput,
  toolpaths: ProgramToolpaths | null,
  libraryNames: ReadonlyArray<string>,
  partId: string,
): PartEstimateResponse => {
  const timed = toolpathActionsByKey(toolpaths)
  const tools: Record<string, SyntheticTool> = {}
  const actionOf = (setupIdx: number, action: RawAction): PlanAction => {
    const path = timed.get(`${setupIdx}:${action.idx}`)
    const tool = toolOf(action, plan, libraryNames)
    if (tool) {
      tools[tool.key] = tool
    }
    return {
      actionId: action.actionId ?? path?.actionId ?? `${setupIdx}:${action.idx}`,
      idx: action.idx,
      ...(action.planCase ? { planCase: action.planCase } : {}),
      ...(action.intent ? { intent: action.intent } : {}),
      toolName: action.toolName ?? '',
      toolKey: tool?.key ?? null,
      featureTags: [...(action.featureTags ?? [])],
      feedSpeed: action.feedSpeed ?? null,
      machiningTime:
        typeof path?.machiningTime === 'number' && !path.refusedReason ? path.machiningTime : null,
      cuttingLength: path?.cuttingLength ?? null,
      pathLength: path?.pathLength ?? null,
    }
  }
  const setups: Array<PlanSetup> = [...plan.setups]
    .sort((a, b) => a.idx - b.idx)
    .map((setup) => ({
      idx: setup.idx,
      actions: setup.actions.map((action) => actionOf(setup.idx, action)),
      ...(setup.direction ? { direction: setup.direction } : {}),
      ...(setup.unmachined ? { unmachined: [...setup.unmachined] } : {}),
    }))
  return {
    partId,
    planId: plan.planId ?? '',
    setups,
    tools,
    ...(plan.issues ? { issues: plan.issues } : {}),
    trimmedFeatures: plan.trimmedFeatures ?? null,
  }
}

const isVec3 = (value: unknown): value is { x: number; y: number; z: number } => {
  const v = value as { x?: unknown; y?: unknown; z?: unknown } | null
  return typeof v?.x === 'number' && typeof v.y === 'number' && typeof v.z === 'number'
}

const records = (value: unknown): Array<Record<string, unknown>> =>
  Array.isArray(value)
    ? value.filter(
        (each): each is Record<string, unknown> => typeof each === 'object' && each !== null,
      )
    : []

/**
 * The part's features and faces as the rules measure them: the report's, each feature with its
 * datasheet's sheet (by lower-cased tag) where one is kept. Without sheets the rules that need
 * them read nothing, as quoting's do for a part whose datasheets it couldn't read.
 */
export const checkGeometry = (report: unknown, sheets: FeatureSheets | null): FeatureGeometry => {
  const read = (report ?? {}) as Record<string, unknown>
  const features = records(read.features).flatMap((feature): Array<GeometryFeature> => {
    const { featureTag, featureId, featureType, machiningDirection, regionIdxs } = feature
    return typeof featureTag === 'string' && isVec3(machiningDirection)
      ? [
          {
            tag: featureTag,
            ...(typeof featureId === 'string' ? { featureId } : {}),
            featureType: typeof featureType === 'string' ? featureType : 'feature',
            machiningDirection,
            regionIdxs: Array.isArray(regionIdxs)
              ? regionIdxs.filter((idx): idx is number => typeof idx === 'number')
              : [],
          },
        ]
      : []
  })
  const regions = records(read.regions).flatMap(({ idx, area, shapeKind }) =>
    typeof idx === 'number' && typeof area === 'number'
      ? [{ idx, area, shapeKind: typeof shapeKind === 'string' ? shapeKind : '' }]
      : [],
  )
  return {
    features,
    sheets: { ...(sheets ?? {}) },
    regions,
    ...(typeof read.reportId === 'string' ? { reportId: read.reportId } : {}),
    preparationId: typeof read.preparationId === 'string' ? read.preparationId : null,
  }
}

/**
 * What the plan breaks of the rules, worst first, as quoting lists it: with what nothing machines
 * (`notMachined`, as Review's coverage finds it). No rules: none at all.
 */
export const ruleFlags = (
  times: PartEstimateResponse,
  geometry: FeatureGeometry,
  rules: ReadonlyArray<DfmRuleRef>,
  notMachined: ReadonlyArray<string>,
): Array<DfmFlag> => (rules.length === 0 ? [] : dfmFlags(times, geometry, rules, { notMachined }))
