import {
  type DraftAction,
  type DraftSetup,
  frameDirectionsOf,
  matchDirection,
  type PlanDirection,
  SETUP_PROCESSES,
} from '@toolpath/plan'
import { describe, expect, it } from 'vitest'

import type { PlanDraft } from '../quoting/plan/plan-draft'
import { refusalText } from '../quoting/plan/plan-words'
import { stagedActions, type StagedFrame, tryActions } from '../quoting/plan/quick-frames'
import { type ClickContext, hoverRegions } from '../quoting/plan/region-session'
import {
  addFramesFooter,
  frameDirections,
  heldForTilt,
  hoverLit,
  liveStaged,
  NO_FACE_AXIS,
  openFromList,
  quickFrameStep,
  reachListed,
  stagedReachFrames,
  TILT_PENDING,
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

describe('frameDirections', () => {
  it('holds the tilt directions the part was read at its tilt for, as quoting’s quickFrame snaps to', () => {
    const model = { candidateDirections: [side, up], tiltDirections: [tilted] }
    expect(frameDirections(model)).toEqual([side, up, tilted])
    expect(frameDirections({ candidateDirections: [side, up] })).toEqual([side, up])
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

describe('a frame listed while the tilt analysis runs', () => {
  // A face 0.05° off the tilt direction `tilted`, listed before the tilt analysis lands: by its
  // own axis, since the part's directions don't hold `tilted` yet.
  const lean = (0.05 * Math.PI) / 180
  const raw = { x: 0, y: Math.sin(Math.PI / 6 + lean), z: Math.cos(Math.PI / 6 + lean) }
  const before = frameDirections({ candidateDirections: [side, up] })
  const after = frameDirections({ candidateDirections: [side, up], tiltDirections: [tilted] })
  const listed = matchDirection(before, raw).direction
  const staged: Array<StagedFrame> = [
    { kind: 'face', direction: listed, pick: pick(4) },
    { kind: 'face', direction: matchDirection(before, tilted).direction, pick: pick(5) },
  ]

  it('faces the tilt direction once it lands, not a near copy analyzed apart', () => {
    expect(listed).not.toEqual(tilted)
    // Listed again, against the directions the tilt brought: both faces are its one frame.
    expect(liveStaged(staged, held, [held], after)).toEqual([
      { kind: 'face', direction: tilted, pick: pick(4) },
    ])
    // Until then, as listed.
    expect(liveStaged(staged, held, [held], before)).toEqual(staged)
  })

  it('holds Confirm until the tilt lands, saying why', () => {
    const footer = addFramesFooter(staged)
    expect(heldForTilt(footer, true)).toEqual({ ...footer, live: false, tip: TILT_PENDING })
    expect(heldForTilt(footer, false)).toEqual(footer)
    // Nothing listed: its own reason stands.
    expect(heldForTilt(addFramesFooter([]), true)).toEqual(addFramesFooter([]))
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

  describe('stagedReachFrames', () => {
    // A face listed facing the side, `b` listed to move in, Frame 2 (`tilt`) listed to go, and a
    // face facing `up`, which `a` has as Frame 1.
    const listed: Array<StagedFrame> = [
      { kind: 'face', direction: side, pick: sidePick },
      { kind: 'setup', setupId: 'b' },
      { kind: 'drop', direction: tilt },
      { kind: 'face', direction: up, pick: sidePick },
    ]

    it('draws each new frame listed, named as it will be once added, else "New frame"', () => {
      const after = play(draft, ...stagedActions(listed.slice(0, 2), 'a')).setups.find(
        (each) => each.id === 'a',
      )
      expect(stagedReachFrames(a, listed, draft.setups, after)).toEqual([
        { id: JSON.stringify(side), name: 'Frame 3', direction: side },
        { id: 'b', name: 'Frame 4', direction: back },
      ])
      expect(
        stagedReachFrames(a, listed, draft.setups, undefined).map((each) => each.name),
      ).toEqual(['New frame', 'New frame'])
    })

    it('draws the setup shown from Move Setups to Frames as if listed, once', () => {
      const faces = listed.slice(0, 1)
      expect(reachListed(faces, null)).toBe(faces)
      expect(reachListed(faces, 'b')).toEqual([...faces, { kind: 'setup', setupId: 'b' }])
      expect(reachListed(listed, 'b')).toBe(listed)
    })
  })

  it('refuses a frame past the machine’s tilt, as Confirm would', () => {
    const step = click(down)
    expect(step.kind).toBe('refuse')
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
  // from 30° off on face 7. One reading each, as a part read for no tilt gives.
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
