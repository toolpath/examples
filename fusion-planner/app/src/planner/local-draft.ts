import { type DraftPlan, parseDraftPlan, parseThreads, upgradeDraft } from '@toolpath/plan'

import { parseHoleSplits } from '../quoting/common/hole-splits'
import { intentOf } from '../quoting/plan/intent-session'
import type { Intent, PartInputsHeld, PlanDraft } from '../quoting/plan/plan-draft'
import {
  DEFAULT_MATERIAL,
  isWorkholding,
  MACHINE_ID,
  MAX_TILT_DEG,
  TOOLPATH_DEFAULT_TOOLS,
  type Workholding,
} from './engine-defaults'

/*
  The add-in's plan draft, kept beside the part's cache (`draft.json`, through Python) rather than on
  a server: the draft as applied (`saved`, quoting's `PlanDraft`) and the edits held on it, not
  applied yet (`edits`). Plan doesn't reopen them: Next starts fresh, keeping only the part's inputs
  (`freshDraft`), which Settings starts from. Apply makes the edits the saved draft, one version on;
  a plan request is then built from it (`planRequestOf`).

  The part's inputs use quoting's shape, so its session rules hold as they are: `materialId` is the
  Engine's material name, `machineProfileId` a machine of the user's Fusion library (its
  `location/name`; none for Toolpath's default machine), and the crib's entries are Toolpath's
  default tools (implicit, `TOOLPATH_DEFAULT_TOOLS`) and Fusion libraries (explicit, by URL). Unlike
  quoting's, the crib keeps the order it is ranked in, the default tools wherever they are put: the
  Engine tries its libraries in that order.

  Whether CAM goes into the user's own Fusion setups or setups of its own (`setupMode`) is kept
  beside the draft, not in it: it says where the plan is loaded, not what is planned. So is the stock
  body picked in Settings (`stock`), until a stock body is sent with the part, and the user's setups
unticked there (`leftOutSetups`): a setup made since starts ticked. And the workholding chosen
  for setups Toolpath creates (`workholding`): a setting quoting's inputs have no room for. And the
  rule set the part is checked against (`ruleSetId`, `rule-sets.ts`): null for none; absent in a
  draft kept before rules, which then takes the rule set carried from the last part.

  A plan kept before setups held their own settings (a tree of folders, `additionalDirections`, no
  `mayAddSetups`) is read as quoting's server reads one (`upgradeDraft`): each old setup a setup on
  the add-in's machine (`MACHINE_ID`) and the part's crib, in a vise, its frames within the machine's
  tilt kept as frames of a 3+2 setup.
*/

/** Where generated CAM goes: into the user's Fusion setups, or setups made for it. */
export type SetupMode = 'fusion' | 'create'

export interface StoredDraft {
  saved: PlanDraft
  edits: Intent | null
  /** Null where never chosen: then the user's setups, where there are any. */
  setupMode?: SetupMode | null
  /** The stock body picked in Settings; null for none. */
  stock?: { token: string; name: string } | null
  /** Ids of the user's Fusion setups unticked in Settings: no folder starts from them, nothing loads into them. */
  leftOutSetups?: Array<string>
  /** How Toolpath holds the part in setups it creates; null where never chosen (a vise). */
  workholding?: Workholding | null
  /** The rule set Review checks the plan against, by id; null for none; absent where kept before rules. */
  ruleSetId?: string | null
}

export const DEFAULT_INPUTS: PartInputsHeld = {
  materialId: DEFAULT_MATERIAL,
  machineProfileId: null,
  toolCrib: [{ kind: 'implicit', id: TOOLPATH_DEFAULT_TOOLS }],
  stock: { policy: null, profileId: null },
  dfmRuleSetIds: [],
  processId: null,
}

/** A part never planned: nothing stated, Toolpath decides everything. */
export const emptyDraft = (): PlanDraft => ({
  setups: [],
  done: [],
  doneKernel: null,
  mayAddSetups: true,
  threads: [],
  kernelVersion: null,
  editedAt: null,
  version: 0,
  changed: false,
  inputs: DEFAULT_INPUTS,
  holeSplits: [],
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const stringOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null)

const regionsOf = (value: unknown): Array<number> =>
  Array.isArray(value)
    ? [...new Set(value.filter((n): n is number => Number.isInteger(n) && n >= 0))].sort(
        (a, b) => a - b,
      )
    : []

const inputsOf = (value: unknown): PartInputsHeld => {
  if (!isRecord(value)) {
    return DEFAULT_INPUTS
  }
  const crib = Array.isArray(value.toolCrib)
    ? value.toolCrib
        .filter(
          (entry): entry is { kind: 'implicit' | 'explicit'; id: string } =>
            isRecord(entry) &&
            (entry.kind === 'implicit' || entry.kind === 'explicit') &&
            typeof entry.id === 'string',
        )
        .filter((entry, at, all) => all.findIndex((other) => other.id === entry.id) === at)
        .map(({ kind, id }) => ({ kind, id }))
    : DEFAULT_INPUTS.toolCrib
  const stock = isRecord(value.stock) ? value.stock : {}
  return {
    materialId: stringOrNull(value.materialId) ?? DEFAULT_INPUTS.materialId,
    machineProfileId: stringOrNull(value.machineProfileId),
    toolCrib: crib.length > 0 ? crib : DEFAULT_INPUTS.toolCrib,
    stock: {
      policy: isRecord(stock.policy)
        ? (stock.policy as unknown as PartInputsHeld['stock']['policy'])
        : null,
      profileId: stringOrNull(stock.profileId),
    },
    dfmRuleSetIds: Array.isArray(value.dfmRuleSetIds)
      ? value.dfmRuleSetIds.filter((id): id is string => typeof id === 'string').sort()
      : [],
    processId: stringOrNull(value.processId),
  }
}

/** An intent as kept, read back; null where it can't be (its setups unreadable). */
const intentFrom = (value: unknown): Intent | null => {
  if (!isRecord(value)) {
    return null
  }
  const inputs = inputsOf(value.inputs)
  const plan: DraftPlan | { invalid: unknown } =
    typeof value.mayAddSetups === 'boolean'
      ? parseDraftPlan({ setups: value.setups ?? [], mayAddSetups: value.mayAddSetups })
      : upgradeDraft(
          { setups: value.setups ?? [], additionalDirections: value.additionalDirections },
          { machineProfileId: MACHINE_ID, toolCrib: inputs.toolCrib },
          () => MAX_TILT_DEG,
        )
  if ('invalid' in plan) {
    return null
  }
  // Every setup is on the add-in's one machine, whatever it was kept naming.
  const setups = plan.setups.map((setup) =>
    setup.machineProfileId === MACHINE_ID ? setup : { ...setup, machineProfileId: MACHINE_ID },
  )
  const done = regionsOf(value.done)
  return {
    setups,
    mayAddSetups: plan.mayAddSetups,
    done,
    doneKernel: done.length > 0 ? stringOrNull(value.doneKernel) : null,
    threads: parseThreads(value.threads ?? []),
    inputs,
    holeSplits: parseHoleSplits(value.holeSplits ?? []),
  }
}

/** The draft kept for a part, read back: a part never planned, or one kept unreadably, starts empty. */
export const parseStoredDraft = (value: unknown): StoredDraft => {
  const stored = isRecord(value) ? value : {}
  const setupMode =
    stored.setupMode === 'fusion' || stored.setupMode === 'create' ? stored.setupMode : null
  const stock =
    isRecord(stored.stock) &&
    typeof stored.stock.token === 'string' &&
    typeof stored.stock.name === 'string'
      ? { token: stored.stock.token, name: stored.stock.name }
      : null
  const leftOutSetups = Array.isArray(stored.leftOutSetups)
    ? [
        ...new Set(
          stored.leftOutSetups
            .filter((id) => typeof id === 'string' || typeof id === 'number')
            .map(String),
        ),
      ]
    : []
  const workholding = isWorkholding(stored.workholding) ? stored.workholding : null
  const ruleSetId =
    'ruleSetId' in stored
      ? { ruleSetId: typeof stored.ruleSetId === 'string' ? stored.ruleSetId : null }
      : {}
  const savedIntent = intentFrom(stored.saved)
  if (!savedIntent || !isRecord(stored.saved)) {
    return {
      saved: emptyDraft(),
      edits: null,
      setupMode,
      stock,
      leftOutSetups,
      workholding,
      ...ruleSetId,
    }
  }
  const raw = stored.saved
  const saved: PlanDraft = {
    ...savedIntent,
    kernelVersion: stringOrNull(raw.kernelVersion),
    editedAt: stringOrNull(raw.editedAt),
    version:
      Number.isInteger(raw.version) && (raw.version as number) >= 0 ? (raw.version as number) : 0,
    changed: raw.changed === true,
  }
  return {
    saved,
    edits: intentFrom(stored.edits),
    setupMode,
    stock,
    leftOutSetups,
    workholding,
    ...ruleSetId,
  }
}

/**
 * The draft Plan opens with after Next: nothing stated, as
 * Settings then seeds it (the user's Fusion setups, filled with Toolpath's plan for them; else
 * empty). The part's inputs are kept, which Settings starts from, and what is kept beside the draft.
 * One version on from the draft kept, so no plan of an earlier draft is taken for this one
 * (`planIsOfSaved` compares versions); Apply carries on from it.
 */
export const freshDraft = (kept: StoredDraft): StoredDraft => ({
  ...kept,
  saved: {
    ...emptyDraft(),
    inputs: (kept.edits ?? kept.saved).inputs,
    version: kept.saved.version + 1,
  },
  edits: null,
})

/**
 * `intent` applied onto `saved`: the saved draft from now on, one version on. `kernel` is the
 * kernel the part's assignments name (its report's), stamped once anything is assigned.
 */
export const applyIntent = (
  saved: PlanDraft,
  intent: Intent,
  kernel: string | null,
  now: Date = new Date(),
): PlanDraft => ({
  ...intentOf(intent),
  kernelVersion: intent.setups.length > 0 ? (kernel ?? saved.kernelVersion) : saved.kernelVersion,
  editedAt: now.toISOString(),
  version: saved.version + 1,
  changed: true,
})
