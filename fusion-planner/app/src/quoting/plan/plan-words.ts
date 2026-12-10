import {
  type ConfirmCheck,
  type CoverageKind,
  type DescribedClause,
  type DraftInvalid,
  type FeatureState,
  type NameGroup,
  nextGroupName,
  type PlanCheck,
  type Refusal,
  type RefusalClause,
  refusalClauses,
} from '@toolpath/plan'
import {
  isPermanentPlanFailure,
  REGION_PLAN_REFUSALS,
  STOCK_BODY_MISFIT,
  STOCK_BODY_REFUSALS,
} from '@toolpath/quoting/inputs'

/*
  What the Plan page says of the plan, in this app's words. `@toolpath/plan` answers kinds and
  their facts — a coverage kind, why a feature is left, why an edit was refused, what a check
  found — and this module words each one, so the page reads as it always has: "Pinned",
  "Ignored", "folder".
*/

/** A new group's name in the page's word: "Folder N", one past the highest the plan has. */
export const nameFolder: NameGroup = (taken) => nextGroupName(taken, 'Folder')

/** Each coverage kind as the page names it. */
export const COVERAGE_LABELS: Record<CoverageKind, string> = {
  assigned: 'Pinned',
  atShape: 'At shape in stock',
  done: 'Ignored',
  open: 'Toolpath Decides',
  machined: 'Machined',
  notMachined: 'Not machined',
}

/**
 * Why a feature is left unmachined, as every list groups it: Toolpath's own cause where it gave one
 * (`notMachinedReason`), else what the feature's flag says of the tool or the corner, else what the
 * plan did with it. In the order the lists show them.
 */
export const NOT_MACHINED_REASONS = [
  'library',
  'sharpCorner',
  'noRoom',
  'leftOut',
  'planned',
  'withPocket',
  'unmeasured',
  'noFeature',
  'notFinished',
] as const

export type NotMachinedReason = (typeof NOT_MACHINED_REASONS)[number]

/** Each reason as a group, a tooltip or a callout heads it: `No tool in your libraries fits`. */
export const REASON_TITLE: Record<NotMachinedReason, string> = {
  library: 'No tool in your libraries fits',
  sharpCorner: 'Inside corner too tight',
  noRoom: 'No room for any cutter',
  leftOut: 'Left out of the plan',
  planned: 'Planned, but no pass cuts it',
  withPocket: 'Cut with a pocket from another direction',
  unmeasured: 'Could not be measured',
  noFeature: 'Not part of any feature',
  notFinished: 'Roughed, not finished',
}

/**
 * What a group of regions is called — a tray row, a status note: its region ids, ascending.
 * "Region 4", or "Regions 4, 6" for a feature's regions. Never a feature's name.
 */
export const regionLabel = (regions: ReadonlyArray<number>): string => {
  const ids = [...regions].sort((a, b) => a - b)
  return `${ids.length === 1 ? 'Region' : 'Regions'} ${ids.join(', ')}`
}

/**
 * Where a feature is, in the glossary's words, from the open folder (`openId`): Pinned (in a
 * folder, or part of a larger feature pinned there), Ignored, or Toolpath Decides (open). Faces in several folders
 * name the first, and how many more; the open folder is not named.
 */
export const stateText = (state: FeatureState, openId: string): string => {
  const said =
    state.kind === 'partOf' ? `Part of ${state.whole.label}` : COVERAGE_LABELS[state.kind]
  const first = state.groups[0]
  const where = !first || first.id === openId ? '' : ` in ${first.name}`
  const more = state.groups.length > 1 ? ` +${state.groups.length - 1}` : ''
  return `${said}${where}${more}`
}

/** Why an edit was refused, in words to show the person. */
export const refusalText = (refusal: Refusal): string => {
  switch (refusal.kind) {
    case 'groupGone':
      return 'That folder is gone.'
    case 'tooDeep':
      return `Folders sit at most ${refusal.max} below their setup.`
    case 'tooManySetups':
      return `A plan holds at most ${refusal.max} setups.`
    case 'idTaken':
      return 'That id is taken: each folder needs an id of its own.'
    case 'notAnAction':
      return 'That is not a plan action.'
    case 'noTool':
      return 'No tool can cut that feature, so a pin machines nothing.'
    case 'needsSaved':
      return 'This needs the plan as applied.'
    case 'notEmpty':
      return 'Start from Toolpath’s plan while the plan holds no folders.'
    case 'notWholeMove':
      return 'A folder moves a whole number of places.'
    case 'directionTaken':
      return `${refusal.group.name} is cut from that direction already.`
    case 'directionIsSetup':
      return `It is cut from ${refusal.setup.name}’s direction, a setup already.`
    case 'noGroupFacing':
      return `No folder in ${refusal.group.name} is cut from that direction.`
    case 'otherWay':
      return 'Rows stay in folders cut from their own direction.'
    case 'intoItself':
      return 'A folder can’t go inside itself.'
    case 'hasOrientations':
      return 'Move or delete its tool orientations first.'
    case 'orientationOutsideSetup':
      return 'Only a folder inside a setup can be a tool orientation.'
    case 'orientationNeedsAxes':
      return 'Only a 3+1 or 3+2 setup has tool orientations.'
    case 'holdOnlySetup':
      return 'Only a setup has a hold.'
    case 'notByRegion':
      return 'Analyzed before regions could make features: analyze it again.'
    case 'staleFeature':
      return 'Made on an older analysis: re-create it.'
  }
}

/**
 * The statements Toolpath refused of a stated plan (`refusalClauses`), from the error its job failed
 * with. A stock body's refusal (`STOCK_BODY_REFUSALS`), a part outside its stock body
 * (`STOCK_BODY_MISFIT`), a plan stated by region refused before it was sent (`REGION_PLAN_REFUSALS`),
 * or a failure no run gets past (`isPermanentPlanFailure`) is recorded in its words already, and is
 * one clause.
 */
export const planRefusalClauses = (error: string | null): Array<RefusalClause> | null =>
  error !== null &&
  (error === STOCK_BODY_MISFIT ||
    Object.values(STOCK_BODY_REFUSALS).includes(error) ||
    Object.values<string>(REGION_PLAN_REFUSALS).includes(error) ||
    isPermanentPlanFailure(error))
    ? [{ kind: 'clause', text: error }]
    : refusalClauses(error)

/**
 * One statement Toolpath refused of the plan, in words for the Results banner: a clause as it is,
 * named (`describeClause`) where it could be, and the rest in the page's words.
 */
export const refusalClauseText = (clause: RefusalClause | DescribedClause): string => {
  switch (clause.kind) {
    case 'staleRegions':
      return 'Toolpath was updated since this part was analyzed. Try again to analyze it again.'
    case 'unknownRegions':
      return 'Some ignored faces are not on this part’s current analysis. Clear them, then ignore them again.'
    case 'notOffered':
      return `${clause.text} could not be measured, so Toolpath cannot plan it — unpin it, or pin its faces as another feature`
    case 'clause':
      return clause.text
  }
}

/** What the staging box says of a feature Create or an edit makes whose regions don't all touch. */
export const MADE_APART = 'Its faces don’t all touch: Toolpath will read it as no feature.'

/**
 * Regions as a name adds them, runs of consecutive numbers joined: `region 41`,
 * `regions 41–43, 47`.
 */
export const regionsWords = (regions: ReadonlyArray<number>): string => {
  const sorted = [...new Set(regions)].sort((a, b) => a - b)
  const runs: Array<[number, number]> = []
  for (const region of sorted) {
    const last = runs.at(-1)
    if (last && region === last[1] + 1) {
      last[1] = region
    } else {
      runs.push([region, region])
    }
  }
  const words = runs.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`)).join(', ')
  return `${sorted.length === 1 ? 'region' : 'regions'} ${words}`
}

/** Why a plan sent to be saved can't be read (`parseDraftSetups`), in words: `invalid_plan`'s message. */
export const draftInvalidText = (why: DraftInvalid): string => {
  switch (why.kind) {
    case 'noSetups':
      return 'The plan has no list of setups.'
    case 'tooManySetups':
      return `A plan can state at most ${why.max} setups.`
    case 'setupDirection':
      return 'A setup needs a direction.'
    case 'setupProcess':
      return 'A setup is held 3 axis, 3+1 or 3+2.'
    case 'groupId':
      return 'A folder needs an id of its own and a name.'
    case 'tooDeep':
      return `A folder can sit at most ${why.max} below its setup.`
    case 'groupDirection':
      return 'A folder’s direction is three numbers.'
    case 'notFeatureTags':
      return 'A folder’s features are feature tags.'
    case 'notCustomFeatures':
      return 'A folder’s own features are lists of the part’s regions.'
    case 'assignedTwice':
      return 'A feature can be pinned in one folder only.'
    case 'directionTwice':
      return 'Each direction can be a setup only once.'
  }
}

/** What a folder not yet analyzed from its direction is told, by why. */
const NOT_ANALYZED: Record<
  Extract<PlanCheck, { kind: 'notAnalyzed' }>['analysis'],
  (name: string) => string
> = {
  undetected: (name) =>
    `${name} faces a direction Toolpath could not analyze. Open ${name} and retry, or delete it.`,
  analyzing: (name) =>
    `${name}’s direction is still being analyzed. Its features arrive when it is done.`,
  unanalyzed: (name) => `${name}’s direction is not analyzed. Open ${name} and analyze it.`,
}

/** `count` features, in words: `1 feature`, `2 features`. */
const featuresCounted = (count: number): string => `${count} feature${count === 1 ? '' : 's'}`

/** A check that found something: those that passed are not said. */
export type ShownCheck = Exclude<ConfirmCheck, { severity: 'ok' }>

/** One check of the plan, or one line of the confirm checklist, in words. */
export const checkText = (check: ShownCheck): string => {
  switch (check.kind) {
    case 'unknownFeature':
      return `A feature pinned in ${check.group.name} is not one of this part’s. Unpin it.`
    case 'notAnalyzed':
      return NOT_ANALYZED[check.analysis](check.group.name)
    case 'otherWay':
      return `${check.feature.label} is cut from another direction than ${check.group.name}. Move it to a folder facing its way, or unpin it.`
    case 'kernelMoved':
      return 'Features pinned before Toolpath’s last update may be refused: pin them again.'
    case 'changed':
      return 'Constraints changed since these results.'
    case 'notMachined':
      return `${featuresCounted(check.count)} nothing machines.`
    case 'cannotCut':
      return `${featuresCounted(check.count)} can’t be cut as planned.`
    case 'notFinished': {
      const them = check.count === 1 ? 'it' : 'them'
      return `${featuresCounted(check.count)} not finished: Toolpath roughs ${them}, but no pass finishes ${them}.`
    }
    case 'emptyGroups':
      return `${check.count} folder${check.count === 1 ? ' has nothing in it' : 's have nothing in them'}.`
  }
}
