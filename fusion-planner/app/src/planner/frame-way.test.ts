import {
  type DraftAction,
  type DraftSetup,
  frameDirectionsOf,
  type PlanDirection,
  SETUP_PROCESSES,
} from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import type { PlanDraft } from '../quoting/plan/plan-draft'
import { refusalText } from '../quoting/plan/plan-words'
import { stagedActions, type StagedFrame, tryActions } from '../quoting/plan/quick-frames'
import {
  adoptCandidates,
  type ClickContext,
  frameWorld,
  hoverRegions,
  type SessionWorld,
} from '../quoting/plan/region-session'
import {
  addFramesFooter,
  frameDirections,
  frameWayOf,
  hoverLit,
  liveStaged,
  NO_FACE_AXIS,
  openFromList,
  NOT_ANALYZED,
  quickFrameStep,
  readFromAt,
} from './frame-way'
import { emptyDraft } from './local-draft'
import { partInputsOf } from './part-inputs'

const up = { x: 0, y: 0, z: 1 }
const side = { x: 1, y: 0, z: 0 }
const tilt = { x: 0.5, y: 0, z: Math.sqrt(3) / 2 }
const back = { x: 0, y: -1, z: 0 }
const tilted = { x: 0, y: 0.5, z: 0.8660254037844386 }

const setup = (id: string, direction: typeof up, extra: Partial<DraftSetup> = {}): DraftSetup => ({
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
/** A 3+2 setup held up, with a frame tilted 30° (`tilt`). */
const held = setup('Op 20', up, {
  process: '3+2',
  features: [{ tag: 'hole1' }, { tag: 'hole2', direction: tilt }],
})
const pick = (region: number) => ({ axis: side, from: 'plane' as const, flipped: false, region })

describe('frameWayOf', () => {
  const part = frameDirections({ candidateDirections: [side, up] })

  it('snaps a face a hair off one of the part’s directions to it, exactly as served', () => {
    expect(frameWayOf({ x: 0.0005, y: 0, z: 1 }, part)).toBe(up)
  })

  it('snaps to a tilt direction the part was read at its tilt for, as quoting’s quickFrame does', () => {
    const model = { candidateDirections: [side, up], tiltDirections: [tilted] }
    expect(frameDirections(model)).toEqual([side, up, tilted])
    expect(frameWayOf({ x: 0, y: 0.5001, z: 0.866 }, frameDirections(model))).toBe(tilted)
  })

  it('faces a face no direction is read from yet by the face’s own axis: a frame asks no analysis', () => {
    expect(frameWayOf({ x: 0, y: 2, z: 0 }, part)).toEqual({ x: 0, y: 1, z: 0 })
  })

  it('faces a face its own axis reads from nowhere where it is read from, nearest its axis', () => {
    const axis = { x: 0, y: 0.5, z: 0.866 }
    // Read from up, 30° off, and from a tilt direction 3° off; not from its own axis.
    const near = { x: 0, y: 0.5446390350150271, z: 0.838670567945424 }
    expect(frameWayOf(axis, part, [up, near])).toBe(near)
    // Read only from up, 30° off: by its own axis, as quoting frames it.
    expect(frameWayOf(axis, part, [up])).toEqual(frameWayOf(axis, part))
    // Read from where its axis snaps: that way, as quoting snaps it.
    expect(frameWayOf({ x: 0.0005, y: 0, z: 1 }, part, [near, up])).toBe(up)
  })
})

/*
  Faces Toolpath read a few degrees off their own axes, as on a part tested in Fusion. Region 175's
  normal is 20° off up: it is read as a contour from a setup's way 3° off it, from a tilt direction
  5° off it, and as a wall from the side. Region 108's normal is 15° off the side: it is read only
  from tilt directions, the nearest 4° off it. Clicked on a 3+2 setup's card, each face's frame
  faces the nearest way it is read from, so Adopt in that frame offers it. Framed by its own axis,
  Adopt offered nothing ("No feature reads region 175 from …").
*/
describe('a frame for a face read off its own axis', () => {
  const face175 = { x: -0.3420201433256691, y: 0, z: 0.9396926207859083 }
  const contour = { x: -0.32516918038453485, y: 0.04949180367043298, z: 0.9443598707576986 }
  const tilted15 = { x: -0.25881904510252074, y: 0, z: 0.9659258262890683 }
  const face108 = { x: 0.9659258262890682, y: 0, z: 0.2588190451025211 }
  const tiltedSide = { x: 0.9455185755993171, y: 0, z: 0.32556815445715603 }
  const sideOn = { x: 0, y: 1, z: 0 }
  const reading = (key: string, region: number, direction: PlanDirection, extra = {}) => ({
    key,
    regions: [region],
    direction,
    type: 'contour_surface',
    label: 'Contour',
    ...extra,
  })
  const world: SessionWorld = {
    readings: [
      reading('contour', 175, contour),
      reading('wall', 175, sideOn),
      reading('skipped', 175, face175, { unplannable: true }),
    ],
    tiltReadings: [
      reading('tilted', 175, tilted15, { tilt: true }),
      reading('sideways', 108, tiltedSide, { tilt: true }),
      reading('flat', 108, side, { tilt: true }),
    ],
    // The 3+2 setup held from the side, reaching every way.
    folders: [
      { id: 'a', name: 'a', direction: sideOn, reaches: () => true, tools: true, held: [] },
    ],
    ignored: [],
    directionName: () => 'that way',
    preparationId: 'prep1',
    trimmed: [],
  }
  const tiltedSetup = setup('a', sideOn, { process: '3+2', features: [{ tag: 'pocket' }] })
  const click = (
    region: number,
    direction: PlanDirection,
    joinable: ReadonlyArray<DraftSetup> = [],
  ) =>
    quickFrameStep({
      setup: tiltedSetup,
      region,
      faceAxis: { kind: 'plane', direction },
      directions: [sideOn, contour, tilted15, tiltedSide, side],
      readFrom: readFromAt(world, region),
      staged: [],
      setups: [tiltedSetup, ...joinable],
      joinableAfter: () => joinable,
      refusalOf: () => null,
    })
  /** The frame a click lists, and what Adopt in it offers on the face, as its card's clicks are. */
  const framed = (region: number, direction: PlanDirection) => {
    const step = click(region, direction)
    const [frame] = step.kind === 'stage' ? step.frames : []
    const way = frame?.kind === 'face' ? frame.direction : direction
    const adopt = adoptCandidates(frameWorld(world, 'a', way), 'a', region)
    return { way, offered: adopt.map((each) => each.key) }
  }

  it('reads the face’s directions as Adopt offers them: no unplannable one, a tilt one once numbered', () => {
    expect(readFromAt(world, 175)).toEqual([contour, sideOn, tilted15])
    expect(readFromAt({ ...world, preparationId: null }, 175)).toEqual([contour, sideOn])
    expect(readFromAt(world, 9)).toEqual([])
  })

  it('frames a face where it is read from, nearest its axis, and Adopt there offers it', () => {
    expect(framed(175, face175)).toEqual({ way: contour, offered: ['contour'] })
  })

  it('frames a face read only from tilt directions at the nearest, and Adopt there offers it', () => {
    expect(framed(108, face108)).toEqual({ way: tiltedSide, offered: ['sideways'] })
  })

  it('asks to move in a 3 axis setup held the way the face is read from, as quoting asks', () => {
    const held = setup('b', contour, { features: [{ tag: 'contour' }] })
    expect(click(175, face175, [held])).toMatchObject({ kind: 'prompt', other: 'b', way: contour })
  })
})

describe('liveStaged', () => {
  const plain = setup('Op 10', back, { features: [{ tag: 'hole3' }] })

  it('keeps what Confirm can still do', () => {
    expect(frameDirectionsOf(held)).toEqual([up, tilt])
    const staged: Array<StagedFrame> = [
      { kind: 'face', direction: side, pick: pick(4) },
      { kind: 'setup', setupId: 'Op 10' },
      { kind: 'drop', direction: tilt },
    ]
    expect(liveStaged(staged, held, [held, plain])).toEqual(staged)
  })

  it('lets go of a setup listed to move in that the draft lost, or that is 3 axis no longer', () => {
    const staged: Array<StagedFrame> = [{ kind: 'setup', setupId: 'Op 10' }]
    // Undone, or removed from the tree: its row went, and so does its count.
    expect(liveStaged(staged, held, [held])).toEqual([])
    expect(liveStaged(staged, held, [held, { ...plain, process: '3+2' }])).toEqual([])
  })

  it('lets go of a frame listed to remove that the setup no longer has', () => {
    const staged: Array<StagedFrame> = [{ kind: 'drop', direction: tilt }]
    const without = setup('Op 20', up, { process: '3+2', features: [{ tag: 'hole1' }] })
    expect(liveStaged(staged, without, [without])).toEqual([])
  })

  it('lets go of a new frame facing a way the setup now has a frame for', () => {
    const staged: Array<StagedFrame> = [{ kind: 'face', direction: tilt, pick: pick(4) }]
    expect(liveStaged(staged, held, [held])).toEqual([])
  })
})

describe('quickFrameStep', () => {
  // A part read from up, 30° off it, from the back, from the side and from below, a feature each.
  const down = { x: 0, y: 0, z: -1 }
  const region = (idx: number) => ({
    idx,
    splitOrigin: idx,
    shapeKind: 'Plane',
    area: 10,
    triangleStart: idx * 2,
    triangleEnd: idx * 2 + 2,
  })
  const ways = [up, tilt, back, side, down]
  const report = {
    partId: 'part1',
    meshPointCount: 8,
    meshTriangleCount: 10,
    kernelVersion: '0.39.0',
    preparationId: 'prep1',
    regions: ways.map((_, idx) => region(idx)),
    features: ways.map((machiningDirection, idx) => ({
      featureTag: `hole${idx}`,
      regionIdxs: [idx],
      featureType: 'hole',
      machiningDirection,
    })),
    candidateDirections: ways,
    discoveredDirections: ways,
  }
  const inputs = partInputsOf(report, null, null)!
  const play = (draft: PlanDraft, ...actions: Array<DraftAction>): PlanDraft => {
    const done = tryActions(draft, actions, inputs.rules)
    if ('refused' in done) throw new Error(JSON.stringify(done.refused))
    return done.draft
  }
  const adopt = (setupId: string, direction: PlanDirection, tag: string): DraftAction => ({
    kind: 'adopt',
    setupId,
    direction,
    pin: [tag],
    takeOut: [],
    share: false,
  })
  // 3+2 setup `a` held up, cutting hole0 and, in a frame 30° off, hole1; 3 axis setup `b` from the
  // back, cutting hole2.
  const draft = play(
    emptyDraft(),
    { kind: 'addSetup', direction: up, id: 'a' },
    { kind: 'setProcess', setupId: 'a', process: '3+2', processes: SETUP_PROCESSES },
    adopt('a', up, 'hole0'),
    adopt('a', tilt, 'hole1'),
    { kind: 'addSetup', direction: back, id: 'b' },
    // A setup added takes the last one's settings: `b` set back to 3 axis.
    { kind: 'setProcess', setupId: 'b', process: '3axis', processes: SETUP_PROCESSES },
    adopt('b', back, 'hole2'),
  )
  const a = draft.setups.find((each) => each.id === 'a')!
  /** A face facing `direction` clicked on `a`'s card, as the page asks it. */
  const click = (direction: PlanDirection | null, staged: ReadonlyArray<StagedFrame> = []) =>
    quickFrameStep({
      setup: a,
      region: 3,
      faceAxis: direction ? { kind: 'plane', direction } : null,
      directions: frameDirections(inputs.model),
      staged,
      setups: draft.setups,
      joinableAfter: (listed) => {
        const tried = tryActions(draft, stagedActions(listed, 'a'), inputs.rules)
        return 'draft' in tried
          ? tried.draft.setups.filter(
              (each) => each.process === '3axis' && each.features.length > 0,
            )
          : []
      },
      refusalOf: (listed) => {
        const tried = tryActions(draft, stagedActions(listed, 'a'), inputs.rules)
        return 'refused' in tried
          ? refusalText(tried.refused, { setups: draft.setups, maxTiltOf: inputs.rules.maxTiltOf })
          : null
      },
    })
  const sidePick = { axis: side, from: 'plane' as const, flipped: false, region: 3 }

  it('refuses a face with no axis of its own', () => {
    expect(click(null)).toEqual({ kind: 'refuse', words: NO_FACE_AXIS })
  })

  it('lists a frame facing no direction analyzed yet by the face’s own axis, within the tilt', () => {
    const axis = { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2 }
    const step = click(axis)
    const [frame] = step.kind === 'stage' ? step.frames : []
    expect(frame).toMatchObject({ kind: 'face', pick: { ...sidePick, axis } })
    const way = frame?.kind === 'face' ? frame.direction : null
    expect([way?.x, way?.y, way?.z].map((each) => each?.toFixed(9))).toEqual(
      [0, Math.SQRT1_2, Math.SQRT1_2].map((each) => each.toFixed(9)),
    )
  })

  it('shows what was clicked where the setup has that frame, and lists nothing', () => {
    expect(frameDirectionsOf(a)).toEqual([up, tilt])
    const step = click({ x: 0.5, y: 0, z: 0.866 })
    expect(step).toEqual({ kind: 'show', way: tilt })
  })

  it('asks whether to move in a 3 axis setup that faces the way clicked', () => {
    expect(click(back)).toEqual({
      kind: 'prompt',
      other: 'b',
      way: back,
      pick: { ...sidePick, axis: back },
    })
  })

  it('shows the setup listed to move in where it brings the frame clicked, listing nothing', () => {
    expect(click(back, [{ kind: 'setup', setupId: 'b' }])).toEqual({ kind: 'ignore', key: 'b' })
  })

  it('lists a frame facing the way clicked, and takes it off on a second click', () => {
    const first = click(side)
    expect(first).toEqual({
      kind: 'stage',
      frames: [{ kind: 'face', direction: side, pick: sidePick }],
    })
    expect(click(side, first.kind === 'stage' ? first.frames : [])).toEqual({
      kind: 'stage',
      frames: [],
    })
  })

  it('refuses a frame past the machine’s tilt, as Confirm would', () => {
    const step = click(down)
    expect(step.kind).toBe('refuse')
    expect(step.kind === 'refuse' && step.words).not.toBe(NOT_ANALYZED)
    expect(step.kind === 'refuse' && step.words).toMatch(/tilt/i)
  })
})

describe('addFramesFooter', () => {
  const face = (direction: PlanDirection): StagedFrame => ({
    kind: 'face',
    direction,
    pick: { axis: direction, from: 'plane', flipped: false, region: 1 },
  })

  it('names what Confirm does: adds, removes, or both', () => {
    expect(addFramesFooter([face(side), { kind: 'setup', setupId: 'b' }])).toEqual({
      label: 'Add 2 frames',
      live: true,
      tip: null,
    })
    expect(addFramesFooter([{ kind: 'drop', direction: tilt }]).label).toBe('Remove 1 frame')
    expect(addFramesFooter([face(side), { kind: 'drop', direction: tilt }]).label).toBe('Confirm')
  })

  it('is off, with a tip, with nothing listed', () => {
    expect(addFramesFooter([])).toEqual({ label: 'Confirm', live: false, tip: 'No frames listed' })
  })
})

describe('hoverLit', () => {
  // A 3+2 setup held up, reaching 30° each way; a pocket read from up on faces 3 to 5, a hole read
  // from 30° off on face 7. One reading each, as the add-in reads a face with no tilt analysis.
  const reading = (key: string, regions: Array<number>, direction: PlanDirection) => ({
    key,
    regions,
    direction,
    type: key,
    label: key,
  })
  const ctx: ClickContext = {
    world: {
      readings: [reading('pocket1', [3, 4, 5], up), reading('hole2', [7], tilt)],
      folders: [
        {
          id: 'a',
          name: 'Setup 1',
          direction: up,
          reaches: (direction) => direction.z > 0.8,
          tools: true,
          held: [],
        },
      ],
      ignored: [],
      directionName: () => 'way',
      trimmed: [],
    },
    // The 3+2 setup's own card, as the page places the session there.
    at: { kind: 'folder', id: 'a' },
    mode: 'adopt',
    editing: false,
    selection: [],
    noprep: false,
  }

  it('lights the face under the pointer alone on a 3+2 setup’s card, not the feature it is in', () => {
    // Adopt's rule, which hover followed on the card: the one feature reading the face, whole.
    expect(hoverRegions(ctx, 4, false)).toEqual([3, 4, 5])
    expect(hoverLit(ctx, 4, false, false, true)).toEqual([4])
    expect(hoverLit(ctx, 4, true, false, true)).toEqual([4])
    expect(hoverLit(ctx, 7, false, false, true)).toEqual([7])
  })

  it('lights what a click would take anywhere else', () => {
    expect(hoverLit(ctx, 4, false, false, false)).toEqual(hoverRegions(ctx, 4, false))
  })
})

describe('openFromList', () => {
  it('opens a frame from the list with nothing listed, and holds the card while frames are', () => {
    expect(openFromList([])).toBe('open')
    // Listed frames are added by Confirm alone, never by opening one of the setup's frames.
    expect(openFromList([{ kind: 'drop', direction: tilt }])).toBe('hold')
    expect(openFromList([{ kind: 'setup', setupId: 'b' }])).toBe('hold')
  })
})
