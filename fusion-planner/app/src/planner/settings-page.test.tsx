import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { FusionSetup } from '../backend/types'
import startPageSource from '../shell/start-page.tsx?raw'
import planPageSource from './plan-page.tsx?raw'
import { SettingsPage, type SettingsActions, type SettingsValues } from './settings-page'

/*
  Settings in its order: where CAM goes first; creating setups, the part and stock bodies; going
  into the user's own, their setups ticked as the legacy add-in's Available Setups; then material
  and tool libraries.
*/

const libraryIndex = vi.hoisted(() => vi.fn())
const libraryFolder = vi.hoisted(() => vi.fn())

vi.mock('../backend/backend', () => ({
  backend: {
    libraryIndex: (place: string, refresh: boolean) => {
      libraryIndex(place, refresh)
      // Hub: Fusion's copy can't be read, and never listed through Fusion.
      if (place === 'Hub' && !refresh) {
        return Promise.resolve({ libraries: [], failed: 0, listedAt: null, source: 'fusion' })
      }
      const scheme = place === 'Local' ? 'local' : 'cloud'
      return Promise.resolve({
        listedAt: place === 'Local' ? undefined : new Date(2026, 11, 7, 9, 41).getTime() / 1000,
        // Cloud: from Fusion's copy, unless listed through Fusion on refresh.
        source: place === 'Local' ? undefined : refresh ? 'fusion' : 'cache',
        libraries: [
          { url: `${scheme}://Drills`, name: 'Drills', path: place },
          { url: `${scheme}://Shop/Mills`, name: 'Mills', path: `${place} / Shop` },
          {
            url: `${scheme}://Shop/Old/Thread mills`,
            name: 'Thread mills',
            path: `${place} / Shop / Old`,
          },
        ],
        failed: 0,
      })
    },
    libraryFolder: (url: string) => {
      libraryFolder(url)
      const tree: Record<
        string,
        {
          libraries: Array<{ url: string; name: string }>
          folders: Array<{ url: string; name: string }>
        }
      > = {
        'hub://': {
          libraries: [],
          folders: [{ url: 'hub://Toolpath - Main', name: 'Toolpath - Main' }],
        },
        'hub://Toolpath - Main': {
          libraries: [{ url: 'hub://Toolpath - Main/Speedio', name: 'Speedio' }],
          folders: [],
        },
      }
      return Promise.resolve(tree[url] ?? { libraries: [], folders: [] })
    },
    pickBody: () => new Promise(() => {}),
    cancelPick: () => Promise.resolve(),
    ruleSets: () => Promise.resolve(null),
  },
  onJob: () => () => {},
}))

const TOP: FusionSetup = { id: '11', name: 'Rotary Setup1', direction: [0, 0, 1] }
const SIDE: FusionSetup = { id: '12', name: 'Table Op', direction: [-1, 0, 0] }

const values = (more: Partial<SettingsValues> = {}): SettingsValues => ({
  body: null,
  stock: null,
  materialId: 'Aluminum',
  toolCrib: [],
  setupMode: 'fusion',
  leftOutSetups: [],
  workholding: 'syntheticVise',
  ruleSetId: null,
  ...more,
})

const actions = (more: Partial<SettingsActions> = {}): SettingsActions => ({
  onBody: vi.fn(),
  onStock: vi.fn(),
  onMaterial: vi.fn(),
  onCrib: vi.fn(),
  onSetupMode: vi.fn(),
  onRuleSet: vi.fn(),
  onLeftOutSetups: vi.fn(),
  onWorkholding: vi.fn(),
  ...more,
})

const draw = (
  shown: SettingsValues,
  done: SettingsActions = actions(),
  extra: { bodyChoices?: Array<{ token: string; name: string }> } = {},
) =>
  render(
    <SettingsPage
      values={shown}
      actions={done}
      setups={[TOP, SIDE]}
      bodyChoices={extra.bodyChoices}
      fusion={null}
      fusionError={null}
      status=""
    />,
  )

/** The settings' names, top to bottom. */
const labels = () => screen.getAllByRole('heading', { level: 3 }).map((label) => label.textContent)

/** Open the tool libraries over the page, from their one line. */
const openLibraries = () =>
  fireEvent.click(screen.getByRole('button', { name: /^Tool libraries:/ }))

/** Press a key where the focus is. */
const press = (key: string, more: Partial<KeyboardEventInit> = {}) =>
  fireEvent.keyDown(document.activeElement as HTMLElement, { key, ...more })

describe('Settings', () => {
  it('asks where CAM goes first; creating setups, the part and stock bodies, workholding, then material, libraries and rules', () => {
    draw(values({ setupMode: 'create' }))
    expect(labels()).toEqual([
      'Setups',
      'Part body',
      'Stock body',
      'Workholding',
      'Material',
      'Tool libraries',
      'Rules',
    ])
    expect(screen.queryByRole('checkbox', { name: 'Use Rotary Setup1' })).toBeNull()
  })

  it('creating setups, offers the Engine’s three ways to hold the part and says what the one chosen does', () => {
    const onWorkholding = vi.fn()
    draw(values({ setupMode: 'create', workholding: 'vacuumTable' }), actions({ onWorkholding }))
    const holding = screen.getByRole('group', { name: 'How Toolpath holds the part' })
    expect(
      within(holding)
        .getAllByRole('button')
        .map((each) => each.textContent),
    ).toEqual(['Vise', 'Vacuum table', 'None'])
    expect(screen.getByText(/vacuum table/i, { selector: 'p' })).toBeTruthy()
    fireEvent.click(within(holding).getByRole('button', { name: 'None' }))
    expect(onWorkholding).toHaveBeenCalledWith('thinAir')
  })

  it('with no Fusion setups, says so on hovering Use my Fusion setups, which can’t be picked', async () => {
    const onSetupMode = vi.fn()
    render(
      <SettingsPage
        values={values({ setupMode: 'create' })}
        actions={actions({ onSetupMode })}
        setups={[]}
        fusion={null}
        fusionError={null}
        status=""
      />,
    )
    const theirs = screen.getByText('Use my Fusion setups')
    // Not a note under the toggle: on the option's tooltip.
    expect(screen.queryByText(/no milling setups/)).toBeNull()
    await userEvent.hover(theirs)
    expect(
      await screen.findByText(
        'You have no milling setups for this part in Fusion: Toolpath makes its own.',
      ),
    ).toBeInTheDocument()
    await userEvent.click(theirs)
    expect(onSetupMode).not.toHaveBeenCalled()
  })

  it('going into the user’s setups, lists them to tick instead of the body pickers', () => {
    draw(values(), actions(), { bodyChoices: [{ token: 't', name: 'Blade' }] })
    // "Toolpath may add folders" is in Plan, under the folders: not a setting. The setups to tick
    // are under Setups; the part they machine is said under them.
    expect(labels()).toEqual(['Setups', 'Material', 'Tool libraries', 'Rules'])
    expect(screen.queryByText(/add additional folders/)).toBeNull()
    // Their fixtures hold the part: no workholding asked, and Toolpath says it plans with no vise.
    expect(screen.getByText(/no vise of its own/)).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Use Rotary Setup1' })).toBeChecked()
    expect(screen.getByText('Table Op').nextSibling?.textContent).toBe('−X')
  })

  it('unticks a setup by its id, and ticks it again', () => {
    const onLeftOutSetups = vi.fn()
    const { unmount } = draw(values(), actions({ onLeftOutSetups }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Use Table Op' }))
    expect(onLeftOutSetups).toHaveBeenLastCalledWith(['12'])
    unmount()
    draw(values({ leftOutSetups: ['12'] }), actions({ onLeftOutSetups }))
    expect(screen.getByRole('checkbox', { name: 'Use Table Op' })).not.toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Use Table Op' }))
    expect(onLeftOutSetups).toHaveBeenLastCalledWith([])
  })

  it('ticks or unticks them all from the header, which shows some ticked as neither', () => {
    const onLeftOutSetups = vi.fn()
    draw(values({ leftOutSetups: ['12'] }), actions({ onLeftOutSetups }))
    const all = screen.getByRole('checkbox', { name: 'Use all setups' })
    expect(all).not.toBeChecked()
    fireEvent.click(all)
    expect(onLeftOutSetups).toHaveBeenLastCalledWith([])
  })

  it('offers the bodies the ticked setups all machine where there are several, to choose the part', () => {
    const onBody = vi.fn()
    const choices = [
      { token: 't-blade', name: 'Blade' },
      { token: 't-vise', name: 'Vise' },
    ]
    draw(values(), actions({ onBody }), { bodyChoices: choices })
    const select = screen.getByRole('combobox', { name: 'Part body' })
    expect(select).toHaveTextContent('Choose the part body…')
    fireEvent.click(select)
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Blade',
      'Vise',
    ])
    fireEvent.click(screen.getByRole('option', { name: 'Vise' }))
    expect(onBody).toHaveBeenCalledWith({ token: 't-vise', name: 'Vise' })
  })
})

describe('the tool libraries', () => {
  const rows = () =>
    within(screen.getByRole('list', { name: 'Libraries and folders here' }))
      .getAllByRole('button')
      .map((row) => row.getAttribute('aria-label'))

  it('browses a place by folder, and back up by the folder path', async () => {
    draw(values({ setupMode: 'create', toolCrib: [] }))
    openLibraries()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Open folder Shop' })).toBeInTheDocument(),
    )
    expect(rows()).toEqual(['Open folder Shop', 'Add Toolpath default tools', 'Add Drills'])
    fireEvent.click(screen.getByRole('button', { name: 'Open folder Shop' }))
    expect(rows()).toEqual(['Open folder Old', 'Add Mills'])
    fireEvent.click(screen.getByRole('button', { name: 'Open folder Old' }))
    expect(rows()).toEqual(['Add Thread mills'])
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Library folder' })).getByRole('button', {
        name: 'Local',
      }),
    )
    expect(rows()).toEqual(['Open folder Shop', 'Add Toolpath default tools', 'Add Drills'])
  })

  it('finds libraries in every folder by typing part of a name, and adds one on a click', async () => {
    const onCrib = vi.fn()
    draw(values({ setupMode: 'create', toolCrib: [] }), actions({ onCrib }))
    openLibraries()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Open folder Shop' })).toBeInTheDocument(),
    )
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tool libraries by name' }), {
      target: { value: 'MILL' },
    })
    expect(rows()).toEqual(['Add Mills', 'Add Thread mills'])
    expect(screen.getByRole('button', { name: 'Add Thread mills' }).textContent).toContain(
      'Local / Shop / Old',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Add Thread mills' }))
    expect(onCrib).toHaveBeenCalledWith([{ kind: 'explicit', id: 'local://Shop/Old/Thread mills' }])
  })

  it('says a library already in the crib is added, and doesn’t add it twice', async () => {
    const onCrib = vi.fn()
    draw(
      values({ setupMode: 'create', toolCrib: [{ kind: 'explicit', id: 'local://Drills' }] }),
      actions({ onCrib }),
    )
    openLibraries()
    const added = await screen.findByRole('button', { name: 'Drills is added' })
    expect(added).toBeDisabled()
  })
})

/** Choose where libraries are looked for: Local, Hub or Cloud. */
const choosePlace = (place: string) =>
  fireEvent.click(
    within(screen.getByLabelText('Where to search for tool libraries')).getByText(place),
  )

describe('Hub and Cloud libraries from Fusion’s copy', () => {
  const rows = () =>
    within(screen.getByRole('list', { name: 'Libraries and folders here' }))
      .getAllByRole('button')
      .map((row) => row.getAttribute('aria-label'))

  it('are listed whole at once, browsed by folder and searched in every folder, with no folder asked of Fusion', async () => {
    draw(values({ setupMode: 'create', toolCrib: [] }))
    openLibraries()
    choosePlace('Cloud')
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Shop' }))
    expect(rows()).toEqual(['Open folder Old', 'Add Mills'])
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tool libraries by name' }), {
      target: { value: 'thread' },
    })
    expect(rows()).toEqual(['Add Thread mills'])
    expect(screen.getByRole('button', { name: 'Add Thread mills' }).textContent).toContain(
      'Cloud / Shop / Old',
    )
    expect(libraryFolder).not.toHaveBeenCalledWith('cloud://')
    expect(screen.queryByRole('button', { name: 'List every Cloud library' })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Refresh through Fusion' }).closest('p')?.textContent,
    ).toMatch(/^1 of 3 Cloud libraries, as Fusion last synced them/)
  })

  it('are listed through Fusion on Refresh through Fusion, then shown as listed, with when', async () => {
    draw(values({ setupMode: 'create', toolCrib: [] }))
    openLibraries()
    choosePlace('Cloud')
    fireEvent.click(await screen.findByRole('button', { name: 'Refresh through Fusion' }))
    await waitFor(() => expect(libraryIndex).toHaveBeenLastCalledWith('Cloud', true))
    const refresh = await screen.findByRole('button', { name: 'Refresh' })
    expect(refresh.closest('p')?.textContent).toMatch(/listed (7 Dec|Dec 7)/)
    // Back to Local and to Cloud again: what was listed is read, not listed once more.
    choosePlace('Local')
    choosePlace('Cloud')
    await screen.findByRole('button', { name: 'Refresh' })
    expect(
      libraryIndex.mock.calls.filter(([place, again]) => place === 'Cloud' && again),
    ).toHaveLength(1)
  })
})

describe('Hub and Cloud never listed', () => {
  it('open a folder at a time from Fusion, with no walk of every folder until asked', async () => {
    const onCrib = vi.fn()
    draw(values({ setupMode: 'create', toolCrib: [] }), actions({ onCrib }))
    openLibraries()
    choosePlace('Hub')
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Toolpath - Main' }))
    const speedio = await screen.findByRole('button', { name: 'Add Speedio' })
    expect(libraryFolder).toHaveBeenCalledWith('hub://Toolpath - Main')
    expect(
      libraryIndex.mock.calls.filter(([place, again]) => place === 'Hub' && again),
    ).toHaveLength(0)
    fireEvent.click(speedio)
    expect(onCrib).toHaveBeenCalledWith([{ kind: 'explicit', id: 'hub://Toolpath - Main/Speedio' }])
  })

  it('search the folders opened so far, and offer to list every library to search them all', async () => {
    draw(values({ setupMode: 'create', toolCrib: [] }))
    openLibraries()
    choosePlace('Hub')
    fireEvent.click(await screen.findByRole('button', { name: 'Open folder Toolpath - Main' }))
    await screen.findByRole('button', { name: 'Add Speedio' })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tool libraries by name' }), {
      target: { value: 'speed' },
    })
    expect(screen.getByRole('button', { name: 'Add Speedio' }).textContent).toContain(
      'Hub / Toolpath - Main',
    )
    expect(screen.getByText(/Searching the folders opened so far/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'List every Hub library' }))
    await waitFor(() => expect(libraryIndex).toHaveBeenLastCalledWith('Hub', true))
  })
})

describe('Settings with the keys', () => {
  it('moves between the setups with ↑ ↓, the tick-all box first', () => {
    draw(values())
    screen.getByRole('checkbox', { name: 'Use all setups' }).focus()
    press('ArrowDown')
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Use Rotary Setup1' }))
    press('ArrowDown')
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Use Table Op' }))
    press('ArrowUp')
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Use Rotary Setup1' }))
  })

  it('opens the libraries on the search box, ↓ into the list, → into a folder and ← back up', async () => {
    draw(values({ setupMode: 'create', toolCrib: [] }))
    openLibraries()
    const search = screen.getByRole('searchbox', { name: 'Search tool libraries by name' })
    expect(document.activeElement).toBe(search)
    await screen.findByRole('button', { name: 'Open folder Shop' })
    press('ArrowDown')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open folder Shop' }))
    press('ArrowRight')
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open folder Old' })),
    )
    press('ArrowLeft')
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open folder Shop' })),
    )
    press('ArrowUp')
    expect(document.activeElement).toBe(search)
  })

  it('re-ranks the library focused with Alt+↑ ↓, keeping it focused, and takes it out with Delete', () => {
    const onCrib = vi.fn()
    const drills = { kind: 'explicit' as const, id: 'local://Drills' }
    const mills = { kind: 'explicit' as const, id: 'local://Shop/Mills' }
    draw(values({ toolCrib: [drills, mills] }), actions({ onCrib }))
    openLibraries()
    const ranked = screen.getByRole('list', { name: 'Tool libraries used, in order' })
    within(ranked).getByRole('listitem', { name: '1. Drills' }).focus()
    press('ArrowDown')
    expect(document.activeElement).toBe(within(ranked).getByRole('listitem', { name: '2. Mills' }))
    press('ArrowUp', { altKey: true })
    expect(onCrib).toHaveBeenLastCalledWith([mills, drills])
    press('Delete')
    expect(onCrib).toHaveBeenLastCalledWith([drills])
  })

  it('closes the libraries with Esc, back on their line, which names them in rank order', () => {
    draw(values({ toolCrib: [{ kind: 'explicit', id: 'local://Drills' }] }))
    expect(screen.getByRole('button', { name: 'Tool libraries: 1 Drills' })).toBeInTheDocument()
    openLibraries()
    expect(screen.queryByRole('heading', { name: 'Material' })).toBeNull()
    press('Escape')
    expect(screen.getByRole('heading', { name: 'Material' })).toBeInTheDocument()
  })
})

describe('Settings’ actions', () => {
  // A sensor over both places Settings is drawn: before analysis (StartPage) and in an open part
  // (PlanPage, its `settingsActions`). Settings has no Undo or Redo; Next is at the bottom
  // right, in Settings' status bar.
  const undo = /canUndo|canRedo|\.undo\b|\.redo\b/
  it('offers no Undo or Redo in either place Settings is drawn, and Next at the bottom right', () => {
    expect(startPageSource).not.toMatch(undo)
    const stepActions = startPageSource.indexOf('stepActions={')
    expect(stepActions).toBeGreaterThan(startPageSource.indexOf('<SettingsPage'))
    expect(startPageSource.slice(stepActions)).toMatch(/^stepActions=\{[\s\S]*?Next: Plan/)
    expect(
      startPageSource.slice(
        startPageSource.indexOf('<StepHeader'),
        startPageSource.indexOf('<SettingsPage'),
      ),
    ).not.toContain('Next: Plan')
    const from = planPageSource.indexOf('const settingsActions')
    const settings = planPageSource.slice(from, planPageSource.indexOf('\n  )', from))
    expect(settings).toContain('Next: Plan')
    expect(settings).not.toMatch(undo)
    expect(planPageSource).toMatch(/stepActions=\{settingsActions\}/)
  })

  // No tips at the bottom, ever; only what is going on or wrong.
  it('says no tips about the step’s buttons on Settings, Plan or Review', () => {
    // As words said, in quotes: the code's own comments may name what Next does.
    for (const tip of [
      /'Next analyzes the part/,
      /'Next opens Plan/,
      /'Confirm plan opens Review/,
      /'Load in Fusion (puts|brings)/,
    ]) {
      expect(startPageSource).not.toMatch(tip)
      expect(planPageSource).not.toMatch(tip)
    }
  })
})
