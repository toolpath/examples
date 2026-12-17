import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'

/*
  End to end: the real palette, Settings → Next → the part's analysis → Plan → Auto plan, with only
  Python and the 3D canvas faked. On Plan, ↓ and ↑ step through the feature tree one row at a time,
  each feature arrived at selected and keeping the focus once the page has followed it. This keeps
  breaking as the page around the tree changes, which the tree's own tests can't see.
*/

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }
const REPORT = {
  partId: 'part1',
  preparationId: 'prep1',
  meshPointCount: 8,
  meshTriangleCount: 10,
  kernelVersion: '0.39.0',
  regions: [0, 1, 2, 3, 4].map((idx) => ({
    idx,
    splitOrigin: idx,
    shapeKind: idx % 2 ? 'Cylinder' : 'Plane',
    area: 10 - idx,
    triangleStart: idx * 2,
    triangleEnd: idx * 2 + 2,
  })),
  features: [
    { featureTag: 'TopFace', regionIdxs: [0], featureType: 'face', machiningDirection: UP },
    { featureTag: 'Hole_1', regionIdxs: [1], featureType: 'hole', machiningDirection: UP },
    { featureTag: 'Pocket_1', regionIdxs: [2], featureType: 'pocket', machiningDirection: UP },
    { featureTag: 'Hole_2', regionIdxs: [3], featureType: 'hole', machiningDirection: DOWN },
    { featureTag: 'BottomFace', regionIdxs: [4], featureType: 'face', machiningDirection: DOWN },
  ],
  candidateDirections: [UP, DOWN],
  discoveredDirections: [UP, DOWN],
}

// Toolpath's own plan of the part, which Auto plan reads: a folder facing up, one facing down.
const AUTO_PLAN = {
  planId: 'auto1',
  jobId: null,
  level: 'planned',
  kernelVersion: '0.39.0',
  issues: [],
  setups: [
    {
      idx: 0,
      direction: UP,
      unmachined: [],
      actions: [{ idx: 0, toolName: 'Endmill', featureTags: ['TopFace', 'Hole_1', 'Pocket_1'] }],
    },
    {
      idx: 1,
      direction: DOWN,
      unmachined: [],
      actions: [{ idx: 0, toolName: 'Endmill', featureTags: ['Hole_2', 'BottomFace'] }],
    },
  ],
  setupPlan: {
    setups: [
      { orientations: [{ direction: UP, features: ['TopFace', 'Hole_1', 'Pocket_1'] }] },
      { orientations: [{ direction: DOWN, features: ['Hole_2', 'BottomFace'] }] },
    ],
  },
  trimmedFeatures: [],
}

const FILES = {
  key: 'key-bracket',
  name: 'Bracket',
  token: 'tok-bracket',
  document: 'Bracket',
  engine: null,
  report: 'http://files/report.json',
  mesh: null,
  sheets: null,
  draft: null,
  plans: [],
}
const AUTO_PLAN_URL = 'http://files/auto1.json'

// Python, as the bridge hears it: each call's answer, and the pushes it sends.
const python = vi.hoisted(() => ({
  push: null as null | ((action: string, data: unknown) => void),
  /** What Toolpath's own plan was asked with, once asked. */
  autoMeta: null as unknown,
}))

vi.mock('./api/fusion-bridge', () => ({
  sendToFusion: async (action: string, data?: { meta?: { auto?: boolean } }) => {
    switch (action) {
      case 'get_state':
        return {
          settings: {
            engineUrl: 'https://api.toolpath.com',
            hasKey: true,
            account: null,
            canSignIn: true,
          },
          bodies: {
            document: 'Bracket',
            bodies: [{ token: 'tok-bracket', name: 'Bracket', path: 'Bracket', visible: true }],
          },
          selectedBody: null,
          jobs: [],
        }
      case 'document_setups':
        return { setups: [] }
      case 'body_context':
      case 'fusion_context':
        return { bodyFound: true, material: null, setups: [], draft: null }
      case 'library_index':
        return { libraries: [], failed: 0 }
      case 'rule_sets':
        return { sets: null }
      case 'open_part':
        return { job: 'open' }
      case 'plan':
        if (data?.meta?.auto) {
          python.autoMeta = data.meta
        }
        return { job: 'autoplan' }
      // log, palette_width, save_draft, navigation: nothing the page reads back.
      default:
        return { ok: true }
    }
  },
  onFusionPush: (callback: (action: string, data: unknown) => void) => {
    python.push = callback
  },
}))

// No WebGL in jsdom: the part's 3D view is a stand-in.
vi.mock('./planner/plan-viewer', () => ({ PlanViewer: () => <div data-testid="viewer" /> }))

globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
  if (String(url) === FILES.report) {
    return new Response(JSON.stringify(REPORT))
  }
  if (String(url) === AUTO_PLAN_URL) {
    return new Response(JSON.stringify(AUTO_PLAN))
  }
  return new Response('', { status: 404 })
}) as typeof fetch

const { App } = await import('./app')
const { UnitsProvider } = await import('./quoting/common/units-context')

const pushJob = (job: Record<string, unknown>) =>
  act(() => {
    python.push!('job', {
      message: null,
      progress: null,
      error: null,
      state: 'done',
      key: FILES.key,
      ...job,
    })
  })

/** The palette from its start to Plan, with Toolpath's own plan added (Auto plan) and both folders open. */
const openPlan = async () => {
  const user = userEvent.setup()
  // As main.tsx renders it.
  render(
    <StrictMode>
      <UnitsProvider>
        <App />
      </UnitsProvider>
    </StrictMode>,
  )
  await user.click(await screen.findByRole('button', { name: 'Next: Plan' }))
  await pushJob({ job: 'open', kind: 'prepare', result: FILES })

  await waitFor(() => expect(python.autoMeta).not.toBeNull())
  const autoFiles = {
    planId: 'auto1',
    plan: AUTO_PLAN_URL,
    request: 'http://files/auto1-request.json',
    cam: false,
    toolpaths: null,
    toolpathFiles: 'http://files/auto1/',
    meta: python.autoMeta,
  }
  await pushJob({
    job: 'autoplan',
    kind: 'autoplan',
    result: { files: { ...FILES, plans: [autoFiles] } },
  })
  const autoPlan = screen.getByRole('button', { name: 'Auto plan' })
  await waitFor(() => expect(autoPlan).toBeEnabled())
  await user.click(autoPlan)

  await user.click(await screen.findByRole('button', { name: 'Expand Folder 1' }))
  await user.click(await screen.findByRole('button', { name: 'Expand Folder 2' }))
  return user
}

/** The tree's rows the keys move through, as drawn now. */
const rows = () => [...document.querySelectorAll<HTMLElement>('[data-plan-tree] [data-tree-row]')]
const labelOf = (row: Element | null) => row?.getAttribute('aria-label') ?? row?.textContent ?? null

/**
 * Press `key` until the end of the tree. Each press must move the focus to the row next to the one
 * focused, as the tree was drawn when the key was pressed, and leave it there once the page has
 * followed (a feature arrived at is selected, which draws the page again; a folder arrived at opens,
 * and others fold). Returns each row arrived at, by name.
 */
const walk = async (user: ReturnType<typeof userEvent.setup>, key: '{ArrowDown}' | '{ArrowUp}') => {
  const step = key === '{ArrowDown}' ? 1 : -1
  const visited: Array<string | null> = [labelOf(document.activeElement)]
  for (;;) {
    const before = rows()
    const at = before.indexOf(document.activeElement as HTMLElement)
    expect(at).toBeGreaterThanOrEqual(0)
    const next = before[at + step]
    // Up, the walk ends at the first folder: above it are the part's own trays, not features.
    if (!next || labelOf(next) === 'Ignore, 0') {
      return visited
    }
    await user.keyboard(key)
    await waitFor(() => expect(document.activeElement).toBe(next))
    // The page follows the row arrived at: the focus must survive it.
    await act(() => new Promise((done) => setTimeout(done, 50)))
    expect(document.activeElement).toBe(next)
    expect(next).toBeInTheDocument()
    if (!next.hasAttribute('aria-label')) {
      // A feature: arrived at, it is the one selected.
      expect(next).toHaveAttribute('aria-pressed', 'true')
    }
    visited.push(labelOf(next))
  }
}

describe('arrow keys on Plan, in the whole palette', () => {
  it('opens Plan with the features in the folders Auto plan made', async () => {
    await openPlan()
    expect(rows().map(labelOf)).toEqual([
      'Bracket',
      'Toolpath Decides, 0',
      'Ignore, 0',
      'Folder 1',
      'Faces, 1',
      'Face',
      'Holes, 1',
      'Hole',
      'Pockets, 1',
      'Pocket',
      'Folder 2',
      'Holes, 1',
      'Hole',
      'Faces, 1',
      'Face',
    ])
  })

  it('moves down one row at a time through every feature of both folders', async () => {
    const user = await openPlan()
    screen.getByRole('button', { name: 'Folder 1' }).focus()
    expect(await walk(user, '{ArrowDown}')).toEqual([
      'Folder 1',
      'Faces, 1',
      'Face',
      'Holes, 1',
      'Hole',
      'Pockets, 1',
      'Pocket',
      'Folder 2',
      'Holes, 1',
      'Hole',
      'Faces, 1',
      'Face',
    ])
  })

  it('moves up one row at a time from the last feature to the top', async () => {
    const user = await openPlan()
    const all = rows()
    await user.click(all[all.length - 1]!)
    expect(await walk(user, '{ArrowUp}')).toEqual([
      'Face',
      'Faces, 1',
      'Hole',
      'Holes, 1',
      'Folder 2',
      'Pocket',
      'Pockets, 1',
      'Hole',
      'Holes, 1',
      'Face',
      'Faces, 1',
      'Folder 1',
    ])
  })
})
