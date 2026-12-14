import {
  CaretUpDownIcon,
  CheckIcon,
  DotsThreeIcon,
  ListChecksIcon,
  PencilSimpleIcon,
  PlusIcon,
  UploadSimpleIcon,
} from '@phosphor-icons/react'
import { describeRule, RULE_COLORS } from '@toolpath/rules'
import { Alert, Button, cn, IconButton, Input, Menu, Swatch, Switch } from '@toolpath/ui'
import { type ReactNode, useState } from 'react'
import { backend } from '../backend/backend'
import { vocabularyFor, type DfmRule } from '../quoting/common/dfm-rule-sets'
import { useUnits } from '../quoting/common/units-context'
import { RuleForm, TYPES } from './rule-form'
import { chosenSet, exportedSet, type RuleSet } from './rule-sets'
import { TRIGGER } from './select-field'

/*
  Rules in Settings. Settings' Rules dropdown (`RuleSetPicker`) chooses the set
  the plan is checked against, and nothing else: + New set and Import… at its top, then None and
  each set, each with a pencil that opens it here. The sheet (`RulesSheet`) edits that one set,
  opened over Settings as the tool libraries are: its name, a ⋯ menu (Export…, Duplicate, Delete
  set), and its rules as one list, each named by what it checks: no sections. A rule's colour is
  changed from its dot in the list; New rule opens the rule form (`rule-form.tsx`) under the list,
  a press on a rule opens it in that rule's place. Files go through Fusion's own dialogs (the
  palette's browser saves no downloads).
*/

const ruleCount = (count: number) => (count === 1 ? '1 rule' : `${count} rules`)

const setName = (set: RuleSet) => set.name || 'Unnamed rules'

interface Props {
  children: ReactNode
}

const Heading = ({ children }: Props) => {
  return (
    <h3 className="mb-1.5 text-2xs font-semibold tracking-wide text-gray-500 uppercase dark:text-zinc-400">
      {children}
    </h3>
  )
}

export interface RuleSetPickerProps {
  /** Null while they are read. */
  sets: ReadonlyArray<RuleSet> | null
  chosenId: string | null
  disabled: boolean
  onChoose: (id: string | null) => void
  onNew: () => void
  onImport: () => void
  onEdit: (id: string) => void
}

/** Settings' Rules dropdown: chooses the set; + New set, Import…, and a pencil to edit each. */
export const RuleSetPicker = ({
  sets,
  chosenId,
  disabled,
  onChoose,
  onNew,
  onImport,
  onEdit,
}: RuleSetPickerProps) => {
  const all = sets ?? []
  const chosen = chosenSet(all, chosenId)
  const words = chosen ? `${setName(chosen)} · ${ruleCount(chosen.rules.length)}` : 'None'
  const row = 'flex min-w-0 flex-1 items-center gap-2'
  return (
    <Menu>
      <Menu.Trigger
        nativeButton
        disabled={disabled || sets === null}
        render={
          <button
            type="button"
            aria-label={`Rules: ${chosen ? setName(chosen) : 'None'}`}
            className={cn(TRIGGER, 'gap-2 hover:bg-gray-50 dark:hover:bg-zinc-800')}
          >
            <ListChecksIcon
              className="size-4 shrink-0 text-gray-400 dark:text-zinc-400"
              aria-hidden
            />
            <span className="min-w-0 flex-1 truncate">
              {sets === null ? 'Reading your rule sets…' : words}
            </span>
            <CaretUpDownIcon
              weight="bold"
              className="size-3.5 shrink-0 text-gray-300 dark:text-zinc-400"
              aria-hidden
            />
          </button>
        }
      />
      <Menu.Popover className="min-w-[var(--anchor-width)]">
        <Menu.Item onClick={onNew}>
          <span className={row}>
            <PlusIcon
              weight="bold"
              className="size-3.5 text-gray-400 dark:text-zinc-400"
              aria-hidden
            />
            New set
          </span>
        </Menu.Item>
        <Menu.Item onClick={onImport}>
          <span className={row}>
            <UploadSimpleIcon
              weight="bold"
              className="size-3.5 text-gray-400 dark:text-zinc-400"
              aria-hidden
            />
            Import…
          </span>
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item onClick={() => onChoose(null)}>
          <span className={row}>
            <CheckIcon
              weight="bold"
              className={cn('size-3.5 text-info', chosen && 'invisible')}
              aria-hidden
            />
            None
          </span>
        </Menu.Item>
        {all.map((set) => (
          <div key={set.id} className="flex items-center">
            <Menu.Item className="min-w-0 flex-1" onClick={() => onChoose(set.id)}>
              <span className={row}>
                <CheckIcon
                  weight="bold"
                  className={cn(
                    'size-3.5 shrink-0 text-info',
                    chosen?.id !== set.id && 'invisible',
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate">{setName(set)}</span>
                <span className="shrink-0 text-xs text-gray-400 dark:text-zinc-400">
                  {ruleCount(set.rules.length)}
                </span>
              </span>
            </Menu.Item>
            <Menu.Item
              aria-label={`Edit ${setName(set)}`}
              title="Edit its rules"
              className="w-auto shrink-0 px-2.5"
              onClick={() => onEdit(set.id)}
            >
              <PencilSimpleIcon className="size-3.5 text-gray-500 dark:text-zinc-300" aria-hidden />
            </Menu.Item>
          </div>
        ))}
      </Menu.Popover>
    </Menu>
  )
}

export interface RulesSheetProps {
  set: RuleSet
  /** Why the sets couldn't be read or kept. */
  problem: string | null
  disabled: boolean
  /** What opened it said: an import's rules read and skipped. */
  note?: string | null
  /** A new set: its name, to type it. */
  nameFirst?: boolean
  onSet: (set: RuleSet) => void
  onDuplicate: () => void
  onDelete: () => void
}

/** One set's rules, over Settings: its name, its ⋯ menu, and its rules. */
export const RulesSheet = ({
  set: chosen,
  problem,
  disabled,
  note: firstNote = null,
  nameFirst = false,
  onSet,
  onDuplicate,
  onDelete,
}: RulesSheetProps) => {
  const { units } = useUnits()
  const editorUnits = units === 'in' ? 'inch' : 'mm'
  // What the last file action did; an import's skipped rules, or why not.
  const [note, setNote] = useState<{ tone: 'info' | 'danger'; text: string } | null>(
    firstNote ? { tone: 'info', text: firstNote } : null,
  )
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  // The rule whose colours show under it, to choose another without opening it.
  const [pickingColor, setPickingColor] = useState<string | null>(null)
  // The rule in the form: null to make one.
  const [editing, setEditing] = useState<{ rule: DfmRule | null } | null>(null)
  // Shutting the form gives the keyboard back to the row it was, or to New rule.
  const closeForm = (ruleId: string | null) => {
    setEditing(null)
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          ruleId ? `[data-rule-row="${CSS.escape(ruleId)}"]` : '[data-new-rule]',
        )
        ?.focus(),
    )
  }

  const replace = onSet
  const updateRule = (rule: DfmRule) =>
    replace({ ...chosen, rules: chosen.rules.map((each) => (each.id === rule.id ? rule : each)) })
  const exportFile = async () => {
    setBusy(true)
    setNote(null)
    try {
      const { fileName, text } = exportedSet(chosen)
      const saved = await backend.exportRuleFile(fileName, text)
      if (saved) {
        setNote({ tone: 'info', text: `Exported ${setName(chosen)} as ${saved.name}.` })
      }
    } catch (e) {
      setNote({ tone: 'danger', text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }
  const locked = disabled || busy

  return (
    <div className="flex flex-col gap-4">
      {problem ? <Alert variant="danger">{problem}</Alert> : null}
      <section aria-label="Rule set">
        <Heading>Name</Heading>
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <Input
              variant="secondary"
              id="rule-set-name"
              name="ruleSetName"
              aria-label="Rule set name"
              autoFocus={nameFirst}
              value={chosen.name}
              disabled={locked}
              placeholder="Unnamed rules"
              onValueChange={(name) => replace({ ...chosen, name: name ?? '' })}
            />
          </div>
          <Menu>
            <Menu.Trigger
              nativeButton
              disabled={locked}
              render={
                <IconButton aria-label="Rule set actions" variant="secondary" size="md">
                  <DotsThreeIcon weight="bold" />
                </IconButton>
              }
            />
            <Menu.Popover className="min-w-36">
              <Menu.Item onClick={() => void exportFile()}>Export…</Menu.Item>
              <Menu.Item onClick={onDuplicate}>Duplicate</Menu.Item>
              <Menu.Divider />
              <Menu.Item onClick={() => setConfirmDelete(true)}>Delete set</Menu.Item>
            </Menu.Popover>
          </Menu>
        </div>
        {confirmDelete ? (
          <div className="mt-2 flex items-center gap-2 rounded-md border border-danger/30 bg-danger/5 px-2 py-1.5">
            <p className="min-w-0 flex-1 text-xs text-gray-700 dark:text-zinc-200">
              Delete {setName(chosen)}?
            </p>
            <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={onDelete}>
              Delete
            </Button>
          </div>
        ) : null}
        {note ? (
          <p
            role="status"
            className={cn(
              'mt-1.5 text-xs',
              note.tone === 'danger' ? 'text-danger' : 'text-gray-500 dark:text-zinc-300',
            )}
          >
            {note.text}
          </p>
        ) : null}
      </section>

      {
        <section aria-label={`Rules in ${setName(chosen)}`}>
          <Heading>Rules</Heading>
          {chosen.rules.length > 0 ? (
            <ul className="divide-y divide-gray-100 overflow-hidden rounded-md border border-gray-200 bg-white dark:divide-zinc-800 dark:border-zinc-700 dark:bg-zinc-950">
              {chosen.rules.map((rule) => {
                const words =
                  rule.note || describeRule(rule, editorUnits, vocabularyFor(rule.target))
                if (editing?.rule?.id === rule.id) {
                  return (
                    <li key={rule.id} className="bg-gray-50 px-2 py-2 dark:bg-zinc-900">
                      <RuleForm
                        rule={rule}
                        units={editorUnits}
                        onClose={() => closeForm(rule.id)}
                        onSave={(next) => {
                          replace({
                            ...chosen,
                            rules: chosen.rules.map((each) => (each.id === next.id ? next : each)),
                          })
                          closeForm(rule.id)
                        }}
                        onDelete={() => {
                          replace({
                            ...chosen,
                            rules: chosen.rules.filter((each) => each.id !== rule.id),
                          })
                          closeForm(null)
                        }}
                      />
                    </li>
                  )
                }
                return (
                  <li key={rule.id} className="px-2 py-1.5">
                    <div className={cn('flex items-start gap-2', !rule.enabled && 'opacity-55')}>
                      <span className="mt-0.5 flex shrink-0 items-center">
                        <Switch
                          aria-label={rule.enabled ? 'Turn rule off' : 'Turn rule on'}
                          checked={rule.enabled}
                          disabled={locked}
                          onCheckedChange={(enabled: boolean) => updateRule({ ...rule, enabled })}
                        />
                      </span>
                      {/* The colour changes here, without opening the rule. */}
                      {locked ? (
                        <Swatch color={rule.color} className="mt-1" />
                      ) : (
                        <Swatch
                          color={rule.color}
                          label={`Change colour: ${words}`}
                          className="mt-1"
                          onClick={() =>
                            setPickingColor((was) => (was === rule.id ? null : rule.id))
                          }
                        />
                      )}
                      <button
                        type="button"
                        data-rule-row={rule.id}
                        disabled={locked}
                        aria-label={`Edit rule: ${words}`}
                        onClick={() => setEditing({ rule })}
                        className="min-w-0 flex-1 rounded text-left outline-none hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-info/60 disabled:cursor-not-allowed dark:hover:bg-zinc-800"
                      >
                        <span className="block text-2xs text-gray-400 dark:text-zinc-400">
                          {TYPES.find((each) => each.key === rule.target)?.one}
                        </span>
                        <span className="block text-sm text-gray-700 dark:text-zinc-200">
                          {words}
                        </span>
                      </button>
                    </div>
                    {pickingColor === rule.id && !locked ? (
                      <div
                        role="group"
                        aria-label="Colour"
                        className="flex flex-wrap items-center gap-1.5 pt-1.5 pl-[3.25rem]"
                      >
                        {RULE_COLORS.map((each) => (
                          <button
                            key={each.id}
                            type="button"
                            aria-label={each.name}
                            aria-pressed={rule.color === each.id}
                            title={each.name}
                            onClick={() => {
                              updateRule({ ...rule, color: each.id })
                              setPickingColor(null)
                            }}
                            className={cn(
                              'size-5 cursor-pointer rounded-full ring-1 ring-black/10 outline-none focus-visible:ring-2 focus-visible:ring-info dark:ring-white/15',
                              rule.color === each.id &&
                                'ring-2 ring-gray-600 ring-offset-1 dark:ring-zinc-100 dark:ring-offset-zinc-900',
                            )}
                            style={{ backgroundColor: each.value }}
                          />
                        ))}
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-xs text-gray-500 dark:text-zinc-300">No rules in this set yet.</p>
          )}
          {editing && editing.rule === null ? (
            <RuleForm
              rule={null}
              units={editorUnits}
              className="mt-2 rounded-md border border-gray-200 bg-gray-50 p-2 dark:border-zinc-700 dark:bg-zinc-900"
              onClose={() => closeForm(null)}
              onSave={(rule) => {
                replace({ ...chosen, rules: [...chosen.rules, rule] })
                closeForm(rule.id)
              }}
            />
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="mt-2"
              data-new-rule
              disabled={locked}
              onClick={() => setEditing({ rule: null })}
            >
              <span className="flex items-center gap-1">
                <PlusIcon weight="bold" className="size-3" aria-hidden />
                New rule
              </span>
            </Button>
          )}
        </section>
      }
    </div>
  )
}
