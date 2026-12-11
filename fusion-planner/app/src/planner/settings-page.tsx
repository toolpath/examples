import { BooksIcon, CaretRightIcon } from '@phosphor-icons/react'
import { importNote } from '@toolpath/rules'
import { Alert, Checkbox, cn, Toggle, Tooltip } from '@toolpath/ui'
import { type ReactNode, useCallback, useRef, useState } from 'react'

import { backend } from '../backend/backend'
import type { DocumentSetup } from '../backend/types'
import {
  groupOfSetups,
  leftOutBut,
  type PartGroup,
  partGroups,
  partNames,
  sentGroup,
  ticked as tickedWith,
} from './document-parts'
import {
  isWorkholding,
  KERNEL_MATERIALS,
  type KernelMaterial,
  kernelMaterialOf,
  MATERIAL_LABELS,
  type Workholding,
  WORKHOLDING_LABELS,
  WORKHOLDINGS,
} from './engine-defaults'
import type { SetupMode } from './local-draft'
import { moveInList } from './list-keys'
import { directionLabel } from './operations'
import { BodySelect } from './part-select'
import { addedSet, chosenSet, copiedSet, importedSet, type RuleSet } from './rule-sets'
import { RuleSetPicker, RulesSheet } from './rules-sheet'
import { useRuleSets } from './use-rule-sets'
import { SelectField, TRIGGER } from './select-field'
import { StepActions } from './step-header'
import {
  type ChosenBody,
  type Crib,
  DEFAULT_TOOLS,
  parseRememberedCrib,
  parseRememberedRuleSet,
  REMEMBERED_CRIB,
  REMEMBERED_RULE_SET,
  setupKey,
  tickedSetups,
} from './settings'
import { SheetPage } from './sheet-page'
import { entryName, RankedCrib } from './ranked-crib'
import { LibraryPicker } from './library-picker'
import { InlineAction } from './inline-action'
import { Section } from './section'

/*
  The Settings step: what the part is planned within, chosen before anything is analyzed, in this
  order: whether CAM goes into the user's own Fusion setups or setups made for it;
  creating them, the part body and stock body (picked in the Fusion view, as the legacy Toolpath
  add-in picks them); going into theirs, the setups to use, ticked as the legacy add-in's Available
  Setups (the part body is the one they machine); then the material, and the tool libraries Toolpath
  may use, ranked. A controlled page: before the part is analyzed the start page
  holds what it says (`start-page.tsx`), after it the part's draft (`plan-page.tsx`). Next analyzes
  the body, where it isn't yet, and opens Plan.
*/

/** The crib last ranked, which the next part starts from; Toolpath's default tools before any. */
export const rememberedCrib = (): Crib => {
  try {
    return parseRememberedCrib(localStorage.getItem(REMEMBERED_CRIB)) ?? [DEFAULT_TOOLS]
  } catch {
    return [DEFAULT_TOOLS]
  }
}

/** Keep the crib as ranked, for the next part. */
export const rememberCrib = (crib: Crib) => {
  try {
    localStorage.setItem(REMEMBERED_CRIB, JSON.stringify(crib))
  } catch {
    // A palette with no storage starts each part on Toolpath's default tools.
  }
}

/** The rule set last chosen, which the next part starts from; None before any. */
export const rememberedRuleSet = (): string | null => {
  try {
    return parseRememberedRuleSet(localStorage.getItem(REMEMBERED_RULE_SET))
  } catch {
    return null
  }
}

/** Keep the rule set chosen (null for None), for the next part. */
export const rememberRuleSet = (ruleSetId: string | null) => {
  try {
    localStorage.setItem(REMEMBERED_RULE_SET, JSON.stringify(ruleSetId))
  } catch {
    // A palette with no storage starts each part on None.
  }
}

/** `+Z`, `−X` where a setup's WCS Z faces an axis, else "Tilted". */
const facing = (setup: DocumentSetup): string => {
  const [x, y, z] = setup.direction
  return directionLabel({ x, y, z }) ?? ''
}

/** In an open part's Settings: the part's own setups, and opening another part instead. */
export interface OpenPart {
  /** The ids of the setups the add-in finds holding the part (`FusionContext.setups`). */
  setups: ReadonlyArray<string>
  /** Another part's setups ticked: that part, with the setups left out as these say. */
  onOtherPart: (leftOut: Array<string>) => void
}

export interface SetupsTableProps {
  setups: ReadonlyArray<DocumentSetup>
  leftOut: ReadonlyArray<string>
  disabled: boolean
  onLeftOut: (ids: Array<string>) => void
  open?: OpenPart
}

const ROW =
  'flex h-8 items-center gap-3 border-b border-gray-100 px-3 text-sm last:border-b-0 focus-within:bg-info-lighten dark:border-zinc-700 dark:focus-within:bg-info/15'
const HEAD =
  'flex h-8 items-center gap-3 border-b border-gray-100 bg-gray-50 px-3 dark:border-zinc-600 dark:bg-zinc-700/50'
const QUIET = 'min-w-0 truncate text-xs text-gray-500 dark:text-zinc-300'

/**
 * The user's setups, as the legacy add-in lists its Available Setups but by the part each machines,
 * so which go together shows before anything is ticked: a heading per part over a row per setup,
 * then those Toolpath can't plan into, with why. One part is sent at a time, its ticked setups
 * together; the others' are sent separately, and ticking one sends that part instead (in an open
 * part's Settings, opens it). Every setup stays listed.
 */
const SetupsTable = ({ setups, leftOut, disabled, onLeftOut, open }: SetupsTableProps) => {
  const { groups, unusable } = partGroups(setups)
  const names = partNames(groups)
  // In an open part's Settings, that part is the one sent.
  const sent = open ? groupOfSetups(groups, open.setups) : sentGroup(groups, leftOut)
  const shown = leftOutBut(groups, leftOut, sent)
  const tick = (ids: Array<string>, on: boolean, group: PartGroup) => {
    const next = tickedWith(groups, leftOut, group, ids, on)
    if (open && on && group !== sent) {
      open.onOtherPart(next)
    } else {
      onLeftOut(next)
    }
  }
  return (
    <div
      className="overflow-hidden rounded-md border border-gray-200 bg-white dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
      onKeyDown={(e) => moveInList(e)}
    >
      {groups.map((group) => {
        const isSent = group === sent
        const count = tickedSetups(group.setups, shown).length
        const all = count === group.setups.length
        const mine = group.setups.map(setupKey)
        const name = names.get(group)!
        return (
          <div key={group.part.component}>
            <label className={HEAD}>
              <Checkbox
                data-row
                name={`tick-part-${group.part.component}`}
                aria-label={`Use every setup of ${name}`}
                size="sm"
                className="p-0.5"
                variant="muted"
                // Never checked and indeterminate together: the Checkbox refuses that.
                checked={all}
                indeterminate={count > 0 && !all}
                disabled={disabled}
                onChange={(checked) => tick(mine, checked, group)}
              />
              <span className="min-w-0 flex-1 truncate text-xs font-semibold">{name}</span>
              <span
                className={cn(
                  'shrink-0 text-xs',
                  isSent ? 'text-gray-600 dark:text-zinc-200' : 'text-gray-500 dark:text-zinc-400',
                )}
                title={
                  isSent
                    ? `${name}'s setups ticked are sent together`
                    : `${name} is sent separately: tick its setups to ${open ? 'open' : 'send'} it instead`
                }
              >
                {isSent ? `Sent together · ${count} of ${group.setups.length}` : 'Sent separately'}
              </span>
            </label>
            {group.setups.map((setup) => {
              const key = setupKey(setup)
              const label = facing(setup)
              return (
                <label
                  key={key}
                  className={cn(ROW, 'pl-6', !isSent && 'text-gray-500 dark:text-zinc-400')}
                >
                  <Checkbox
                    data-row
                    name={`tick-setup-${key}`}
                    aria-label={`Use ${setup.name}`}
                    size="sm"
                    className="p-0.5"
                    variant="muted"
                    checked={!shown.includes(key)}
                    disabled={disabled}
                    onChange={(checked) => tick([key], checked, group)}
                  />
                  <span className="min-w-0 flex-1 truncate">{setup.name}</span>
                  {label ? (
                    <span
                      className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-2xs font-semibold text-gray-600 dark:bg-zinc-800 dark:text-zinc-300"
                      title={`Its WCS Z on ${name}`}
                    >
                      {label}
                    </span>
                  ) : null}
                </label>
              )
            })}
          </div>
        )
      })}
      {unusable.length > 0 ? (
        <div>
          <div className={HEAD}>
            <span className="flex-1 text-xs font-semibold">Can’t be sent</span>
          </div>
          {unusable.map((setup) => (
            <div key={setupKey(setup)} className={cn(ROW, 'pl-6 opacity-70')}>
              <span className="min-w-0 shrink-0 truncate">{setup.name}</span>
              <span
                className={cn(QUIET, 'flex-1 text-right')}
                title={
                  setup.bodies.length > 1
                    ? `${setup.reason}: its model holds ${setup.bodies.map((body) => body.name).join(', ')}`
                    : (setup.reason ?? undefined)
                }
              >
                {setup.reason}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** What Settings says, whoever holds it. */
export interface SettingsValues {
  body: ChosenBody | null
  stock: ChosenBody | null
  materialId: string | null
  toolCrib: Crib
  setupMode: SetupMode
  /** Going into the user's setups: those unticked, by id. */
  leftOutSetups: Array<string>
  /** How Toolpath holds the part in setups it creates; going into the user's, not asked. */
  workholding: Workholding
  /** The rule set Review checks the plan against; null for none. */
  ruleSetId: string | null
}

export interface SettingsActions {
  onBody: (body: ChosenBody | null) => void
  onStock: (stock: ChosenBody | null) => void
  onMaterial: (materialId: KernelMaterial) => void
  onCrib: (crib: Crib) => void
  onSetupMode: (mode: SetupMode) => void
  onLeftOutSetups: (ids: Array<string>) => void
  onWorkholding: (workholding: Workholding) => void
  onRuleSet: (id: string | null) => void
}

const WORKHOLDING_NOTES: Record<Workholding, string> = {
  syntheticVise:
    'Toolpath clamps the part in a vise for each setup and keeps cuts clear of its jaws.',
  vacuumTable: 'Toolpath holds the part down on a vacuum table.',
  thinAir: 'Nothing holds the part as Toolpath plans: nothing keeps cuts clear of a fixture.',
}

export interface SettingsPageProps {
  values: SettingsValues
  actions: SettingsActions
  /** Every setup in the document, by the part each machines; null while they are read. */
  setups: ReadonlyArray<DocumentSetup> | null
  /** In an open part's Settings: the part, and opening another instead (`SetupsTable`). */
  open?: OpenPart
  /** The body's Fusion material; null while it is read, or with no body. */
  fusion: { material: string | null } | null
  fusionError: string | null
  /** While the part is being analyzed: nothing changes. */
  disabled?: boolean
  /** At the bottom, only when something is wrong (no tips): null for nothing. */
  status: ReactNode
  /** Beside the status (before analysis: the connection to Toolpath). */
  statusAction?: ReactNode
  /** The step's own buttons (Next: Plan), at the bottom right after the status. */
  stepActions?: ReactNode
}

export const SettingsPage = ({
  values,
  actions,
  setups,
  open,
  fusion,
  fusionError,
  disabled = false,
  status,
  statusAction,
  stepActions,
}: SettingsPageProps) => {
  const fusionMaterial = fusion?.material ?? null
  const fromFusion = kernelMaterialOf(fusionMaterial)
  const theirs = setups ?? []
  const intoTheirs = values.setupMode === 'fusion'
  const { groups } = partGroups(theirs)
  // Setups Toolpath can plan into: in an open part's Settings, that part's own.
  const anyUsable = open ? groupOfSetups(groups, open.setups) !== null : groups.length > 0
  // Fusion takes one body pick at a time: the other button is locked while one waits.
  const [picking, setPicking] = useState<'part' | 'stock' | null>(null)
  const partPicking = useCallback(
    (on: boolean) => setPicking((was) => (on ? 'part' : was === 'part' ? null : was)),
    [],
  )
  const stockPicking = useCallback(
    (on: boolean) => setPicking((was) => (on ? 'stock' : was === 'stock' ? null : was)),
    [],
  )

  // The tool libraries open over the page, as a list of their own, and close back to it.
  const [librariesOpen, setLibrariesOpen] = useState(false)
  const librariesLine = useRef<HTMLButtonElement>(null)
  const closeLibraries = () => {
    setLibrariesOpen(false)
    requestAnimationFrame(() => librariesLine.current?.focus())
  }
  // The rules too: the set the plan is checked against, and its rules.
  const ruleSets = useRuleSets()
  // The set open over Settings to edit, how it was opened, and why an import made none.
  const [editingSet, setEditingSet] = useState<{
    id: string
    note: string | null
    isNew: boolean
  } | null>(null)
  const [importProblem, setImportProblem] = useState<string | null>(null)
  const closeRules = () => {
    setEditingSet(null)
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>('[aria-label^="Rules: "]')?.focus(),
    )
  }
  const allSets = ruleSets.sets ?? []
  const checkedSet = chosenSet(allSets, values.ruleSetId)
  const editedSet = editingSet ? chosenSet(allSets, editingSet.id) : null
  // A new set, made or imported, is the one chosen, and opens to edit.
  const addSet = (set: RuleSet, note: string | null) => {
    ruleSets.save([...allSets, set])
    actions.onRuleSet(set.id)
    setImportProblem(null)
    setEditingSet({ id: set.id, note, isNew: note === null })
  }
  const importRuleSet = async () => {
    setImportProblem(null)
    try {
      const file = await backend.importRuleFile()
      if (!file) {
        return
      }
      const read = importedSet(file, allSets)
      if ('error' in read) {
        setImportProblem(`Could not import ${file.name}: ${read.error}`)
        return
      }
      addSet(
        read.set,
        importNote({
          rules: read.set.rules,
          skipped: read.skipped,
          name: read.set.name,
          byTarget: new Map(),
          problems: [],
        }),
      )
    } catch (e) {
      setImportProblem((e as Error).message)
    }
  }

  const setupsNote =
    setups === null
      ? 'Reading your Fusion setups…'
      : groups.length === 0 || intoTheirs
        ? null
        : 'Toolpath makes setups of its own beside yours.'
  // Why "Use my Fusion setups" can't be picked, on its tooltip; null where it can.
  const noTheirs = anyUsable
    ? null
    : setups === null
      ? 'Reading your Fusion setups…'
      : 'You have no milling setups for this part in Fusion: Toolpath makes its own.'
  const cribWords =
    values.toolCrib.length === 0
      ? 'Toolpath default tools'
      : values.toolCrib.map((entry, at) => `${at + 1} ${entryName(entry)}`).join(' · ')

  // No tips: the bar says only what went wrong, beside its buttons.
  const statusBar = (
    <div className="flex shrink-0 items-center gap-2 border-t border-gray-200 px-2 py-2 dark:border-zinc-800">
      {status ? (
        <p
          className="line-clamp-2 min-w-0 flex-1 text-xs text-danger"
          title={typeof status === 'string' ? status : undefined}
        >
          {status}
        </p>
      ) : null}
      {statusAction}
      {stepActions ? <StepActions>{stepActions}</StepActions> : null}
    </div>
  )

  // A list opened over the form: the rule set being edited, or the tool libraries.
  let sheet: ReactNode = null
  if (editingSet && editedSet) {
    sheet = (
      <SheetPage title="Rules" onClose={closeRules}>
        <RulesSheet
          key={editedSet.id}
          set={editedSet}
          problem={ruleSets.problem}
          disabled={disabled}
          note={editingSet.note}
          nameFirst={editingSet.isNew}
          onSet={(next) =>
            ruleSets.save(allSets.map((each) => (each.id === next.id ? next : each)))
          }
          onDuplicate={() => {
            const copy = copiedSet(editedSet, allSets)
            ruleSets.save([...allSets, copy])
            setEditingSet({
              id: copy.id,
              note: `A copy of ${editedSet.name || 'the set'}.`,
              isNew: false,
            })
          }}
          onDelete={() => {
            ruleSets.save(allSets.filter((each) => each.id !== editedSet.id))
            if (checkedSet?.id === editedSet.id) {
              actions.onRuleSet(null)
            }
            closeRules()
          }}
        />
      </SheetPage>
    )
  } else if (librariesOpen) {
    sheet = (
      <SheetPage title="Tool libraries" onClose={closeLibraries}>
        <Section
          label="Used, in order"
          note="Toolpath tries them top to bottom. Alt+↑ ↓ re-ranks the one focused, Delete takes it out."
        >
          <RankedCrib crib={values.toolCrib} disabled={disabled} onCrib={actions.onCrib} />
        </Section>
        <Section label="Add a library">
          <LibraryPicker crib={values.toolCrib} disabled={disabled} onCrib={actions.onCrib} />
        </Section>
      </SheetPage>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Behind a sheet, the form stays in sight but out of reach. */}
        <div
          className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-4"
          inert={sheet !== null}
          aria-hidden={sheet !== null || undefined}
        >
          {fusionError ? (
            <Alert variant="danger">Fusion can&apos;t be read: {fusionError}</Alert>
          ) : null}

          <Section label="Setups" note={setupsNote}>
            <Toggle
              value={values.setupMode}
              // Toolpath UI's toggle items can't be disabled one by one (and a disabled one shows no
              // tooltip): "Use my Fusion setups" is refused here instead, and says why on hover.
              onValueChange={(mode) => {
                if (mode !== 'fusion' || noTheirs === null) {
                  actions.onSetupMode(mode as SetupMode)
                }
              }}
              disabled={disabled}
              size="lg"
              className="w-full [&>*]:flex-1"
              aria-label="Where Toolpath's CAM goes"
            >
              <Toggle.Item value="create">Create setups</Toggle.Item>
              {noTheirs === null ? (
                <Toggle.Item value="fusion">Use my Fusion setups</Toggle.Item>
              ) : (
                // The tip inside the item: the kit's toggle counts only its own items as children.
                // Its words fill the item, so the tip answers anywhere on it.
                <Toggle.Item
                  value="fusion"
                  className="cursor-not-allowed px-0 opacity-40 [&>[data-trigger]]:flex [&>[data-trigger]]:size-full"
                >
                  <Tooltip tip={noTheirs}>
                    <span className="flex size-full items-center justify-center px-4">
                      Use my Fusion setups
                    </span>
                  </Tooltip>
                </Toggle.Item>
              )}
            </Toggle>
            {intoTheirs && theirs.length > 0 ? (
              <div className="mt-2">
                <SetupsTable
                  setups={theirs}
                  leftOut={values.leftOutSetups}
                  disabled={disabled}
                  onLeftOut={actions.onLeftOutSetups}
                  open={open}
                />
              </div>
            ) : null}
          </Section>

          {intoTheirs ? null : (
            <>
              <Section label="Part body">
                <BodySelect
                  purpose="part"
                  current={values.body?.name ?? null}
                  disabled={disabled}
                  otherPicking={picking === 'stock'}
                  onPicking={partPicking}
                  onPicked={(body) => actions.onBody({ token: body.token, name: body.name })}
                  onCleared={() => actions.onBody(null)}
                />
              </Section>
              <Section
                label="Stock body"
                note={
                  values.stock
                    ? 'Plans still use Toolpath’s automatic stock: a stock body isn’t sent yet.'
                    : 'None: Toolpath sizes the stock.'
                }
              >
                <BodySelect
                  purpose="stock"
                  current={values.stock?.name ?? null}
                  disabled={disabled || !values.body}
                  otherPicking={picking === 'part'}
                  onPicking={stockPicking}
                  onPicked={(body) => actions.onStock({ token: body.token, name: body.name })}
                  onCleared={() => actions.onStock(null)}
                />
              </Section>
              <Section label="Workholding" note={WORKHOLDING_NOTES[values.workholding]}>
                <Toggle
                  value={values.workholding}
                  onValueChange={(chosen) => isWorkholding(chosen) && actions.onWorkholding(chosen)}
                  disabled={disabled}
                  size="lg"
                  className="w-full [&>*]:flex-1"
                  aria-label="How Toolpath holds the part"
                >
                  {WORKHOLDINGS.map((each) => (
                    <Toggle.Item key={each} value={each}>
                      {WORKHOLDING_LABELS[each]}
                    </Toggle.Item>
                  ))}
                </Toggle>
              </Section>
            </>
          )}

          <Section
            label="Material"
            note={
              fusionMaterial ? (
                <>
                  In Fusion: {fusionMaterial}
                  {!fromFusion ? (
                    ' — Toolpath plans none like it yet'
                  ) : fromFusion !== values.materialId ? (
                    <>
                      {' · '}
                      <InlineAction
                        disabled={disabled}
                        onClick={() => actions.onMaterial(fromFusion)}
                      >
                        Use {MATERIAL_LABELS[fromFusion]}
                      </InlineAction>
                    </>
                  ) : null}
                </>
              ) : null
            }
          >
            <SelectField
              label="Material"
              choices={KERNEL_MATERIALS.map((material) => ({
                value: material,
                label: MATERIAL_LABELS[material],
              }))}
              value={values.materialId ?? null}
              disabled={disabled}
              onChange={(material) => actions.onMaterial(material as KernelMaterial)}
            />
          </Section>

          <Section label="Tool libraries">
            <button
              ref={librariesLine}
              type="button"
              aria-label={`Tool libraries: ${cribWords}`}
              className={cn(TRIGGER, 'gap-2 hover:bg-gray-50 dark:hover:bg-zinc-800')}
              disabled={disabled}
              onClick={() => setLibrariesOpen(true)}
            >
              <BooksIcon className="size-4 shrink-0 text-gray-400 dark:text-zinc-400" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{cribWords}</span>
              <CaretRightIcon
                className="size-3 shrink-0 text-gray-400 dark:text-zinc-400"
                aria-hidden
              />
            </button>
          </Section>

          <Section
            label="Rules"
            note={
              importProblem ? (
                <span className="text-danger">{importProblem}</span>
              ) : ruleSets.problem ? (
                <span className="text-danger">{ruleSets.problem}</span>
              ) : checkedSet ? (
                'Review flags what breaks them.'
              ) : null
            }
          >
            <RuleSetPicker
              sets={ruleSets.sets}
              chosenId={checkedSet?.id ?? null}
              disabled={disabled}
              onChoose={actions.onRuleSet}
              onNew={() => addSet(addedSet(allSets), null)}
              onImport={() => void importRuleSet()}
              onEdit={(id) => setEditingSet({ id, note: null, isNew: false })}
            />
          </Section>
        </div>
        {sheet}
      </div>
      {statusBar}
    </div>
  )
}
