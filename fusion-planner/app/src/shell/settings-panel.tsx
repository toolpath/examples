import { Alert, Button } from '@toolpath/ui'
import { useState } from 'react'
import { backend } from '../backend/backend'
import type { Account, PublicSettings } from '../backend/types'
import { BrandLogos } from './brand-logos'

export interface SettingsPanelProps {
  settings: PublicSettings
  onSaved: (s: PublicSettings) => void
  onClose?: () => void
  /** Why the person has to sign in again, where the Engine refused their key. */
  notice?: string | null
}

/** Up to two letters for the account's badge: the person's initials, else the email's first. */
export const initials = (account: Account): string => {
  const words = (account.name ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length > 0)
    return words
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('')
  return (account.email?.[0] ?? account.orgName?.[0] ?? '?').toUpperCase()
}

/**
 * Sign in with Toolpath, to the Engine config.json names: the browser signs in at Toolpath's
 * Portal and Python keeps the API key it gives in the home folder; this page only ever learns
 * whether there is one, and who signed in.
 */
export const SettingsPanel = ({ settings, onSaved, onClose, notice }: SettingsPanelProps) => {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const { hasKey, account, canSignIn } = settings

  const signOut = async () => {
    setBusy(true)
    setError(null)
    try {
      onSaved((await backend.signOut()).settings)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const signIn = async () => {
    setSigningIn(true)
    setError(null)
    try {
      const answer = await backend.signIn()
      if ('settings' in answer) onSaved(answer.settings)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSigningIn(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* As the steps' bar: white, the palette's × over its right end. */}
      <header className="flex h-10 shrink-0 items-center border-b border-gray-200 bg-white pr-10 pl-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-medium text-gray-700 dark:text-zinc-100">Connection</h2>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-auto px-6 py-10">
        {/* my-auto: centred in the space below the header, and still scrolls from the top when taller. */}
        <div className="mx-auto my-auto flex w-full max-w-80 flex-col items-center gap-6 text-center">
          <BrandLogos />
          <div className="flex flex-col gap-1.5">
            <h1 className="text-lg font-bold text-gray-700 dark:text-zinc-50">
              {hasKey ? 'Connected to Toolpath' : 'Connect Fusion to Toolpath'}
            </h1>
            <p className="text-sm text-gray-500 dark:text-zinc-300">
              {hasKey
                ? 'Parts you plan here go to Toolpath, and their CAM comes back into Fusion.'
                : 'Plan parts with Toolpath and load their CAM straight into Fusion.'}
            </p>
          </div>
          {error ? (
            <Alert variant="danger" className="w-full text-left">
              {error}
            </Alert>
          ) : null}
          {notice && !error && !signingIn ? (
            <Alert variant="warning" className="w-full text-left">
              {notice}
            </Alert>
          ) : null}
          {hasKey && !signingIn ? (
            <div className="flex w-full items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 text-left dark:border-zinc-800 dark:bg-zinc-900">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-success/15 text-sm font-bold text-success"
              >
                {account ? initials(account) : 'TP'}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-gray-700 dark:text-zinc-50">
                  {account?.orgName ?? 'Toolpath'}
                </p>
                <p className="truncate text-xs text-gray-500 dark:text-zinc-300">
                  {account
                    ? (account.email ?? account.name ?? 'Signed in')
                    : 'Using a saved API key'}
                </p>
              </div>
              <Button variant="secondary" size="md" disabled={busy} onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          ) : (
            <div className="flex w-full flex-col gap-2">
              <Button
                variant="success"
                size="lg"
                full
                isLoading={signingIn}
                disabled={!canSignIn || signingIn}
                onClick={() => void signIn()}
              >
                {signingIn ? 'Waiting for your browser…' : 'Sign in with Toolpath'}
              </Button>
              {signingIn ? (
                <Button variant="muted" size="md" full onClick={() => void backend.cancelSignIn()}>
                  Cancel sign-in
                </Button>
              ) : null}
            </div>
          )}
          {hasKey ? null : (
            <p className="text-xs text-gray-500 dark:text-zinc-400">
              {signingIn
                ? 'Finish in the browser window that opened, then come back here.'
                : canSignIn
                  ? 'Opens your browser to choose a team. An admin of that team has to have authorized Toolpath for Fusion.'
                  : 'Sign-in isn’t set up: config.json has no oauth_client_id.'}
            </p>
          )}
        </div>
      </div>
      {onClose ? (
        <footer className="flex shrink-0 items-center justify-end gap-1.5 px-2 py-1.5">
          <Button variant="secondary" size="md" disabled={busy || signingIn} onClick={onClose}>
            Done
          </Button>
        </footer>
      ) : null}
    </div>
  )
}
