import type { PartModelFeature } from '@toolpath/viewer'
import { describe, expect, it } from 'vitest'

import { customName, customNames } from './region-view'

/*
  Region plans: what a folder's own feature is called.
*/

const UP = { x: 0, y: 0, z: 1 }
const SIDE = { x: 1, y: 0, z: 0 }

const read = (
  tag: string,
  featureType: string,
  regionIdxs: Array<number>,
  machiningDirection = UP,
) =>
  ({
    tag,
    featureType,
    machiningDirection,
    axis: null,
    regionIdxs,
  }) as unknown as PartModelFeature

describe('customName', () => {
  it('names a custom feature for the reading from its direction holding most of its regions', () => {
    const features = [read('f1', 'pocket', [1, 2, 3]), read('f2', 'profile', [4])]
    expect(customName([2, 3, 4], UP, features)).toBe('Pocket (custom)')
  })

  it('reads only features from its own direction', () => {
    const features = [read('f1', 'pocket', [1, 2, 3], SIDE), read('f2', 'profile', [3])]
    expect(customName([1, 2, 3], UP, features)).toBe('Profile (custom)')
  })

  it('is a plain custom feature when no reading from its direction holds its regions', () => {
    const features = [read('f1', 'pocket', [1, 2], SIDE), read('f2', 'profile', [9])]
    expect(customName([1, 2], UP, features)).toBe('Custom feature')
  })

  it('never names one after another folder’s custom feature', () => {
    const features = [read('custom:top:0', 'custom', [1, 2]), read('f2', 'profile', [2])]
    expect(customName([1, 2], UP, features)).toBe('Profile (custom)')
  })
})

describe('customName, exactly one reading', () => {
  it('names a custom feature that is exactly one reading for it, over one holding as many', () => {
    const features = [read('profile', 'profile', [1, 2, 3]), read('wall', 'wall', [2, 3])]
    expect(customName([3, 2], UP, features)).toBe('Wall (custom)')
  })

  it('names one exactly a reading from another direction as before', () => {
    const features = [read('profile', 'profile', [1, 2, 3]), read('wall', 'wall', [2, 3], SIDE)]
    expect(customName([2, 3], UP, features)).toBe('Profile (custom)')
  })
})

describe('customNames', () => {
  const features = [
    read('profile', 'profile', [20, 21, 22, 23, 24]),
    read('wallC', 'wall', [23, 24]),
  ]
  const own = (tag: string, regionIdxs: Array<number>) => ({
    tag,
    regionIdxs,
    machiningDirection: UP,
  })

  it('adds their regions to the names two of a folder’s features would share', () => {
    const names = customNames(
      [own('custom:f1:0', [20]), own('custom:f1:1', [21, 22]), own('custom:f1:2', [23, 24])],
      features,
    )
    expect([...names]).toEqual([
      ['custom:f1:0', 'Profile (custom) · region 20'],
      ['custom:f1:1', 'Profile (custom) · regions 21–22'],
      ['custom:f1:2', 'Wall (custom)'],
    ])
  })

  it('keeps names apart by folder: the same name in two folders adds nothing', () => {
    const names = customNames([own('custom:f1:0', [20]), own('custom:F2:0', [21])], features)
    expect([...names]).toEqual([
      ['custom:f1:0', 'Profile (custom)'],
      ['custom:f2:0', 'Profile (custom)'],
    ])
  })
})
