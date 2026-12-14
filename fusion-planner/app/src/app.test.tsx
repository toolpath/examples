import { act, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { BackendState, JobEvent } from './backend/types'

/*
  The palette always follows Fusion's active document: another document in front goes to its
  Settings, whatever was open, and an analysis left behind there doesn't open here.
*/

const fusion = vi.hoisted(() => ({
  document: 'Bladev4',
  push: new Map<string, (data: unknown) => void>(),
  jobs: new Set<(e: JobEvent) => void>(),
  openPart: vi.fn(),
  dark: false,
}))

const stateOf = (document: string): BackendState =>
  ({
    settings: {
      engineUrl: 'https://api.toolpath.com',
      hasKey: true,
      account: null,
      canSignIn: true,
    },
    bodies: {
      document,
      bodies: [
        { token: `tok-${document}`, name: `${document} body`, path: document, visible: true },
      ],
    },
    selectedBody: null,
    jobs: [],
    dark: fusion.dark,
  }) as unknown as BackendState

vi.mock('./backend/backend', () => ({
  backend: {
    state: () => Promise.resolve(stateOf(fusion.document)),
    documentSetups: () => Promise.resolve([]),
    bodyContext: () => Promise.resolve({ material: null, setups: [], draft: null }),
    libraryIndex: () => Promise.resolve({ libraries: [], failed: 0 }),
    ruleSets: () => Promise.resolve(null),
    openPart: (token: string) => {
      fusion.openPart(token)
      return Promise.resolve({ job: 'j1' })
    },
  },
  onPush: (action: string, handler: (data: unknown) => void) => {
    fusion.push.set(action, handler)
    return () => fusion.push.delete(action)
  },
  onJob: (listener: (e: JobEvent) => void) => {
    fusion.jobs.add(listener)
    return () => fusion.jobs.delete(listener)
  },
  fetchJson: () => Promise.resolve({}),
}))
vi.mock('./backend/diagnostics', () => ({
  timing: vi.fn(),
  timed: (_: string, work: () => unknown) => work(),
}))
vi.mock('./planner/plan-page', () => ({
  PlanPage: ({ files }: { files: { name: string } }) => <p>Plan of {files.name}</p>,
}))

const { App } = await import('./app')

const bringToFront = async (document: string) => {
  fusion.document = document
  await act(async () => fusion.push.get('document')?.({ name: document }))
}

const finishAnalysis = (token: string, name: string) =>
  act(() => {
    for (const listener of fusion.jobs) {
      listener({
        job: 'j1',
        kind: 'prepare',
        key: `key-${name}`,
        state: 'done',
        message: null,
        progress: null,
        error: null,
        result: { key: `key-${name}`, name, token, report: 'report.json' },
      })
    }
  })

describe('the palette following Fusion’s active document', () => {
  beforeEach(() => {
    fusion.document = 'Bladev4'
    fusion.openPart.mockClear()
  })

  it('starts Settings again on the document brought to the front', async () => {
    render(<App />)
    expect(await screen.findByText('Bladev4 body')).toBeInTheDocument()
    await bringToFront('Bike Clamp')
    expect(await screen.findByText('Bike Clamp body')).toBeInTheDocument()
    expect(screen.queryByText('Bladev4 body')).toBeNull()
  })

  it('leaves a part open in Plan for the other document’s Settings', async () => {
    render(<App />)
    await screen.findByText('Bladev4 body')
    act(() => screen.getByRole('button', { name: 'Next: Plan' }).click())
    await waitFor(() => expect(fusion.openPart).toHaveBeenCalledWith('tok-Bladev4'))
    await finishAnalysis('tok-Bladev4', 'Bladev4 body')
    expect(await screen.findByText('Plan of Bladev4 body')).toBeInTheDocument()
    await bringToFront('Bike Clamp')
    expect(await screen.findByText('Bike Clamp body')).toBeInTheDocument()
    expect(screen.queryByText('Plan of Bladev4 body')).toBeNull()
  })

  it('doesn’t open an analysis left behind in the other document', async () => {
    render(<App />)
    await screen.findByText('Bladev4 body')
    act(() => screen.getByRole('button', { name: 'Next: Plan' }).click())
    await waitFor(() => expect(fusion.openPart).toHaveBeenCalled())
    await bringToFront('Bike Clamp')
    await screen.findByText('Bike Clamp body')
    // Next pressed here; then Bladev4's analysis, started before, finishes first.
    act(() => screen.getByRole('button', { name: 'Next: Plan' }).click())
    await finishAnalysis('tok-Bladev4', 'Bladev4 body')
    expect(screen.queryByText('Plan of Bladev4 body')).toBeNull()
    await finishAnalysis('tok-Bike Clamp', 'Bike Clamp body')
    expect(await screen.findByText('Plan of Bike Clamp body')).toBeInTheDocument()
  })
})

describe('the palette following Fusion’s theme', () => {
  beforeEach(() => {
    fusion.document = 'Bladev4'
    fusion.dark = false
    document.documentElement.classList.remove('dark')
  })

  it('is dark from connecting where Fusion is dark', async () => {
    fusion.dark = true
    render(<App />)
    await screen.findByText('Bladev4 body')
    expect(document.documentElement).toHaveClass('dark')
  })

  it('turns dark and light again as Fusion’s theme changes', async () => {
    render(<App />)
    await screen.findByText('Bladev4 body')
    expect(document.documentElement).not.toHaveClass('dark')
    act(() => fusion.push.get('theme')?.({ dark: true }))
    expect(document.documentElement).toHaveClass('dark')
    act(() => fusion.push.get('theme')?.({ dark: false }))
    expect(document.documentElement).not.toHaveClass('dark')
  })
})

describe('a key the Engine refused', () => {
  const signedOut = () =>
    act(async () =>
      fusion.push.get('signed_out')?.({
        settings: {
          engineUrl: 'https://api.toolpath.com',
          hasKey: false,
          account: null,
          canSignIn: true,
        },
        message: 'Your Toolpath sign-in has ended. Sign in again.',
      }),
    )

  beforeEach(() => {
    fusion.document = 'Bladev4'
  })

  it('leaves Plan for Connection, saying why, to sign in again', async () => {
    render(<App />)
    await screen.findByText('Bladev4 body')
    act(() => screen.getByRole('button', { name: 'Next: Plan' }).click())
    await finishAnalysis('tok-Bladev4', 'Bladev4 body')
    await screen.findByText('Plan of Bladev4 body')
    await signedOut()
    expect(screen.queryByText('Plan of Bladev4 body')).toBeNull()
    expect(screen.getByText('Your Toolpath sign-in has ended. Sign in again.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in with Toolpath' })).toBeEnabled()
  })
})
