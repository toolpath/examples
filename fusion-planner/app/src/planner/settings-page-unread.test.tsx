import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { SettingsPage } from './settings-page'

/*
  Hub libraries that can be read neither from Fusion's copy nor as last listed (the read failed):
  their folders still open one at a time from Fusion, so a library there can be added. Apart from
  settings-page.test.tsx, whose Hub reads succeed: the reads are kept for the palette session.
*/

const libraryFolder = vi.hoisted(() => vi.fn())

vi.mock('../backend/backend', () => ({
  backend: {
    libraryIndex: () => Promise.reject(new Error('Permission denied')),
    libraryFolder: (url: string) => {
      libraryFolder(url)
      return Promise.resolve(
        url === 'hub://'
          ? { libraries: [{ url: 'hub://Speedio', name: 'Speedio' }], folders: [] }
          : { libraries: [], folders: [] },
      )
    },
    pickBody: () => new Promise(() => {}),
    cancelPick: () => Promise.resolve(),
    ruleSets: () => Promise.resolve(null),
  },
  onJob: () => () => {},
}))

describe('Hub libraries that can’t be read', () => {
  it('say why, and still open a folder at a time from Fusion', async () => {
    const onCrib = vi.fn()
    render(
      <SettingsPage
        values={{
          body: null,
          stock: null,
          materialId: 'Aluminum',
          toolCrib: [],
          setupMode: 'create',
          leftOutSetups: [],
          workholding: 'syntheticVise',
          ruleSetId: null,
        }}
        actions={{
          onBody: vi.fn(),
          onStock: vi.fn(),
          onMaterial: vi.fn(),
          onCrib,
          onSetupMode: vi.fn(),
          onLeftOutSetups: vi.fn(),
          onWorkholding: vi.fn(),
          onRuleSet: vi.fn(),
        }}
        setups={[]}
        fusion={null}
        fusionError={null}
        status=""
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /^Tool libraries:/ }))
    fireEvent.click(
      within(screen.getByLabelText('Where to search for tool libraries')).getByText('Hub'),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Add Speedio' }))
    expect(onCrib).toHaveBeenCalledWith([{ kind: 'explicit', id: 'hub://Speedio' }])
    expect(libraryFolder).toHaveBeenCalledWith('hub://')
    expect(screen.getByText(/Hub libraries can.t be read: Permission denied/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'List every Hub library' })).toBeInTheDocument()
  })
})
