import type { DraftSetup } from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import { folderNameOf, fusionLayoutOf } from './holds'

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }
const TILT = { x: 0.5, y: 0, z: Math.sqrt(3) / 2 }
const SIDE = { x: 1, y: 0, z: 0 }

const folder = (id: string, direction: typeof UP, extra: Partial<DraftSetup> = {}): DraftSetup => ({
  id,
  name: id,
  direction,
  features: [],
  groups: [],
  ...extra,
})

const tilt = (id: string, direction: typeof UP, groups: DraftSetup['groups'] = []) => ({
  id,
  name: id,
  direction,
  features: [],
  groups,
})

describe('fusionLayoutOf', () => {
  it('names each of the plan’s first setups for its folder, and holds none for 3 axis folders', () => {
    expect(fusionLayoutOf([folder('Op 10', UP), folder('Op 20', DOWN)])).toEqual({
      setupNames: ['Op 10', 'Op 20'],
      setupDirections: [
        [0, 0, 1],
        [0, 0, -1],
      ],
      holds: [],
    })
  })

  it('holds a 3+2 folder’s own direction and its tilts as one Fusion setup, a Fusion folder per tilt', () => {
    const layout = fusionLayoutOf([
      folder('Op 10', DOWN),
      folder('Op 20', UP, { process: '3+2', groups: [tilt('Tilt A', TILT), tilt('Side', SIDE)] }),
    ])
    expect(layout.setupNames).toEqual(['Op 10', 'Op 20', 'Tilt A', 'Side'])
    expect(layout.holds).toEqual([
      {
        setups: [1, 2, 3],
        directions: [
          [0, 0, 1],
          [TILT.x, TILT.y, TILT.z],
          [1, 0, 0],
        ],
        direction: [0, 0, 1],
        name: 'Op 20',
        folders: [null, 'Tilt A', 'Side'],
      },
    ])
  })

  it('holds nothing for a 3+2 folder with no tilts yet: it is a setup like any other', () => {
    expect(fusionLayoutOf([folder('Op 10', UP, { process: '3+2' })]).holds).toEqual([])
  })

  it('leaves a plain sub-folder in its folder’s frame: it is no tilt of its own', () => {
    const layout = fusionLayoutOf([
      folder('Op 10', UP, {
        process: '3+2',
        groups: [
          { id: 'Roughing', name: 'Roughing', features: [], groups: [] },
          tilt('Tilt A', TILT),
        ],
      }),
    ])
    expect(layout.holds[0]?.folders).toEqual([null, 'Tilt A'])
  })
})

describe('folderNameOf', () => {
  it('names a plan setup for the folder or tilt facing its way, and none where none does', () => {
    const name = folderNameOf([
      folder('Op 10', DOWN),
      folder('Op 20', UP, { process: '3+2', groups: [tilt('Tilt A', TILT)] }),
    ])
    expect(name(DOWN)).toBe('Op 10')
    expect(name(TILT)).toBe('Tilt A')
    expect(name(SIDE)).toBeNull()
  })
})
