import { allGroups, groupPath, tagSet } from '@toolpath/plan/parts'
import { type Face, type PlanHighlight, type PlanSetupView, tagKey } from '@toolpath/plan'
import { colorValue, compareColors } from '@toolpath/rules'
import type { DfmFlag } from '../common/dfm-flags'
import { withoutNotMachined } from '../estimate/dfm/not-machined'
import { UNMACHINED_FACE_COLOR } from './face-colors'

/*
  The part's DFM flags on its Plan page: which folder machines each flagged feature, which way its
  features are cut, and the model painted in its rules' colours. Read off the folders as they stand, so the
  watch list follows the plan as it is edited — while the flags themselves stay the ones found when
  the part was last priced.
*/

/** Where a flag's feature is machined: the folder that holds it, or none. */
interface FlagHome {
  id: string
  name: string
}

/** A folder as the plan page names it: its path through the tree — just its name at the top. */
const folderHome = (setups: ReadonlyArray<PlanSetupView>, id: string): FlagHome => ({
  id,
  name: groupPath(setups, id),
})

/** A feature's folder, with its tag as the plan spells it. */
export interface FeatureHome extends FlagHome {
  tag: string
}

/**
 * Lower-cased feature tag → the folder whose rows hold it — the folder it is pinned in — named by
 * its path through the tree. Tree order, so a feature in two folders opens the first. A feature
 * pinned nowhere has no home.
 */
export const featureHomes = (setups: ReadonlyArray<PlanSetupView>): Map<string, FeatureHome> => {
  const homes = new Map<string, FeatureHome>()
  for (const folder of allGroups(setups)) {
    // The tag as the plan spells it, beside where it is: the report may spell it otherwise.
    for (const row of folder.orientations.flatMap((orientation) => orientation.features)) {
      const key = row.tag.toLowerCase()
      if (!homes.has(key)) {
        homes.set(key, { ...folderHome(setups, folder.id), tag: row.tag })
      }
    }
  }
  return homes
}

const DFM_WEIGHT = 0.85
/** Every other flag, while one is picked: still there, but not what is being looked at. */
const DIMMED_WEIGHT = 0.25

/** A palette colour as the viewer takes it: `0xb91c1c`. */
export const paintColor = (color: string): number => Number.parseInt(colorValue(color).slice(1), 16)

/**
 * The colour a flag paints for the rules it breaks, Not machined left out (it is painted face by
 * face): its worst rule's, or null where not machined is all it says.
 */
const ruleColor = (flag: DfmFlag): string | null =>
  flag.unmachined ? (withoutNotMachined([flag])[0]?.hits[0]?.rule.color ?? null) : flag.color

/**
 * The model painted by DFM flag, each in its worst rule's colour — a feature taking its worst. With
 * one flag picked, the rest fade and it is painted last, so it wins where they share a feature. The
 * picked flag need not be among them: a tool's, folded into the features it cuts, paints them in
 * its own colour. Not machined is painted apart, face by face (`notMachinedPaint`): another feature
 * can cut some of a feature's faces, so it does not paint the feature whole.
 */
export const dfmPaint = (
  flags: ReadonlyArray<DfmFlag>,
  picked: DfmFlag | null,
): Array<PlanHighlight> => {
  const paint = (flag: DfmFlag, weight: number) => {
    const color = ruleColor(flag)
    if (color === null) {
      return []
    }
    return flag.tags.map((tag) => ({ tag, color: paintColor(color), weight }))
  }
  // Worst last, so where flags share a feature the worse colour shows: what each paints, as a feature
  // not machined sorts first but paints by the rules it breaks.
  const rest = [...flags]
    .reverse()
    .filter((flag) => flag.key !== picked?.key && ruleColor(flag) !== null)
    .sort((a, b) => compareColors(ruleColor(b)!, ruleColor(a)!))
  return [
    ...rest.flatMap((flag) => paint(flag, picked ? DIMMED_WEIGHT : DFM_WEIGHT)),
    ...(picked ? paint(picked, DFM_WEIGHT) : []),
  ]
}

/**
 * The faces Toolpath's plan leaves, in the DFM view: red on those faces alone. With a flag picked
 * they fade as the other flags do, but for those of a feature the flag is on.
 */
export const notMachinedPaint = (faces: ReadonlyArray<Face>, picked: DfmFlag | null) => {
  const lit = tagSet(picked?.tags ?? [])
  return faces.map((face) => ({
    region: face.region,
    color: UNMACHINED_FACE_COLOR,
    weight: picked && !face.owners.some((tag) => lit.has(tagKey(tag))) ? DIMMED_WEIGHT : DFM_WEIGHT,
  }))
}

/** A colour on one face of the part, as the viewer paints a region. */
interface RegionPaint {
  region: number
  color: number
  weight: number
}

/**
 * The DFM view's paint (`dfmPaint`) as the viewer can take it: by tag where the report lists the
 * tag, and face by face (`regionsOf`) for a trimmed feature (`isTrimmed`), which the viewer cannot
 * read by tag. Each keeps its colour and weight, so a picked trimmed flag shows as a picked one.
 * Lay `byFace` under the faces' own paint: a face's covers it, as it covers a feature's.
 */
export const splitDfmPaint = (
  paint: ReadonlyArray<PlanHighlight>,
  isTrimmed: (tag: string) => boolean,
  regionsOf: (tag: string) => ReadonlyArray<number>,
): { byTag: Array<PlanHighlight>; byFace: Array<RegionPaint> } => ({
  byTag: paint.filter((each) => !isTrimmed(each.tag)),
  byFace: paint.flatMap((each) =>
    isTrimmed(each.tag)
      ? regionsOf(each.tag).map((region) => ({ region, color: each.color, weight: each.weight }))
      : [],
  ),
})
