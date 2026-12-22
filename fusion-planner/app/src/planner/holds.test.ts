import { type DraftAction, type DraftSetup, framesOf, SETUP_PROCESSES } from '@toolpath/plan'
import { DIRECTION_COLORS } from '@toolpath/viewer'
import { describe, expect, it } from 'vitest'

import type { PlanDraft } from '../quoting/plan/plan-draft'
import { stagedActions, stageFace, stageSetup, tryActions } from '../quoting/plan/quick-frames'
import { rowColorReader, rowSetupFrom } from '../quoting/plan/row-colors'
import { fusionLayoutOf, planFoldersOf, type PlannedSetupIn } from './holds'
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

/** One of Toolpath's setups: planned from the draft's setup `stated`, its actions pointing `ways`. */
const planned = (
  idx: number,
  stated: number | null,
  direction: typeof UP,
  ways: Array<typeof UP | null>,
): PlannedSetupIn => ({
  idx,
  direction,
  ...(stated === null ? {} : { statedSetup: stated }),
  actions: ways.map((way) => (way ? { direction: way } : {})),
})

describe('planFoldersOf', () => {
  const draft = [setup('Op 10', DOWN), tilted('Op 20')]
  const from = { id: 'Op 20', direction: UP }

  it('names each setup for the draft setup it was planned from; a 3 axis setup has no frames', () => {
    const [op10] = planFoldersOf(draft, [planned(0, 0, DOWN, [DOWN, DOWN])])
    expect(op10).toEqual({ name: 'Op 10', from: { id: 'Op 10', direction: DOWN }, frames: null })
  })

  it('puts each action of a 3+2 setup in the frame its tool points from, in machining order', () => {
    const [, op20] = planFoldersOf(draft, [
      planned(0, 0, DOWN, [DOWN]),
      planned(1, 1, UP, [UP, SIDE, TILT, UP, TILT]),
    ])
    expect(op20).toEqual({
      name: 'Op 20',
      from,
      frames: [
        { name: 'Frame 1', direction: UP, own: true, places: [0, 3] },
        { name: 'Frame 2', direction: TILT, own: false, places: [2, 4] },
        { name: 'Frame 3', direction: SIDE, own: false, places: [1] },
      ],
    })
  })

  it('numbers frames as Plan Part does, leaving out one no action points from', () => {
    const [op20] = planFoldersOf([tilted('Op 20')], [planned(0, 0, UP, [UP, SIDE])])
    expect(op20!.frames!.map((frame) => [frame.name, frame.places])).toEqual([
      ['Frame 1', [0]],
      ['Frame 3', [1]],
    ])
  })

  it('makes a direction no frame of the setup states a frame after them, and an action naming none its own', () => {
    const [op20] = planFoldersOf([tilted('Op 20')], [planned(0, 0, UP, [DOWN, null, TILT])])
    expect(op20!.frames!.map((frame) => [frame.name, frame.direction, frame.places])).toEqual([
      ['Frame 1', UP, [1]],
      ['Frame 2', TILT, [2]],
      ['Frame 4', DOWN, [0]],
    ])
  })

  it('names a setup Toolpath added, or one held another way than its stated setup, by its place', () => {
    const folders = planFoldersOf(draft, [
      planned(0, 0, DOWN, [DOWN]),
      planned(1, null, SIDE, [SIDE]),
    ])
    expect(folders[1]).toEqual({ name: 'Setup 2', from: null, frames: null })
    // A plan of other setups than these: its stated places shifted.
    expect(planFoldersOf(draft, [planned(0, 1, DOWN, [DOWN])])[0]).toEqual({
      name: 'Setup 1',
      from: null,
      frames: null,
    })
  })

  it('reads a plan made before Toolpath stated setups by direction', () => {
    const folders = planFoldersOf(draft, [
      planned(0, null, DOWN, [DOWN]),
      planned(1, null, UP, [UP, TILT]),
      planned(2, null, SIDE, [SIDE]),
    ])
    expect(folders.map((folder) => folder.name)).toEqual(['Op 10', 'Op 20', 'Setup 3'])
    expect(folders[1]!.frames!.map((frame) => frame.name)).toEqual(['Frame 1', 'Frame 2'])
  })

  it('leaves a setup Toolpath added out of a 3+2 setup, even one held its way or a frame’s', () => {
    // Fusion loads it as a setup of its own: in the 3+2 setup, its tick and time would be the setup's.
    const folders = planFoldersOf(draft, [
      planned(0, 0, DOWN, [DOWN]),
      planned(1, 1, UP, [UP, TILT]),
      planned(2, null, UP, [UP]),
      planned(3, null, TILT, [TILT]),
    ])
    expect(folders.slice(2)).toEqual([
      { name: 'Setup 3', from: null, frames: null },
      { name: 'Setup 4', from: null, frames: null },
    ])
  })

  it('names each setup Toolpath split one stated setup into for it, with that part’s frames', () => {
    const folders = planFoldersOf(draft, [planned(0, 1, UP, [UP, TILT]), planned(1, 1, UP, [SIDE])])
    expect(
      folders.map((folder) => [folder.name, folder.from?.id, folder.frames?.map((f) => f.name)]),
    ).toEqual([
      ['Op 20', 'Op 20', ['Frame 1', 'Frame 2']],
      ['Op 20', 'Op 20', ['Frame 3']],
    ])
  })

  it('lists a 3+2 setup cutting only from its own way with its one Frame 1, which Fusion folds into the setup', () => {
    const own = setup('Op 30', UP, { process: '3+2', features: [{ tag: 'hole1' }] })
    const plan = [planned(0, 0, UP, [UP, UP])]
    expect(planFoldersOf([own], plan)[0]!.frames).toEqual([
      { name: 'Frame 1', direction: UP, own: true, places: [0, 1] },
    ])
    expect(fusionLayoutOf([own], plan).setups).toEqual([
      { setup: 0, direction: [0, 0, 1], name: 'Op 30', folders: [] },
    ])
  })
})

describe('planFoldersOf: a plan of 3+2 and 3 axis setups, as a Fusion part made it', () => {
  // Shaped on a part planned in Fusion: Setup 1 a 3+2 setup held −Y with two frames added from
  // faces (Add frames) that no feature was put in yet; Setup 2 a 3+2 setup held +Y that a 3 axis
  // setup held 87° off it was moved into; Setup 3 a 3 axis setup.
  const MINUS_Y = { x: 0, y: -1, z: 0 }
  const PLUS_Y = { x: 0, y: 1, z: 0 }
  const OFF = { x: -0.32516918038453485, y: 0.04949180367043298, z: 0.9443598707576986 }
  const FACE_A = { x: 1, y: 0, z: 0 }
  const FACE_B = { x: -1, y: 0, z: 0 }
  const setup1 = setup('Setup 1', MINUS_Y, {
    process: '3+2',
    features: [{ tag: 'hole1' }],
    frames: [MINUS_Y, FACE_A, FACE_B],
  })
  const setup2 = setup('Setup 2', PLUS_Y, {
    process: '3+2',
    features: [{ tag: 'pocket2' }, { tag: 'slot3', direction: OFF }],
  })
  const setup3 = setup('Setup 3', DOWN, { features: [{ tag: 'face4' }] })
  const ops = (n: number, way: typeof UP) => Array.from({ length: n }, () => way)

  it('lists a 3+2 setup whose added frames got no operations as the setup over Frame 1', () => {
    const [one] = planFoldersOf([setup1], [planned(0, 0, MINUS_Y, ops(20, MINUS_Y))])
    expect(one).toEqual({
      name: 'Setup 1',
      from: { id: 'Setup 1', direction: MINUS_Y },
      frames: [
        {
          name: 'Frame 1',
          direction: MINUS_Y,
          own: true,
          places: Array.from({ length: 20 }, (_, at) => at),
        },
      ],
    })
  })

  it('keeps each stated setup its own folder: three setups planned, three folders', () => {
    const folders = planFoldersOf(
      [setup1, setup2, setup3],
      [
        planned(0, 0, MINUS_Y, ops(20, MINUS_Y)),
        planned(1, 1, PLUS_Y, [...ops(6, PLUS_Y), ...ops(12, OFF)]),
        planned(2, 2, DOWN, ops(4, DOWN)),
      ],
    )
    expect(
      folders.map((folder) => [
        folder.name,
        folder.from?.id,
        folder.frames?.map((frame) => [frame.name, frame.places.length]) ?? null,
      ]),
    ).toEqual([
      ['Setup 1', 'Setup 1', [['Frame 1', 20]]],
      [
        'Setup 2',
        'Setup 2',
        [
          ['Frame 1', 6],
          ['Frame 2', 12],
        ],
      ],
      ['Setup 3', 'Setup 3', null],
    ])
  })

  it('gives a 3 axis setup no frames, whatever ways its operations point', () => {
    const [three] = planFoldersOf([setup3], [planned(0, 0, DOWN, [DOWN, OFF, DOWN])])
    expect(three).toEqual({
      name: 'Setup 3',
      from: { id: 'Setup 3', direction: DOWN },
      frames: null,
    })
  })

  it('keeps two 3 axis setups held alike apart, by the setup each was stated as', () => {
    const twin = setup('Setup 4', DOWN, { features: [{ tag: 'face5' }] })
    const folders = planFoldersOf(
      [setup3, twin],
      [planned(0, 0, DOWN, [DOWN]), planned(1, 1, DOWN, [DOWN])],
    )
    expect(folders.map((folder) => folder.from?.id)).toEqual(['Setup 3', 'Setup 4'])
  })
})

describe('fusionLayoutOf', () => {
  it('names each setup planned from the draft’s for it, a 3+2 setup with a folder per frame but its own', () => {
    const layout = fusionLayoutOf(
      [setup('Op 10', DOWN), tilted('Op 20')],
      [
        planned(0, 0, DOWN, [DOWN]),
        planned(1, 1, UP, [UP, TILT, SIDE]),
        planned(2, null, SIDE, [SIDE]),
      ],
    )
    expect(layout).toEqual({
      setups: [
        { setup: 0, direction: [0, 0, -1], name: 'Op 10', folders: [] },
        {
          setup: 1,
          direction: [0, 0, 1],
          name: 'Op 20',
          folders: [
            { name: 'Frame 2', direction: [TILT.x, TILT.y, TILT.z] },
            { name: 'Frame 3', direction: [1, 0, 0] },
          ],
        },
      ],
    })
  })

  it('lays out no plan', () => {
    expect(fusionLayoutOf([tilted('Op 20')], [])).toEqual({ setups: [] })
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

  it('colours each frame its own, Frame 1 the setup’s, and Review reads the same rows', () => {
    const after = play(confirmed(), adopt('a', TILT, 'hole2'))
    const colors = rowColorReader({
      rowSetups: after.setups.map(rowSetupFrom),
      resultSetups: [],
      picks: { rows: [], directions: [] },
      palette: DIRECTION_COLORS,
      directionIndex: inputs.planPart.directionIndex,
      directionCount: inputs.model.candidateDirections.length,
    })
    const [own, frame2, frame3] = [UP, TILT, BACK].map((way) => colors.rowColor('a', way))
    expect(own).toBe(colors.rowColor('a'))
    expect(new Set([own, frame2, frame3]).size).toBe(3)
    // Review's folder names the setup it is of, so its frames read the same colours.
    const [review] = planFoldersOf(after.setups, [planned(0, 0, UP, [UP, TILT, BACK])])
    expect(review!.from?.id).toBe('a')
    expect(review!.frames!.map((frame) => colors.rowColor('a', frame.direction))).toEqual([
      own,
      frame2,
      frame3,
    ])
  })

  it('loads the 3+2 setup as one Fusion setup, a folder per frame named for it, once each frame has features', () => {
    const after = play(confirmed(), adopt('a', TILT, 'hole2'))
    // Toolpath plans the one setup, each action from the frame of the feature it cuts.
    const plan = [planned(0, 0, UP, [UP, TILT, BACK])]
    expect(fusionLayoutOf(after.setups, plan)).toEqual({
      setups: [
        {
          setup: 0,
          direction: [0, 0, 1],
          name: 'Setup 1',
          folders: [
            { name: 'Frame 2', direction: [TILT.x, TILT.y, TILT.z] },
            { name: 'Frame 3', direction: [BACK.x, BACK.y, BACK.z] },
          ],
        },
      ],
    })
  })

  it('names a frame added empty as Plan Part does: a folder only once Toolpath cuts from it', () => {
    const plan = [planned(0, 0, UP, [UP, BACK])]
    expect(fusionLayoutOf(confirmed().setups, plan).setups[0]!.folders).toEqual([
      { name: 'Frame 3', direction: [BACK.x, BACK.y, BACK.z] },
    ])
  })

  it('names the frames of a 3+2 setup made only by Add frames the same in Review as in Fusion', () => {
    // A 3+2 setup with nothing in its own way: two faces' frames added, then a feature in each.
    const pick = (region: number) => ({
      axis: TILT,
      from: 'plane' as const,
      flipped: false,
      region,
    })
    const empty = play(
      emptyDraft(),
      { kind: 'addSetup', direction: UP, id: 'a' },
      { kind: 'setProcess', setupId: 'a', process: '3+2', processes: SETUP_PROCESSES },
    )
    const staged = stageFace(stageFace([], { direction: TILT, pick: pick(1) }), {
      direction: BACK,
      pick: pick(2),
    })
    const after = play(
      empty,
      ...stagedActions(staged, 'a'),
      adopt('a', TILT, 'hole2'),
      adopt('a', BACK, 'slot3'),
    )
    // Toolpath plans the one setup, cutting nothing from its own way.
    const plan = [planned(0, 0, UP, [TILT, BACK])]
    const [review] = planFoldersOf(after.setups, plan)
    // Its own way is no frame: its frames are the two added, Frame 1 and Frame 2, in both, and each
    // a Fusion folder, the setup itself holding none of their operations.
    expect(review!.frames!.map((frame) => [frame.name, frame.own, frame.places])).toEqual([
      ['Frame 1', false, [0]],
      ['Frame 2', false, [1]],
    ])
    expect(fusionLayoutOf(after.setups, plan).setups[0]!.folders.map((f) => f.name)).toEqual([
      'Frame 1',
      'Frame 2',
    ])
  })
})
