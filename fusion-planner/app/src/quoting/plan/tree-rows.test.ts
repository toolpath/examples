import { describe, expect, it } from 'vitest'

import { dropRowOf, isTopDrop, PART_ROW } from './tree-rows'

describe('a drop’s tree row', () => {
  it('is the part row for a drop at the top of the tree', () => {
    expect(isTopDrop({ zone: 'last' })).toBe(true)
    expect(dropRowOf({ zone: 'first' })).toBe(PART_ROW)
  })

  it('is the folder a drop names', () => {
    expect(isTopDrop({ id: 'f1', zone: 'inside' })).toBe(false)
    expect(dropRowOf({ id: 'f1', zone: 'before' })).toBe('f1')
  })
})
