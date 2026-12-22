import type { PlanDirection } from '@toolpath/plan'
import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { JobEvent, PartFiles } from '../backend/types'
import { UnitsProvider } from '../quoting/common/units-context'
import type { PlanPartProps } from './plan-part'
import { ANALYZING_FIRST, PlanPage } from './plan-page'
import type { PartSettings } from './settings'

/*
  The Plan page keeps the part's further analyses (its tilt's and its directions' asks), not Plan
  Part, which Review and Settings take the place of: a job that ends while they are open is still
  read, so its direction isn't asked for, and billed, again.
*/

const listeners = new Set<(e: JobEvent) => void>()
const addDirections = vi.fn((_key: string, _directions: ReadonlyArray<PlanDirection>) =>
  Promise.resolve({ job: 'd1' }),
)
vi.mock('../backend/backend', () => ({
  // Every other call stays unanswered: the page waits on it, as it does on a slow add-in.
  backend: new Proxy(
    {},
    {
      get: (_, name) =>
        name === 'addDirections'
          ? (key: string, directions: ReadonlyArray<PlanDirection>) =>
              addDirections(key, directions)
          : () => new Promise(() => {}),
    },
  ),
  fetchJson: () => new Promise(() => {}),
  onPush: () => () => {},
  onJob: (listener: (e: JobEvent) => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}))

let planPart: PlanPartProps | null = null
vi.mock('./plan-part', async (original) => ({
  ...(await original<typeof import('./plan-part')>()),
  PlanPart: (props: PlanPartProps) => {
    planPart = props
    return <div>Plan Part</div>
  },
}))
vi.mock('./settings-page', async (original) => ({
  ...(await original<typeof import('./settings-page')>()),
  SettingsPage: () => <div>Settings Page</div>,
}))

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }
const SIDE: PlanDirection = { x: 1, y: 0, z: 0 }
/** The smallest report the viewer reads: two regions, a feature from each side. */
const report = {
  partId: 'part1',
  meshPointCount: 8,
  meshTriangleCount: 4,
  kernelVersion: '0.39.0',
  preparationId: 'prep1',
  regions: [
    { idx: 0, splitOrigin: 0, shapeKind: 'Plane', area: 10, triangleStart: 0, triangleEnd: 2 },
    { idx: 1, splitOrigin: 1, shapeKind: 'Cylinder', area: 5, triangleStart: 2, triangleEnd: 4 },
  ],
  features: [
    { featureTag: 'TopFace', regionIdxs: [0], featureType: 'face', machiningDirection: UP },
    { featureTag: 'hole1', regionIdxs: [1], featureType: 'hole', machiningDirection: DOWN },
  ],
  candidateDirections: [UP, DOWN],
  discoveredDirections: [UP, DOWN],
}
const files: PartFiles = {
  key: 'k',
  name: 'Part',
  token: null,
  document: 'Doc',
  engine: null,
  report: 'http://x/report.json',
  mesh: 'http://x/mesh.glb',
  sheets: null,
  draft: null,
  plans: [],
}
const start = {
  body: null,
  stock: null,
  toolCrib: [],
  setupMode: 'create',
  leftOutSetups: [],
  workholding: 'vise',
  ruleSetId: null,
} as unknown as PartSettings
const event = (over: Partial<JobEvent>): JobEvent => ({
  job: 'd1',
  kind: 'directions',
  key: 'k',
  state: 'running',
  message: null,
  progress: null,
  result: null,
  error: null,
  ...over,
})
const send = (e: JobEvent) =>
  act(async () => {
    listeners.forEach((listener) => listener(e))
    await Promise.resolve()
  })

describe('PlanPage', () => {
  beforeEach(() => {
    listeners.clear()
    addDirections.mockClear()
    planPart = null
  })

  const page = (onAnalyzed = vi.fn(() => Promise.resolve())) =>
    render(
      <UnitsProvider>
        <PlanPage
          files={files}
          report={report}
          start={start}
          onFiles={vi.fn()}
          onAnalyzed={onAnalyzed}
          onOtherBody={vi.fn()}
          onOtherPart={vi.fn()}
        />
      </UnitsProvider>,
    )

  it('reads the part again when a direction’s job ends while Settings is open', async () => {
    const onAnalyzed = vi.fn(() => Promise.resolve())
    page(onAnalyzed)
    expect(screen.getByText('Plan Part')).toBeTruthy()
    act(() => planPart!.analyses.directions.analyze([SIDE]))
    expect(addDirections).toHaveBeenCalledWith('k', [SIDE])
    act(() => screen.getByRole('tab', { name: /Settings/ }).click())
    expect(screen.queryByText('Plan Part')).toBeNull()
    await send(event({ state: 'done', result: { files } }))
    expect(onAnalyzed).toHaveBeenCalledWith(files)
  })

  it('holds Confirm plan while the part is analyzed, as quoting’s Apply waits for its directions', async () => {
    page()
    const confirm = screen.getByRole('button', { name: 'Confirm plan' })
    expect(confirm).not.toBeDisabled()
    act(() => planPart!.analyses.directions.analyze([SIDE]))
    expect(confirm).toBeDisabled()
    expect(planPart!.status).toBe(ANALYZING_FIRST)
    await send(event({ state: 'failed', error: 'Toolpath is busy' }))
    expect(confirm).not.toBeDisabled()
  })
})
