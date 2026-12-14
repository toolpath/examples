import { matchDirection, type PlanDirection } from '@toolpath/plan'
import { MAX_CRIB_LIBRARIES } from '@toolpath/quoting/inputs'

import type { FusionSetup, LibraryIndex } from '../backend/types'
import type { PartInputsHeld } from '../quoting/plan/plan-draft'
import {
  DEFAULT_MATERIAL,
  DEFAULT_WORKHOLDING,
  KERNEL_MATERIALS,
  type KernelMaterial,
  kernelMaterialOf,
  TOOLPATH_DEFAULT_TOOLS,
  type Workholding,
} from './engine-defaults'
import type { SetupMode, StoredDraft } from './local-draft'

/*
  The Settings step's rules, apart from the page: what it holds before the part is analyzed and how
  that goes onto the part's draft, where CAM goes, the crib as it is ranked and the libraries offered
  to it, and the folders the user's own Fusion setups start Plan with.
*/

export type Crib = PartInputsHeld['toolCrib']
export type CribEntry = Crib[number]

export const DEFAULT_TOOLS: CribEntry = { kind: 'implicit', id: TOOLPATH_DEFAULT_TOOLS }

/** A body picked in Settings: its token, and its name to show. */
export interface ChosenBody {
  token: string
  name: string
}

/**
 * What Settings holds before the part is analyzed. Nothing is sent until Next: then the body is
 * analyzed, and the rest goes onto its draft (`inputsWithSettings`, beside it `setupMode`, `stock`).
 */
export interface PartSettings {
  body: ChosenBody | null
  /** A stock body; null for Toolpath's automatic stock. Going into the user's setups, theirs. */
  stock: ChosenBody | null
  materialId: KernelMaterial
  toolCrib: Crib
  /** Null where never chosen: the user's setups, where the body has any (`setupModeOf`). */
  setupMode: SetupMode | null
  /** Going into the user's setups, the ids of those unticked: no folder, nothing loaded into them. */
  leftOutSetups: Array<string>
  /** How Toolpath holds the part in setups it creates (`workholdingOf`). */
  workholding: Workholding
  /** The rule set Review checks the plan against (`rule-sets.ts`); null for none, the default. */
  ruleSetId: string | null
  /**
   * Plan reopens the part's kept draft and its last step, rather than starting fresh: Next sets it
   * where the part is sent as it was before (`resumesKept`).
   */
  resume?: boolean
  /** Opened from Settings' Review tab: Plan opens on Review where its plan is the draft's. */
  openOn?: 'review'
}

/**
 * Settings for a body newly picked: its Fusion material where Toolpath plans one like it, the crib
 * and the rule set carried from the last part (rules carry over like tool libraries).
 */
export const settingsForBody = (
  body: ChosenBody | null,
  toolCrib: Crib,
  fusionMaterial: string | null = null,
  ruleSetId: string | null = null,
): PartSettings => ({
  body,
  stock: null,
  materialId: kernelMaterialOf(fusionMaterial) ?? DEFAULT_MATERIAL,
  toolCrib,
  setupMode: null,
  leftOutSetups: [],
  workholding: DEFAULT_WORKHOLDING,
  ruleSetId,
})

/**
 * Settings for another body picked in an open part's Settings. Only setups of its own pick a body
 * (going into the user's setups, their part is the body), so those it keeps: settings with none
 * chosen would go into the user's setups where the document has any, and drop the body picked.
 */
export const settingsForPickedBody = (
  body: ChosenBody | null,
  toolCrib: Crib,
  ruleSetId: string | null = null,
): PartSettings => ({ ...settingsForBody(body, toolCrib, null, ruleSetId), setupMode: 'create' })

/**
 * Settings for a body opened before, as its kept draft says (its edits where it has any): material,
 * crib, its stock body, workholding and rule set (None included), so Next doesn't plan it on other
 * settings than it had. Where CAM goes, and which of the user's setups, stay as chosen: they are
 * chosen first, and say which body it is. A body never planned or edited keeps `settings` as they
 * are, and so does a draft kept before rules (no `ruleSetId`): the rule set carried.
 */
export const settingsWithKept = (settings: PartSettings, kept: StoredDraft): PartSettings => {
  if (
    kept.saved.version === 0 &&
    !kept.edits &&
    !kept.stock &&
    !kept.workholding &&
    kept.ruleSetId === undefined
  ) {
    return settings
  }
  const inputs = kept.edits?.inputs ?? kept.saved.inputs
  const materialId = (KERNEL_MATERIALS as ReadonlyArray<string>).includes(inputs.materialId ?? '')
    ? (inputs.materialId as KernelMaterial)
    : settings.materialId
  return {
    ...settings,
    materialId,
    toolCrib: inputs.toolCrib.map(({ kind, id }) => ({ kind, id })),
    stock: kept.stock ?? settings.stock,
    workholding: kept.workholding ?? settings.workholding,
    ruleSetId: kept.ruleSetId === undefined ? settings.ruleSetId : kept.ruleSetId,
  }
}

/**
 * Whether the part's kept draft is reopened as Next sends `settings` (Paul, 2026-12-11: start a
 * part, plan another, come back to the first where it got to): a draft worked on before, sent into
 * the same setups of the part (`own`, its setups' ids) or creating them as before, with the same
 * stock body, and creating them, held the same way. Material and libraries changed are edits on it.
 */
export const resumesKept = (
  kept: StoredDraft | null,
  settings: Pick<PartSettings, 'setupMode' | 'leftOutSetups' | 'stock' | 'workholding'>,
  own: ReadonlyArray<string>,
  analyzed: boolean,
): boolean => {
  // Analyzed again since (a Toolpath update marked it stale): the draft names the old regions.
  if (!analyzed || !kept || (kept.saved.version === 0 && !kept.edits) || !kept.setupMode) {
    return false
  }
  if (kept.setupMode !== settings.setupMode) {
    return false
  }
  // `own` in its own order either way, so the two join alike where the same are ticked.
  const ticks = (leftOut: ReadonlyArray<string>) =>
    own.filter((id) => !leftOut.includes(id)).join(' ')
  if (
    settings.setupMode === 'fusion' &&
    ticks(kept.leftOutSetups ?? []) !== ticks(settings.leftOutSetups)
  ) {
    return false
  }
  if ((kept.stock?.token ?? null) !== (settings.stock?.token ?? null)) {
    return false
  }
  return (
    settings.setupMode === 'fusion' ||
    (kept.workholding ?? DEFAULT_WORKHOLDING) === settings.workholding
  )
}

/**
 * The setups left out as a part arrives in Settings from another (`own`: its setups' ids), with
 * those it was last sent with (`keptLeftOut`) ticked beside those ticked on the way: a setup is
 * left out only where it was last time and is now, so the one just clicked stays ticked.
 */
export const ticksOnArrival = (
  leftOut: ReadonlyArray<string>,
  own: ReadonlyArray<string>,
  keptLeftOut: ReadonlyArray<string>,
): Array<string> => leftOut.filter((id) => !own.includes(id) || keptLeftOut.includes(id))

/**
 * How the part is held as Toolpath plans it. Creating setups, as chosen in Settings. Going into the
 * user's setups, as they hold it: the Engine takes no fixture body, so it plans with none (`thinAir`) rather than
 * a vise of its own; the fixtures stay in the user's setups.
 */
export const workholdingOf = (mode: SetupMode, chosen: Workholding | null): Workholding =>
  mode === 'fusion' ? 'thinAir' : (chosen ?? DEFAULT_WORKHOLDING)

/** A setup's id as kept: Fusion's are numbers. */
export const setupKey = (setup: Pick<FusionSetup, 'id'>): string => String(setup.id)

/** The setups ticked: all but those left out. */
export const tickedSetups = <T extends Pick<FusionSetup, 'id'>>(
  setups: ReadonlyArray<T>,
  leftOut: ReadonlyArray<string>,
): Array<T> => setups.filter((setup) => !leftOut.includes(setupKey(setup)))

/**
 * Why Next can't analyze the part yet, or null. Going into the user's setups (`theirs`: how many of
 * the sent part's are ticked), the part body is the one they machine.
 */
export const nextBlocked = (
  settings: PartSettings,
  theirs: { ticked: number } | null = null,
): string | null => {
  if (theirs) {
    return theirs.ticked === 0 ? 'Tick a setup first' : null
  }
  if (!settings.body) {
    return 'Select the part body first'
  }
  return settings.stock?.token === settings.body.token ? 'The stock can’t be the part body' : null
}

/** The part's inputs with Settings' material and crib, or null where they already say so. */
export const inputsWithSettings = (
  inputs: PartInputsHeld,
  settings: Pick<PartSettings, 'materialId' | 'toolCrib'>,
): PartInputsHeld | null => {
  const sameCrib =
    inputs.toolCrib.length === settings.toolCrib.length &&
    inputs.toolCrib.every((entry, at) => entry.id === settings.toolCrib[at]!.id)
  return inputs.materialId === settings.materialId && sameCrib
    ? null
    : {
        ...inputs,
        materialId: settings.materialId,
        toolCrib: settings.toolCrib.map(({ kind, id }) => ({ kind, id })),
      }
}

/** Where the rule set last chosen is kept in the palette, so the next part starts from it.
 * The key predates the rename to Toolpath Planner; kept so the remembered choice survives. */
export const REMEMBERED_RULE_SET = 'toolpath-shindig:rule-set'

/** The rule set kept (`REMEMBERED_RULE_SET`), read back: its id, or null for None, never chosen or unreadable. */
export const parseRememberedRuleSet = (raw: string | null): string | null => {
  try {
    const value: unknown = raw === null ? null : JSON.parse(raw)
    return typeof value === 'string' ? value : null
  } catch {
    return null
  }
}

/** Where the crib last ranked is kept in the palette, so the next part starts from it.
 * The key predates the rename to Toolpath Planner; kept so the remembered crib survives. */
export const REMEMBERED_CRIB = 'toolpath-shindig:crib'

/** The crib kept (`REMEMBERED_CRIB`), read back; null for none, or one kept unreadably. */
export const parseRememberedCrib = (raw: string | null): Crib | null => {
  let value: unknown
  try {
    value = raw === null ? null : JSON.parse(raw)
  } catch {
    return null
  }
  if (!Array.isArray(value) || value.length > MAX_CRIB_LIBRARIES) {
    return null
  }
  const crib = value.filter(
    (entry): entry is CribEntry =>
      typeof entry === 'object' &&
      entry !== null &&
      (entry.kind === 'implicit' || entry.kind === 'explicit') &&
      typeof entry.id === 'string',
  )
  return crib.length === value.length ? crib.map(({ kind, id }) => ({ kind, id })) : null
}

/** Where tool libraries are searched, as Fusion's library locations are named. */
export const LIBRARY_PLACES = ['Local', 'Hub', 'Cloud'] as const
export type LibraryPlace = (typeof LIBRARY_PLACES)[number]

/** A library offered to the crib: Toolpath's default tools, or a Fusion library and where it is kept. */
export interface LibraryChoice {
  entry: CribEntry
  name: string
  path: string | null
  /** Already in the crib. */
  taken: boolean
}

/**
 * What the library list offers: Toolpath's default tools first, then the place's libraries by name,
 * each said once (a library reached by two folder paths is one library).
 */
export const libraryChoices = (
  found: LibraryIndex['libraries'],
  crib: Crib,
): Array<LibraryChoice> => {
  const taken = new Set(crib.map((entry) => entry.id))
  const seen = new Set<string>()
  const libraries = found
    .filter((library) => !seen.has(library.url) && seen.add(library.url))
    .sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
    .map(
      (library): LibraryChoice => ({
        entry: { kind: 'explicit', id: library.url },
        name: library.name,
        path: library.path,
        taken: taken.has(library.url),
      }),
    )
  return [
    {
      entry: DEFAULT_TOOLS,
      name: 'Toolpath default tools',
      path: null,
      taken: taken.has(DEFAULT_TOOLS.id),
    },
    ...libraries,
  ]
}

/** The folders below the place a library is kept in: `Cloud / Shop / Old` → `['Shop', 'Old']`. */
const foldersOf = (choice: LibraryChoice): Array<string> =>
  choice.path ? choice.path.split(' / ').slice(1) : []

/** One folder of a place's libraries, as browsed: its folders, and the libraries kept in it. */
export interface LibraryFolderView {
  /** Its folders by name, each with how many libraries are in it, its own folders included. */
  folders: Array<{ name: string; count: number }>
  libraries: Array<LibraryChoice>
}

/**
 * The folder `at` (folder names below the place, `[]` for its top) of the libraries offered: its
 * folders by name and its own libraries, as `libraryChoices` orders them. Toolpath's default tools,
 * kept in no folder, are at the top.
 */
export const libraryFolderView = (
  choices: ReadonlyArray<LibraryChoice>,
  at: ReadonlyArray<string>,
): LibraryFolderView => {
  const counts = new Map<string, number>()
  const libraries: Array<LibraryChoice> = []
  for (const choice of choices) {
    const folders = foldersOf(choice)
    if (folders.length < at.length || at.some((name, depth) => folders[depth] !== name)) {
      continue
    }
    const next = folders[at.length]
    if (next === undefined) {
      libraries.push(choice)
    } else {
      counts.set(next, (counts.get(next) ?? 0) + 1)
    }
  }
  return {
    folders: [...counts]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    libraries,
  }
}

/** The libraries offered whose name holds `text`, any case, in every folder; all of them for no text. */
export const librariesMatching = (
  choices: ReadonlyArray<LibraryChoice>,
  text: string,
): Array<LibraryChoice> => {
  const wanted = text.trim().toLowerCase()
  return choices.filter((choice) => choice.name.toLowerCase().includes(wanted))
}

/** Where CAM goes: as chosen, else into the user's setups where the body has any. */
export const setupModeOf = (
  chosen: SetupMode | null,
  setups: ReadonlyArray<FusionSetup>,
): SetupMode => (setups.length === 0 ? 'create' : (chosen ?? 'fusion'))

/** The crib with `entry` ticked (added last, the lowest rank) or unticked; full, nothing is added. */
export const cribToggled = (crib: Crib, entry: CribEntry): Crib =>
  crib.some((each) => each.id === entry.id)
    ? crib.filter((each) => each.id !== entry.id)
    : crib.length >= MAX_CRIB_LIBRARIES
      ? crib
      : [...crib, { kind: entry.kind, id: entry.id }]

/** The crib with its entry at `from` moved to rank `to`. */
export const cribMoved = (crib: Crib, from: number, to: number): Crib => {
  if (from === to || from < 0 || from >= crib.length || to < 0 || to >= crib.length) {
    return crib
  }
  const next = [...crib]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return next
}

interface SetupSeeds {
  /** A folder for each setup whose direction Toolpath has analyzed, named for it. */
  folders: Array<{ name: string; direction: PlanDirection }>
  /** The setups facing a direction Toolpath hasn't analyzed yet (or the same as one before). */
  left: Array<string>
}

/**
 * The folders Directions starts with for the user's own setups: one per setup, facing the part's
 * analyzed direction its Z is (`matchDirection`, within 0.1°), named for it. A setup facing no
 * analyzed direction, or the same one as a setup before it, gets none.
 */
export const setupSeedsOf = (
  setups: ReadonlyArray<FusionSetup>,
  candidates: ReadonlyArray<PlanDirection>,
  analyzed: (direction: PlanDirection) => boolean,
): SetupSeeds => {
  const seeds: SetupSeeds = { folders: [], left: [] }
  for (const setup of setups) {
    const [x, y, z] = setup.direction
    const match = matchDirection(candidates, { x, y, z })
    const taken = seeds.folders.some(
      (folder) => matchDirection([folder.direction], match.direction).index === 0,
    )
    if (match.index < 0 || !analyzed(match.direction) || taken) {
      seeds.left.push(setup.name)
    } else {
      seeds.folders.push({ name: setup.name, direction: match.direction })
    }
  }
  return seeds
}

/**
 * Whether the draft's folders are as the user's setups: its first folders, one per seed, each facing
 * its seed's way. Folders after them are the user's own, added since, and are kept: the user may
 * always add folders; "Toolpath may add folders" holds back only the Engine.
 */
export const startsWithSeeds = (
  folders: ReadonlyArray<{ direction: PlanDirection }>,
  seeds: ReadonlyArray<{ direction: PlanDirection }>,
): boolean =>
  folders.length >= seeds.length &&
  seeds.every((seed, at) => matchDirection([seed.direction], folders[at]!.direction).index === 0)

/** The folders that stand for the user's setups: each with a setup's name, facing its way. */
export const seededFolderIds = (
  folders: ReadonlyArray<{ id: string; name: string; direction: PlanDirection }>,
  seeds: ReadonlyArray<{ name: string; direction: PlanDirection }>,
): Array<string> =>
  folders
    .filter((folder) =>
      seeds.some(
        (seed) =>
          seed.name === folder.name &&
          matchDirection([seed.direction], folder.direction).index === 0,
      ),
    )
    .map((folder) => folder.id)

/**
 * Why the user can't add a folder in Plan, or null: only a plan holding all the folders it can. The
 * user may always add folders, creating setups or going into their own; "Toolpath
 * may add folders", in Plan under the folders, holds back only the Engine — kept to the user's
 * folders, or free to add setups of its own.
 */
export const addFolderBlocked = ({
  folders,
  maxFolders,
}: {
  folders: number
  maxFolders: number
}): string | null => (folders >= maxFolders ? `A plan holds at most ${maxFolders} setups` : null)
