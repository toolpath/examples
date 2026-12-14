import { applyDraftAction, type DraftAction } from '@toolpath/plan'
import { assignedIn, findPlaced } from '@toolpath/plan/parts'
import { describe, expect, it } from 'vitest'

import type { PlanDraft } from '../quoting/plan/plan-draft'
import { emptyDraft } from './local-draft'
import { partInputsOf } from './part-inputs'
import { planDrop } from './plan-drop'

/*
  Dragging in Plan, as in quoting: folders reorder and nest, rows pin into the
  folder they're dropped in, several carried land in order.
*/

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }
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

  it('nests a folder dropped inside another', () => {
    const draft = plan(
      { kind: 'addSetup', direction: UP, id: 'a' },
      { kind: 'addGroup', parentId: 'a', id: 'a1', workId: 'w1' },
      { kind: 'addGroup', parentId: 'a', id: 'a2', workId: 'w2' },
    )
    const done = drop(draft, [folder('a2')], { id: 'a1', zone: 'inside' })
    expect(done && 'landed' in done && findPlaced(done.landed, 'a2')?.parent?.id).toBe('a1')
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

  it('pins a row dropped in a folder there', () => {
    const done = drop(twoSetups(), [{ kind: 'row', setupId: 'b', tag: 'hole1', name: 'Hole' }], {
      id: 'a',
      zone: 'inside',
    })
    expect(done && 'landed' in done && assignedIn(done.landed, 'hole1')).toBe('a')
  })

  it('refuses a row dropped between folders, and does nothing for a folder dropped on itself', () => {
    expect(
      drop(twoSetups(), [{ kind: 'row', setupId: 'a', tag: 'hole1', name: 'Hole' }], {
        zone: 'last',
      }),
    ).toEqual({
      refused: 'Rows go into a folder.',
    })
    expect(drop(twoSetups(), [folder('a')], { id: 'a', zone: 'inside' })).toBeNull()
  })
})
