import {
  type DraftAction,
  type DraftSetup,
  framesOf,
  sameDirection,
  SETUP_PROCESSES,
} from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import type { PlanDraft } from '../quoting/plan/plan-draft'
import { stagedActions, stageFace, stageSetup, tryActions } from '../quoting/plan/quick-frames'
import { fusionLayoutOf, reviewFolderOf, statedSetupsOf } from './holds'
import { emptyDraft } from './local-draft'
import { partInputsOf } from './part-inputs'

const UP = { x: 0, y: 0, z: 1 }
const DOWN = { x: 0, y: 0, z: -1 }
const TILT = { x: 0.5, y: 0, z: Math.sqrt(3) / 2 }
const SIDE = { x: 1, y: 0, z: 0 }

const setup = (id: string, direction: typeof UP, extra: Partial<DraftSetup> = {}): DraftSetup => ({
  id,
  name: id,
  direction,
  machineProfileId: 'default',
  toolCrib: [],
  workholding: 'syntheticVise',
  process: '3axis',
  features: [],
  ...extra,
})

/** A 3+2 setup held `UP`, cutting `hole1` from its own direction, `hole2` tilted and `hole3` from the side. */
const tilted = (id: string) =>
  setup(id, UP, {
    process: '3+2',
    features: [
      { tag: 'hole1' },
      { tag: 'hole2', direction: TILT },
      { tag: 'hole3', direction: SIDE },
    ],
  })

describe('statedSetupsOf', () => {
  it('tells a 3 axis setup as it is', () => {
    const plain = setup('Op 10', DOWN, { features: [{ tag: 'hole1' }] })
    expect(statedSetupsOf([plain])).toEqual([{ setup: plain, holdId: 'Op 10', frame: null }])
  })

  it('tells a 3+2 setup as a 3 axis setup per direction, each with the features cut from it', () => {
    const op = tilted('Op 20')
    const frames = framesOf(op)
    const stated = statedSetupsOf([op])
    expect(stated.map((each) => each.setup.process)).toEqual(['3axis', '3axis', '3axis'])
    expect(stated.map((each) => each.setup.direction)).toEqual([UP, TILT, SIDE])
    expect(stated.map((each) => each.setup.features)).toEqual([
      [{ tag: 'hole1' }],
      [{ tag: 'hole2' }],
      [{ tag: 'hole3' }],
    ])
    // Its own direction keeps its id and name; each other is its frame's.
    expect(stated.map((each) => each.setup.id)).toEqual(['Op 20', frames[1]!.id, frames[2]!.id])
    expect(stated.map((each) => each.frame)).toEqual([null, frames[1]!.name, frames[2]!.name])
    expect(stated.every((each) => each.holdId === 'Op 20' && !('frames' in each.setup))).toBe(true)
  })

  it('keeps a 3+2 setup’s settings on each direction told', () => {
    const op = { ...tilted('Op 20'), workholding: 'vacuumTable' as const }
    expect(statedSetupsOf([op]).every((each) => each.setup.workholding === 'vacuumTable')).toBe(
      true,
    )
  })
})

describe('fusionLayoutOf', () => {
  it('names each of the plan’s first setups for its setup, and holds none for 3 axis setups', () => {
    expect(fusionLayoutOf([setup('Op 10', UP), setup('Op 20', DOWN)])).toEqual({
      setupNames: ['Op 10', 'Op 20'],
      setupDirections: [
        [0, 0, 1],
        [0, 0, -1],
      ],
      holds: [],
    })
  })

  it('holds a 3+2 setup’s own direction and its frames as one Fusion setup, a Fusion folder per frame', () => {
    const op = tilted('Op 20')
    const frames = framesOf(op)
    const layout = fusionLayoutOf([setup('Op 10', DOWN), op])
    expect(layout.setupNames).toEqual(['Op 10', 'Op 20', frames[1]!.name, frames[2]!.name])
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
        folders: [null, frames[1]!.name, frames[2]!.name],
      },
    ])
  })

  it('holds nothing for a 3+2 setup cutting from its own direction alone: it is a setup like any other', () => {
    const op = setup('Op 10', UP, { process: '3+2', features: [{ tag: 'hole1' }] })
    expect(fusionLayoutOf([op]).holds).toEqual([])
  })

  it('tells no empty frame: Toolpath has nothing to cut from it', () => {
    const op = setup('Op 10', UP, { process: '3+2', frames: [UP, SIDE] })
    const layout = fusionLayoutOf([op])
    expect(layout.setupDirections).toEqual([[0, 0, 1]])
    expect(layout.holds).toEqual([])
  })
})

describe('frames from Add frames, loaded into Fusion', () => {
  // A part read from straight up and from two ways 30° off it, one a feature each.
  const BACK = { x: 0, y: 0.5, z: Math.sqrt(3) / 2 }
  const region = (idx: number) => ({
    idx,
    splitOrigin: idx,
    shapeKind: 'Plane',
    area: 10,
    triangleStart: idx * 2,
    triangleEnd: idx * 2 + 2,
  })
  const report = {
    partId: 'part1',
    meshPointCount: 8,
    meshTriangleCount: 6,
    kernelVersion: '0.39.0',
    preparationId: 'prep1',
    regions: [region(0), region(1), region(2)],
    features: [
      { featureTag: 'hole1', regionIdxs: [0], featureType: 'hole', machiningDirection: UP },
      { featureTag: 'hole2', regionIdxs: [1], featureType: 'hole', machiningDirection: TILT },
      { featureTag: 'slot3', regionIdxs: [2], featureType: 'slot', machiningDirection: BACK },
    ],
    candidateDirections: [UP, TILT, BACK],
    discoveredDirections: [UP, TILT, BACK],
  }
  const inputs = partInputsOf(report, null, null)!
  const play = (draft: PlanDraft, ...actions: Array<DraftAction>): PlanDraft => {
    const done = tryActions(draft, actions, inputs.rules)
    if ('refused' in done) throw new Error(JSON.stringify(done.refused))
    return done.draft
  }
  const adopt = (setupId: string, direction: typeof UP, tag: string): DraftAction => ({
    kind: 'adopt',
    setupId,
    direction,
    pin: [tag],
    takeOut: [],
    share: false,
  })
  /**
   * 3+2 setup `a` ("Setup 1") held up, cutting `hole1`; 3 axis setup `b` held `BACK`, cutting
   * `slot3`. On `a`'s card, a face facing `TILT` clicked and `b` moved in, then Confirm: the staged
   * actions.
   */
  const confirmed = () => {
    const before = play(
      emptyDraft(),
      { kind: 'addSetup', direction: UP, id: 'a' },
      { kind: 'setProcess', setupId: 'a', process: '3+2', processes: SETUP_PROCESSES },
      adopt('a', UP, 'hole1'),
      { kind: 'addSetup', direction: BACK, id: 'b' },
      adopt('b', BACK, 'slot3'),
    )
    const pick = { axis: TILT, from: 'plane' as const, flipped: false, region: 1 }
    const staged = stageSetup(stageFace([], { direction: TILT, pick }), 'b')
    return play(before, ...stagedActions(staged, 'a'))
  }

  it('adds the face’s frame and the moved setup’s as frames of the one 3+2 setup', () => {
    const after = confirmed()
    expect(after.setups.map((setup) => setup.id)).toEqual(['a'])
    expect(framesOf(after.setups[0]!).map((frame) => [frame.name, frame.direction])).toEqual([
      ['Frame 1', UP],
      ['Frame 2', TILT],
      ['Frame 3', BACK],
    ])
  })

  it('loads the 3+2 setup as one Fusion setup, a folder per frame named for it, once each frame has features', () => {
    const after = play(confirmed(), adopt('a', TILT, 'hole2'))
    expect(fusionLayoutOf(after.setups)).toEqual({
      setupNames: ['Setup 1', 'Frame 2', 'Frame 3'],
      setupDirections: [
        [0, 0, 1],
        [TILT.x, TILT.y, TILT.z],
        [BACK.x, BACK.y, BACK.z],
      ],
      holds: [
        {
          setups: [0, 1, 2],
          directions: [
            [0, 0, 1],
            [TILT.x, TILT.y, TILT.z],
            [BACK.x, BACK.y, BACK.z],
          ],
          direction: [0, 0, 1],
          name: 'Setup 1',
          folders: [null, 'Frame 2', 'Frame 3'],
        },
      ],
    })
  })

  it('leaves out a frame added empty until a feature is added in it, as any empty frame', () => {
    const layout = fusionLayoutOf(confirmed().setups)
    expect(layout.holds).toEqual([
      {
        setups: [0, 1],
        directions: [
          [0, 0, 1],
          [BACK.x, BACK.y, BACK.z],
        ],
        direction: [0, 0, 1],
        name: 'Setup 1',
        folders: [null, 'Frame 3'],
      },
    ])
  })
})

describe('reviewFolderOf', () => {
  // Held UP, cutting hole2 tilted 1° from UP (as a frame added on the part can be) and hole3 TILT.
  const NEAR = { x: 0, y: Math.sin(Math.PI / 180), z: Math.cos(Math.PI / 180) }
  const op = setup('Op 20', UP, {
    process: '3+2',
    features: [
      { tag: 'hole1' },
      { tag: 'hole2', direction: NEAR },
      { tag: 'hole3', direction: TILT },
    ],
  })
  const frames = framesOf(op)
  const frameName = (direction: typeof UP) =>
    frames.find((frame) => sameDirection(frame.direction, direction))!.name
  const hold = { id: 'Op 20', name: 'Op 20', direction: UP }
  const folderOf = reviewFolderOf([setup('Op 10', DOWN), op])

  it('lists a 3 axis setup as its own folder, and each direction of a 3+2 setup as its frame under it', () => {
    expect(folderOf({ statedSetup: 0, direction: DOWN })).toEqual({ name: 'Op 10', hold: null })
    expect(folderOf({ statedSetup: 1, direction: UP })).toEqual({ name: frameName(UP), hold })
    expect(folderOf({ statedSetup: 2, direction: NEAR })).toEqual({ name: frameName(NEAR), hold })
    expect(folderOf({ statedSetup: 3, direction: TILT })).toEqual({ name: frameName(TILT), hold })
    // The setup's own direction is its first frame; one 1° off it is a frame of its own.
    expect([frameName(UP), frameName(NEAR), frameName(TILT)]).toEqual([
      'Frame 1',
      'Frame 2',
      'Frame 3',
    ])
  })

  it('reads a setup by its direction where the plan states none, or one facing elsewhere', () => {
    expect(folderOf({ direction: NEAR })).toEqual({ name: 'Frame 2', hold })
    expect(folderOf({ statedSetup: 0, direction: TILT })).toEqual({ name: 'Frame 3', hold })
  })

  it('leaves a setup of Toolpath’s own, facing no way stated, to be named by its place', () => {
    expect(folderOf({ direction: SIDE })).toBeNull()
    expect(folderOf({ statedSetup: 9, direction: SIDE })).toBeNull()
  })
})
