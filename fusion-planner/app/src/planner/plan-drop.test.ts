import { applyDraftAction, type DraftAction, directionsOf } from '@toolpath/plan'
import { assignedIn } from '@toolpath/plan/parts'
import { describe, expect, it } from 'vitest'

import type { PlanDraft } from '../quoting/plan/plan-draft'
import { emptyDraft } from './local-draft'
import { partInputsOf } from './part-inputs'
import { planDrop } from './plan-drop'

/*
  Dragging in Plan, as in quoting: setups reorder, a setup dropped in a 3+2 setup becomes its
  frames, features move into the setup they're dropped in, several carried land in order.
*/

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }
const SIDE = { x: 1, y: 0, z: 0 }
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
    { featureTag: 'hole1', regionIdxs: [1], featureType: 'hole', machiningDirection: UP },
  ],
  candidateDirections: [UP, DOWN],
  discoveredDirections: [UP, DOWN],
}
const inputs = partInputsOf(report, null, null)!

const plan = (...actions: Array<DraftAction>): PlanDraft =>
  actions.reduce((draft, action) => {
    const done = applyDraftAction(draft, action, inputs.rules)
    if ('refused' in done) throw new Error(JSON.stringify(done.refused))
    return done.draft
  }, emptyDraft())

const folder = (id: string) => ({ kind: 'folder' as const, id, name: id })
const drop = (
  draft: PlanDraft,
  carried: Parameters<typeof planDrop>[1],
  at: Parameters<typeof planDrop>[2],
) => planDrop(draft, carried, at, inputs.rules, inputs.featureOf)
const ids = (setups: ReadonlyArray<{ id: string }>) => setups.map((setup) => setup.id)

const twoSetups = () =>
  plan({ kind: 'addSetup', direction: UP, id: 'a' }, { kind: 'addSetup', direction: DOWN, id: 'b' })

describe('dropping in Plan', () => {
  it('moves a folder before another', () => {
    const done = drop(twoSetups(), [folder('b')], { id: 'a', zone: 'before' })
    expect(done && 'landed' in done && ids(done.landed)).toEqual(['b', 'a'])
  })

  it('makes a setup dropped inside a 3+2 setup its frame', () => {
    const draft = plan(
      { kind: 'addSetup', direction: UP, id: 'a' },
      { kind: 'addSetup', direction: SIDE, id: 'b' },
      { kind: 'setProcess', setupId: 'a', process: '3+2', processes: ['3axis', '3+2'] },
      { kind: 'assignInto', tag: 'hole1', direction: SIDE, setupId: 'b' },
    )
    const done = drop(draft, [folder('b')], { id: 'a', zone: 'inside' })
    expect(done && 'landed' in done && ids(done.landed)).toEqual(['a'])
    expect(done && 'landed' in done && directionsOf(done.landed[0]!)).toEqual([UP, SIDE])
  })

  it('says a setup with nothing in it has nothing to add to a 3+2 setup', () => {
    const draft = plan(
      { kind: 'addSetup', direction: UP, id: 'a' },
      { kind: 'addSetup', direction: DOWN, id: 'b' },
      { kind: 'setProcess', setupId: 'a', process: '3+2', processes: ['3axis', '3+2'] },
    )
    expect(drop(draft, [folder('b')], { id: 'a', zone: 'inside' })).toEqual({
      refused: 'b has no features to add.',
    })
  })

  it('lands several carried in their order', () => {
    const draft = plan(
      { kind: 'addSetup', direction: UP, id: 'a' },
      { kind: 'addSetup', direction: DOWN, id: 'b' },
      { kind: 'addSetup', direction: { x: 1, y: 0, z: 0 }, id: 'c' },
    )
    const done = drop(draft, [folder('b'), folder('c')], { zone: 'first' })
    expect(done && 'landed' in done && ids(done.landed)).toEqual(['b', 'c', 'a'])
  })

  it('assigns a feature dropped on a setup there, and moves it on from there', () => {
    const done = drop(twoSetups(), [{ kind: 'row', setupId: 'b', tag: 'hole1', name: 'Hole' }], {
      id: 'a',
      zone: 'inside',
    })
    expect(done && 'landed' in done && assignedIn(done.landed, 'hole1')).toBe('a')
    const moved = drop(
      plan(
        { kind: 'addSetup', direction: UP, id: 'a' },
        { kind: 'addSetup', direction: SIDE, id: 'c' },
        { kind: 'setProcess', setupId: 'c', process: '3+2', processes: ['3axis', '3+2'] },
        { kind: 'assignInto', tag: 'hole1', direction: UP, setupId: 'a' },
      ),
      [{ kind: 'row', setupId: 'a', tag: 'hole1', name: 'Hole' }],
      { id: 'c', zone: 'inside' },
    )
    expect(moved && 'landed' in moved && assignedIn(moved.landed, 'hole1')).toBe('c')
  })

  it('refuses a feature dropped between setups, and does nothing for a setup dropped on itself', () => {
    expect(
      drop(twoSetups(), [{ kind: 'row', setupId: 'a', tag: 'hole1', name: 'Hole' }], {
        zone: 'last',
      }),
    ).toEqual({
      refused: 'Features go into a setup.',
    })
    expect(drop(twoSetups(), [folder('a')], { id: 'a', zone: 'inside' })).toBeNull()
  })
})
