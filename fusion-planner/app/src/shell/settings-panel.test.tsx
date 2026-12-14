import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { SettingsPanel } from './settings-panel'

/*
  Connection has no × of its own (the palette's is over its top bar): Cancel goes back, and only
  where there is somewhere to go back to — with no key yet, Connection is the only page.
*/

const SETTINGS = {
  environment: 'staging' as const,
  engineUrl: 'https://engine.example',
  hasKey: { staging: true, production: false },
}

describe('Connection', () => {
  it('goes back with Cancel, and has no close of its own', async () => {
    const onClose = vi.fn()
    render(<SettingsPanel settings={SETTINGS} onSaved={vi.fn()} onClose={onClose} />)
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('has no Cancel before a key is saved', () => {
    render(
      <SettingsPanel
        settings={{ ...SETTINGS, hasKey: { staging: false, production: false } }}
        onSaved={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })
})
