import {
  applyDraftAction,
  placedGroups,
  type Constraints,
  type DraftAction,
  type FeatureRef,
  type PlanRules,
} from '@toolpath/plan'
import { describe, expect, it } from 'vitest'
import {
  adoptActionOf,
  adoptCandidates,
  adoptMissText,
  aimFooter,
  alsoPinnedTo,
  backLabel,
  boxOf,
  candidatesAt,
  carryOf,
  choiceRow,
  clickOutcome,
  confirmEffects,
  createActionsOf,
  directionKey,
  directionStanding,
  overlapLines,
  editPencils,
  editingLabel,
  escapeStep,
  foldedLine,
  footerOf,
  heldIn,
  hoverRegions,
  ignoreActionOf,
  ignoreConfirmLabel,
  ignoreToggleOf,
  isStaged,
  openConfirmLabel,
  pinToMenu,
  pinToTags,
  pickedDirection,
  pickLabel,
  readFrom,
  regionStatus,
  reportBehindOf,
  saveActionOf,
  splitTip,
  stageAdopt,
  stageAdoptGroup,
  sessionPaint,
  trayPaint,
  unreachableRegions,
  withHoleGroup,
  HOVER_COLOR,
  NOT_ACCESSIBLE,
  PICKED_COLOR,
  type AdoptItem,
  type AxisPick,
  type ClickContext,
  type EscapeState,
  type SessionFolder,
  type SessionHeld,
  type SessionWorld,
  type StagedState,
} from './region-session'
import { selectionColorsOf } from './view-mode'

const up = { x: 0, y: 0, z: 1 }
const down = { x: 0, y: 0, z: -1 }
const side = { x: 1, y: 0, z: 0 }
const name = (d: { x: number; y: number; z: number }) =>
  d.z === 1 ? '+Z' : d.z === -1 ? '−Z' : '+X'

/*
  A small part: a through hole (regions 1, 2) read from +Z and from −Z, a pocket (3, 4) from +Z
  whose floor (4) is also a face of its own from +Z, a wall (5) read from +X, and region 9 in no
  feature. Folder 1 faces +Z and pins the pocket; Folder 2 faces −Z and pins the hole.
*/
const world = (over: Partial<SessionWorld> = {}, folders?: Array<SessionFolder>): SessionWorld => ({
  readings: [
    { key: 'holeUp', regions: [1, 2], direction: up, type: 'hole', label: 'Hole' },
    { key: 'holeDown', regions: [1, 2], direction: down, type: 'hole', label: 'Hole' },
    { key: 'pocket', regions: [3, 4], direction: up, type: 'pocket', label: 'Pocket' },
    { key: 'floor', regions: [4], direction: up, type: 'face', label: 'Face' },
    { key: 'wall', regions: [5], direction: side, type: 'wall', label: 'Wall' },
  ],
  folders: folders ?? [
    {
      id: 'f1',
      name: 'Folder 1',
      direction: up,
      tools: true,
      held: [
        { key: 'pocket', ref: { tag: 'pocket' }, regions: [3, 4], type: 'pocket', label: 'Pocket' },
      ],
    },
    {
      id: 'f2',
      name: 'Folder 2',
      direction: down,
      tools: true,
      held: [
        { key: 'holeDown', ref: { tag: 'holeDown' }, regions: [1, 2], type: 'hole', label: 'Hole' },
      ],
    },
  ],
  ignored: [],
  directionName: name,
  trimmed: [],
  ...over,
})

const ctx = (over: Partial<ClickContext> = {}): ClickContext => ({
  world: world(),
  at: { kind: 'inspect' },
  mode: 'adopt',
  editing: false,
  selection: [],
  noprep: false,
  ...over,
})
const none: StagedState = { editing: null, selection: [], adopt: [], axis: null, group: null }

/** The draft a world reads, each folder a setup facing its way, with the world's ignored regions. */
const draftOf = (w: SessionWorld): Constraints => ({
  setups: w.folders.map((folder) => ({
    id: folder.id,
    name: folder.name,
    direction: folder.direction!,
    groups: [],
    features: folder.held.flatMap((held) => ('tag' in held.ref ? [held.ref.tag] : [])),
    custom: folder.held.flatMap((held) =>
      'custom' in held.ref ? [{ regions: [...held.regions], preparationId: 'p1' }] : [],
    ),
  })),
  done: [...w.ignored],
  doneKernel: w.ignored.length > 0 ? 'k1' : null,
})
/** The part's rules: each reading's regions, numbered by analysis `p1`, or none. */
const rulesOf = (w: SessionWorld, preparationId: string | null = 'p1'): PlanRules => ({
  regionsOf: (tag) => w.readings.find((reading) => reading.key === tag)?.regions ?? [],
  kernel: 'k1',
  preparationId,
})
/** What Confirm says it also does, from the action carried out on the world's draft: all of it. */
const effects = (w: SessionWorld, action: DraftAction, preparationId: string | null = 'p1') => {
  const { taken, unignored } = confirmEffects(w, draftOf(w), rulesOf(w, preparationId), action)
  return [...taken, unignored].filter(Boolean).join(' · ')
}

describe('candidatesAt', () => {
  it('reads every direction with none given, one per set of regions, smallest first', () => {
    expect(candidatesAt(world(), 4, null).map((c) => c.key)).toEqual(['floor', 'pocket'])
    // The hole read two ways is one set of regions: the first reading stands.
    expect(candidatesAt(world(), 1, null).map((c) => c.key)).toEqual(['holeUp'])
  })

  it('reads only a direction given, and the features folders facing it hold', () => {
    expect(candidatesAt(world(), 5, up)).toEqual([])
    const custom = world({}, [
      {
        id: 'f1',
        name: 'Folder 1',
        direction: up,
        tools: true,
        held: [
          {
            key: 'custom:f1:0',
            ref: { custom: 0 },
            regions: [5, 9],
            type: null,
            label: 'Custom feature',
          },
        ],
      },
    ])
    expect(candidatesAt(custom, 9, up).map((c) => [c.key, c.folderId])).toEqual([
      ['custom:f1:0', 'f1'],
    ])
  })
})

describe('clickOutcome: what a click takes, per the Clicks table', () => {
  it('Inspect selects the feature under the pointer, asking where it could mean several', () => {
    expect(clickOutcome(ctx(), 3, false)).toMatchObject({
      kind: 'take',
      act: 'select',
      regions: [3, 4],
    })
    const asked = clickOutcome(ctx(), 4, false)
    expect(asked).toMatchObject({ kind: 'choose', act: 'select', region: 4 })
    // A region no feature reads is selected alone.
    expect(clickOutcome(ctx(), 9, false)).toMatchObject({
      kind: 'take',
      regions: [9],
      candidate: null,
    })
    // Shift-click is the same as a click in Inspect.
    expect(clickOutcome(ctx(), 4, true)).toEqual(asked)
  })

  it('Adopt stages the feature read from the folder’s direction, and says so where none is', () => {
    const at = { kind: 'folder', id: 'f1' } as const
    expect(clickOutcome(ctx({ at }), 1, false)).toMatchObject({
      kind: 'take',
      act: 'stageAdopt',
      candidate: { key: 'holeUp' },
    })
    // Read from +Z, but only by a feature Toolpath plans no pass for: nothing to take.
    const unplannable = world({
      readings: [
        {
          key: 'wallUp',
          regions: [5],
          direction: up,
          type: 'wall',
          label: 'Wall',
          unplannable: true,
        },
      ],
    })
    expect(clickOutcome(ctx({ world: unplannable, at }), 5, false)).toEqual({
      kind: 'miss',
      region: 5,
      direction: up,
    })
    expect(adoptMissText(world(), 5, up, false)).toBe(
      'No feature reads region 5 from +Z. Use Create/Edit to make one.',
    )
    // With no preparationId there is no Create/Edit to point at.
    expect(adoptMissText(world(), 5, up, true)).toBe('No feature reads region 5 from +Z.')
    // The pocket held and its floor read here: the held pocket is mapped, so it comes off.
    expect(clickOutcome(ctx({ at }), 4, true)).toMatchObject({
      kind: 'take',
      act: 'stageAdopt',
      candidate: { key: 'pocket' },
    })
  })

  it('Adopt takes the feature mapped at a region at once, and asks only where none is', () => {
    const at = { kind: 'folder', id: 'f1' } as const
    const empty = world({}, [{ ...world().folders[0]!, held: [] }])
    const f1 = empty.folders[0]!
    const at4 = (w: SessionWorld, key: string) =>
      adoptCandidates(w, 'f1', 4).find((candidate) => candidate.key === key)!
    // Nothing mapped: the pocket and its floor both read region 4, so the pop-up asks.
    expect(clickOutcome(ctx({ world: empty, at }), 4, false)).toMatchObject({
      kind: 'choose',
      candidates: [{ key: 'floor' }, { key: 'pocket' }],
    })
    // The floor staged: mapped, a click takes it off without asking.
    const floor = stageAdopt([], f1, at4(empty, 'floor'))
    expect(clickOutcome(ctx({ world: empty, at, adopt: floor }), 4, false)).toMatchObject({
      kind: 'take',
      regions: [4],
      candidate: { key: 'floor' },
    })
    // Staged pocket: hover lights the whole of what a click takes off.
    const pocket = stageAdopt([], f1, at4(empty, 'pocket'))
    expect(hoverRegions(ctx({ world: empty, at, adopt: pocket }), 4, false)).toEqual([3, 4])
    // The pocket held is mapped (the test above); staged out, it's bare, and the pop-up asks again.
    const out = stageAdopt([], world().folders[0]!, at4(world(), 'pocket'))
    expect(clickOutcome(ctx({ at, adopt: out }), 4, false)).toMatchObject({ kind: 'choose' })
    // Held on an older analysis, its regions name other faces now: not mapped, so it asks.
    const stale = world({}, [
      {
        ...f1,
        held: [
          {
            key: 'old',
            ref: { custom: 0 },
            regions: [3, 4],
            type: null,
            label: 'Old',
            stale: true,
          },
        ],
      },
    ])
    expect(clickOutcome(ctx({ world: stale, at }), 4, false)).toMatchObject({ kind: 'choose' })
    // Two mapped (pocket held, floor staged): the pop-up offers only those, not the boss.
    const boss = { key: 'boss', regions: [4, 9], direction: up, type: 'boss', label: 'Boss' }
    const three = world({ readings: [...world().readings, boss] })
    const both = stageAdopt([], three.folders[0]!, at4(three, 'floor'))
    expect(clickOutcome(ctx({ world: three, at, adopt: both }), 4, false)).toMatchObject({
      kind: 'choose',
      candidates: [{ key: 'floor' }, { key: 'pocket' }],
    })
  })

  it('Create/Edit with nothing selected opens a feature held from this direction for editing', () => {
    const at = { kind: 'folder', id: 'f1' } as const
    expect(clickOutcome(ctx({ at, mode: 'create' }), 3, false)).toMatchObject({
      kind: 'take',
      act: 'edit',
      candidate: { key: 'pocket', folderId: 'f1' },
    })
    // Any other region it reaches starts a selection.
    expect(clickOutcome(ctx({ at, mode: 'create' }), 1, false)).toMatchObject({
      act: 'toggle',
      regions: [1],
    })
  })

  it('Create/Edit Shift-click selects the whole feature from this direction without opening it', () => {
    const at = { kind: 'folder', id: 'f1' } as const
    expect(clickOutcome(ctx({ at, mode: 'create' }), 1, true)).toMatchObject({
      act: 'toggle',
      regions: [1, 2],
    })
    // Read from no feature here: out of the direction's reach, so nothing.
    expect(clickOutcome(ctx({ at, mode: 'create' }), 5, true)).toEqual({
      kind: 'unreachable',
      region: 5,
    })
  })

  it('Create/Edit with a selection takes one region; a held feature’s region joins, not opens', () => {
    const at = { kind: 'folder', id: 'f1' } as const
    expect(clickOutcome(ctx({ at, mode: 'create', selection: [9] }), 3, false)).toMatchObject({
      act: 'toggle',
      regions: [3],
    })
  })

  it('Editing takes a region, or with Shift the feature read from this direction', () => {
    const at = { kind: 'folder', id: 'f1' } as const
    expect(clickOutcome(ctx({ at, editing: true }), 3, false)).toMatchObject({ regions: [3] })
    expect(clickOutcome(ctx({ at, editing: true }), 1, true)).toMatchObject({ regions: [1, 2] })
  })

  it('the trays take a region, or with Shift the feature read from any direction', () => {
    const at = { kind: 'tray', tray: 'ignore' } as const
    expect(clickOutcome(ctx({ at }), 5, false)).toMatchObject({ act: 'toggle', regions: [5] })
    expect(clickOutcome(ctx({ at }), 5, true)).toMatchObject({ act: 'toggle', regions: [5] })
    expect(clickOutcome(ctx({ at }), 3, true)).toMatchObject({ regions: [3, 4] })
  })

  it('with no preparationId: Adopt only, and the trays take whole features', () => {
    expect(
      clickOutcome(
        ctx({ at: { kind: 'folder', id: 'f1' }, mode: 'create', noprep: true }),
        1,
        false,
      ),
    ).toMatchObject({ act: 'stageAdopt' })
    expect(
      clickOutcome(ctx({ at: { kind: 'tray', tray: 'open' }, noprep: true }), 3, false),
    ).toMatchObject({
      regions: [3, 4],
    })
  })

  it('a locked revision selects, as Inspect', () => {
    expect(clickOutcome(ctx({ at: { kind: 'locked' } }), 3, false)).toMatchObject({ act: 'select' })
  })
})

describe('drawing a feature: a click away from the selection takes the faces between', () => {
  // A strip of faces 9 - 1 - 2 - 4 - 3, and 5 off 3: each touches the next along an edge.
  const smooth = (...faces: Array<number>) => new Map(faces.map((face) => [face, 0] as const))
  const strip = new Map([
    [9, smooth(1)],
    [1, smooth(9, 2)],
    [2, smooth(1, 4)],
    [4, smooth(2, 3)],
    [3, smooth(4, 5)],
    [5, smooth(3)],
  ])
  const at = { kind: 'folder', id: 'f1' } as const

  it('Create/Edit takes the clicked face and every face between it and the selection', () => {
    const drawing = ctx({ at, mode: 'create', selection: [9], adjacency: strip })
    expect(clickOutcome(drawing, 3, false)).toEqual({
      kind: 'take',
      act: 'toggle',
      regions: [1, 2, 4, 3],
      candidate: null,
    })
    expect(hoverRegions(drawing, 3, false)).toEqual([1, 2, 4, 3])
  })

  it('Editing does too, from the selected face nearest the click', () => {
    expect(
      clickOutcome(ctx({ at, editing: true, selection: [9, 5], adjacency: strip }), 2, false),
    ).toMatchObject({ regions: [1, 2] })
  })

  it('never crosses a face the folder’s direction can’t reach', () => {
    // From 9 to 3: past the wall (5, read from +X alone) is shorter, but Folder 1 faces +Z; the
    // hole (1, 2) is read from +Z.
    const around = new Map([
      [9, smooth(5, 1)],
      [5, smooth(9, 3)],
      [1, smooth(9, 2)],
      [2, smooth(1, 3)],
      [3, smooth(5, 2)],
    ])
    const drawing = ctx({ at, mode: 'create', selection: [9], adjacency: around })
    expect(clickOutcome(drawing, 3, false)).toMatchObject({ regions: [1, 2, 3] })
    // With the hole out of the way, nothing joins them but the wall: the face clicked comes alone.
    const past = new Map([
      [9, smooth(5)],
      [5, smooth(9, 3)],
      [3, smooth(5)],
    ])
    expect(clickOutcome({ ...drawing, adjacency: past }, 3, false)).toMatchObject({ regions: [3] })
    // Clicked, the wall itself is not taken.
    expect(clickOutcome(drawing, 5, false)).toEqual({ kind: 'unreachable', region: 5 })
  })

  it('in a folder whose direction reads nothing yet, takes the smooth way, not the fewest faces', () => {
    // Folder 3 faces +Y: nothing is read from there, so nothing is out of its reach.
    const sideways = world({}, [
      { id: 'f3', name: 'Folder 3', direction: { x: 0, y: 1, z: 0 }, tools: true, held: [] },
    ])
    // From 9 to 3: round by 1, 2, 7 and 8, smooth; or over 6, two square corners. A flat cost on
    // every face out of reach would make the fewest faces win: over 6.
    const around = new Map([
      [
        9,
        new Map([
          [1, 0],
          [6, 90],
        ]),
      ],
      [1, smooth(9, 2)],
      [2, smooth(1, 7)],
      [7, smooth(2, 8)],
      [8, smooth(7, 3)],
      [
        6,
        new Map([
          [9, 90],
          [3, 90],
        ]),
      ],
      [
        3,
        new Map([
          [8, 0],
          [6, 90],
        ]),
      ],
    ])
    expect(
      clickOutcome(
        ctx({
          world: sideways,
          at: { kind: 'folder', id: 'f3' },
          mode: 'create',
          selection: [9],
          adjacency: around,
        }),
        3,
        false,
      ),
    ).toMatchObject({ regions: [1, 2, 7, 8, 3] })
  })

  it('with the part isolated, crosses only the faces drawn', () => {
    const drawing = ctx({ at, mode: 'create', selection: [9], adjacency: strip })
    expect(clickOutcome({ ...drawing, visible: new Set([9, 1, 2, 4, 3]) }, 3, false)).toMatchObject(
      {
        regions: [1, 2, 4, 3],
      },
    )
    // The way runs through 2, hidden: the face clicked comes alone.
    expect(clickOutcome({ ...drawing, visible: new Set([9, 1, 4, 3]) }, 3, false)).toMatchObject({
      regions: [3],
    })
  })

  it('a selected face, Alt, Shift or no mesh yet: as before', () => {
    const drawing = ctx({ at, mode: 'create', selection: [9, 1], adjacency: strip })
    expect(clickOutcome(drawing, 1, false)).toMatchObject({ regions: [1] })
    expect(clickOutcome(drawing, 3, false, true)).toMatchObject({ regions: [3] })
    expect(hoverRegions(drawing, 3, false, true)).toEqual([3])
    expect(clickOutcome(drawing, 2, true)).toMatchObject({ regions: [1, 2] })
    expect(clickOutcome({ ...drawing, adjacency: null }, 3, false)).toMatchObject({ regions: [3] })
  })

  it('nothing selected and the trays take the face alone', () => {
    expect(clickOutcome(ctx({ at, mode: 'create', adjacency: strip }), 1, false)).toMatchObject({
      regions: [1],
    })
    expect(
      clickOutcome(
        ctx({ at: { kind: 'tray', tray: 'open' }, selection: [9], adjacency: strip }),
        3,
        false,
      ),
    ).toMatchObject({ regions: [3] })
  })
})

describe('regions a folder’s direction can’t reach', () => {
  const at = { kind: 'folder', id: 'f1' } as const
  const part = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]

  it('are every region no feature read from the open folder’s direction holds', () => {
    // Folder 1 faces +Z: the hole (1, 2) and the pocket (3, 4) are read from it; the wall (5) is
    // read from +X alone, and 0 and 6 to 9 by nothing.
    expect(unreachableRegions(world(), at, part)).toEqual([0, 5, 6, 7, 8, 9])
    expect(unreachableRegions(world(), { kind: 'folder', id: 'f2' }, part)).toEqual([
      0, 3, 4, 5, 6, 7, 8, 9,
    ])
    // The part's own numbers, whatever they start from.
    expect(unreachableRegions(world(), at, [4, 5, 6])).toEqual([5, 6])
  })

  it('leave out what Toolpath’s plan trimmed from it, and what a folder facing it pins', () => {
    const trimmed = world({ trimmed: [{ regions: [6], direction: up, type: 'pocket' }] })
    expect(unreachableRegions(trimmed, at, part)).toEqual([0, 5, 7, 8, 9])
    // A pin reaches; a person's own feature reaches nothing more, but is still opened, edited and
    // taken out by a click on its faces.
    const holding = world({}, [
      {
        id: 'f1',
        name: 'Folder 1',
        direction: up,
        tools: true,
        held: [
          { key: 'restT', ref: { tag: 'restT' }, regions: [7], type: 'face', label: 'Face' },
          { key: 'c', ref: { custom: 0 }, regions: [8], type: null, label: 'Custom' },
        ],
      },
    ])
    expect(unreachableRegions(holding, at, part)).toEqual([0, 5, 6, 8, 9])
    expect(clickOutcome(ctx({ world: holding, at, mode: 'create' }), 8, false)).toMatchObject({
      kind: 'take',
      act: 'edit',
      regions: [8],
    })
    expect(clickOutcome(ctx({ world: holding, at }), 8, false)).toMatchObject({
      kind: 'take',
      act: 'stageAdopt',
      candidate: { key: 'c' },
    })
  })

  it('leave in what only an undercut wall reads from there: surface under material', () => {
    const under = { regions: [6], type: 'undercut_wall', label: 'Undercut wall' }
    const undercut = world({
      readings: [...world().readings, { key: 'underUp', direction: up, ...under }],
    })
    expect(unreachableRegions(undercut, at, part)).toEqual([0, 5, 6, 7, 8, 9])
    expect(clickOutcome(ctx({ world: undercut, at }), 6, false)).toEqual({
      kind: 'unreachable',
      region: 6,
    })
    // Pinned, it reaches no further.
    const pinned = world({ readings: undercut.readings }, [
      {
        id: 'f1',
        name: 'Folder 1',
        direction: up,
        tools: true,
        held: [{ key: 'underUp', ref: { tag: 'underUp' }, ...under }],
      },
    ])
    expect(unreachableRegions(pinned, at, part)).toEqual([0, 5, 6, 7, 8, 9])
    // Still the folder's own: Adopt on it stages its removal.
    expect(clickOutcome(ctx({ world: pinned, at }), 6, false)).toMatchObject({
      kind: 'take',
      act: 'stageAdopt',
      candidate: { key: 'underUp' },
    })
    // A direction it is all that reads from reaches nothing: not "not read yet".
    const onlyUnder = world({ readings: [{ key: 'underUp', direction: up, ...under }] }, [
      { id: 'f1', name: 'Folder 1', direction: up, tools: true, held: [] },
    ])
    expect(unreachableRegions(onlyUnder, at, part)).toEqual(part)
    // Trimmed by Toolpath's plan, the same.
    const trimmedUnder = world({
      readings: undercut.readings,
      trimmed: [{ regions: [6], direction: up, type: 'undercut_wall' }],
    })
    expect(unreachableRegions(trimmedUnder, at, part)).toEqual([0, 5, 6, 7, 8, 9])
  })

  it('take in an undercut wall that goes all the way round: each face read as a whole cylinder on its axis', () => {
    const read = (
      key: string,
      regions: Array<number>,
      direction: typeof up,
      type = 'through_hole',
    ) => ({
      key,
      regions,
      direction,
      type,
      label: type,
    })
    // A bore along Z, in two halves (6, 7), undercut from +Z: read as a hole from −Z.
    const under = { regions: [6, 7], type: 'undercut_wall', label: 'Undercut wall' }
    const bore = world({
      readings: [
        ...world().readings,
        { key: 'underUp', direction: up, ...under },
        read('bore', [6, 7], down),
      ],
    })
    expect(unreachableRegions(bore, at, part)).toEqual([0, 5, 8, 9])
    // A stud's outside along the axis, read from the other end, the same.
    const stud = world({
      readings: [
        ...world().readings,
        { key: 'underUp', direction: up, ...under },
        read('stud', [6, 7], down, 'circular_wall'),
      ],
    })
    expect(unreachableRegions(stud, at, part)).toEqual([0, 5, 8, 9])
    // A face of it no whole cylinder holds: only part of the way round, so none of it.
    const partWay = world({
      readings: [
        ...world().readings,
        { key: 'underUp', direction: up, ...under },
        read('bore', [6], down),
        read('flat', [7], down, 'wall'),
      ],
    })
    expect(unreachableRegions(partWay, at, part)).toEqual([0, 5, 6, 7, 8, 9])
    // A cross hole along X, its lower half under material from +Z: round, but not about +Z.
    const cross = world({
      readings: [
        ...world().readings,
        { key: 'underUp', direction: up, regions: [7], type: 'undercut_wall', label: 'Undercut' },
        read('cross', [6, 7], side),
      ],
    })
    expect(unreachableRegions(cross, at, part)).toEqual([0, 5, 6, 7, 8, 9])
    // Pinned, the same.
    const pinned = world({ readings: bore.readings }, [
      {
        id: 'f1',
        name: 'Folder 1',
        direction: up,
        tools: true,
        held: [{ key: 'underUp', ref: { tag: 'underUp' }, ...under }],
      },
    ])
    expect(unreachableRegions(pinned, at, part)).toEqual([0, 5, 8, 9])
  })

  it('are none without a folder of region tools open, or with nothing read from its direction', () => {
    expect(unreachableRegions(world(), { kind: 'inspect' }, part)).toBeNull()
    expect(unreachableRegions(world(), { kind: 'tray', tray: 'ignore' }, part)).toBeNull()
    expect(unreachableRegions(world(), { kind: 'locked' }, part)).toBeNull()
    const parent = world({}, [
      { id: 'f1', name: 'Folder 1', direction: up, tools: false, held: [] },
    ])
    expect(unreachableRegions(parent, at, part)).toBeNull()
    // Editing one of its rows, its clicks stage, and what they can't take is gray.
    expect(unreachableRegions(parent, at, part, true)).toEqual([0, 5, 6, 7, 8, 9])
    expect(unreachableRegions(world({ readings: [] }), at, part)).toBeNull()
  })

  it('a click on one says so and takes nothing, in Adopt, Create/Edit and Editing, Shift or not', () => {
    const unreachable = { kind: 'unreachable', region: 5 }
    expect(clickOutcome(ctx({ at }), 5, false)).toEqual(unreachable)
    expect(clickOutcome(ctx({ at }), 5, true)).toEqual(unreachable)
    expect(clickOutcome(ctx({ at, mode: 'create' }), 5, false)).toEqual(unreachable)
    expect(clickOutcome(ctx({ at, mode: 'create', selection: [1] }), 9, true)).toEqual({
      kind: 'unreachable',
      region: 9,
    })
    expect(clickOutcome(ctx({ at, editing: true, selection: [3] }), 5, false)).toEqual(unreachable)
    expect(hoverRegions(ctx({ at }), 5, false)).toEqual([])
    expect(NOT_ACCESSIBLE).toBe('Not accessible from this direction.')
  })

  it('one in hand still comes out: selected, staged or being edited', () => {
    expect(clickOutcome(ctx({ at, editing: true, selection: [3, 5] }), 5, false)).toMatchObject({
      kind: 'take',
      act: 'toggle',
      regions: [5],
    })
    // Dropped from the feature being edited, it can be clicked back in.
    expect(
      clickOutcome(ctx({ at, editing: true, selection: [3], inHand: [3, 5] }), 5, false),
    ).toMatchObject({ kind: 'take', act: 'toggle', regions: [5] })
    // Staged in Adopt: a feature held on an older analysis, staged out, comes back off the list.
    const old = { key: 'old', ref: { custom: 0 }, regions: [5], type: null, label: 'Old' }
    const holding = world({}, [{ ...world().folders[0]!, held: [{ ...old, stale: true }] }])
    const adopt = stageAdopt([], holding.folders[0]!, adoptCandidates(holding, 'f1', 5)[0]!)
    expect(clickOutcome(ctx({ world: holding, at }), 5, false)).toEqual({
      kind: 'unreachable',
      region: 5,
    })
    expect(clickOutcome(ctx({ world: holding, at, adopt }), 5, false)).toMatchObject({
      kind: 'take',
      act: 'stageAdopt',
      regions: [5],
    })
  })

  it('opens another folder’s feature facing the same way from any of its faces, reached or not', () => {
    // Folder 3 faces +Z too, and holds a custom feature on the pocket's 3 and on 8, read by nothing.
    const sibling = world({}, [
      { id: 'f1', name: 'Folder 1', direction: up, tools: true, held: [] },
      {
        id: 'f3',
        name: 'Folder 3',
        direction: up,
        tools: true,
        held: [{ key: 'c', ref: { custom: 0 }, regions: [3, 8], type: null, label: 'Custom' }],
      },
    ])
    expect(unreachableRegions(sibling, at, part)).toEqual([0, 5, 6, 7, 8, 9])
    const create = ctx({ world: sibling, at, mode: 'create' })
    expect(clickOutcome(create, 3, false)).toMatchObject({
      kind: 'take',
      act: 'edit',
      regions: [3, 8],
    })
    expect(clickOutcome(create, 8, false)).toMatchObject({
      kind: 'take',
      act: 'edit',
      regions: [3, 8],
    })
    expect(hoverRegions(create, 8, false)).toEqual([3, 8])
    // Drawing a feature, it joins nothing out of reach.
    expect(
      clickOutcome(ctx({ world: sibling, at, mode: 'create', selection: [1] }), 8, false),
    ).toEqual({ kind: 'unreachable', region: 8 })
  })

  it('counts no stale feature of the folder’s in hand: its regions are an older analysis’s', () => {
    const stale = world({}, [
      {
        id: 'f1',
        name: 'Folder 1',
        direction: up,
        tools: true,
        held: [
          {
            key: 'old',
            ref: { custom: 0 },
            regions: [8],
            type: null,
            label: 'Custom',
            stale: true,
          },
        ],
      },
    ])
    expect(
      clickOutcome(ctx({ world: stale, at, mode: 'create', selection: [3] }), 8, false),
    ).toEqual({
      kind: 'unreachable',
      region: 8,
    })
    expect(
      clickOutcome(ctx({ world: stale, at, editing: true, selection: [3] }), 8, false),
    ).toEqual({ kind: 'unreachable', region: 8 })
  })

  it('offers no feature that would bring one in, by Shift-click or in Adopt', () => {
    // An undercut wall (4, 6) shares the pocket's floor: never a choice from +Z.
    const shared = world({
      readings: [
        ...world().readings,
        { key: 'u', regions: [4, 6], direction: up, type: 'undercut_wall', label: 'Undercut wall' },
      ],
    })
    const keys = (outcome: ReturnType<typeof clickOutcome>) =>
      outcome.kind === 'choose'
        ? outcome.candidates.map((candidate) => candidate.key)
        : outcome.kind === 'take'
          ? [outcome.candidate?.key]
          : []
    expect(keys(clickOutcome(ctx({ world: shared, at }), 4, false))).not.toContain('u')
    expect(
      keys(clickOutcome(ctx({ world: shared, at, mode: 'create', selection: [3] }), 4, true)),
    ).not.toContain('u')
    expect(
      keys(clickOutcome(ctx({ world: shared, at, editing: true, selection: [3] }), 4, true)),
    ).not.toContain('u')
    // Where it is all there is to take, Adopt says so.
    const onlyU = world(
      {
        readings: [
          ...world().readings,
          { key: 'u', regions: [7, 6], direction: up, type: 'undercut_wall', label: 'Undercut' },
        ],
        trimmed: [{ regions: [7], direction: up, type: 'pocket' }],
      },
      [{ id: 'f1', name: 'Folder 1', direction: up, tools: true, held: [] }],
    )
    expect(clickOutcome(ctx({ world: onlyU, at }), 7, false)).toEqual({
      kind: 'unreachable',
      region: 7,
    })
  })

  it('Inspect, the trays and another direction’s folder take it as before', () => {
    expect(clickOutcome(ctx(), 5, false)).toMatchObject({ kind: 'take', act: 'select' })
    expect(clickOutcome(ctx({ at: { kind: 'tray', tray: 'ignore' } }), 5, false)).toMatchObject({
      kind: 'take',
      regions: [5],
    })
    const wallFolder = world({}, [
      { id: 'f3', name: 'Folder 3', direction: side, tools: true, held: [] },
    ])
    expect(
      clickOutcome(ctx({ world: wallFolder, at: { kind: 'folder', id: 'f3' } }), 5, false),
    ).toMatchObject({ kind: 'take', act: 'stageAdopt', candidate: { key: 'wall' } })
  })
})

describe('hoverRegions', () => {
  it('lights what a click takes, the region alone where it would ask, nothing where Adopt takes nothing', () => {
    expect(hoverRegions(ctx(), 3, false)).toEqual([3, 4])
    expect(hoverRegions(ctx(), 4, false)).toEqual([4])
    const folder = ctx({ at: { kind: 'folder', id: 'f1' } })
    expect(hoverRegions(folder, 5, false)).toEqual([])
    // The pocket Folder 1 holds is mapped at region 4: a click takes it, so it lights whole.
    expect(hoverRegions(folder, 4, false)).toEqual([3, 4])
    expect(hoverRegions({ ...folder, mode: 'create' }, 1, false)).toEqual([1])
    expect(hoverRegions({ ...folder, mode: 'create' }, 1, true)).toEqual([1, 2])
    // A held feature, nothing selected: a click opens it, so it lights whole.
    expect(hoverRegions({ ...folder, mode: 'create' }, 3, false)).toEqual([3, 4])
  })
})

describe('a feature Toolpath plans no pass for', () => {
  it('is neither adopted nor offered by Pin to… (main’s rule)', () => {
    const w = world({
      readings: world().readings.map((r) => (r.key === 'holeUp' ? { ...r, unplannable: true } : r)),
    })
    expect(adoptCandidates(w, 'f1', 1)).toEqual([])
    expect(adoptMissText(w, 1, up, false)).toBe(
      'No tool can cut that feature, so a pin machines nothing.',
    )
    expect(pinToMenu(w, [1, 2], false).map((item) => item.label)).toEqual(['Pin to Folder 2'])
    const none = world({
      readings: world().readings.map((r) => (r.key === 'wall' ? { ...r, unplannable: true } : r)),
    })
    expect(pinToMenu(none, [5], false)).toEqual([
      { kind: 'none', label: 'No tool can cut it', sub: 'nothing to pin' },
    ])
  })
})

describe('Adopt staging', () => {
  const f1 = world().folders[0]!
  const hole = candidatesAt(world(), 1, up)[0]!
  const pocket = candidatesAt(world(), 3, up)[0]!

  it('lists a feature as added, one the folder holds as removed, and takes it off when clicked again', () => {
    const added = stageAdopt([], f1, hole)
    expect(added).toEqual([
      { op: 'add', key: 'holeUp', regions: [1, 2], label: 'Hole', tag: 'holeUp' },
    ])
    const both = stageAdopt(added, f1, pocket)
    expect(both[1]).toMatchObject({ op: 'remove', ref: { tag: 'pocket' } })
    expect(stageAdopt(both, f1, hole)).toEqual([both[1]])
  })

  it('confirms as one adopt edit, Take Over or Keep Both', () => {
    const both = stageAdopt(stageAdopt([], f1, hole), f1, pocket)
    expect(adoptActionOf('f1', both, false)).toEqual({
      kind: 'adopt',
      groupId: 'f1',
      pin: ['holeUp'],
      takeOut: [{ tag: 'pocket' }],
      share: false,
    })
  })

  it('says what Confirm also takes: leaving another folder, losing regions, unignoring', () => {
    const added = stageAdopt([], f1, hole)
    expect(effects(world(), adoptActionOf('f1', added, false))).toBe('Hole leaves Folder 2')
    // Keep Both: another frame keeps it, so nothing to say.
    expect(effects(world(), adoptActionOf('f1', added, true))).toBe('')
    // Taking a feature out is its own row, not an effect.
    const out = stageAdopt(added, f1, pocket)
    expect(effects(world(), adoptActionOf('f1', out, false))).toBe('Hole leaves Folder 2')
    const floor = stageAdopt([], f1, candidatesAt(world(), 4, up)[0]!)
    const ignored = world({ ignored: [4] })
    expect(effects(ignored, adoptActionOf('f1', floor, true))).toBe(
      'Pocket loses 1 region · 1 region stops being ignored',
    )
    // With no preparationId a pin is never trimmed: only what a pin covers whole leaves.
    expect(effects(ignored, adoptActionOf('f1', floor, false), null)).toBe(
      '1 region stops being ignored',
    )
    expect(effects(world(), adoptActionOf('f1', added, false), null)).toBe('Hole leaves Folder 2')
  })

  it('says what several adds take together, as Confirm does', () => {
    // Faces 1 and 2 from +Z: together they cover the hole Folder 2 holds from −Z.
    const faces = world({
      readings: [
        ...world().readings,
        { key: 'face1', regions: [1], direction: up, type: 'face', label: 'Face' },
        { key: 'face2', regions: [2], direction: up, type: 'face', label: 'Face' },
      ],
    })
    const two = [1, 2].reduce(
      (staged, region) => stageAdopt(staged, f1, adoptCandidates(faces, 'f1', region)[0]!),
      [] as Array<AdoptItem>,
    )
    const takeOver = adoptActionOf('f1', two, false)
    for (const preparationId of ['p1', null]) {
      const done = applyDraftAction(draftOf(faces), takeOver, rulesOf(faces, preparationId))
      const f2 = 'draft' in done && placedGroups(done.draft.setups)[1]!.group
      expect(f2 && [...f2.features, ...(f2.custom ?? [])]).toEqual([])
      expect(effects(faces, takeOver, preparationId)).toBe('Hole leaves Folder 2')
    }
    expect(effects(faces, adoptActionOf('f1', two, true))).toBe('')
  })

  it('says what a pin takes from a folder’s own feature with no preparationId', () => {
    const own = world({}, [
      world().folders[0]!,
      {
        ...world().folders[1]!,
        held: [
          {
            key: 'custom:f2:0',
            ref: { custom: 0 },
            regions: [1, 9],
            type: null,
            label: 'Custom feature',
          },
        ],
      },
    ])
    expect(effects(own, adoptActionOf('f1', stageAdopt([], f1, hole), false), null)).toBe(
      'Custom feature (Folder 2) loses 1 region',
    )
  })
})

describe('what Create/Edit takes on from Adopt', () => {
  const f1 = world().folders[0]!
  const hole = candidatesAt(world(), 1, up)[0]!
  const pocket = candidatesAt(world(), 3, up)[0]!
  const added = stageAdopt([], f1, hole)
  const removed = stageAdopt([], f1, pocket)
  const pocketHeld = f1.held[0]!
  const stale = world({}, [{ ...f1, held: [{ ...pocketHeld, stale: true }] }])

  it.each([
    ['one add: the selection', world(), 'f1', added, { item: added[0], held: null }],
    [
      'one held here: opened for editing',
      world(),
      'f1',
      removed,
      { item: removed[0], held: pocketHeld },
    ],
    ['nothing staged', world(), 'f1', [], null],
    ['two staged', world(), 'f1', [...added, ...removed], null],
    ['outside a folder', world(), null, added, null],
    ['a stale held feature', stale, 'f1', removed, null],
    ['one held no longer', world({}, [{ ...f1, held: [] }]), 'f1', removed, null],
  ] as Array<[string, SessionWorld, string | null, Array<AdoptItem>, unknown]>)(
    '%s',
    (_, w, folderId, adopt, expected) => {
      expect(carryOf(w, folderId, adopt)).toEqual(expected)
    },
  )

  it.each([
    ['its ref and regions', 'f1', { tag: 'pocket' }, [4, 3], pocketHeld],
    ['other regions', 'f1', { tag: 'pocket' }, [3], undefined],
    ['another ref', 'f1', { tag: 'holeUp' }, [3, 4], undefined],
    ['another folder', 'f2', { tag: 'pocket' }, [3, 4], undefined],
    ['no such folder', 'f9', { tag: 'pocket' }, [3, 4], undefined],
  ] as Array<[string, string, FeatureRef, Array<number>, SessionHeld | undefined]>)(
    'finds the feature a folder holds by %s',
    (_, folderId, ref, regions, expected) => {
      expect(heldIn(world(), folderId, ref, regions)).toEqual(expected)
    },
  )
})

describe('Create/Edit', () => {
  it('says what Create feature also takes, here and (Take Over) in other folders', () => {
    const create = (regions: Array<number>, share: boolean): DraftAction => ({
      kind: 'assignRegions',
      groupId: 'f1',
      regions,
      share,
    })
    expect(effects(world(), create([2, 4], false))).toBe(
      'Pocket loses 1 region · Hole (Folder 2) loses 1 region',
    )
    expect(effects(world(), create([2, 4], true))).toBe('Pocket loses 1 region')
    // Each feature that loses regions is a line of its own, never one line joined.
    const w = world()
    expect(confirmEffects(w, draftOf(w), rulesOf(w), create([2, 4], false)).taken).toEqual([
      'Pocket loses 1 region',
      'Hole (Folder 2) loses 1 region',
    ])
    // Taken whole into the new feature, the pocket's regions stay in this folder: not said.
    expect(effects(world({ ignored: [8, 9] }), create([3, 4, 9, 8], true))).toBe(
      '2 regions stop being ignored',
    )
  })

  it('lists what is added against what it overlaps in other folders, the same under either setting', () => {
    const w = world()
    const create = (share: boolean): DraftAction => ({
      kind: 'assignRegions',
      groupId: 'f1',
      regions: [2, 4],
      share,
    })
    const added = [{ label: 'New feature', regions: [2, 4] }]
    // The pocket in the folder's own frame can't be shared: no line of On overlap's.
    const lines = [{ added: 'New feature', feature: 'Hole', folder: 'Folder 2', folderId: 'f2' }]
    expect(overlapLines(w, draftOf(w), rulesOf(w), create(false), added)).toMatchObject(lines)
    expect(overlapLines(w, draftOf(w), rulesOf(w), create(true), added)).toMatchObject(lines)
    // Listed there, another folder's loss isn't said again; the folder's own still is.
    expect(confirmEffects(w, draftOf(w), rulesOf(w), create(false), true).taken).toEqual([
      'Pocket loses 1 region',
    ])
    // Each line is one thing added that overlaps: none for one that doesn't, or one Adopt takes out.
    expect(
      overlapLines(w, draftOf(w), rulesOf(w), create(false), [
        ...added,
        { label: 'Face', regions: [4] },
        { label: 'Hole', regions: [2], op: 'remove' },
      ]),
    ).toMatchObject(lines)
    // Save always takes over: nothing for On overlap to list.
    const save: DraftAction = { kind: 'ignoreRegions', ignore: [2], unignore: [] }
    expect(overlapLines(w, draftOf(w), rulesOf(w), save, added)).toEqual([])
  })

  it('still says what its own frame gives up under On overlap: Keep Both spares other frames only', () => {
    const [f1, f2] = world().folders
    // Folder 1a sits in Folder 1, cut from Folder 1's frame.
    const w = world({}, [
      { ...f1!, tools: false },
      { id: 'f1a', name: 'Folder 1a', direction: up, tools: true, held: [] },
      f2!,
    ])
    const flat = draftOf(world())
    const draft: Constraints = {
      ...flat,
      setups: [
        {
          ...flat.setups[0]!,
          groups: [{ id: 'f1a', name: 'Folder 1a', features: [], groups: [] }],
        },
        flat.setups[1]!,
      ],
    }
    const create = (share: boolean): DraftAction => ({
      kind: 'assignRegions',
      groupId: 'f1a',
      regions: [1, 4],
      share,
    })
    const added = [{ label: 'New feature', regions: [1, 4] }]
    for (const share of [false, true]) {
      expect(confirmEffects(w, draft, rulesOf(w), create(share), true).taken).toEqual([
        'Pocket (Folder 1) loses 1 region',
      ])
      expect(overlapLines(w, draft, rulesOf(w), create(share), added)).toEqual([
        {
          key: '0|f2|holeDown',
          added: 'New feature',
          feature: 'Hole',
          folder: 'Folder 2',
          folderId: 'f2',
        },
      ])
    }
  })

  it('keeps what On overlap can spare apart from regions that stop being ignored either way', () => {
    const w = world({ ignored: [8, 9] })
    const create: DraftAction = {
      kind: 'assignRegions',
      groupId: 'f1',
      regions: [4, 9, 8],
      share: true,
    }
    expect(confirmEffects(w, draftOf(w), rulesOf(w), create)).toEqual({
      taken: ['Pocket loses 1 region'],
      split: [],
      made: '',
      unignored: '2 regions stop being ignored',
    })
    const only: DraftAction = {
      kind: 'assignRegions',
      groupId: 'f1',
      regions: [9, 8],
      share: false,
    }
    expect(confirmEffects(w, draftOf(w), rulesOf(w), only)).toEqual({
      taken: [],
      split: [],
      made: '',
      unignored: '2 regions stop being ignored',
    })
  })

  it('says what Save also takes: only the regions it gains from other frames, never itself', () => {
    const editing = {
      folderId: 'f1',
      ref: { tag: 'pocket' },
      key: 'pocket',
      regions: [3, 4],
      label: 'Pocket',
      into: 'f1',
    }
    expect(effects(world({ ignored: [1] }), saveActionOf(editing, [1, 3, 4]))).toBe(
      'Hole (Folder 2) loses 1 region · 1 region stops being ignored',
    )
    expect(effects(world(), saveActionOf(editing, [1, 2, 3, 4]))).toBe('Hole leaves Folder 2')
    // On overlap doesn't govern Save: what it takes is said though On overlap is offered.
    const w = world()
    expect(
      confirmEffects(w, draftOf(w), rulesOf(w), saveActionOf(editing, [1, 2, 3, 4]), true).taken,
    ).toEqual(['Hole leaves Folder 2'])
    expect(effects(world(), saveActionOf(editing, [3]))).toBe('')
  })

  it('saves an edit as one editFeature, moving it into the active folder only if changed', () => {
    const editing = {
      folderId: 'f3',
      ref: { tag: 'pocket' },
      key: 'pocket',
      regions: [3, 4],
      label: 'Pocket',
      into: 'f1',
    }
    expect(saveActionOf(editing, [4, 3])).toEqual({
      kind: 'editFeature',
      groupId: 'f3',
      feature: { tag: 'pocket' },
      regions: [3, 4],
    })
    expect(saveActionOf(editing, [3])).toMatchObject({ regions: [3], into: 'f1' })
    expect(editingLabel(editing, world())).toBe(
      'Pocket (from another folder · moves here if you change it)',
    )
    expect(editingLabel({ ...editing, into: 'f3' }, world())).toBe('Pocket')
  })
})

describe('footers', () => {
  it('name Confirm for each box’s action, disabled with nothing staged but Editing’s', () => {
    expect(footerOf({ kind: 'folder', mode: 'adopt' }, none, [])).toMatchObject({
      label: 'Confirm',
      live: false,
    })
    expect(
      footerOf({ kind: 'folder', mode: 'create' }, { ...none, selection: [1] }, []),
    ).toMatchObject({
      label: 'Create feature',
      live: true,
    })
    const editing = {
      folderId: 'f1',
      ref: { tag: 'pocket' },
      key: 'pocket',
      regions: [3],
      label: 'Pocket',
      into: 'f1',
    }
    expect(footerOf({ kind: 'folder', mode: 'adopt' }, { ...none, editing }, [])).toMatchObject({
      label: 'Save, removing the feature',
      live: true,
    })
    expect(
      footerOf({ kind: 'folder', mode: 'adopt' }, { ...none, editing, selection: [3] }, []).label,
    ).toBe('Save')
  })

  it('say what the trays’ Confirm does', () => {
    expect(openConfirmLabel([1, 2, 3])).toBe('Leave 3 to Toolpath')
    expect(openConfirmLabel([])).toBe('Confirm')
    expect(ignoreConfirmLabel([1, 2], [])).toBe('Ignore 2 regions')
    expect(ignoreConfirmLabel([1, 2], [1, 2])).toBe('Stop ignoring 2 regions')
    expect(ignoreConfirmLabel([1, 2], [2])).toBe('Ignore 1 · unignore 1')
    expect(ignoreConfirmLabel([], [])).toBe('Confirm')
    expect(
      footerOf({ kind: 'tray', tray: 'ignore' }, { ...none, selection: [1] }, [1]),
    ).toMatchObject({
      label: 'Stop ignoring 1 region',
      live: true,
    })
    expect(ignoreActionOf([1, 2], [2])).toEqual({
      kind: 'ignoreRegions',
      ignore: [1],
      unignore: [2],
    })
  })
})

describe('what is staged', () => {
  it('is an edit, a selection or Adopt’s list', () => {
    expect(isStaged(none)).toBe(false)
    expect(isStaged({ ...none, selection: [1] })).toBe(true)
    expect(isStaged({ ...none, adopt: [{ op: 'add', key: 'k', regions: [1], label: 'x' }] })).toBe(
      true,
    )
  })
})

describe('Escape', () => {
  it('backs out one step at a time, in the click map’s order', () => {
    const all: EscapeState = {
      ...none,
      editing: {
        folderId: 'f1',
        ref: { custom: 0 },
        key: 'k',
        regions: [],
        label: 'x',
        into: 'f1',
      },
      selection: [1],
      adopt: [{ op: 'add' as const, key: 'k', regions: [1], label: 'x' }],
      feature: true,
      adding: true,
      open: true,
    }
    const order: Array<string | null> = []
    let state = all
    for (;;) {
      const step = escapeStep(state)
      order.push(step)
      if (step === null) {
        break
      }
      state = {
        ...state,
        editing: step === 'editing' ? null : state.editing,
        selection: step === 'selection' ? [] : state.selection,
        adopt: step === 'adopt' ? [] : state.adopt,
        feature: step === 'feature' ? false : state.feature,
        adding: step === 'adding' ? false : state.adding,
        open: step === 'close' ? false : state.open,
      }
    }
    expect(order).toEqual(['editing', 'selection', 'adopt', 'feature', 'adding', 'close', null])
  })
})

describe('the right column’s box', () => {
  it('is worked out from page state: a feature over all, then the folder, tray, part, prompt', () => {
    const base = { feature: false, folder: null, tray: null, part: false, locked: false }
    expect(boxOf(base)).toBe('prompt')
    expect(boxOf({ ...base, part: true })).toBe('part')
    expect(boxOf({ ...base, tray: 'open' })).toBe('tray')
    expect(boxOf({ ...base, folder: { tools: true } })).toBe('folder')
    expect(boxOf({ ...base, folder: { tools: false } })).toBe('folded')
    expect(boxOf({ ...base, folder: { tools: true }, locked: true })).toBe('folded')
    expect(boxOf({ ...base, folder: { tools: true }, feature: true })).toBe('feature')
  })

  it('gives a feature picked over a box a way back', () => {
    expect(backLabel({ folderName: 'Folder 2', tray: null, part: false })).toBe('‹ Folder 2')
    expect(backLabel({ folderName: null, tray: 'ignore', part: false })).toBe('‹ Ignore')
    expect(backLabel({ folderName: null, tray: 'open', part: false })).toBe('‹ Toolpath Decides')
    expect(backLabel({ folderName: null, tray: null, part: true })).toBe('‹ Part')
    expect(backLabel({ folderName: null, tray: null, part: false })).toBeNull()
  })

  it('folds Process, the direction and its analysis into one line', () => {
    expect(foldedLine('3 axis', up, 'analyzed', name)).toBe('3 axis · From +Z')
    expect(foldedLine('3+2', down, 'analyzing', name)).toBe('3+2 · From −Z · Analyzing…')
    expect(foldedLine('3 axis', up, 'unanalyzed', name)).toBe('3 axis · From +Z · Not analyzed')
    expect(foldedLine('3 axis', up, 'failed', name)).toBe('3 axis · From +Z · Analysis failed')
    // Not detected, but not read as failed (still asked for): nothing said.
    expect(foldedLine('3 axis', up, 'undetected', name)).toBe('3 axis · From +Z')
  })
})

describe('a folder direction’s standing', () => {
  // The part summary as the page holds it now, and as it held it when an ask was answered.
  const part = { id: 'part-1', directionsVersion: 2 }
  const before = { id: 'part-1', directionsVersion: 1 }

  it('keys a direction exactly as sent', () => {
    expect(directionKey({ x: 0, y: -1, z: 0 })).toBe('0,-1,0')
    expect(directionKey({ x: 0.6, y: 0, z: 0.8 })).not.toBe(directionKey({ x: 0.8, y: 0, z: 0.6 }))
  })

  it('reads analyzed whatever the page asked or the report held', () => {
    expect(directionStanding('analyzed', undefined, part, false)).toBe('analyzed')
    expect(directionStanding('analyzed', null, part, true)).toBe('analyzed')
    expect(directionStanding('analyzed', part, part, true)).toBe('analyzed')
  })

  it('reads analyzing what Toolpath is analyzing, asked here or not', () => {
    expect(directionStanding('analyzing', undefined, part, false)).toBe('analyzing')
  })

  it('reads a detected direction never asked for as not analyzed', () => {
    expect(directionStanding('unanalyzed', undefined, part, false)).toBe('unanalyzed')
    expect(directionStanding('unanalyzed', undefined, part, true)).toBe('unanalyzed')
  })

  it('reads a direction asked for here as analyzing until its report is in', () => {
    // Its request out.
    expect(directionStanding('unanalyzed', null, part, false)).toBe('analyzing')
    expect(directionStanding('undetected', null, part, false)).toBe('analyzing')
    // Answered pending, the part not read again since.
    expect(directionStanding('undetected', part, part, false)).toBe('analyzing')
    // Read again, but the report it waited for not in.
    expect(directionStanding('undetected', before, part, true)).toBe('analyzing')
    expect(directionStanding('unanalyzed', before, part, true)).toBe('analyzing')
    // Read again with its report: the ask says nothing more.
    expect(directionStanding('unanalyzed', before, part, false)).toBe('unanalyzed')
    expect(directionStanding('undetected', before, part, false)).toBe('failed')
  })

  it('never reads failed on a report not read yet, with no ask held here (a reload)', () => {
    expect(directionStanding('undetected', undefined, part, true)).toBe('analyzing')
  })

  it('reads failed what Toolpath never detected nor is on its way to', () => {
    expect(directionStanding('undetected', undefined, part, false)).toBe('failed')
  })

  it('takes the report held as behind until the one the part calls for is in', () => {
    expect(reportBehindOf(null, 'job:2', null)).toBe(true)
    expect(reportBehindOf({ key: 'job:1' }, 'job:2', null)).toBe(true)
    expect(reportBehindOf({ key: 'job:2' }, 'job:2', null)).toBe(false)
    // A failed read of an older report says nothing of this one.
    expect(reportBehindOf({ key: 'job:1' }, 'job:2', { key: 'job:1' })).toBe(true)
  })

  it('stops waiting on a report whose read failed, so a folder is not left analyzing', () => {
    const behind = reportBehindOf({ key: 'job:1' }, 'job:2', { key: 'job:2' })
    expect(behind).toBe(false)
    expect(directionStanding('undetected', undefined, part, behind)).toBe('failed')
    expect(directionStanding('undetected', before, part, behind)).toBe('failed')
    // With none held, there is nothing to stay as: still behind.
    expect(reportBehindOf(null, 'job:2', { key: 'job:2' })).toBe(true)
  })
})

describe('the feature box', () => {
  it('says where the regions are now', () => {
    expect(regionStatus(world(), [3, 4])).toBe('Pinned to Folder 1 · from +Z')
    expect(regionStatus(world(), [5])).toBe('Toolpath Decides')
    expect(regionStatus(world({ ignored: [5] }), [5])).toBe('Ignored')
    expect(regionStatus(world(), [4, 5])).toBe('Mixed: 1 of 2 regions cut')
  })

  it('offers Pin to… only folders facing a direction the exact feature is read from', () => {
    expect(pinToMenu(world(), [1, 2], false)).toEqual([
      { kind: 'folder', folderId: 'f1', label: 'Pin to Folder 1', sub: 'from +Z', tag: 'holeUp' },
      { kind: 'folder', folderId: 'f2', label: 'Pin to Folder 2', sub: 'current', tag: 'holeDown' },
    ])
    expect(pinToMenu(world(), [5], false)).toEqual([
      { kind: 'none', label: 'No folder faces +X', sub: 'use Create/Edit' },
    ])
    expect(pinToMenu(world(), [9], false)).toEqual([
      { kind: 'none', label: 'Not a feature Toolpath read', sub: 'use Create/Edit' },
    ])
    expect(pinToMenu(world(), [5], true)).toEqual([
      { kind: 'none', label: 'No folder faces +X', sub: '' },
    ])
  })

  it('has a pencil per folder holding the feature, else per feature it overlaps', () => {
    expect(editPencils(world(), [3, 4]).map((p) => p.label)).toEqual(['Edit in Folder 1'])
    expect(editPencils(world(), [4]).map((p) => p.label)).toEqual(['Edit in Folder 1 · Pocket'])
    expect(editPencils(world(), [9])).toEqual([])
  })

  it('reads the directions it is read from, and its Ignore or Unignore', () => {
    expect(readFrom(world(), [1, 2])).toBe('+Z, −Z')
    expect(readFrom(world(), [9])).toBe('—')
    expect(ignoreToggleOf(world({ ignored: [5] }), [5]).label).toBe('Unignore')
    expect(ignoreToggleOf(world(), [5]).action).toEqual({
      kind: 'ignoreRegions',
      ignore: [5],
      unignore: [],
    })
  })

  it('tags a row multi-touch with the other folders holding its regions', () => {
    const shared = world({}, [
      ...world().folders,
      {
        id: 'f3',
        name: 'Folder 3',
        direction: side,
        tools: true,
        held: [
          {
            key: 'custom:f3:0',
            ref: { custom: 0 },
            regions: [2],
            type: null,
            label: 'Custom feature',
          },
        ],
      },
    ])
    expect(alsoPinnedTo(shared, 'f2', [1, 2])).toEqual(['Folder 3'])
    expect(alsoPinnedTo(shared, 'f1', [3, 4])).toEqual([])
  })

  it('names a pop-up row with its regions, direction where asked, and folder', () => {
    const [floor, pocket] = candidatesAt(world(), 4, null)
    expect(choiceRow(world(), floor!, true)).toEqual({ label: 'Face', sub: '1 region · from +Z' })
    expect(choiceRow(world(), pocket!, false)).toEqual({
      label: 'Pocket',
      sub: '2 regions · Folder 1',
    })
  })
})

describe('the session’s paint', () => {
  it('paints staged and selected orange, hover light orange, and removals bare with no hatch', () => {
    const paint = sessionPaint({ picked: [1, 2], dropping: [2, 3], hover: [4], choosing: false })
    expect([...paint.touched].sort()).toEqual([1, 2, 3, 4])
    // Picked wins over dropping; a removal alone is touched — its plan paint gives way — unfilled.
    expect(paint.fills).toEqual([
      { region: 1, color: PICKED_COLOR, weight: 0.85 },
      { region: 2, color: PICKED_COLOR, weight: 0.85 },
      { region: 4, color: HOVER_COLOR, weight: 0.6 },
    ])
  })

  it('paints what is staged to the open folder in its colour, a selection still orange', () => {
    const paint = sessionPaint({
      picked: [1],
      own: { regions: [1, 2], color: 0x123456 },
      dropping: [3],
      hover: [],
      choosing: false,
    })
    expect(paint.fills).toEqual([
      { region: 1, color: PICKED_COLOR, weight: 0.85 },
      { region: 2, color: 0x123456, weight: 0.85 },
    ])
  })

  it('lights the pop-up’s row in orange', () => {
    const paint = sessionPaint({ picked: [], dropping: [3], hover: [3], choosing: true })
    expect(paint.fills).toEqual([{ region: 3, color: PICKED_COLOR, weight: 0.9 }])
  })

  it('takes the colours a view gives a selection, DFM’s teal, for picks, hover and the pop-up’s row', () => {
    const colors = selectionColorsOf('dfm')!
    expect(
      sessionPaint({ picked: [1], dropping: [], hover: [2], choosing: false, colors }).fills,
    ).toEqual([
      { region: 1, color: colors.picked, weight: 0.85 },
      { region: 2, color: colors.hover, weight: 0.6 },
    ])
    expect(
      sessionPaint({ picked: [], dropping: [], hover: [3], choosing: true, colors }).fills,
    ).toEqual([{ region: 3, color: colors.picked, weight: 0.9 }])
  })
})

describe('the trays’ paint', () => {
  it('selects every open region in Toolpath Decides, and those staged to join', () => {
    expect(trayPaint('open', [3], [5, 9], [])).toEqual({ picked: [5, 9, 3], dropping: [] })
  })

  it('selects every ignored region in Ignore and those staged to join; those staged to stop go bare', () => {
    expect(trayPaint('ignore', [5, 9], [], [8, 9])).toEqual({ picked: [8, 5], dropping: [9] })
  })
})

describe('Toolpath Decides’ clicks', () => {
  const decides = ctx({ at: { kind: 'tray', tray: 'open' } })

  it('adds a region that is not open, and takes nothing for one already open', () => {
    expect(clickOutcome(decides, 3, false)).toMatchObject({ act: 'toggle', regions: [3] })
    expect(clickOutcome(decides, 9, false)).toMatchObject({ act: 'toggle', regions: [] })
    expect(hoverRegions(decides, 9, false)).toEqual([])
  })

  it('takes only the regions of a feature not open already', () => {
    const partly = ctx({
      at: { kind: 'tray', tray: 'open' },
      world: world({ ignored: [] }, [
        {
          id: 'f1',
          name: 'Folder 1',
          direction: up,
          tools: true,
          held: [
            { key: 'floor', ref: { tag: 'floor' }, regions: [4], type: 'face', label: 'Face' },
          ],
        },
      ]),
    })
    // The pocket (3, 4) and its floor (4): 3 is open, so both come down to 4 — one choice, taken.
    expect(clickOutcome(partly, 4, true)).toMatchObject({ kind: 'take', regions: [4] })
    // The wall (5) is open: nothing to take.
    expect(clickOutcome(partly, 5, true)).toMatchObject({ kind: 'take', regions: [] })
  })

  it('leaves Ignore’s clicks as they were: an ignored region toggles', () => {
    const ignoring = ctx({ at: { kind: 'tray', tray: 'ignore' }, world: world({ ignored: [9] }) })
    expect(clickOutcome(ignoring, 9, false)).toMatchObject({ regions: [9] })
  })
})

describe('picking a Z axis', () => {
  const pick: AxisPick = { axis: { x: 1, y: 0, z: 0 }, from: 'plane', flipped: false, region: 3 }
  const aim = ctx({ at: { kind: 'aim', folderId: null } })

  it('names the direction a pick means, reversed by Flip', () => {
    expect(pickedDirection(pick)).toEqual({ x: 1, y: 0, z: 0 })
    expect(pickedDirection({ ...pick, flipped: true })).toEqual({ x: -1, y: 0, z: 0 })
  })

  it('reads a pick by the face it came from', () => {
    expect(pickLabel(pick)).toBe('Perpendicular to Region 3')
    expect(pickLabel({ ...pick, from: 'round', flipped: true })).toBe(
      'Aligned with Region 3, flipped',
    )
  })

  it('counts a pick as staged, so the leave rule holds what would end it', () => {
    expect(isStaged({ ...none, axis: pick })).toBe(true)
    expect(isStaged(none)).toBe(false)
  })

  it('confirms only a pick no other folder faces, named for a folder or a tilt', () => {
    expect(aimFooter(false, false, null)).toMatchObject({ label: 'Add folder', live: false })
    expect(aimFooter(true, true, null)).toMatchObject({ label: 'Set tilt', live: true })
    expect(aimFooter(false, true, 'Folder 1')).toEqual({
      label: 'Add folder',
      live: false,
      tip: 'Folder 1 already faces this way.',
    })
  })

  it('backs out the pick with Escape before the picking itself', () => {
    const state: EscapeState = { ...none, axis: pick, feature: false, adding: true, open: true }
    expect(escapeStep(state)).toBe('axis')
    expect(escapeStep({ ...state, axis: null })).toBe('adding')
  })

  it('shows its box over whatever else is open, but never on a locked plan', () => {
    const base = { feature: true, folder: { tools: true }, tray: null, part: false, locked: false }
    expect(boxOf({ ...base, aim: true })).toBe('aim')
    expect(boxOf({ ...base, aim: true, locked: true })).toBe('feature')
  })

  it('lights the face under the pointer, not the features that read it', () => {
    expect(hoverRegions(aim, 2, false)).toEqual([2])
    expect(hoverRegions(aim, 2, true)).toEqual([2])
  })
})

describe('what is left of a feature, and what Create makes', () => {
  /*
    The small part with a band of faces (6, 7, 8) read from +Z, each touching the next, pinned in
    Folder 1: taking its middle leaves two runs that don't touch.
  */
  const banded = (): SessionWorld => {
    const w = world()
    return {
      ...w,
      readings: [
        ...w.readings,
        { key: 'band', regions: [6, 7, 8], direction: up, type: 'chamfer', label: 'Chamfer' },
      ],
      folders: w.folders.map((folder) =>
        folder.id === 'f1'
          ? {
              ...folder,
              held: [
                ...folder.held,
                {
                  key: 'band',
                  ref: { tag: 'band' },
                  regions: [6, 7, 8],
                  type: 'chamfer',
                  label: 'Chamfer',
                },
              ],
            }
          : folder,
      ),
    }
  }
  const edges: Array<[number, number]> = [
    [6, 7],
    [7, 8],
    [3, 4],
  ]
  /** The part's rules, cutting what's left along its readings and the faces that touch. */
  const cutting = (w: SessionWorld): PlanRules => ({
    ...rulesOf(w),
    readingsFrom: (direction) =>
      w.readings
        .filter((reading) => directionKey(reading.direction) === directionKey(direction))
        .map((reading) => reading.regions),
    touching: (region) => edges.flatMap(([a, b]) => (a === region ? [b] : b === region ? [a] : [])),
  })

  it('says a feature in another folder splits, as well as what it loses', () => {
    const w = banded()
    const create: DraftAction = { kind: 'assignRegions', groupId: 'f2', regions: [7], share: false }
    const effects = confirmEffects(w, draftOf(w), cutting(w), create)
    expect(effects.taken).toEqual(['Chamfer (Folder 1) loses 1 region'])
    expect(effects.split).toEqual([
      { regions: [7], line: 'Chamfer (Folder 1) splits into 2 features' },
    ])
  })

  it('says a feature in the active folder splits, unnamed by its folder', () => {
    const w = banded()
    const create: DraftAction = { kind: 'assignRegions', groupId: 'f1', regions: [7], share: false }
    expect(confirmEffects(w, draftOf(w), cutting(w), create).split).toEqual([
      { regions: [7], line: 'Chamfer splits into 2 features' },
    ])
  })

  it('says nothing of a split where what is left stays one feature', () => {
    const w = banded()
    const create: DraftAction = { kind: 'assignRegions', groupId: 'f2', regions: [8], share: false }
    expect(confirmEffects(w, draftOf(w), cutting(w), create).split).toEqual([])
  })

  it('says a split even where On overlap lists the loss instead', () => {
    const w = banded()
    const create: DraftAction = { kind: 'assignRegions', groupId: 'f2', regions: [7], share: false }
    const effects = confirmEffects(w, draftOf(w), cutting(w), create, true)
    expect(effects.taken).toEqual([])
    expect(effects.split).toEqual([
      { regions: [7], line: 'Chamfer (Folder 1) splits into 2 features' },
    ])
  })

  it('says a split that ignoring regions makes', () => {
    const w = banded()
    const ignore = ignoreActionOf([7], w.ignored)
    expect(confirmEffects(w, draftOf(w), cutting(w), ignore).split).toEqual([
      { regions: [7], line: 'Chamfer (Folder 1) splits into 2 features' },
    ])
  })

  it('marks what takes regions from a feature that splits, each such feature a sentence', () => {
    const splits = [
      { regions: [7], line: 'Chamfer (Folder 1) splits into 2 features' },
      { regions: [7, 9], line: 'Profile (Folder 2) splits into 3 features' },
    ]
    expect(splitTip(splits, [6, 7])).toBe(
      'Chamfer (Folder 1) splits into 2 features. Profile (Folder 2) splits into 3 features.',
    )
    expect(splitTip(splits, [9])).toBe('Profile (Folder 2) splits into 3 features.')
    expect(splitTip(splits, [6])).toBeNull()
  })

  it('says a feature Create makes of faces that don’t touch will read as no feature', () => {
    const w = banded()
    const create: DraftAction = {
      kind: 'assignRegions',
      groupId: 'f1',
      regions: [6, 8],
      share: false,
    }
    const effects = confirmEffects(w, draftOf(w), cutting(w), create)
    expect(effects.made).toBe('Its faces don’t all touch: Toolpath will read it as no feature.')
    // What's left of the band, region 7, stays one feature.
    expect(effects.split).toEqual([])
  })

  it('says nothing more of a feature Create makes of faces that touch', () => {
    const w = banded()
    const create: DraftAction = {
      kind: 'assignRegions',
      groupId: 'f1',
      regions: [7, 8],
      share: false,
    }
    expect(confirmEffects(w, draftOf(w), cutting(w), create).made).toBe('')
  })

  it('says nothing of a feature Create makes that is exactly one reading', () => {
    const w = banded()
    const create: DraftAction = { kind: 'assignRegions', groupId: 'f1', regions: [4], share: false }
    expect(confirmEffects(w, draftOf(w), cutting(w), create)).toEqual({
      taken: ['Pocket loses 1 region'],
      split: [],
      made: '',
      unignored: '',
    })
  })

  it('says what Toolpath may make of a feature an edit saves, and nothing of a pin left as it was', () => {
    const w = banded()
    const saved: DraftAction = {
      kind: 'editFeature',
      groupId: 'f1',
      feature: { tag: 'band' },
      regions: [6, 8],
    }
    expect(confirmEffects(w, draftOf(w), cutting(w), saved).made).toBe(
      'Its faces don’t all touch: Toolpath will read it as no feature.',
    )
    const unchanged: DraftAction = { ...saved, regions: [6, 7, 8] }
    expect(confirmEffects(w, draftOf(w), cutting(w), unchanged).made).toBe('')
  })
})

/*
  Three identical holes read from +Z — h1 (11, 12), h2 (13, 14), h3 (15, 16) — one group; h9 (17,
  18) alike in shape but read from −Z, a group of its own. Folder 1 faces +Z and pins nothing here.
*/
const holesWorld = (over: Partial<SessionWorld> = {}): SessionWorld => {
  const group = [
    [11, 12],
    [13, 14],
    [15, 16],
  ]
  return world({
    readings: [
      ...world().readings,
      { key: 'h1', regions: [11, 12], direction: up, type: 'blind_hole', label: 'Hole 1' },
      { key: 'h2', regions: [13, 14], direction: up, type: 'blind_hole', label: 'Hole 2' },
      { key: 'h3', regions: [15, 16], direction: up, type: 'blind_hole', label: 'Hole 3' },
      { key: 'h9', regions: [17, 18], direction: down, type: 'blind_hole', label: 'Hole 9' },
    ],
    holeGroupOf: (regions, direction) =>
      direction.z === 1 && group.some((hole) => sameFaces(hole, regions))
        ? group.filter((hole) => !sameFaces(hole, regions))
        : [],
    ...over,
  })
}
const sameFaces = (a: ReadonlyArray<number>, b: ReadonlyArray<number>) =>
  a.length === b.length && a.every((face) => b.includes(face))

describe('hole groups: a click taking a hole takes its group', () => {
  it('selects a hole’s group in Inspect, and lights it on hover', () => {
    const at = ctx({ world: holesWorld() })
    expect(clickOutcome(at, 13, false)).toMatchObject({
      kind: 'take',
      act: 'select',
      candidate: { key: 'h2' },
      regions: [11, 12, 13, 14, 15, 16],
    })
    expect(hoverRegions(at, 13, false)).toEqual([11, 12, 13, 14, 15, 16])
  })

  it('skips a hole of the group with no faces, and takes nothing for no candidate', () => {
    const at = ctx({
      world: holesWorld({ holeGroupOf: () => [[], [13, 14]] }),
    })
    const h1 = candidatesAt(holesWorld(), 11, up)[0]!
    expect(withHoleGroup(at, h1, [11, 12])).toMatchObject({
      regions: [11, 12, 13, 14],
      group: [{ key: 'h2' }],
    })
    expect(withHoleGroup(at, null, [5])).toEqual({ regions: [5], group: [] })
  })

  it('takes a lone hole alone', () => {
    expect(clickOutcome(ctx({ world: holesWorld() }), 17, false)).toMatchObject({
      regions: [17, 18],
    })
  })

  it('stages every hole of the group in Adopt, the others as candidates of the folder', () => {
    const outcome = clickOutcome(
      ctx({ world: holesWorld(), at: { kind: 'folder', id: 'f1' } }),
      11,
      false,
    )
    expect(outcome).toMatchObject({ kind: 'take', act: 'stageAdopt', candidate: { key: 'h1' } })
    expect(outcome.kind === 'take' && outcome.group?.map((each) => each.key)).toEqual(['h2', 'h3'])
  })

  it('stages a group on together, and off together, following the hole clicked', () => {
    const folder = holesWorld().folders[0]!
    const at = ctx({ world: holesWorld(), at: { kind: 'folder', id: 'f1' } })
    const { group } = withHoleGroup(at, candidatesAt(holesWorld(), 11, up)[0]!, [11, 12])
    const h1 = candidatesAt(holesWorld(), 11, up)[0]!
    const on = stageAdoptGroup([], folder, h1, group)
    expect(on.map((item) => [item.op, item.key])).toEqual([
      ['add', 'h1'],
      ['add', 'h2'],
      ['add', 'h3'],
    ])
    // h2 alone came off: a click on h1 takes the rest off too.
    const h2Off = on.filter((item) => item.key !== 'h2')
    expect(stageAdoptGroup(h2Off, folder, h1, group)).toEqual([])
  })

  it('takes every face of a fresh group in Create/Edit, then a face at a time', () => {
    const creating = ctx({ world: holesWorld(), at: { kind: 'folder', id: 'f1' }, mode: 'create' })
    expect(clickOutcome(creating, 11, false)).toMatchObject({
      act: 'toggle',
      regions: [11, 12, 13, 14, 15, 16],
    })
    expect(clickOutcome({ ...creating, selection: [11, 12] }, 13, false)).toMatchObject({
      act: 'toggle',
      regions: [13],
    })
    expect(clickOutcome(creating, 11, true)).toMatchObject({ regions: [11, 12, 13, 14, 15, 16] })
  })

  it('takes a hole’s group on a Shift-click in Ignore, and one region on a click', () => {
    const tray = ctx({ world: holesWorld(), at: { kind: 'tray', tray: 'ignore' } })
    expect(clickOutcome(tray, 15, true)).toMatchObject({ regions: [11, 12, 13, 14, 15, 16] })
    expect(clickOutcome(tray, 15, false)).toMatchObject({ regions: [15] })
  })

  it('takes a hole chosen in the pop-up with its group', () => {
    const candidate = candidatesAt(holesWorld(), 13, up)[0]!
    expect(
      withHoleGroup(ctx({ world: holesWorld() }), candidate, candidate.regions).regions,
    ).toEqual([11, 12, 13, 14, 15, 16])
  })

  it('pins a hole’s group whole from Pin to…, as the folder reads each, what it holds left out', () => {
    expect(pinToTags(holesWorld(), 'f1', 'h2')).toEqual(['h2', 'h1', 'h3'])
    const holding = holesWorld({
      folders: [
        {
          ...world().folders[0]!,
          held: [
            {
              key: 'h1',
              ref: { tag: 'h1' },
              regions: [11, 12],
              type: 'blind_hole',
              label: 'Hole 1',
            },
          ],
        },
      ],
    })
    expect(pinToTags(holding, 'f1', 'h2')).toEqual(['h2', 'h3'])
    expect(pinToTags(holesWorld(), 'f1', 'pocket')).toEqual(['pocket'])
  })

  it('pins whole holes from Create, and makes a feature of each hole partly selected (Q-3, Q-12)', () => {
    expect(createActionsOf(holesWorld(), 'f1', [11, 12, 13, 15, 9], false)).toEqual([
      { kind: 'adopt', groupId: 'f1', pin: ['h1'], takeOut: [], share: false },
      { kind: 'assignRegions', groupId: 'f1', regions: [13], share: false },
      { kind: 'assignRegions', groupId: 'f1', regions: [15], share: false },
      { kind: 'assignRegions', groupId: 'f1', regions: [9], share: false },
    ])
  })

  it('makes part of a hole a feature of its own, apart from the other faces selected (Q-3)', () => {
    expect(createActionsOf(holesWorld(), 'f1', [13, 3], false)).toEqual([
      { kind: 'assignRegions', groupId: 'f1', regions: [13], share: false },
      { kind: 'assignRegions', groupId: 'f1', regions: [3], share: false },
    ])
  })

  it('leaves Create as it is where it comes to one feature, and pins nothing the folder holds', () => {
    // Part of one hole alone, or faces of no hole alone: the one feature.
    expect(createActionsOf(holesWorld(), 'f1', [13], false)).toBeNull()
    expect(createActionsOf(holesWorld(), 'f1', [3, 9], false)).toBeNull()
    const holding = holesWorld({
      folders: [
        {
          ...world().folders[0]!,
          held: [
            {
              key: 'h1',
              ref: { tag: 'h1' },
              regions: [11, 12],
              type: 'blind_hole',
              label: 'Hole 1',
            },
          ],
        },
      ],
    })
    // Every face already the folder's hole: nothing new to make, so Create goes on as ever.
    expect(createActionsOf(holding, 'f1', [11, 12], false)).toBeNull()
  })

  it('makes a hole Toolpath cannot plan a feature of its faces, never dropping it', () => {
    const unplannable = holesWorld({
      readings: holesWorld().readings.map((reading) =>
        reading.key === 'h1' ? { ...reading, unplannable: true } : reading,
      ),
    })
    expect(createActionsOf(unplannable, 'f1', [11, 12, 13], false)).toEqual([
      { kind: 'assignRegions', groupId: 'f1', regions: [13], share: false },
      { kind: 'assignRegions', groupId: 'f1', regions: [11, 12], share: false },
    ])
    expect(createActionsOf(unplannable, 'f1', [11, 12], false)).toBeNull()
  })

  it('carries a hole’s group staged in Adopt to Create/Edit as every face of it', () => {
    const folder = holesWorld().folders[0]!
    const h1 = candidatesAt(holesWorld(), 11, up)[0]!
    const { group } = withHoleGroup(
      ctx({ world: holesWorld(), at: { kind: 'folder', id: 'f1' } }),
      h1,
      h1.regions,
    )
    const staged = stageAdoptGroup([], folder, h1, group)
    expect(carryOf(holesWorld(), 'f1', staged)?.item.regions).toEqual([11, 12, 13, 14, 15, 16])
    // Part of a group, or a group and anything else, carries nothing.
    expect(carryOf(holesWorld(), 'f1', staged.slice(0, 2))).toBeNull()
    const pocket = candidatesAt(holesWorld(), 3, up).find((each) => each.key === 'pocket')!
    expect(carryOf(holesWorld(), 'f1', stageAdopt(staged, folder, pocket))).toBeNull()
  })
})
