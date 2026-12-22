import {
  type DirectionsKnown,
  type DraftDefaults,
  type EnginePlan,
  type HoleShape,
  featureRow,
  featureTypeLabel,
  type PlanDetailsPart,
  type PlanDirection,
  type PlanPart,
  type PlanRules,
  tagKey,
  trimmedByTag,
} from '@toolpath/plan'
import { featureProfile, type FeatureProfile, type FeatureSheets } from '@toolpath/dfm/model'
import { formatLength, type Units } from '@toolpath/quoting/units'
import { directionIndexOf, type PartModel, type PartModelFeature } from '@toolpath/viewer'
import { normalizePartReport } from '@toolpath/viewer/engine'

import { holeShapeOf } from '../quoting/common/hole-names'
import { discoveredDirectionsIn, plannableDirections } from '../quoting/common/part-directions'
import type { FaceGraph } from '../quoting/plan/face-path'
import {
  candidateDirectionOf,
  isTiltDirection,
  NO_DEFAULTS,
  partRulesOf,
} from '../quoting/plan/part-rules'
import { MACHINE_ID, MAX_TILT_DEG } from './engine-defaults'
import { CUSTOM_TYPE, customNames, namedApart } from '../quoting/plan/region-view'
import { featureName } from './feature-names'

/*
  What the Plan page reads of a part besides its draft, worked out from what the add-in keeps of it:
  the Engine's report, its features' datasheets and the latest plan. A slim port of quoting's
  `use-part-inputs.ts`: there is no estimate, quote or server here. Without datasheets (not read
  yet, or refused) a feature is named by its type alone and no hole has a size.
*/

/** A feature as the page lists it: its tag, type, label, regions and the direction it is read from. */
export interface PartFeature {
  tag: string
  type: string
  label: string
  /** A hole's bore and shape, which the tree and the Holes box group identical holes by. */
  bore?: { diameter: number; label: string; hole?: HoleShape }
  /** Its width across and depth, where its datasheet says them. */
  profile?: FeatureProfile
  regions: ReadonlyArray<number>
  direction: PlanDirection
}

export type PartFeatures = Map<string, PartFeature>

/** What the page reads of a part. */
export interface PartInputs {
  /**
   * The model read from the report: its directions every one a folder can face. Without the
   * features of its tilt directions (`tiltFeatures`), as quoting's `useReportModel` reads it.
   */
  model: PartModel
  /**
   * The features of the report's tilt directions, read for the 3+2 setups' tilt (`add_tilt`), kept
   * out of `model`: only a 3+2 setup's Adopt offers them (`SessionWorld.tiltReadings`).
   */
  tiltFeatures: ReadonlyArray<PartModelFeature>
  /** The features the viewer leaves out, by lower-cased tag: the tilt directions'. */
  viewerWithout: ReadonlyArray<string>
  rules: PlanRules
  /** The analysis its regions are numbered by; null for a report from before plan specs. */
  preparationId: string | null
  kernelVersion: string | null
  directions: DirectionsKnown
  features: PartFeatures
  /** Its features' datasheets, by lower-cased tag; null where none are kept. */
  sheets: FeatureSheets | null
  /** A feature by tag: the report's, else one the plan trimmed. */
  featureOf: (tag: string) => PartFeature | null
  isTrimmed: (tag: string) => boolean
  planPart: PlanDetailsPart
}

const stringField = (report: unknown, key: string): string | null => {
  const value = (report as Record<string, unknown> | null)?.[key]
  return typeof value === 'string' && value ? value : null
}

/** The part's features by lower-cased tag, as its analysis and their datasheets read them. */
const featuresOf = (model: PartModel, sheets: FeatureSheets | null, units: Units): PartFeatures => {
  const custom = customNames(
    model.features.filter((feature) => feature.featureType === CUSTOM_TYPE),
    model.features,
  )
  return new Map(
    model.features.map((feature) => {
      const sheet = sheets?.[tagKey(feature.tag)]
      const profile = featureProfile(sheet, feature.featureType)
      const direction = candidateDirectionOf(model, feature.machiningDirection)
      const hole = holeShapeOf(feature.featureType, sheet, direction)
      const label =
        feature.featureType === CUSTOM_TYPE
          ? custom.get(tagKey(feature.tag))!
          : sheets
            ? featureName(feature.featureType, sheet, units)
            : featureTypeLabel(feature.featureType)
      return [
        tagKey(feature.tag),
        {
          tag: feature.tag,
          type: feature.featureType,
          label,
          bore: hole
            ? { diameter: hole.diameter, label, hole }
            : profile.across?.kind === 'diameter'
              ? {
                  diameter: profile.across.width,
                  label: `⌀${formatLength(profile.across.width, units)}`,
                }
              : undefined,
          profile,
          regions: feature.regionIdxs,
          direction,
        },
      ]
    }),
  )
}

/**
 * A part's inputs from its Engine report, the latest plan made of it (null for none), the face
 * graph its viewer worked out from its mesh (null until then), and its features' datasheets (null
 * where none are kept); a setup added first takes `defaults` (Settings'). Null where the report
 * can't be read.
 */
export const partInputsOf = (
  report: unknown,
  enginePlan: EnginePlan | null,
  faceGraph: FaceGraph | null,
  sheets: FeatureSheets | null = null,
  units: Units = 'mm',
  defaults: DraftDefaults = { ...NO_DEFAULTS, machineProfileId: MACHINE_ID },
): PartInputs | null => {
  let model: PartModel
  let analyzed: ReadonlyArray<PlanDirection>
  let tiltFeatures: ReadonlyArray<PartModelFeature>
  let viewerWithout: ReadonlyArray<string>
  try {
    const whole = normalizePartReport(report)
    analyzed = whole.candidateDirections
    // Of the directions analyzed alone: a feature read from past them is a tilt direction's, kept
    // apart, so everything but a 3+2 setup's Adopt reads the part as read for no tilt.
    tiltFeatures = whole.features.filter((feature) =>
      isTiltDirection(whole, feature.machiningDirection),
    )
    viewerWithout = tiltFeatures.map((feature) => feature.tag.toLowerCase())
    const read =
      viewerWithout.length > 0
        ? normalizePartReport(report, { withoutFeatures: viewerWithout })
        : whole
    model = { ...read, candidateDirections: plannableDirections(analyzed, report) }
  } catch {
    return null
  }
  const preparationId = stringField(report, 'preparationId')
  // The add-in's one machine tilts as quoting's do by default: what a 3+2 setup's frames reach.
  const rules = partRulesOf(
    model,
    new Set(),
    enginePlan,
    preparationId,
    faceGraph,
    defaults,
    () => MAX_TILT_DEG,
  )
  const features = featuresOf(model, sheets, units)
  const rowPart: PlanPart = {
    directionIndex: (direction) => directionIndexOf(model, direction),
    featureLabel: (tag) => features.get(tagKey(tag))?.label ?? 'Feature',
    featureType: (tag) => features.get(tagKey(tag))?.type,
    featureBore: (tag) => features.get(tagKey(tag))?.bore,
  }
  // The plan's trimmed features, named as the tree's rows name them; two that would read the same
  // from one direction are told apart.
  const trimmed = trimmedByTag(enginePlan, rowPart)
  const labels = namedApart(
    [...trimmed].map(([key, feature]) => {
      const { x, y, z } = feature.machiningDirection
      return {
        key,
        group: `${x},${y},${z}`,
        name: featureRow(rowPart, trimmed, feature.featureTag).label,
        regions: feature.regionIdxs,
      }
    }),
  )
  const trimmedFeatures: PartFeatures = new Map(
    [...trimmed].map(([key, feature]) => {
      const row = featureRow(rowPart, trimmed, feature.featureTag)
      return [
        key,
        {
          tag: feature.featureTag,
          type: feature.featureType,
          label: labels.get(key) ?? row.label,
          bore: row.bore,
          regions: feature.regionIdxs,
          direction: candidateDirectionOf(model, feature.machiningDirection),
        },
      ]
    }),
  )
  const featureOf = (tag: string) =>
    features.get(tagKey(tag)) ?? trimmedFeatures.get(tagKey(tag)) ?? null
  return {
    model,
    tiltFeatures,
    viewerWithout,
    rules,
    preparationId,
    kernelVersion: model.kernelVersion ?? stringField(report, 'kernelVersion'),
    directions: {
      analyzed,
      discovered: discoveredDirectionsIn(report),
      pending: false,
    },
    features,
    sheets,
    featureOf,
    isTrimmed: (tag) => trimmedFeatures.has(tagKey(tag)),
    planPart: {
      ...rowPart,
      trimmedLabel: (tag) => trimmedFeatures.get(tagKey(tag))?.label,
      feature: featureOf,
    },
  }
}
