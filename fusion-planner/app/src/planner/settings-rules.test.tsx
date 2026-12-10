import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { UnitsProvider } from '../quoting/common/units-context'
import { SettingsPage, type SettingsActions, type SettingsValues } from './settings-page'
import { resetRuleSets } from './use-rule-sets'

const kept = vi.hoisted(() => ({
  ruleSets: vi.fn(),
  saveRuleSets: vi.fn(),
  importRuleFile: vi.fn(),
}))
vi.mock('../backend/backend', () => ({
  backend: {
    ...kept,
    libraryIndex: () => Promise.resolve({ libraries: [], failed: 0 }),
    libraryFolder: () => Promise.resolve({ libraries: [], folders: [] }),
    pickBody: () => new Promise(() => {}),
    cancelPick: () => Promise.resolve(),
  },
  onJob: () => () => {},
}))

const values = (ruleSetId: string | null): SettingsValues => ({
  body: null,
  stock: null,
  materialId: 'Aluminum',
  toolCrib: [],
  setupMode: 'create',
  leftOutSetups: [],
  workholding: 'syntheticVise',
  ruleSetId,
})

const draw = (ruleSetId: string | null) => {
  const onRuleSet = vi.fn()
  const actions: SettingsActions = {
    onBody: vi.fn(),
    onStock: vi.fn(),
    onMaterial: vi.fn(),
    onCrib: vi.fn(),
    onSetupMode: vi.fn(),
    onLeftOutSetups: vi.fn(),
    onWorkholding: vi.fn(),
    onRuleSet,
  }
  render(
    <UnitsProvider>
      <SettingsPage
        values={values(ruleSetId)}
        actions={actions}
        setups={[]}
        fusion={null}
        fusionError={null}
        status=""
      />
    </UnitsProvider>,
  )
  return onRuleSet
}

/** Opens Settings' Rules dropdown once the sets are read, and presses one of its items. */
const pick = async (trigger: string, item: string | RegExp) => {
  await waitFor(() => expect(screen.getByRole('button', { name: trigger })).not.toBeDisabled())
  fireEvent.click(screen.getByRole('button', { name: trigger }))
  fireEvent.click(await screen.findByRole('menuitem', { name: item }))
}

beforeEach(() => {
  resetRuleSets()
  kept.ruleSets.mockReset().mockResolvedValue(null)
  kept.saveRuleSets.mockReset().mockResolvedValue({ ok: true })
  kept.importRuleFile.mockReset()
})

describe('Settings’ rules', () => {
  it('check against none to start with', () => {
    draw(null)
    expect(screen.getByRole('button', { name: 'Rules: None' })).toBeInTheDocument()
  })

  it('name the set chosen, once the sets are read', async () => {
    draw('standard')
    expect(
      await screen.findByRole('button', { name: 'Rules: Standard checks' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Review flags what breaks them.')).toBeInTheDocument()
  })

  it('choose a set from the dropdown, without opening anything', async () => {
    const onRuleSet = draw(null)
    await pick('Rules: None', /^Standard checks/)
    expect(onRuleSet).toHaveBeenCalledWith('standard')
    expect(screen.queryByRole('heading', { name: 'Rules', level: 2 })).toBeNull()
  })

  it('open a set by its pencil over Settings, and go back by the < to the dropdown', async () => {
    const onRuleSet = draw(null)
    await pick('Rules: None', 'Edit Standard checks')
    expect(screen.getByRole('heading', { name: 'Rules', level: 2 })).toBeInTheDocument()
    expect((screen.getByRole('textbox', { name: 'Rule set name' }) as HTMLInputElement).value).toBe(
      'Standard checks',
    )
    expect(onRuleSet).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull()
    // Over the form, which stays behind it, out of reach; no ✕ under the palette's own.
    expect(screen.queryByRole('button', { name: 'Close Rules' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Rules: / })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }))
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rules: None' })),
    )
  })

  it('make a new set from the dropdown: kept, chosen, and opened with its name to type', async () => {
    const onRuleSet = draw(null)
    await pick('Rules: None', 'New set')
    expect(kept.saveRuleSets).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'standard', name: 'Standard checks' }),
      expect.objectContaining({ name: 'New rules', rules: [] }),
    ])
    expect(onRuleSet).toHaveBeenCalledWith(expect.stringMatching(/^set-/))
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Rule set name' }))
  })

  it('import a set from the dropdown as a new one, chosen, opened, and saying what it read', async () => {
    kept.importRuleFile.mockResolvedValue({
      name: 'steel.json',
      text: JSON.stringify({
        name: 'Steel',
        rules: [
          {
            id: 'x',
            target: 'feature',
            subject: 'hole',
            metric: 'ld',
            op: 'gte',
            value: 6,
            color: 'red',
          },
        ],
      }),
    })
    const onRuleSet = draw(null)
    await pick('Rules: None', 'Import…')
    await waitFor(() => expect(onRuleSet).toHaveBeenCalledWith(expect.stringMatching(/^set-/)))
    expect((screen.getByRole('textbox', { name: 'Rule set name' }) as HTMLInputElement).value).toBe(
      'Steel',
    )
    expect(screen.getByRole('status').textContent).toMatch(/Steel/)
  })

  it('say under the dropdown why a file couldn’t be imported, and add nothing', async () => {
    kept.importRuleFile.mockResolvedValue({ name: 'tools.json', text: 'nope' })
    draw(null)
    await pick('Rules: None', 'Import…')
    expect(
      await screen.findByText('Could not import tools.json: This is not JSON.'),
    ).toBeInTheDocument()
    expect(kept.saveRuleSets).not.toHaveBeenCalled()
  })

  it('delete the set open, back to Settings, checking against none if it was chosen', async () => {
    const onRuleSet = draw('standard')
    await pick('Rules: Standard checks', 'Edit Standard checks')
    fireEvent.click(screen.getByRole('button', { name: 'Rule set actions' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete set' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(kept.saveRuleSets).toHaveBeenLastCalledWith([])
    expect(onRuleSet).toHaveBeenLastCalledWith(null)
    expect(screen.queryByRole('heading', { name: 'Rules', level: 2 })).toBeNull()
  })

  it('say so where the sets couldn’t be kept', async () => {
    kept.saveRuleSets.mockRejectedValue(new Error('disk full'))
    draw(null)
    await pick('Rules: None', 'New set')
    const sheet = await screen.findByRole('region', { name: 'Rules' })
    expect(
      await within(sheet).findByText('Your rule sets couldn’t be kept: disk full'),
    ).toBeInTheDocument()
  })
})
