import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { backend } from '../backend/backend'
import type { PublicSettings } from '../backend/types'
import { SettingsPanel, initials } from './settings-panel'

/*
  Connection has no × of its own (the palette's is over its top bar): Done goes back, and only
  where there is somewhere to go back to — signed out, Connection is the only page.
*/

vi.mock('../backend/backend', () => ({
  backend: { signIn: vi.fn(), cancelSignIn: vi.fn(), signOut: vi.fn() },
}))

const ACME = { email: 'a@example.com', name: 'Ada', orgId: 'org-1', orgName: 'Acme' }

const SIGNED_IN: PublicSettings = {
  engineUrl: 'https://api.toolpath.com',
  hasKey: true,
  account: ACME,
  canSignIn: true,
}

const SIGNED_OUT: PublicSettings = { ...SIGNED_IN, hasKey: false, account: null }

beforeEach(() => {
  vi.mocked(backend.signIn).mockReset()
  vi.mocked(backend.signOut).mockReset()
})

describe('Connection', () => {
  it('goes back with Done, and has no close of its own', async () => {
    const onClose = vi.fn()
    render(<SettingsPanel settings={SIGNED_IN} onSaved={vi.fn()} onClose={onClose} />)
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('offers no choice of Engine and no API key field: only Sign in', () => {
    render(<SettingsPanel settings={SIGNED_OUT} onSaved={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Staging' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Production' })).toBeNull()
    expect(screen.queryByLabelText('API key')).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign in with Toolpath' })).toBeEnabled()
  })

  it('shows who signed in, and signs out', async () => {
    vi.mocked(backend.signOut).mockResolvedValue({ settings: SIGNED_OUT })
    const onSaved = vi.fn()
    render(<SettingsPanel settings={SIGNED_IN} onSaved={onSaved} />)
    expect(screen.getByText('Acme')).toBeInTheDocument()
    expect(screen.getByText('a@example.com')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(onSaved).toHaveBeenCalledWith(SIGNED_OUT)
  })

  it('signs in and hands back the new settings', async () => {
    vi.mocked(backend.signIn).mockResolvedValue({ settings: SIGNED_IN })
    const onSaved = vi.fn()
    render(<SettingsPanel settings={SIGNED_OUT} onSaved={onSaved} />)
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with Toolpath' }))
    expect(backend.signIn).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(SIGNED_IN)
  })

  it('waits for the browser with a way to cancel', async () => {
    vi.mocked(backend.signIn).mockReturnValue(new Promise(() => {}))
    render(<SettingsPanel settings={SIGNED_OUT} onSaved={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with Toolpath' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancel sign-in' }))
    expect(backend.cancelSignIn).toHaveBeenCalledTimes(1)
  })

  it('a cancelled sign-in saves nothing and shows no error', async () => {
    vi.mocked(backend.signIn).mockResolvedValue({ cancelled: true })
    const onSaved = vi.fn()
    render(<SettingsPanel settings={SIGNED_OUT} onSaved={onSaved} />)
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with Toolpath' }))
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign in with Toolpath' })).toBeEnabled()
  })

  it('cannot sign in without a client id in config.json', () => {
    render(<SettingsPanel settings={{ ...SIGNED_OUT, canSignIn: false }} onSaved={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Sign in with Toolpath' })).toBeDisabled()
  })

  it('says why the person has to sign in again, where the Engine refused the key', () => {
    render(
      <SettingsPanel settings={SIGNED_OUT} onSaved={vi.fn()} notice="Your sign-in has ended." />,
    )
    expect(screen.getByText('Your sign-in has ended.')).toBeInTheDocument()
  })
})

describe('initials', () => {
  it('takes the first two names, else the email', () => {
    expect(initials({ ...ACME, name: 'ada king lovelace' })).toBe('AK')
    expect(initials({ ...ACME, name: null })).toBe('A')
    expect(initials({ ...ACME, name: '  ', email: null, orgName: null })).toBe('?')
  })
})
