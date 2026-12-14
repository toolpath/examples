import {
  planSpecOf,
  type SpecFeature,
  staleCustomOf,
  staleThreadsOf,
  withGroups,
} from '@toolpath/plan'
import { REGION_PLAN_REFUSALS } from '@toolpath/quoting/inputs'
import { type DraftRow, type PlanInputs, planInputsOf, stockSent } from '@toolpath/quoting/pipeline'

import type { Intent } from '../quoting/plan/plan-draft'
import {
  DEFAULT_IMPLICIT_LIBRARY,
  DEFAULT_MACHINE,
  DEFAULT_MATERIAL,
  DEFAULT_STOCK,
  DEFAULT_WORKHOLDING,
  KERNEL_MATERIALS,
  type KernelMaterial,
  libraryName,
  type MachineSent,
  TOOLPATH_DEFAULT_TOOLS,
  type Workholding,
} from './engine-defaults'

/*
  The body of a new plan (`POST /v1/parts/{id}/plans`) from the draft as applied: the rules of
  quoting's server (`optionsOf` in part-pipeline.ts), here in the palette, since the add-in has no
  server. Custom features, ignored faces, folders Toolpath may not add to and threads are stated by
  region as a plan spec, numbered by the part's analysis (`preparationId`); pins alone go as
  `setupPlan`, which Toolpath resolves on the analysis it plans from. Nothing stated at all, the
  part is planned by Toolpath alone.
*/

/** The analysis the part's regions are numbered by: its report's. */
export interface RegionAnalysis {
  preparationId: string | null
  kernelVersion: string | null
  features: ReadonlyArray<SpecFeature>
}

type PlanRequest = Record<string, unknown>

type PlanRequestResult = { request: PlanRequest } | { refused: string }

/** Whether the inputs state anything only a plan spec, numbered by an analysis, can say. */
const statesByRegion = (inputs: PlanInputs): boolean =>
  Boolean(inputs.custom) ||
  inputs.done !== null ||
  Boolean(inputs.additionalDirections) ||
  Boolean(inputs.threads)

const materialOf = (id: string | null): KernelMaterial =>
  (KERNEL_MATERIALS as ReadonlyArray<string>).includes(id ?? '')
    ? (id as KernelMaterial)
    : DEFAULT_MATERIAL

/** The Fusion libraries a crib names, in its order: what the add-in uploads before it plans. */
export const fusionLibrariesOf = (
  crib: Intent['inputs']['toolCrib'],
): Array<{ url: string; name: string }> =>
  crib
    .filter((entry) => entry.kind === 'explicit')
    .map((entry) => ({ url: entry.id, name: libraryName(entry.id) }))

/**
 * The crib as Toolpath takes it, in its order, the rank it is tried in: Toolpath's default tools
 * where it names them, each Fusion library by its URL (the add-in uploads it and names it by
 * Toolpath's id instead: `with_libraries`). A crib naming nothing plans with the default tools.
 */
const cribOf = (crib: Intent['inputs']['toolCrib']): Array<unknown> => {
  const sent = crib.flatMap((entry): Array<unknown> => {
    if (entry.kind === 'explicit') {
      return [{ kind: 'fusion', url: entry.id, name: libraryName(entry.id) }]
    }
    return entry.id === TOOLPATH_DEFAULT_TOOLS ? [DEFAULT_IMPLICIT_LIBRARY] : []
  })
  return sent.length > 0 ? sent : [DEFAULT_IMPLICIT_LIBRARY]
}

/**
 * The plan request for `draft` — its constraints and inputs as applied — on the part's analysis.
 * `kernelVersion` is the kernel the draft's assignments name. Refused, with why, where a plan
 * stated by region would name other faces than the person picked, or say less than they did.
 */
export const planRequestOf = (
  draft: Intent & { kernelVersion: string | null },
  analysis: RegionAnalysis,
  {
    machine = DEFAULT_MACHINE,
    workholding = DEFAULT_WORKHOLDING,
  }: { machine?: MachineSent; workholding?: Workholding } = {},
): PlanRequestResult => {
  const row: DraftRow = {
    setups: draft.setups,
    doneRegions: draft.done,
    doneKernelVersion: draft.doneKernel,
    kernelVersion: draft.kernelVersion,
    additionalDirections: draft.additionalDirections ?? null,
    threads: draft.threads ?? [],
  }
  const part = {
    machiningStock: draft.inputs.stock.policy,
    materialId: draft.inputs.materialId,
    machineProfileId: draft.inputs.machineProfileId,
    toolCrib: draft.inputs.toolCrib,
  }
  const inputs = planInputsOf(part, row)
  const stock = stockSent(part, row)
  if (typeof stock === 'string') {
    return { refused: stock }
  }
  const toolCrib = cribOf(draft.inputs.toolCrib)
  const base: PlanRequest = {
    material: materialOf(draft.inputs.materialId),
    toolCrib,
    machine,
    stock: stock ?? DEFAULT_STOCK,
    workholding,
    fallbackTools: true,
  }
  if (statesByRegion(inputs)) {
    // Only a plan spec says these: sent as `setupPlan`, they would quietly be left out.
    const specOnly =
      Boolean(inputs.custom) || Boolean(inputs.additionalDirections) || Boolean(inputs.threads)
    const { preparationId } = analysis
    if (preparationId) {
      if (
        inputs.done &&
        analysis.kernelVersion &&
        inputs.done.kernelVersion &&
        inputs.done.kernelVersion !== analysis.kernelVersion
      ) {
        return { refused: REGION_PLAN_REFUSALS.staleIgnored }
      }
      const setups = withGroups(draft.setups)
      if (staleCustomOf(setups, preparationId).length > 0) {
        return { refused: REGION_PLAN_REFUSALS.staleCustom }
      }
      if (staleThreadsOf(draft.threads, preparationId).length > 0) {
        return { refused: REGION_PLAN_REFUSALS.staleThreads }
      }
      const { spec, unstated, tooManyRegions } = planSpecOf(
        {
          setups,
          done: [...draft.done],
          additionalDirections: draft.additionalDirections,
          threads: draft.threads ? [...draft.threads] : [],
        },
        preparationId,
        analysis.features,
      )
      // A pin the report doesn't have can't be stated by its regions: left out, the plan would
      // quietly drop it.
      if (unstated.length > 0) {
        return { refused: REGION_PLAN_REFUSALS.unstatedPins }
      }
      if (tooManyRegions) {
        return { refused: REGION_PLAN_REFUSALS.tooManyRegions }
      }
      return { request: { ...base, planSpec: spec } }
    }
    if (specOnly) {
      return { refused: REGION_PLAN_REFUSALS.notAnalyzedByRegion }
    }
  }
  return {
    request: {
      ...base,
      ...(inputs.statement ? { setupPlan: inputs.statement } : {}),
      ...(inputs.done ? { doneRegions: inputs.done } : {}),
    },
  }
}

/** The report's features as a plan spec reads them; none from a report that lists none. */
export const specFeaturesOf = (report: unknown): Array<SpecFeature> => {
  const features = (report as { features?: unknown } | null)?.features
  return Array.isArray(features) ? (features as Array<SpecFeature>) : []
}
