import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UnitsProvider } from '../quoting/common/units-context'
import type { DfmRule } from '../quoting/common/dfm-rule-sets'
import { RuleSetPicker, RulesSheet } from './rules-sheet'
import type { RuleSet } from './rule-sets'

const files = vi.hoisted(() => ({
  importRuleFile: vi.fn(),
  exportRuleFile: vi.fn(),
}))
vi.mock('../backend/backend', () => ({ backend: files }))

const DEEP: DfmRule = {
  id: 'deep',
  target: 'feature',
  subject: 'hole',
  metric: 'ld',
  op: 'gte',
  value: 10,
  color: 'orange',
  enabled: true,
  materialIds: [],
}
const SHOP: RuleSet = { id: 'shop', name: 'Shop', rules: [DEEP] }
const PLATE: RuleSet = { id: 'plate', name: 'Plate', rules: [] }

interface Props {
  start: RuleSet
  onSets: (sets: RuleSet[]) => void
  onDuplicate: () => void
  onDelete: () => void
  nameFirst?: boolean
}

/** The sheet as Settings holds it: one set, each change kept and seen. */
const Held = ({ start, onSets, onDuplicate, onDelete, nameFirst }: Props) => {
  const [set, setSet] = useState(start)
  return (
    <RulesSheet
      set={set}
      problem={null}
      disabled={false}
      nameFirst={nameFirst}
      onSet={(next) => {
        onSets([next])
        setSet(next)
      }}
      onDuplicate={onDuplicate}
      onDelete={onDelete}
    />
  )
}

const draw = (start: RuleSet = SHOP, nameFirst = false) => {
  const onSets = vi.fn()
  const onDuplicate = vi.fn()
  const onDelete = vi.fn()
  render(
    <UnitsProvider>
      <Held
        start={start}
        onSets={onSets}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
        nameFirst={nameFirst}
      />
    </UnitsProvider>,
  )
  return { onSets, onDuplicate, onDelete }
}

const setMenu = async (item: string) => {
  fireEvent.click(screen.getByRole('button', { name: 'Rule set actions' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: item }))
}

beforeEach(() => {
  files.importRuleFile.mockReset()
  files.exportRuleFile.mockReset()
})

describe('Settings’ Rules dropdown', () => {
  const drawPicker = (chosenId: string | null = 'shop') => {
    const calls = { onChoose: vi.fn(), onNew: vi.fn(), onImport: vi.fn(), onEdit: vi.fn() }
    render(<RuleSetPicker sets={[SHOP, PLATE]} chosenId={chosenId} disabled={false} {...calls} />)
    fireEvent.click(screen.getByRole('button', { name: chosenId ? 'Rules: Shop' : 'Rules: None' }))
    return calls
  }

  it('offers New set and Import… first, then None and each set with its pencil', async () => {
    drawPicker()
    await screen.findAllByRole('menuitem')
    expect(
      screen
        .getAllByRole('menuitem')
        .map((item) => item.getAttribute('aria-label') ?? item.textContent),
    ).toEqual([
      'New set',
      'Import…',
      'None',
      'Shop1 rule',
      'Edit Shop',
      'Plate0 rules',
      'Edit Plate',
    ])
  })

  it('chooses a set by its name, and opens nothing', async () => {
    const { onChoose, onEdit } = drawPicker(null)
    fireEvent.click(await screen.findByRole('menuitem', { name: /^Plate/ }))
    expect(onChoose).toHaveBeenCalledWith('plate')
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('opens a set to edit by its pencil, without choosing it', async () => {
    const { onChoose, onEdit } = drawPicker()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit Plate' }))
    expect(onEdit).toHaveBeenCalledWith('plate')
    expect(onChoose).not.toHaveBeenCalled()
  })

  it('makes a new set, or imports one, from its top', async () => {
    const { onNew, onImport } = drawPicker()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'New set' }))
    expect(onNew).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Rules: Shop' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Import…' }))
    expect(onImport).toHaveBeenCalled()
  })
})

describe('the Rules sheet, of one set', () => {
  it('lists the set’s rules, each with what it checks, and no sections', () => {
    draw()
    const rules = within(screen.getByRole('region', { name: 'Rules in Shop' })).getAllByRole(
      'listitem',
    )
    expect(rules).toHaveLength(1)
    expect(rules[0]!.textContent).toMatch(/^Feature/)
    expect(screen.queryByRole('heading', { name: /Features/ })).toBeNull()
  })

  it('renames the set', () => {
    const { onSets } = draw()
    fireEvent.change(screen.getByRole('textbox', { name: 'Rule set name' }), {
      target: { value: 'Shop floor' },
    })
    expect(onSets).toHaveBeenLastCalledWith([{ ...SHOP, name: 'Shop floor' }])
  })

  it('puts the keyboard on the name of a set just made', () => {
    draw(PLATE, true)
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Rule set name' }))
  })

  it('duplicates the set from its menu', async () => {
    const { onDuplicate } = draw()
    await setMenu('Duplicate')
    expect(onDuplicate).toHaveBeenCalled()
  })

  it('deletes the set only once confirmed', async () => {
    const { onDelete } = draw()
    await setMenu('Delete set')
    expect(onDelete).not.toHaveBeenCalled()
    expect(screen.getByText('Delete Shop?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onDelete).toHaveBeenCalled()
  })

  it('exports the set through Fusion as a rule-set file', async () => {
    files.exportRuleFile.mockResolvedValue({ name: 'Shop.json' })
    draw()
    await setMenu('Export…')
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('Exported Shop as Shop.json.'),
    )
    const [fileName, text] = files.exportRuleFile.mock.lastCall as [string, string]
    expect(fileName).toBe('Shop.json')
    expect(JSON.parse(text)).toMatchObject({
      kind: 'toolpath-dfm-rules',
      name: 'Shop',
      rules: [{ metric: 'ld', value: 10 }],
    })
  })

  it('changes a rule’s colour from its dot in the list, without opening the rule', () => {
    const { onSets } = draw()
    expect(screen.queryByRole('group', { name: 'Colour' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Change colour:/ }))
    const colours = within(screen.getByRole('group', { name: 'Colour' }))
    expect(colours.getAllByRole('button').map((each) => each.getAttribute('aria-label'))).toEqual([
      'Red',
      'Orange',
      'Amber',
      'Yellow',
      'Brown',
    ])
    expect(colours.getByRole('button', { name: 'Orange' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(colours.getByRole('button', { name: 'Red' }))
    expect(onSets).toHaveBeenLastCalledWith([{ ...SHOP, rules: [{ ...DEEP, color: 'red' }] }])
    expect(screen.queryByRole('group', { name: 'Colour' })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Edit rule' })).toBeNull()
  })

  it('turns a rule off, kept in the set', () => {
    const { onSets } = draw()
    fireEvent.click(screen.getByRole('switch', { name: 'Turn rule off' }))
    expect(onSets).toHaveBeenLastCalledWith([{ ...SHOP, rules: [{ ...DEEP, enabled: false }] }])
  })
})

describe('the rule form, in place in the list', () => {
  const form = (name: 'New rule' | 'Edit rule') => within(screen.getByRole('group', { name }))

  it('makes a rule under the list: first what it checks, then the rule, added last in the set', async () => {
    const { onSets } = draw()
    fireEvent.click(screen.getByRole('button', { name: 'New rule' }))
    // The form takes New rule's place.
    expect(
      screen
        .getByRole('region', { name: 'Rules in Shop' })
        .contains(screen.getByRole('group', { name: 'New rule' })),
    ).toBe(true)
    expect(form('New rule').getByRole('button', { name: 'Add rule' })).toBeDisabled()
    fireEvent.click(form('New rule').getByRole('button', { name: 'Tools' }))
    fireEvent.click(form('New rule').getByRole('button', { name: 'New rule' }))
    fireEvent.click((await screen.findAllByRole('menuitem'))[0]!)
    fireEvent.click(form('New rule').getByRole('button', { name: 'Add rule' }))
    const rules = (onSets.mock.lastCall![0] as RuleSet[])[0]!.rules
    expect(rules).toHaveLength(2)
    expect(rules[1]).toMatchObject({ target: 'tool', enabled: true, materialIds: [] })
    expect(screen.queryByRole('group', { name: 'New rule' })).toBeNull()
    expect(screen.getAllByRole('listitem')[1]!.textContent).toMatch(/^Tool/)
  })

  it('starts the rule again when what it checks is changed', async () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'New rule' }))
    fireEvent.click(form('New rule').getByRole('button', { name: 'New rule' }))
    fireEvent.click((await screen.findAllByRole('menuitem'))[0]!)
    expect(form('New rule').getByRole('button', { name: 'Add rule' })).not.toBeDisabled()
    fireEvent.click(form('New rule').getByRole('button', { name: 'Operations' }))
    expect(form('New rule').getByRole('button', { name: 'Add rule' })).toBeDisabled()
  })

  it('adds nothing when cancelled, or left with Escape, and gives New rule back', () => {
    const { onSets } = draw()
    fireEvent.click(screen.getByRole('button', { name: 'New rule' }))
    fireEvent.click(form('New rule').getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('group', { name: 'New rule' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'New rule' }))
    fireEvent.keyDown(screen.getByRole('group', { name: 'New rule' }), { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'New rule' })).toBeNull()
    expect(screen.getByRole('button', { name: 'New rule' })).toBeTruthy()
    expect(onSets).not.toHaveBeenCalled()
  })

  it('opens a rule pressed in the list in its own row, and saves it in its place', () => {
    const { onSets } = draw()
    fireEvent.click(screen.getByRole('button', { name: /^Edit rule:/ }))
    const row = screen.getAllByRole('listitem')[0]!
    expect(row.contains(screen.getByRole('group', { name: 'Edit rule' }))).toBe(true)
    expect(form('Edit rule').queryByRole('button', { name: 'Tools' })).toBeNull()
    expect(form('Edit rule').getByText('Feature')).toBeTruthy()
    fireEvent.change(form('Edit rule').getByRole('textbox', { name: 'Note' }), {
      target: { value: 'Long drill' },
    })
    fireEvent.click(form('Edit rule').getByRole('button', { name: 'Save' }))
    expect(onSets).toHaveBeenLastCalledWith([{ ...SHOP, rules: [{ ...DEEP, note: 'Long drill' }] }])
    expect(screen.getByRole('button', { name: 'Edit rule: Long drill' })).toBeTruthy()
  })

  it('opens one form at a time: a rule pressed while making one', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'New rule' }))
    fireEvent.click(screen.getByRole('button', { name: /^Edit rule:/ }))
    expect(screen.queryByRole('group', { name: 'New rule' })).toBeNull()
    expect(screen.getByRole('group', { name: 'Edit rule' })).toBeTruthy()
  })

  it('deletes a rule from its form', () => {
    const { onSets } = draw()
    fireEvent.click(screen.getByRole('button', { name: /^Edit rule:/ }))
    fireEvent.click(form('Edit rule').getByRole('button', { name: 'Delete rule' }))
    expect(onSets).toHaveBeenLastCalledWith([{ ...SHOP, rules: [] }])
    expect(screen.getByText('No rules in this set yet.')).toBeTruthy()
  })
})
