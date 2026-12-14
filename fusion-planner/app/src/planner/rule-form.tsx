import { describeRule } from '@toolpath/rules'
import { Button, cn, RulesEditor, Toggle, type RulesEditorTarget } from '@toolpath/ui'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { vocabularyFor, type DfmRule, type DfmTarget } from '../quoting/common/dfm-rule-sets'

/*
  A rule being made or changed, in place in the Rules sheet's list (inline, not
  in a pop-up): first what the rule checks (features, tools or operations), then the rule itself on
  the shared rules editor, showing that one rule: its sentence, its colour (its dot) and its note.
  A size smaller than the sheet, and without the editor's own remove button and second
  new-rule row (`.rule-form-editor` in styles/index.css): a rule is deleted here with Delete rule.
*/

export const TYPES: ReadonlyArray<{ key: DfmTarget; label: string; one: string }> = [
  { key: 'feature', label: 'Features', one: 'Feature' },
  { key: 'tool', label: 'Tools', one: 'Tool' },
  { key: 'operation', label: 'Operations', one: 'Operation' },
]

const targetFor = (key: DfmTarget): RulesEditorTarget => {
  const type = TYPES.find((each) => each.key === key)!
  return {
    key,
    label: type.label,
    vocabulary: vocabularyFor(key),
    placeholder: `Choose the ${type.label.toLowerCase()}…`,
  }
}

interface Props {
  children: ReactNode
}

const Label = ({ children }: Props) => {
  return (
    <p className="mb-1 text-2xs font-semibold tracking-wide text-gray-500 uppercase dark:text-zinc-400">
      {children}
    </p>
  )
}

export interface RuleFormProps {
  /** The rule to change, or null to make one. */
  rule: DfmRule | null
  units: 'mm' | 'inch'
  onSave: (rule: DfmRule) => void
  /** Only for a rule being changed. */
  onDelete?: () => void
  onClose: () => void
  className?: string
}

export const RuleForm = ({ rule, units, onSave, onDelete, onClose, className }: RuleFormProps) => {
  const [target, setTarget] = useState<DfmTarget>(
    (rule?.target as DfmTarget | undefined) ?? 'feature',
  )
  const [draft, setDraft] = useState<DfmRule | null>(rule)
  const box = useRef<HTMLDivElement>(null)

  // The keyboard starts in the form as it opens.
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus()
  }, [])

  const making = rule === null
  const type = TYPES.find((each) => each.key === target)!
  return (
    <div
      ref={box}
      role="group"
      aria-label={making ? 'New rule' : 'Edit rule'}
      className={cn('flex flex-col gap-2.5 text-xs', className)}
      onKeyDown={(e) => {
        // Escape cancels the form, without shutting the sheet around it.
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          e.stopPropagation()
          onClose()
        }
      }}
    >
      {making ? (
        <div>
          <Label>Checks</Label>
          <Toggle
            value={target}
            onValueChange={(value) => {
              if (value !== target) {
                // A rule is written in its own kind's words: another kind starts again.
                setTarget(value as DfmTarget)
                setDraft(null)
              }
            }}
            size="sm"
            className="w-full [&>*]:flex-1"
            aria-label="What the rule checks"
          >
            {TYPES.map((each) => (
              <Toggle.Item key={each.key} value={each.key}>
                {each.label}
              </Toggle.Item>
            ))}
          </Toggle>
        </div>
      ) : null}
      <div>
        {making ? (
          <Label>Rule</Label>
        ) : (
          <p className="mb-0.5 text-2xs text-gray-400 dark:text-zinc-400">{type.one}</p>
        )}
        <div className="rule-form-editor rounded-md border border-gray-200 bg-white py-0.5 dark:border-zinc-700 dark:bg-zinc-950">
          <RulesEditor<DfmRule>
            key={target}
            rules={draft ? [draft] : []}
            onChange={(rules) => setDraft(rules[0] ?? null)}
            units={units}
            targets={[targetFor(target)]}
            createRule={(made, key) => ({
              ...made,
              target: key as DfmTarget,
              enabled: true,
              materialIds: [],
            })}
            layout="panel"
            notes={(each) => describeRule(each, units, vocabularyFor(each.target))}
          />
        </div>
        <p className="mt-1 text-2xs text-gray-400 dark:text-zinc-400">
          {draft
            ? 'Press the dot to change its colour. A note is said in Review in place of the rule.'
            : `Choose the ${type.label.toLowerCase()} it is about, then what to flag.`}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {onDelete ? (
          <Button variant="muted" size="sm" className="text-danger" onClick={onDelete}>
            Delete rule
          </Button>
        ) : null}
        <Button variant="secondary" size="sm" className="ml-auto" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="success"
          size="sm"
          disabled={draft === null}
          onClick={() => draft && onSave(draft)}
        >
          {making ? 'Add rule' : 'Save'}
        </Button>
      </div>
    </div>
  )
}
