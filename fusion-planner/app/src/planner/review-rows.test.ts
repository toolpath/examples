import type { Coverage, EnginePlan, Face, FaceGroup } from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import { listRowsOf, reasonTallyOf, reviewBlocked, rowOfRegion } from './review-rows'

const face = (region: number, area: number, owners: Array<string> = []): Face => ({
  region,
  area,
  owners,
})

const coverage = (machined: Array<Face>, notMachined: Array<Face>): Coverage => ({
  total: [...machined, ...notMachined].reduce((sum, each) => sum + each.area, 0),
  faces: { assigned: [], atShape: [], done: [], open: [], machined, notMachined },
})

const LEFT: FaceGroup = { tag: 'Pocket_1', faces: [face(7, 40, ['Pocket_1'])], area: 40 }

/** A plan whose second setup roughs `Hole_2` (a pass cuts it) yet lists it as unmachined. */
const setups = [
  { idx: 0, actions: [{ featureTags: ['Face_1'] }], unmachined: [] },
  { idx: 1, actions: [{ featureTags: ['Hole_2'] }], unmachined: ['Hole_2'] },
] as unknown as EnginePlan['setups']

const regions: Record<string, Array<number>> = { Hole_2: [3, 4], Pocket_1: [7] }

describe('listRowsOf', () => {
  it('lists what nothing machines, then a feature roughed but never finished with the setup that roughs it', () => {
    const rows = listRowsOf(
      [LEFT],
      coverage([face(3, 5), face(4, 2)], [face(7, 40)]),
      setups,
      (tag) => regions[tag],
    )
    expect(rows).toEqual([
      LEFT,
      { tag: 'Hole_2', faces: [face(3, 5), face(4, 2)], area: 7, roughedIn: 1 },
    ])
  })

  it('leaves out a roughed feature none of whose faces the coverage holds', () => {
    const rows = listRowsOf([LEFT], coverage([], [face(7, 40)]), setups, (tag) => regions[tag])
    expect(rows).toEqual([LEFT])
  })

  it('lists only what nothing machines before the plan is read', () => {
    expect(listRowsOf([LEFT], null, undefined, (tag) => regions[tag])).toEqual([LEFT])
  })
})

describe('reasonTallyOf', () => {
  it('counts each reason in the reasons’ own order and leaves out a reason with none', () => {
    const tally = reasonTallyOf([
      { reason: 'notFinished' },
      { reason: 'noFeature' },
      { reason: 'notFinished' },
    ])
    expect(tally).toEqual([
      { reason: 'noFeature', count: 1 },
      { reason: 'notFinished', count: 2 },
    ])
  })
})

describe('rowOfRegion', () => {
  it('finds the row a picked face is listed under, and -1 for a face no row lists', () => {
    const rows = [LEFT, { tag: null, faces: [face(9, 1)], area: 1 }]
    expect(rowOfRegion(rows, 9)).toBe(1)
    expect(rowOfRegion(rows, 3)).toBe(-1)
  })
})

describe('reviewBlocked', () => {
  it('keeps Review shut until Toolpath’s plan is read', () => {
    expect(reviewBlocked(false)).toBe("Review opens once Toolpath's plan is read")
    expect(reviewBlocked(true)).toBeNull()
  })
})
