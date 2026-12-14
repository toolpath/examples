import type { PartModel } from '@toolpath/viewer'
import { describe, expect, it } from 'vitest'
import { partRulesOf } from './part-rules'

const model = (features: Array<{ tag: string; regionIdxs: Array<number> }>) =>
  ({ kernelVersion: 'k1', features }) as unknown as PartModel

describe('partRulesOf', () => {
  it("finds a tag's faces whatever its case", () => {
    const rules = partRulesOf(model([{ tag: 'Pocket_2', regionIdxs: [4, 5] }]))
    expect(rules.regionsOf('pocket_2')).toEqual([4, 5])
    expect(rules.regionsOf('POCKET_2')).toEqual([4, 5])
  })

  it("finds a trimmed tag's own faces from the plan, never its origin's", () => {
    const rules = partRulesOf(model([{ tag: 'Pocket_2', regionIdxs: [4, 5] }]), new Set(), {
      trimmedFeatures: [
        {
          featureTag: 'Pocket_2_t1',
          featureType: 'pocket',
          machiningDirection: { x: 0, y: 0, z: 1 },
          regionIdxs: [5],
          fromFeatureTag: 'Pocket_2',
        },
      ],
    })
    expect(rules.regionsOf('POCKET_2_T1')).toEqual([5])
    expect(rules.regionsOf('Pocket_2')).toEqual([4, 5])
  })

  it("reads a tag's direction as the part's own candidate, and none for a tag it does not have", () => {
    const top = { x: 0, y: 0, z: 1 }
    const rules = partRulesOf({
      kernelVersion: 'k1',
      candidateDirections: [{ x: 1, y: 0, z: 0 }, top],
      features: [{ tag: 'Pocket_2', regionIdxs: [4], machiningDirection: { x: 0, y: 1e-9, z: 1 } }],
    } as unknown as PartModel)
    expect(rules.directionOf?.('POCKET_2')).toBe(top)
    expect(rules.directionOf?.('Hole_1')).toBeUndefined()
  })

  it('names no faces for a tag the part does not have', () => {
    expect(partRulesOf(model([])).regionsOf('Hole_1')).toEqual([])
  })

  it("takes the part's kernel", () => {
    expect(partRulesOf(model([])).kernel).toBe('k1')
  })

  it('says which features no tool cuts, and none where it is told of none', () => {
    const rules = partRulesOf(model([]), new Set(['hole_1']))
    expect(rules.unplannable?.('hole_1')).toBe(true)
    expect(rules.unplannable?.('hole_2')).toBe(false)
    expect(partRulesOf(model([])).unplannable?.('hole_1')).toBe(false)
  })

  it('names a new group a folder, one past the highest', () => {
    expect(partRulesOf(null).nameGroup?.(['Folder 2', 'Top'])).toBe('Folder 3')
  })

  it('names no faces and no kernel with no part read', () => {
    const rules = partRulesOf(null)
    expect(rules.regionsOf('Pocket_2')).toEqual([])
    expect(rules.kernel).toBeNull()
  })
})

describe('partRulesOf, cutting what is left', () => {
  const up = { x: 0, y: 0, z: 1 }
  const features = [
    { tag: 'profile', regionIdxs: [1, 2, 3], machiningDirection: up },
    { tag: 'wall', regionIdxs: [2, 3], machiningDirection: up },
    { tag: 'hole', regionIdxs: [4], machiningDirection: { x: 0, y: 0, z: -1 } },
  ]
  const read = model(features)

  it('reads the features from a direction for what is left to be cut along', () => {
    expect(partRulesOf(read).readingsFrom?.(up)).toEqual([
      [1, 2, 3],
      [2, 3],
    ])
  })

  it('says which faces touch once a face graph is handed over, and nothing before', () => {
    expect(partRulesOf(read).touching).toBeUndefined()
    const graph = new Map([
      [1, new Map([[2, 90]])],
      [2, new Map([[1, 90]])],
    ])
    expect([...partRulesOf(read, new Set(), null, 'p1', graph).touching!(1)]).toEqual([2])
    expect([...partRulesOf(read, new Set(), null, 'p1', graph).touching!(9)]).toEqual([])
  })
})
