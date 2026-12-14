import { Alert, Button, Input, Toggle } from '@toolpath/ui'
import { useState } from 'react'
import { backend } from '../backend/backend'
import type { Environment, PublicSettings } from '../backend/types'
import { Section } from '../planner/section'

const ENVIRONMENTS: { id: Environment; label: string }[] = [
  { id: 'staging', label: 'Staging' },
  { id: 'production', label: 'Production' },
]

export interface SettingsPanelProps {
  settings: PublicSettings
  onSaved: (s: PublicSettings) => void
  onClose?: () => void
}

/**
 * The Engine to use and its API key. The key goes to Python, which keeps it in the home folder;
 * this page only ever learns whether one is set.
 */
export const SettingsPanel = ({ settings, onSaved, onClose }: SettingsPanelProps) => {
  const [environment, setEnvironment] = useState<Environment>(settings.environment)
  const [apiKey, setApiKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const hasKey = settings.hasKey[environment]

  const save = async (update: { clearKey?: boolean } = {}) => {
    setBusy(true)
    setError(null)
    try {
      const { settings: saved } = await backend.saveSettings({ environment, apiKey, ...update })
      setApiKey('')
      onSaved(saved)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* As the steps' bar: white, the palette's × over its right end. */}
      <header className="flex h-10 shrink-0 items-center border-b border-gray-200 bg-white pr-10 pl-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-medium text-gray-700 dark:text-zinc-100">Connection</h2>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-auto p-4">
        {error ? <Alert variant="danger">{error}</Alert> : null}
        <Section label="Toolpath Engine">
          <Toggle
            aria-label="Toolpath Engine"
            size="lg"
            className="w-full [&>*]:flex-1"
            value={environment}
            onValueChange={(value) => setEnvironment(value as Environment)}
          >
            {ENVIRONMENTS.map((env) => (
              <Toggle.Item key={env.id} value={env.id}>
                {env.label}
              </Toggle.Item>
            ))}
          </Toggle>
        </Section>
        <Section
          label="API key"
          note="From your organization’s Toolpath Portal (an admin creates keys). Kept in ~/.toolpath on this computer only."
        >
          <Input
            variant="secondary"
            id="api-key"
            name="api-key"
            type="password"
            autoComplete="off"
            aria-label="API key"
            placeholder={hasKey ? 'A key is saved — paste a new one to replace it' : 'tp_…'}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
        </Section>
      </div>
      <footer className="flex shrink-0 items-center gap-1.5 px-2 py-1.5">
        {hasKey ? (
          <Button
            variant="muted"
            size="md"
            disabled={busy}
            onClick={() => void save({ clearKey: true })}
          >
            Remove saved key
          </Button>
        ) : null}
        {/* Cancel and Save together at the right; Remove saved key alone at the left. */}
        <div className="ml-auto flex items-center gap-1.5">
          {onClose ? (
            <Button variant="secondary" size="md" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
          ) : null}
          <Button
            variant="success"
            size="md"
            isLoading={busy}
            disabled={busy || (!apiKey && environment === settings.environment)}
            onClick={() => void save()}
          >
            Save
          </Button>
        </div>
      </footer>
    </div>
  )
}
