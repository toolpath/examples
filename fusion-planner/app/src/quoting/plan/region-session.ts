import {
  applyDraftAction,
  isHoleType,
  piecesOf,
  placedGroups,
  sameDirection,
  tagKey,
  type Constraints,
  type DirectionAnalysis,
  type DraftAction,
  type FeatureRef,
  type PlanDirection,
  type PlanRules,
} from '@toolpath/plan'
import { reversed } from '../common/part-directions'
import { facePath, type FaceGraph } from './face-path'
import { MADE_APART, refusalText, regionLabel } from './plan-words'

/*
  Plan Part's region session as plain rules, after the agreed click map. What a click on the part takes in each place (Inspect, Adopt,
  Create/Edit, Editing, the trays), what it lights, what Adopt stages and what Confirm also does,
  the footer each staging box ends with, the leave rule's list, Escape's order, and what the
  feature box offers. No React: the page holds the state, these read it.
*/

/** The folder card's Selection Mode: one setting for the page. */
export type SelectionMode = 'adopt' | 'create'
/** On overlap: one setting for the page, shown only in staging boxes. */
export type Overlap = 'takeOver' | 'keepBoth'
/** The part's tray boxes. */
export type TrayKind = 'open' | 'ignore'

/** A feature Toolpath read: its tag, regions, the direction it's read from and its type. */
export interface SessionReading {
  key: string
  regions: ReadonlyArray<number>
  direction: PlanDirection
  type: string
  label: string
  /** Toolpath plans no pass for it: not to be pinned (main's rule), so Adopt and Pin to… skip it. */
  unplannable?: boolean
}

/** A feature a folder holds: pinned by tag (`type` its type), or one of its own (`type` null). */
export interface SessionHeld {
  key: string
  ref: FeatureRef
  regions: ReadonlyArray<number>
  type: string | null
  label: string
  /** One of its own made on an older analysis: numbered by it, so taken out, never edited. */
  stale?: boolean
}

/** A folder as the session reads it. */
export interface SessionFolder {
  id: string
  name: string
  /** The direction it cuts from. */
  direction: PlanDirection
  /** It holds no folders, so it has region tools of its own. */
  tools: boolean
  held: ReadonlyArray<SessionHeld>
}

/** The plan and the part, as the session reads them. */
export interface SessionWorld {
  readings: ReadonlyArray<SessionReading>
  folders: ReadonlyArray<SessionFolder>
  ignored: ReadonlyArray<number>
  /** A direction as a person reads it: `+Z`. */
  directionName: (direction: PlanDirection) => string
  /** The features Toolpath's plan trimmed: its own, not readings, each cut from its direction. */
  trimmed: ReadonlyArray<{ regions: ReadonlyArray<number>; direction: PlanDirection; type: string }>
  /**
   * The other holes of the group of the hole with these faces, read from `direction`, each by its
   * faces: what a click taking the hole takes with it. Empty for a hole alone, or anything
   * else; absent, no hole has a group.
   */
  holeGroupOf?: (
    regions: ReadonlyArray<number>,
    direction: PlanDirection,
  ) => ReadonlyArray<ReadonlyArray<number>>
}

/** A feature a click could mean: a reading, or a feature a folder holds. */
export interface Candidate {
  key: string
  regions: Array<number>
  type: string | null
  direction: PlanDirection
  label: string
  /** The folder holding it, for a held feature. */
  folderId?: string
  ref?: FeatureRef
}

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
export const ascending = (regions: Iterable<number>): Array<number> =>
  [...new Set(regions)].sort((a, b) => a - b)
/** Whether two lists hold the same regions, in any order: read in one pass each, never sorted. */
export const sameSet = (a: ReadonlyArray<number>, b: ReadonlyArray<number>): boolean => {
  const left = new Set(a)
  const right = new Set(b)
  return left.size === right.size && [...right].every((region) => left.has(region))
}
export const folderOf = (world: SessionWorld, id: string | null): SessionFolder | null =>
  (id !== null && world.folders.find((folder) => folder.id === id)) || null

/** Candidates, one per set of regions (first kept), smallest first. */
const distinct = (all: Array<Candidate>): Array<Candidate> => {
  const out: Array<Candidate> = []
  for (const each of all) {
    if (!out.some((kept) => sameSet(kept.regions, each.regions))) {
      out.push(each)
    }
  }
  return out.sort((a, b) => a.regions.length - b.regions.length)
}

const fromReading = (reading: SessionReading): Candidate => ({
  key: reading.key,
  regions: ascending(reading.regions),
  type: reading.type,
  direction: reading.direction,
  label: reading.label,
})
const fromHeld = (folder: SessionFolder, held: SessionHeld): Candidate => ({
  key: held.key,
  regions: ascending(held.regions),
  type: held.type,
  direction: folder.direction,
  label: held.label,
  folderId: folder.id,
  ref: held.ref,
})

/**
 * The features a click on `region` could mean: Toolpath's readings from `direction` (any
 * direction when null), then what folders facing it hold there; one per set of regions.
 */
export const candidatesAt = (
  world: SessionWorld,
  region: number,
  direction: PlanDirection | null,
): Array<Candidate> =>
  distinct([
    ...world.readings
      .filter(
        (reading) =>
          reading.regions.includes(region) &&
          (direction === null || sameDirection(reading.direction, direction)),
      )
      .map(fromReading),
    ...world.folders
      .filter((folder) => direction === null || sameDirection(folder.direction, direction))
      .flatMap((folder) =>
        folder.held
          .filter((held) => held.regions.includes(region))
          .map((held) => fromHeld(folder, held)),
      ),
  ])

/**
 * What Adopt can take at `region`: Toolpath's readings from the folder's direction, and the
 * features the folder already holds (to stage their removal). Never another folder's own feature.
 */
export const adoptCandidates = (
  world: SessionWorld,
  folderId: string,
  region: number,
): Array<Candidate> => {
  const folder = folderOf(world, folderId)
  if (!folder) {
    return []
  }
  return distinct([
    ...world.readings
      .filter(
        (reading) =>
          !reading.unplannable &&
          reading.regions.includes(region) &&
          sameDirection(reading.direction, folder.direction),
      )
      .map(fromReading),
    ...folder.held
      .filter((held) => held.regions.includes(region))
      .map((held) => fromHeld(folder, held)),
  ])
}

/**
 * The features folders facing `direction` hold at `region`, the active folder's first: what a
 * Create/Edit click with nothing selected opens for editing. Not a stale one.
 */
const homesFrom = (
  world: SessionWorld,
  region: number,
  direction: PlanDirection,
  activeId: string | null,
): Array<Candidate> => {
  const order = world.folders
    .filter((folder) => folder.tools && sameDirection(folder.direction, direction))
    .sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId))
  const out: Array<Candidate> = []
  for (const folder of order) {
    for (const held of folder.held) {
      if (
        !held.stale &&
        held.regions.includes(region) &&
        !out.some((kept) => sameSet(kept.regions, held.regions))
      ) {
        out.push(fromHeld(folder, held))
      }
    }
  }
  return out
}

/** Where a click lands, as the page stands. */
export interface ClickContext {
  world: SessionWorld
  /**
   * What's open: nothing (Inspect), a folder, a tray; `aim`, a Z axis being picked — for a new
   * folder (`folderId` null) or a folder's tilt; `locked`, a read-only plan.
   */
  at:
    | { kind: 'inspect' }
    | { kind: 'folder'; id: string }
    | { kind: 'tray'; tray: TrayKind }
    | { kind: 'aim'; folderId: string | null }
    | { kind: 'locked' }
  mode: SelectionMode
  editing: boolean
  /** Regions selected in Create/Edit, or a tray. */
  selection: ReadonlyArray<number>
  /**
   * Regions in hand beside the selection and Adopt's list — the feature being edited: a click
   * still takes them out where the folder's direction can't reach them.
   */
  inHand?: ReadonlyArray<number>
  /**
   * Adopt's staged list: in hand too; a feature on it, or held and not staged out, is
   * mapped.
   */
  adopt?: ReadonlyArray<AdoptItem>
  /** No preparationId: Adopt only, whole features, trays take whole features. */
  noprep: boolean
  /** Which faces touch which, once the mesh is in: a click away from a selection takes the faces between. */
  adjacency?: FaceGraph | null
  /** With the part isolated, the faces drawn: the faces between are only these. */
  visible?: ReadonlySet<number> | null
  /** A hole's group being edited: a click stages one of its holes out or back. */
  group?: GroupEdit | null
}

/** A hole's group being edited: its name, and its holes, each by its tag and faces. */
export interface GroupEdit {
  /** The group's key (`HoleGroup.key`): what the edit is of. */
  key: string
  name: string
  holes: ReadonlyArray<{ tag: string; regions: ReadonlyArray<number> }>
}

/** What a click does with what it took. */
export type ClickAct = 'select' | 'stageAdopt' | 'toggle' | 'edit'

/**
 * What a click on a region does: takes at once, asks in the pop-up, nothing, or
 * nothing but `NOT_ACCESSIBLE` where the folder's direction can't reach it.
 */
type ClickOutcome =
  | {
      kind: 'take'
      act: ClickAct
      regions: Array<number>
      candidate: Candidate | null
      /** The other holes of the candidate's group, taken with it (`withHoleGroup`). */
      group?: Array<Candidate>
    }
  | { kind: 'choose'; act: ClickAct; region: number; candidates: Array<Candidate> }
  | { kind: 'miss'; region: number; direction: PlanDirection }
  | { kind: 'unreachable'; region: number }

/** What a click on a region the open folder's direction can't reach says, for a moment. */
export const NOT_ACCESSIBLE = 'Not accessible from this direction.'

/** At once where there is one candidate (or none: the region alone), else the pop-up. */
const choose = (act: ClickAct, region: number, candidates: Array<Candidate>): ClickOutcome =>
  candidates.length <= 1
    ? {
        kind: 'take',
        act,
        regions: candidates[0]?.regions ?? [region],
        candidate: candidates[0] ?? null,
      }
    : { kind: 'choose', act, region, candidates }
const single = (act: ClickAct, region: number): ClickOutcome => ({
  kind: 'take',
  act,
  regions: [region],
  candidate: null,
})

/**
 * What taking `candidate` takes, a hole's group with it: the other holes of its group, each
 * as a click in this place reads it — in a folder, as Adopt does: read from its direction, so in
 * its reach — and every face of them all. Anything else takes its own `regions` alone.
 */
export const withHoleGroup = (
  ctx: Pick<ClickContext, 'world' | 'at'>,
  candidate: Candidate | null,
  regions: Array<number>,
): { regions: Array<number>; group: Array<Candidate> } => {
  if (!candidate) {
    return { regions, group: [] }
  }
  const { world, at } = ctx
  const members = world.holeGroupOf?.(candidate.regions, candidate.direction) ?? []
  const group = members.flatMap((faces) => {
    const [face] = faces
    if (face === undefined) {
      return []
    }
    const read =
      at.kind === 'folder'
        ? adoptCandidates(world, at.id, face)
        : candidatesAt(world, face, candidate.direction)
    const found = read.find((each) => sameSet(each.regions, faces))
    return found ? [found] : []
  })
  return group.length === 0
    ? { regions, group }
    : { regions: ascending([...regions, ...group.flatMap((each) => each.regions)]), group }
}

/** A click's outcome with a hole's group taken along where it takes one hole (`withHoleGroup`). */
const grouped = (ctx: ClickContext, outcome: ClickOutcome): ClickOutcome => {
  if (outcome.kind !== 'take' || !outcome.candidate) {
    return outcome
  }
  const { regions, group } = withHoleGroup(ctx, outcome.candidate, outcome.regions)
  return group.length === 0 ? outcome : { ...outcome, regions, group }
}

/**
 * Drawing a feature, a plain click on a hole none of whose group's faces are selected yet takes
 * every face of the group; null where it doesn't, and the click draws as ever.
 */
const freshHoleGroup = (
  ctx: ClickContext,
  _region: number,
  candidates: ReadonlyArray<Candidate>,
): ClickOutcome | null => {
  const selected = new Set(ctx.selection)
  for (const candidate of candidates) {
    const { regions, group } = withHoleGroup(ctx, candidate, candidate.regions)
    if (group.length > 0 && regions.every((face) => !selected.has(face))) {
      return { kind: 'take', act: 'toggle', regions, candidate: null }
    }
  }
  return null
}

const UNDERCUT_WALL = 'undercut_wall'
/** A type Toolpath reads only of a whole cylinder: a hole, or a circular wall. */
const wholeCylinder = (type: string): boolean => type === 'circular_wall' || isHoleType(type)
/** Within this, degrees, two directions lie along one axis. */
const ALONG_DEGREES = 0.5
/** Whether two directions lie along one axis, either way, within `ALONG_DEGREES`. */
const alongAxis = (a: PlanDirection, b: PlanDirection): boolean =>
  Math.abs(a.x * b.x + a.y * b.y + a.z * b.z) /
    (Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z)) >=
  Math.cos((ALONG_DEGREES * Math.PI) / 180)

/**
 * What a folder facing `direction` can reach: the regions some feature reads from it, a
 * feature Toolpath's plan trimmed cuts from it, or a folder facing it pins — but an undercut wall,
 * surface under material from there, only where it goes all the way round: each of its faces read
 * as part of a whole cylinder whose axis is the direction's. A person's own features reach
 * nothing more. Null where nothing at all is read from it: a direction not analyzed says nothing.
 */
const reachableFrom = (world: SessionWorld, direction: PlanDirection): Set<number> | null => {
  const from = (each: { direction: PlanDirection }) => sameDirection(each.direction, direction)
  const readings = world.readings.filter(from)
  if (readings.length === 0) {
    return null
  }
  let round: Set<number> | null = null
  const reaches = (each: { type: string | null; regions: ReadonlyArray<number> }) => {
    if (each.type !== UNDERCUT_WALL) {
      return true
    }
    round ??= new Set(
      world.readings
        .filter((reading) => wholeCylinder(reading.type) && alongAxis(direction, reading.direction))
        .flatMap((reading) => reading.regions),
    )
    return each.regions.every((region) => round!.has(region))
  }
  const reached = [
    ...readings,
    ...world.trimmed.filter(from),
    ...world.folders
      .filter(from)
      .flatMap((folder) => folder.held.filter((held) => 'tag' in held.ref)),
  ].filter(reaches)
  return new Set(reached.flatMap((each) => each.regions))
}

/** Whether a region is out of a direction's reach (`reachableFrom`); nothing is where it is unknown. */
const outOfReach = (reach: ReadonlySet<number> | null, region: number): boolean =>
  reach !== null && !reach.has(region)

/**
 * The open folder where its clicks stage: one of region tools, or one holding folders while
 * one of its rows is edited. Elsewhere a click selects.
 */
const stagingFolder = (
  world: SessionWorld,
  at: ClickContext['at'],
  editing: boolean,
): SessionFolder | null => {
  const folder = at.kind === 'folder' ? folderOf(world, at.id) : null
  return folder && (folder.tools || editing) ? folder : null
}

/**
 * The part's `regions` the open folder's direction can't reach, painted gray; null but where
 * its clicks stage (`stagingFolder`) and something is read from its direction.
 */
export const unreachableRegions = (
  world: SessionWorld,
  at: ClickContext['at'],
  regions: ReadonlyArray<number>,
  editing = false,
): Array<number> | null => {
  const folder = stagingFolder(world, at, editing)
  const reach = folder ? reachableFrom(world, folder.direction) : null
  return reach ? regions.filter((region) => !reach.has(region)) : null
}

/**
 * A click drawing a feature (Create/Edit, Editing): a face away from the selection takes it and the
 * faces that join it to the selection, along the way of least resistance (`facePath`), never across
 * a face the folder's direction can't reach, and only across the faces drawn with the part
 * isolated. A face selected comes out alone; so does any face with `alone` (Alt held), or where no
 * way joins them.
 */
const drawn = (
  ctx: ClickContext,
  region: number,
  alone: boolean,
  reach: ReadonlySet<number> | null,
): ClickOutcome => {
  const visible = ctx.visible ?? null
  const within =
    reach && visible ? new Set([...visible].filter((face) => reach.has(face))) : (reach ?? visible)
  // `within` already keeps the path to what the direction reaches.
  const path =
    alone || !ctx.adjacency ? null : facePath(ctx.adjacency, ctx.selection, region, null, within)
  return path
    ? { kind: 'take', act: 'toggle', regions: path, candidate: null }
    : single('toggle', region)
}

/** A tray click's outcome, keeping only regions not open already: in a candidate, or none at all. */
const withoutOpen = (world: SessionWorld, outcome: ClickOutcome): ClickOutcome => {
  const taken = notOpen(world)
  const closed = (regions: ReadonlyArray<number>) => regions.filter((region) => taken.has(region))
  if (outcome.kind === 'take') {
    return { ...outcome, regions: closed(outcome.regions) }
  }
  if (outcome.kind === 'choose') {
    // Two that come down to the same regions are one choice.
    const candidates = distinct(
      outcome.candidates
        .map((candidate) => ({ ...candidate, regions: closed(candidate.regions) }))
        .filter((candidate) => candidate.regions.length > 0),
    )
    return candidates.length === 0
      ? { kind: 'take', act: outcome.act, regions: [], candidate: null }
      : choose(outcome.act, outcome.region, candidates)
  }
  return outcome
}

/**
 * What a click (or Shift-click) on `region` does, per the spec's Clicks table:
 * a click takes one region, a Shift-click a whole feature. Drawing a feature, a click away
 * from the selection also takes the faces between; with `alone` (Alt held), the region alone.
 * Where the open folder's direction can't reach, it takes nothing.
 */
export const clickOutcome = (
  ctx: ClickContext,
  region: number,
  shift: boolean,
  alone = false,
): ClickOutcome => {
  const { world, at } = ctx
  // Editing a hole's group, a click stages one of its holes out or back; anything else is nothing.
  if (ctx.group) {
    const hole = ctx.group.holes.find((each) => each.regions.includes(region))
    return {
      kind: 'take',
      act: 'toggle',
      regions: hole ? ascending(hole.regions) : [],
      candidate: null,
    }
  }
  // A Z axis is picked from a face's own axis (`pickAxis`), never from what reads it.
  if (at.kind === 'aim') {
    return choose('select', region, candidatesAt(world, region, null))
  }
  // A hole selected is its group selected.
  if (at.kind === 'locked' || at.kind === 'inspect') {
    return grouped(ctx, choose('select', region, candidatesAt(world, region, null)))
  }
  if (at.kind === 'tray') {
    const outcome =
      shift || ctx.noprep
        ? grouped(ctx, choose('toggle', region, candidatesAt(world, region, null)))
        : single('toggle', region)
    // Toolpath Decides starts with every open region selected: a click adds to it, never takes an
    // open region out.
    return at.tray === 'open' ? withoutOpen(world, outcome) : outcome
  }
  const folder = stagingFolder(world, at, ctx.editing)
  // A folder holding folders has no region tools: a click selects, as in Inspect, but in
  // an edit of one of its rows.
  if (!folder) {
    return grouped(ctx, choose('select', region, candidatesAt(world, region, null)))
  }
  const direction = folder.direction
  const creating = ctx.mode === 'create' && !ctx.noprep
  // A feature a folder facing this way holds opens for editing on any of its regions, reached or
  // not.
  if (creating && !ctx.editing && !shift && ctx.selection.length === 0) {
    const homes = homesFrom(world, region, direction, at.id)
    if (homes.length > 0) {
      return choose('edit', region, homes)
    }
  }
  const reach = reachableFrom(world, direction)
  // Out of the folder's reach, a region is not taken, only said — but what is in hand already
  // (selected, staged, being edited, or the folder's own) still comes out, and no feature is offered
  // that would bring one in. A stale feature's regions are an older analysis's.
  const inHand = new Set([
    ...ctx.selection,
    ...(ctx.inHand ?? []),
    ...(ctx.adopt ?? []).flatMap((item) => item.regions),
    ...folder.held.filter((held) => !held.stale).flatMap((held) => held.regions),
  ])
  const takes = (face: number) => !outOfReach(reach, face) || inHand.has(face)
  if (!takes(region)) {
    return { kind: 'unreachable', region }
  }
  const reachable = (candidates: Array<Candidate>) =>
    candidates.filter((candidate) => candidate.regions.every(takes))
  if (ctx.editing || creating) {
    const read = reachable(candidatesAt(world, region, direction))
    return shift
      ? grouped(ctx, choose('toggle', region, read))
      : (freshHoleGroup(ctx, region, read) ?? drawn(ctx, region, alone, reach))
  }
  const read = adoptCandidates(world, at.id, region)
  const candidates = reachable(read)
  if (candidates.length === 0) {
    return read.length === 0 ? { kind: 'miss', region, direction } : { kind: 'unreachable', region }
  }
  // A feature mapped here, as Confirm would leave the folder, comes off at once; only a region
  // with none mapped asks. A stale feature's regions name other faces now.
  const staged = (regions: ReadonlyArray<number>) =>
    ctx.adopt?.find((item) => sameSet(item.regions, regions))
  const mapped = candidates.filter((candidate) => {
    const item = staged(candidate.regions)
    return item
      ? item.op === 'add'
      : folder.held.some((held) => !held.stale && sameSet(held.regions, candidate.regions))
  })
  return grouped(ctx, choose('stageAdopt', region, mapped.length > 0 ? mapped : candidates))
}

/**
 * What hover lights for `region`: what a click would take, the region alone where it would ask,
 * and nothing where Adopt has nothing to take or the folder's direction can't reach it.
 */
export const hoverRegions = (
  ctx: ClickContext,
  region: number,
  shift: boolean,
  alone = false,
): Array<number> => {
  // Picking a Z axis lights the face under the pointer, not what reads it.
  if (ctx.at.kind === 'aim') {
    return [region]
  }
  const outcome = clickOutcome(ctx, region, shift, alone)
  return outcome.kind === 'take' ? outcome.regions : outcome.kind === 'choose' ? [region] : []
}

/**
 * Adopt's hint where no feature reads the region from the folder's direction. A part with no
 * preparationId has no Create/Edit to point at. Where one does but no tool cuts it, main's
 * refusal says so.
 */
export const adoptMissText = (
  world: SessionWorld,
  region: number,
  direction: PlanDirection,
  noprep: boolean,
) =>
  world.readings.some(
    (reading) => reading.regions.includes(region) && sameDirection(reading.direction, direction),
  )
    ? refusalText({ kind: 'noTool' })
    : `No feature reads region ${region} from ${world.directionName(direction)}.${noprep ? '' : ' Use Create/Edit to make one.'}`

/** A feature Adopt has staged: to pin (`tag`) or to take out of the folder (`ref`). */
export interface AdoptItem {
  op: 'add' | 'remove'
  key: string
  regions: Array<number>
  label: string
  tag?: string
  ref?: FeatureRef
}

/**
 * Adopt stages: a feature clicked is listed as added, or, already in this folder, as
 * removed; clicked again it comes off the list.
 */
export const stageAdopt = (
  pending: ReadonlyArray<AdoptItem>,
  folder: SessionFolder,
  candidate: Candidate,
): Array<AdoptItem> => {
  const at = pending.findIndex((item) => sameSet(item.regions, candidate.regions))
  if (at >= 0) {
    return pending.filter((_, i) => i !== at)
  }
  const held = folder.held.find((each) => sameSet(each.regions, candidate.regions))
  return [
    ...pending,
    held
      ? {
          op: 'remove',
          key: held.key,
          regions: ascending(held.regions),
          label: held.label,
          ref: held.ref,
        }
      : {
          op: 'add',
          key: candidate.key,
          regions: candidate.regions,
          label: candidate.label,
          tag: candidate.key,
        },
  ]
}

/**
 * Adopt stages a hole with its group: `candidate` as `stageAdopt` does, and every other hole
 * of its group (`withHoleGroup`) the same way — all on the list, or all off it.
 */
export const stageAdoptGroup = (
  pending: ReadonlyArray<AdoptItem>,
  folder: SessionFolder,
  candidate: Candidate,
  group: ReadonlyArray<Candidate>,
): Array<AdoptItem> => {
  const after = stageAdopt(pending, folder, candidate)
  const listed = (items: ReadonlyArray<AdoptItem>, each: Candidate) =>
    items.some((item) => sameSet(item.regions, each.regions))
  const on = listed(after, candidate)
  return group.reduce(
    (next, member) => (listed(next, member) === on ? next : stageAdopt(next, folder, member)),
    after,
  )
}

/**
 * What Create makes of a selection over holes (Q-3, Q-12): a hole every face of which is selected is
 * pinned as the folder reads it, so it stays a hole in its group (one the folder holds already is
 * left be; one Toolpath cannot plan is a face like any other); a hole partly selected is a custom
 * feature of its faces alone, one per hole, never one feature with faces of another; the rest is
 * one feature, as ever. Null where that comes to the one feature Create makes anyway, or to nothing
 * at all: its `assignRegions`.
 */
export const createActionsOf = (
  world: SessionWorld,
  folderId: string,
  selection: ReadonlyArray<number>,
  share: boolean,
): Array<DraftAction> | null => {
  const folder = folderOf(world, folderId)
  if (!folder) {
    return null
  }
  const selected = new Set(selection)
  const holes = distinct(
    world.readings
      .filter(
        (reading) =>
          isHoleType(reading.type) &&
          sameDirection(reading.direction, folder.direction) &&
          reading.regions.some((region) => selected.has(region)),
      )
      .map(fromReading),
  )
  const whole = (hole: Candidate) => hole.regions.every((region) => selected.has(region))
  const plannable = (hole: Candidate) =>
    !world.readings.find((each) => each.key === hole.key)?.unplannable
  const heldAlready = (hole: Candidate) =>
    folder.held.some((held) => sameSet(held.regions, hole.regions))
  const held = holes.filter((hole) => whole(hole) && heldAlready(hole))
  const pinned = holes.filter((hole) => whole(hole) && !heldAlready(hole) && plannable(hole))
  const partly = holes.filter((hole) => !whole(hole))
  const parts = partly.map((hole) => hole.regions.filter((region) => selected.has(region)))
  const taken = new Set([...pinned, ...held, ...partly].flatMap((hole) => hole.regions))
  const rest = selection.filter((region) => !taken.has(region))
  const features = [...parts, ...(rest.length > 0 ? [rest] : [])]
  const nothingNew = pinned.length === 0 && features.length === 0
  if (nothingNew || (pinned.length === 0 && held.length === 0 && features.length <= 1)) {
    return null
  }
  return [
    ...(pinned.length > 0
      ? [
          {
            kind: 'adopt' as const,
            groupId: folderId,
            pin: pinned.map((hole) => hole.key),
            takeOut: [],
            share,
          },
        ]
      : []),
    ...features.map((regions) => ({
      kind: 'assignRegions' as const,
      groupId: folderId,
      regions: ascending(regions),
      share,
    })),
  ]
}

/** Adopt's Confirm: one edit (`adopt`). */
export const adoptActionOf = (
  folderId: string,
  pending: ReadonlyArray<AdoptItem>,
  share: boolean,
): DraftAction => ({
  kind: 'adopt',
  groupId: folderId,
  pin: pending.flatMap((item) => (item.op === 'add' && item.tag ? [item.tag] : [])),
  takeOut: pending.flatMap((item) => (item.op === 'remove' && item.ref ? [item.ref] : [])),
  share,
})

/** Whether two refs name the same feature of a folder: a pin by its tag, one of its own by place. */
const sameRef = (a: FeatureRef, b: FeatureRef): boolean =>
  'tag' in a
    ? 'tag' in b && tagKey(b.tag) === tagKey(a.tag)
    : 'custom' in b && b.custom === a.custom

/** The feature a folder holds under this ref and these regions, if it still does. */
export const heldIn = (
  world: SessionWorld,
  folderId: string,
  ref: FeatureRef,
  regions: ReadonlyArray<number>,
): SessionHeld | undefined =>
  folderOf(world, folderId)?.held.find(
    (held) => sameRef(held.ref, ref) && sameSet(held.regions, regions),
  )

/**
 * What Create/Edit takes on from Adopt: its one staged feature, with the feature the open
 * folder holds for one staged for removal, to open for editing — or a hole's group staged to
 * add, as every face of its holes. Null outside a folder, for any other staging, or for a
 * feature held on an older analysis, whose regions name other faces now.
 */
export const carryOf = (
  world: SessionWorld,
  folderId: string | null,
  adopt: ReadonlyArray<AdoptItem>,
): { item: AdoptItem; held: SessionHeld | null } | null => {
  const [item] = adopt
  if (folderId === null || !item) {
    return null
  }
  if (adopt.length > 1) {
    const folder = folderOf(world, folderId)
    if (!folder) {
      return null
    }
    const others = world.holeGroupOf?.(item.regions, folder.direction) ?? []
    const group = [item.regions, ...others]
    const wholeGroup =
      others.length === adopt.length - 1 &&
      adopt.every((each) => each.op === 'add' && group.some((hole) => sameSet(hole, each.regions)))
    return wholeGroup
      ? { item: { ...item, regions: ascending(adopt.flatMap((each) => each.regions)) }, held: null }
      : null
  }
  if (item.op === 'add') {
    return { item, held: null }
  }
  const held = item.ref ? heldIn(world, folderId, item.ref, item.regions) : undefined
  return held && !held.stale ? { item, held } : null
}

/** Whether `ref` is in the action's own list: what it takes out, or the feature it edits. */
const ownOf = (action: DraftAction, folderId: string, ref: FeatureRef): boolean => {
  const same = (other: FeatureRef) => sameRef(ref, other)
  if (action.kind === 'adopt') {
    return folderId === action.groupId && action.takeOut.some(same)
  }
  return action.kind === 'editFeature' && folderId === action.groupId && same(action.feature)
}

/** Whether a feature after the action is the one it makes: a pin it adds, or its regions as one. */
const madeBy = (
  action: DraftAction,
  folderId: string,
  ref: FeatureRef,
  regions: ReadonlyArray<number>,
): boolean => {
  if (action.kind === 'adopt') {
    return (
      folderId === action.groupId &&
      'tag' in ref &&
      action.pin.some((tag) => tagKey(tag) === tagKey(ref.tag))
    )
  }
  if (action.kind === 'assignRegions' || action.kind === 'editFeature') {
    const into = action.kind === 'editFeature' ? action.into : undefined
    return (
      (folderId === action.groupId || folderId === into) &&
      'custom' in ref &&
      sameSet(regions, action.regions)
    )
  }
  return false
}

/** What Confirm also does, as the staging box says it: see `confirmEffects`. */
export interface ConfirmEffects {
  /** One line per feature that loses regions or leaves its folder. */
  taken: Array<string>
  /** Each feature whose rest is cut into several, wherever it is. */
  split: Array<Split>
  /** What Toolpath may make of the feature Create or an edit makes; '' for none to say. */
  made: string
  unignored: string
}

/** A feature whose rest Confirm cuts into several: the regions taken from it, and its line. */
export interface Split {
  regions: Array<number>
  line: string
}

/**
 * What a staged row or region chip holding `regions` splits: the line of each feature it
 * takes regions from that is cut, a sentence each; null where it splits none.
 */
export const splitTip = (
  splits: ReadonlyArray<Split>,
  regions: ReadonlyArray<number>,
): string | null => {
  const lines = splits
    .filter((split) => split.regions.some((region) => regions.includes(region)))
    .map((split) => `${split.line}.`)
  return lines.length > 0 ? lines.join(' ') : null
}

/** Nothing staged, or an action refused: Confirm does nothing more. */
export const NO_EFFECTS: ConfirmEffects = { taken: [], split: [], made: '', unignored: '' }

/**
 * What a staging box's Confirm also does, read from the action carried out on the draft:
 * `taken`, one line for each feature but its own that leaves its folder or loses regions (its
 * folder named where that isn't the active one) — not one of the active folder's taken whole, whose
 * regions all stay there in what is added; `split`, each feature whose rest is cut into
 * several, into how many and by which regions, said wherever it is; `made`, what Toolpath may make of the feature
 * Create or an edit makes (`madeWords`); and `unignored`, the ignored regions that stop being
 * ignored, as they do either way. Nothing for an action refused.
 */
export const confirmEffects = (
  world: SessionWorld,
  draft: Constraints,
  rules: PlanRules,
  action: DraftAction,
  /**
   * On overlap is offered, listing the losses Keep Both would spare itself (`overlapLines`): not
   * said again. A folder of the active one's frame loses its regions either way, so is still said.
   */
  overlapListed = false,
): ConfirmEffects => {
  const read = lossesOf(world, draft, rules, action)
  if (!read) {
    return NO_EFFECTS
  }
  const listed = overlapListed && 'share' in action
  // A feature, with its folder where that isn't the active one.
  const named = (loss: Loss) =>
    `${loss.feature}${loss.folderId === read.active ? '' : ` (${loss.folderName})`}`
  return {
    taken: read.losses
      .filter((loss) =>
        loss.folderId === read.active ? !loss.whole : !(listed && loss.otherFrame),
      )
      .map((loss) =>
        loss.whole
          ? `${loss.feature} leaves ${loss.folderName}`
          : `${named(loss)} loses ${plural(loss.regions.length, 'region')}`,
      ),
    split: read.losses
      .filter((loss) => loss.pieces > 1)
      .map((loss) => ({
        regions: loss.regions,
        line: `${named(loss)} splits into ${loss.pieces} features`,
      })),
    made: madeWords(world, read.after, rules, action),
    unignored:
      read.unignored > 0
        ? `${plural(read.unignored, 'region')} stop${read.unignored === 1 ? 's' : ''} being ignored`
        : '',
  }
}

/** One overlap a staged adopt or create makes, as the staging box lists it. */
export interface OverlapLine {
  key: string
  /** What is added: an adopted feature, or the regions selected. */
  added: string
  /** The feature in another folder it overlaps, and that folder. */
  feature: string
  folder: string
  folderId: string
}

/**
 * A staged adopt's or create's overlaps, line by line: each thing `added` and what it overlaps in
 * a folder of another frame, which Take Over takes and Keep Both shares, read as Take Over would
 * carry it out, so the lines hold under either setting. A feature Adopt takes out (`op: 'remove'`)
 * adds nothing. None for an action On overlap doesn't govern (Save always takes over; the trays).
 */
export const overlapLines = (
  world: SessionWorld,
  draft: Constraints,
  rules: PlanRules,
  action: DraftAction,
  added: ReadonlyArray<{ label: string; regions: ReadonlyArray<number>; op?: AdoptItem['op'] }>,
): Array<OverlapLine> => {
  if (!('share' in action)) {
    return []
  }
  const read = lossesOf(world, draft, rules, { ...action, share: false })
  if (!read) {
    return []
  }
  return read.losses
    .filter((loss) => loss.otherFrame)
    .flatMap((loss) => {
      const lost = new Set(loss.regions)
      return added.flatMap((each, index) =>
        each.op !== 'remove' && each.regions.some((region) => lost.has(region))
          ? [
              {
                key: `${index}|${loss.folderId}|${loss.key}`,
                added: each.label,
                feature: loss.feature,
                folder: loss.folderName,
                folderId: loss.folderId,
              },
            ]
          : [],
      )
    })
}

/** Regions a feature in a folder loses to an action: all of them (`whole`), or some. */
interface Loss {
  /** The feature's key in its folder (`SessionHeld.key`). */
  key: string
  feature: string
  folderId: string
  folderName: string
  regions: Array<number>
  whole: boolean
  /** How many features what's left of it is cut into; 0 where it loses them all. */
  pieces: number
  /**
   * Its folder cuts from another frame than the active folder's, so Keep Both would spare it: the
   * plan shares regions across frames only, and the active folder's own frame always gives them up.
   */
  otherFrame: boolean
}

/**
 * What an action takes from the features it doesn't make, carried out on the draft (`after`): each
 * feature but its own that loses regions (`whole` where it loses them all, else the features what's
 * left of it becomes), and how many ignored regions stop being ignored. Null for an action refused.
 */
const lossesOf = (
  world: SessionWorld,
  draft: Constraints,
  rules: PlanRules,
  action: DraftAction,
): {
  active: string | null
  after: Constraints
  losses: Array<Loss>
  unignored: number
} | null => {
  const result = applyDraftAction(draft, action, rules)
  if ('refused' in result) {
    return null
  }
  const active =
    action.kind === 'editFeature'
      ? (action.into ?? action.groupId)
      : 'groupId' in action
        ? action.groupId
        : null
  const placed = placedGroups(result.draft.setups)
  const after = new Map(placed.map(({ group }) => [group.id, group]))
  const frameOf = new Map(placed.map(({ group, frameId }) => [group.id, frameId]))
  const activeFrame = active ? frameOf.get(active) : undefined
  const losses: Array<Loss> = []
  for (const folder of world.folders) {
    const group = after.get(folder.id)
    // The regions the folder still holds in features other than the one the action makes.
    const kept = new Set(
      group
        ? [
            ...group.features.map((tag) => ({ ref: { tag }, regions: rules.regionsOf(tag) })),
            ...(group.custom ?? []).map((feature, custom) => ({
              ref: { custom },
              regions: feature.regions,
            })),
          ].flatMap(({ ref, regions }) =>
            madeBy(action, folder.id, ref, regions) ? [] : [...regions],
          )
        : [],
    )
    for (const held of folder.held) {
      if (ownOf(action, folder.id, held.ref)) {
        continue
      }
      const lost = held.regions.filter((region) => !kept.has(region))
      if (lost.length > 0) {
        const left = new Set(held.regions.filter((region) => kept.has(region)))
        // What's left is cut into features of the folder's own, each wholly in it.
        const pieces = (group?.custom ?? []).filter(
          (feature, custom) =>
            !madeBy(action, folder.id, { custom }, feature.regions) &&
            feature.regions.length > 0 &&
            feature.regions.every((region) => left.has(region)),
        ).length
        losses.push({
          key: held.key,
          feature: held.label,
          folderId: folder.id,
          folderName: folder.name,
          regions: lost,
          whole: lost.length === held.regions.length,
          pieces,
          otherFrame: frameOf.get(folder.id) !== activeFrame,
        })
      }
    }
  }
  return {
    active: active ?? null,
    after: result.draft,
    losses,
    unignored: result.facts.unmarked.length,
  }
}

/**
 * What Toolpath may make of the feature Create or an edit makes, kept as drawn: where
 * its regions don't all touch, that Toolpath will read it as no feature; nothing where it is exactly
 * one reading from its folder's direction or keeps a type a plan read, nor for any other action.
 */
const madeWords = (
  world: SessionWorld,
  after: Constraints,
  rules: PlanRules,
  action: DraftAction,
): string => {
  if (
    (action.kind !== 'assignRegions' && action.kind !== 'editFeature') ||
    !action.regions.length
  ) {
    return ''
  }
  const folderId = action.kind === 'editFeature' ? (action.into ?? action.groupId) : action.groupId
  const folder = folderOf(world, folderId)
  const made = placedGroups(after.setups)
    .find(({ group }) => group.id === folderId)
    ?.group.custom?.find((feature) => sameSet(feature.regions, action.regions))
  if (!folder || !made || made.featureType) {
    return ''
  }
  if ((rules.readingsFrom?.(folder.direction) ?? []).some((each) => sameSet(each, made.regions))) {
    return ''
  }
  return rules.touching && piecesOf(made.regions, [], rules.touching).length > 1 ? MADE_APART : ''
}

/** A feature being edited: where it is, and where Save puts it. */
export interface Editing {
  folderId: string
  ref: FeatureRef
  key: string
  /** Its regions as the edit began. */
  regions: Array<number>
  label: string
  /** The active folder, facing the same way: a changed feature moves there on Save. */
  into: string
}

/** "Editing <feature>"'s name: with where it moves, edited from another folder. */
export const editingLabel = (editing: Editing, world: SessionWorld): string =>
  editing.into !== editing.folderId
    ? `${editing.label} (from ${folderOf(world, editing.folderId)?.name ?? 'another folder'} · moves here if you change it)`
    : editing.label

/** Save's edit: the feature's regions replaced, moved into the active folder only if changed. */
export const saveActionOf = (editing: Editing, selection: ReadonlyArray<number>): DraftAction => {
  const changed = !sameSet(editing.regions, selection)
  return {
    kind: 'editFeature',
    groupId: editing.folderId,
    feature: editing.ref,
    regions: ascending(selection),
    ...(changed && editing.into !== editing.folderId ? { into: editing.into } : {}),
  }
}

/** The Ignore tray's Confirm label: "Ignore 2 regions", "Stop ignoring 1 region", "Ignore 1 · unignore 1". */
export const ignoreConfirmLabel = (
  selection: ReadonlyArray<number>,
  ignored: ReadonlyArray<number>,
): string => {
  const already = selection.filter((region) => ignored.includes(region)).length
  const fresh = selection.length - already
  if (selection.length === 0) {
    return 'Confirm'
  }
  if (fresh > 0 && already > 0) {
    return `Ignore ${fresh} · unignore ${already}`
  }
  return fresh > 0
    ? `Ignore ${plural(fresh, 'region')}`
    : `Stop ignoring ${plural(already, 'region')}`
}

/** Toolpath Decides' Confirm label: "Leave 3 to Toolpath". */
export const openConfirmLabel = (selection: ReadonlyArray<number>): string =>
  selection.length > 0 ? `Leave ${selection.length} to Toolpath` : 'Confirm'

/** The Ignore tray's Confirm: one edit, regions ignored and those ignored already let go. */
export const ignoreActionOf = (
  selection: ReadonlyArray<number>,
  ignored: ReadonlyArray<number>,
): DraftAction => ({ kind: 'ignoreRegions', ...ignoreSplit(selection, ignored) })

/** An Ignore selection split: regions to ignore, and those ignored already, to let go. */
const ignoreSplit = (
  selection: ReadonlyArray<number>,
  ignored: ReadonlyArray<number>,
): { ignore: Array<number>; unignore: Array<number> } => {
  const already = new Set(ignored)
  return {
    ignore: selection.filter((region) => !already.has(region)),
    unignore: selection.filter((region) => already.has(region)),
  }
}

/**
 * A Z axis picked on the part (spec "Picking a Z axis"): the face's own axis as the viewer read it
 * (a flat face's outward normal or a round face's axis from the end facing the camera), where it
 * came from, and whether Flip reversed it.
 */
export interface AxisPick {
  axis: PlanDirection
  from: 'plane' | 'round'
  flipped: boolean
  region: number
}

/**
 * How the box's Setup Z row reads a pick: by the face it came from — “Perpendicular to Region
 * 42” for a flat one, “Aligned with Region 17” for a round one, “, flipped” once Flip reversed it.
 */
export const pickLabel = (pick: AxisPick): string =>
  `${pick.from === 'plane' ? 'Perpendicular to' : 'Aligned with'} ${regionLabel([pick.region])}${pick.flipped ? ', flipped' : ''}`

/** The direction a pick names: its axis, reversed when flipped. */
export const pickedDirection = (pick: AxisPick): PlanDirection =>
  pick.flipped ? reversed(pick.axis) : pick.axis

/** What's staged: an edit, a selection (Create/Edit or a tray), Adopt's list, a Z axis picked. */
export interface StagedState {
  editing: Editing | null
  selection: ReadonlyArray<number>
  adopt: ReadonlyArray<AdoptItem>
  axis: AxisPick | null
  /** A hole's group being edited: its holes staged out are the selection's. */
  group: GroupEdit | null
}

/** The holes of a group being edited that are staged out: every face of each selected. */
export const groupOut = (
  staged: Pick<StagedState, 'group' | 'selection'>,
): Array<{ tag: string; regions: ReadonlyArray<number> }> =>
  (staged.group?.holes ?? []).filter((hole) =>
    hole.regions.every((region) => staged.selection.includes(region)),
  )

/** Whether something is staged and not yet confirmed. */
export const isStaged = (staged: StagedState): boolean =>
  staged.group !== null ||
  staged.editing !== null ||
  staged.selection.length > 0 ||
  staged.adopt.length > 0 ||
  staged.axis !== null

/**
 * The footer of a Z axis being picked: Add folder, or Set tilt, live once something is
 * picked that no other folder faces.
 */
export const aimFooter = (forTilt: boolean, picked: boolean, taken: string | null): Footer => {
  const label = forTilt ? 'Set tilt' : 'Add folder'
  if (!picked) {
    return { label, live: false, tip: 'Click a flat face or a round one on the part first' }
  }
  if (taken) {
    return { label, live: false, tip: `${taken} already faces this way.` }
  }
  return {
    label,
    live: true,
    tip: forTilt
      ? 'Tilt this folder to the picked direction.'
      : 'Add a folder machined from the picked direction.',
  }
}

/** The one footer of a staging box: Discard and Confirm named for its action. */
export interface Footer {
  label: string
  /** Disabled while nothing is staged, but Editing's, which is always live. */
  live: boolean
  /** Confirm's tooltip: what it does, or why it is off. */
  tip: string
}

const SELECT_FIRST = 'Click regions on the part to select them first'

/** The footer of a box that stages. */
export const footerOf = (
  box:
    | { kind: 'folder'; mode: SelectionMode }
    | { kind: 'tray'; tray: TrayKind }
    | { kind: 'group' },
  staged: StagedState,
  ignored: ReadonlyArray<number>,
): Footer => {
  if (box.kind === 'group') {
    const out = groupOut(staged).length
    return out > 0
      ? {
          label: `Take ${plural(out, 'hole')} out`,
          live: true,
          tip: 'Each a group of its own, left to Toolpath.',
        }
      : {
          label: 'Take holes out',
          live: false,
          tip: 'Click holes of the group on the part, or their chips, first',
        }
  }
  if (box.kind === 'folder' && staged.editing) {
    return staged.selection.length > 0
      ? {
          label: 'Save',
          live: true,
          tip: 'Save the feature with these regions; any taken out are left open.',
        }
      : {
          label: 'Save, removing the feature',
          live: true,
          tip: 'Remove the feature: none of its regions are left.',
        }
  }
  if (box.kind === 'folder' && box.mode === 'adopt') {
    const live = staged.adopt.length > 0
    return {
      label: 'Confirm',
      live,
      tip: live
        ? 'Pin the added features here and take out the struck-through ones.'
        : 'Click features on the part to list them first',
    }
  }
  const live = staged.selection.length > 0
  if (box.kind === 'folder') {
    return {
      label: 'Create feature',
      live,
      tip: live ? 'Make the selected regions one new feature in this folder.' : SELECT_FIRST,
    }
  }
  return box.tray === 'ignore'
    ? {
        label: ignoreConfirmLabel(staged.selection, ignored),
        live,
        tip: live
          ? 'Ignore the selected regions; struck-through ones stop being ignored.'
          : SELECT_FIRST,
      }
    : {
        label: openConfirmLabel(staged.selection),
        live,
        tip: live
          ? 'Leave the selected regions to Toolpath, out of every folder and Ignore.'
          : SELECT_FIRST,
      }
}

/** What the page has up, for Escape. */
export interface EscapeState extends StagedState {
  feature: boolean
  adding: boolean
  open: boolean
}

/**
 * Escape backs out one step: what's staged (an edit — a hole group's too — a selection,
 * Adopt's list) as Discard
 * does, then the feature box, then Add folder, then the open box, back to Inspect. Null with nothing
 * to back out of. The pop-up and menus take Escape first, before the page reads it.
 */
export const escapeStep = (
  state: EscapeState,
): 'group' | 'editing' | 'selection' | 'adopt' | 'axis' | 'feature' | 'adding' | 'close' | null => {
  if (state.axis) {
    return 'axis'
  }
  if (state.group) {
    return 'group'
  }
  if (state.editing) {
    return 'editing'
  }
  if (state.selection.length > 0) {
    return 'selection'
  }
  if (state.adopt.length > 0) {
    return 'adopt'
  }
  if (state.feature) {
    return 'feature'
  }
  if (state.adding) {
    return 'adding'
  }
  return state.open ? 'close' : null
}

/** The box the right column shows: worked out from page state alone. */
type BoxKind =
  | 'prompt'
  | 'feature'
  | 'group'
  | 'part'
  | 'folder'
  | 'tray'
  | 'holes'
  | 'folded'
  | 'aim'

export const boxOf = (state: {
  /** A Z axis being picked: its box, over whatever else is open. */
  aim?: boolean
  /** A hole's group being edited: its editing box, over the feature box it opened from. */
  group?: boolean
  /** The Holes box: under a feature selected from it, as a tray box is. */
  holes?: boolean
  feature: boolean
  folder: { tools: boolean } | null
  tray: TrayKind | null
  part: boolean
  locked: boolean
}): BoxKind => {
  if (state.aim && !state.locked) {
    return 'aim'
  }
  if (state.group && !state.locked) {
    return 'group'
  }
  if (state.feature) {
    return 'feature'
  }
  if (state.folder) {
    return state.folder.tools && !state.locked ? 'folder' : 'folded'
  }
  if (state.tray) {
    return 'tray'
  }
  if (state.holes) {
    return 'holes'
  }
  return state.part ? 'part' : 'prompt'
}

/** The feature box's back link: to the folder, tray or part it replaced; null for none. */
export const backLabel = (state: {
  folderName: string | null
  tray: TrayKind | null
  /** The Holes box, which a group's feature box opened over. */
  holes?: boolean
  part: boolean
}): string | null => {
  const to =
    state.folderName ??
    (state.tray === 'ignore'
      ? 'Ignore'
      : state.tray === 'open'
        ? 'Toolpath Decides'
        : state.holes
          ? 'Holes'
          : state.part
            ? 'Part'
            : null)
  return to ? `‹ ${to}` : null
}

/** The folders holding each region, by id. */
const holdersOf = (world: SessionWorld, region: number): Array<SessionFolder> =>
  world.folders.filter((folder) => folder.held.some((held) => held.regions.includes(region)))

/** Where a feature's regions are now, in words: "Pinned to Folder 2 · from +Z", "Toolpath Decides". */
export const regionStatus = (world: SessionWorld, regions: ReadonlyArray<number>): string => {
  if (regions.length === 0) {
    return 'Toolpath Decides'
  }
  const ignored = new Set(world.ignored)
  const stateOf = (region: number) => {
    const folders = holdersOf(world, region).map((folder) => folder.id)
    return {
      ignored: ignored.has(region),
      folders,
      key: `${ignored.has(region)}|${folders.join(',')}`,
    }
  }
  const states = regions.map(stateOf)
  const first = states[0]!
  if (states.every((state) => state.key === first.key)) {
    if (first.ignored) {
      return 'Ignored'
    }
    if (first.folders.length > 0) {
      return `Pinned to ${first.folders
        .map((id) => {
          const folder = folderOf(world, id)!
          return `${folder.name} · from ${world.directionName(folder.direction)}`
        })
        .join(' and ')}`
    }
    return 'Toolpath Decides'
  }
  const cut = states.filter((state) => !state.ignored && state.folders.length > 0).length
  return `Mixed: ${cut} of ${plural(regions.length, 'region')} cut`
}

/** A Pin to… item: a folder to pin the reading from its direction into, or why there's none. */
export type PinToItem =
  | { kind: 'folder'; folderId: string; label: string; sub: string; tag: string }
  | { kind: 'none'; label: string; sub: string }

/**
 * Pin to…: only folders facing a direction this exact feature is read from, each pinning
 * that reading, and taking over. To cut it from another direction, use Create/Edit.
 */
export const pinToMenu = (
  world: SessionWorld,
  regions: ReadonlyArray<number>,
  noprep: boolean,
): Array<PinToItem> => {
  const exact = world.readings.filter((reading) => sameSet(reading.regions, regions))
  const pinnable = exact.filter((reading) => !reading.unplannable)
  const offered = world.folders.flatMap((folder) => {
    const reading = pinnable.find((each) => sameDirection(each.direction, folder.direction))
    return folder.tools && reading ? [{ folder, reading }] : []
  })
  if (offered.length === 0 && exact.length > 0 && pinnable.length === 0) {
    return [{ kind: 'none', label: 'No tool can cut it', sub: 'nothing to pin' }]
  }
  if (offered.length === 0) {
    const names = [...new Set(pinnable.map((reading) => world.directionName(reading.direction)))]
    return [
      {
        kind: 'none',
        label:
          names.length > 0
            ? `No folder faces ${names.join(' or ')}`
            : 'Not a feature Toolpath read',
        // No Create/Edit to point at without a preparationId.
        sub: noprep ? '' : 'use Create/Edit',
      },
    ]
  }
  return offered.map(({ folder, reading }) => ({
    kind: 'folder',
    folderId: folder.id,
    label: `Pin to ${folder.name}`,
    sub: regions.every((region) => folder.held.some((held) => held.regions.includes(region)))
      ? 'current'
      : `from ${world.directionName(folder.direction)}`,
    tag: reading.key,
  }))
}

/**
 * What Pin to… pins: the reading `tag`, and where it is a hole, the other holes of its group
 * as the folder reads them — those the folder holds already left out.
 */
export const pinToTags = (world: SessionWorld, folderId: string, tag: string): Array<string> => {
  const reading = world.readings.find((each) => each.key === tag)
  if (!reading) {
    return [tag]
  }
  const candidate = fromReading(reading)
  const { group } = withHoleGroup(
    { world, at: { kind: 'folder', id: folderId } },
    candidate,
    candidate.regions,
  )
  const held = folderOf(world, folderId)?.held ?? []
  return [
    tag,
    ...group.flatMap((each) =>
      held.some((own) => sameSet(own.regions, each.regions)) ? [] : [each.key],
    ),
  ]
}

/** A pencil in the feature box: the feature a folder holds, to edit there. */
interface EditPencil {
  folderId: string
  key: string
  ref: FeatureRef
  regions: Array<number>
  /** The feature's own name, for "Editing <feature>". */
  name: string
  label: string
}

/**
 * The feature box's pencils: one per folder holding exactly these regions (a multi-touch feature
 * has one per folder); where none holds them exactly, one per feature they overlap. None for a
 * stale feature.
 */
export const editPencils = (
  world: SessionWorld,
  regions: ReadonlyArray<number>,
): Array<EditPencil> => {
  const holders = world.folders.flatMap((folder) =>
    folder.tools
      ? folder.held
          .filter((held) => !held.stale && held.regions.some((region) => regions.includes(region)))
          .map((held) => ({ folder, held, exact: sameSet(held.regions, regions) }))
      : [],
  )
  const shown = holders.some((each) => each.exact) ? holders.filter((each) => each.exact) : holders
  return shown.map(({ folder, held, exact }) => ({
    folderId: folder.id,
    key: held.key,
    ref: held.ref,
    regions: ascending(held.regions),
    name: held.label,
    label: `Edit in ${folder.name}${exact ? '' : ` · ${held.label}`}`,
  }))
}

/** The directions this exact feature is read from, named: the feature box's Read from. */
export const readFrom = (world: SessionWorld, regions: ReadonlyArray<number>): string => {
  const names = [
    ...new Set(
      world.readings
        .filter((reading) => sameSet(reading.regions, regions))
        .map((reading) => world.directionName(reading.direction)),
    ),
  ]
  return names.length > 0 ? names.join(', ') : '—'
}

/** The regions not open: ignored, or in some folder's feature. */
const notOpen = (world: SessionWorld): Set<number> =>
  new Set([
    ...world.ignored,
    ...world.folders.flatMap((folder) => folder.held.flatMap((held) => held.regions)),
  ])

/** Whether every region is open: in no folder's feature and not ignored. */
export const allOpen = (world: SessionWorld, regions: ReadonlyArray<number>): boolean => {
  const taken = notOpen(world)
  return regions.every((region) => !taken.has(region))
}

/** The feature box's Ignore, or Unignore where every region is ignored already. */
export const ignoreToggleOf = (
  world: SessionWorld,
  regions: ReadonlyArray<number>,
): { label: 'Ignore' | 'Unignore'; action: DraftAction } => {
  const all = regions.every((region) => world.ignored.includes(region))
  return all
    ? { label: 'Unignore', action: { kind: 'ignoreRegions', ignore: [], unignore: [...regions] } }
    : { label: 'Ignore', action: { kind: 'ignoreRegions', ignore: [...regions], unignore: [] } }
}

/** A feature row's multi-touch tag: the other folders holding any of its regions. */
export const alsoPinnedTo = (
  world: SessionWorld,
  folderId: string,
  regions: ReadonlyArray<number>,
): Array<string> =>
  world.folders
    .filter(
      (folder) =>
        folder.id !== folderId &&
        folder.held.some((held) => held.regions.some((region) => regions.includes(region))),
    )
    .map((folder) => folder.name)

/** A pop-up row: the candidate's name, then its regions, direction (Inspect, trays) and folder. */
export const choiceRow = (
  world: SessionWorld,
  candidate: Candidate,
  withDirection: boolean,
): { label: string; sub: string } => {
  const holder = world.folders.find((folder) =>
    folder.held.some((held) => sameSet(held.regions, candidate.regions)),
  )
  return {
    label: candidate.label,
    sub: [
      plural(candidate.regions.length, 'region'),
      withDirection ? `from ${world.directionName(candidate.direction)}` : null,
      holder ? holder.name : null,
    ]
      .filter(Boolean)
      .join(' · '),
  }
}

/**
 * The folded line: "3 axis · From +Z", "… · Analyzing…", "… · Not analyzed", "… · Analysis
 * failed" for a folder the page reads as failed. An analysis asked for and not come back is
 * a direction not analyzed, as the folder's rows say.
 */
export const foldedLine = (
  process: string,
  direction: PlanDirection | null,
  analysis: DirectionAnalysis | 'failed' | undefined,
  directionName: (direction: PlanDirection) => string,
): string =>
  [
    process,
    direction ? `From ${directionName(direction)}` : null,
    analysis === 'analyzing'
      ? 'Analyzing…'
      : analysis === 'unanalyzed'
        ? 'Not analyzed'
        : analysis === 'failed'
          ? 'Analysis failed'
          : null,
  ]
    .filter(Boolean)
    .join(' · ')

/** A direction exactly as sent, as a key: what the page holds each ask and refusal under. */
export const directionKey = (direction: PlanDirection): string =>
  `${direction.x},${direction.y},${direction.z}`

/**
 * Where a folder's direction stands on the page: its features in; on their way; not
 * analyzed, to be asked for; or failed — Toolpath did not analyze it and is not on its way to it.
 */
type DirectionStanding = 'analyzed' | 'analyzing' | 'unanalyzed' | 'failed'

/**
 * A direction's standing, from what the report and the part say of it (`directionAnalysis`) and
 * the page's own ask of it, `held`: none (undefined); its request out (null); or answered pending,
 * the part as the page held it then. That ask still says the direction is on its way while the part
 * is the one it held, or the report the part calls for is not in yet (`reportBehind`).
 *
 * One Toolpath never detected reads as on its way while the report held is behind the part's, or
 * none is held: never failed on a report not read yet.
 */
export const directionStanding = <Part>(
  analysis: DirectionAnalysis,
  held: Part | null | undefined,
  part: Part,
  reportBehind: boolean,
): DirectionStanding => {
  if (analysis === 'analyzed') {
    return 'analyzed'
  }
  const asking = held !== undefined && (held === null || held === part || reportBehind)
  if (analysis === 'analyzing' || (analysis === 'undetected' && reportBehind) || asking) {
    return 'analyzing'
  }
  return analysis === 'undetected' ? 'failed' : 'unanalyzed'
}

/**
 * Whether the report held is behind the one the summary calls for (`reportKey`), or none is held:
 * what it says of the directions may be from before the last analysis settled. Not once that one's
 * read has failed (`failedRead`): the part stays as it was, as it would without it.
 */
export const reportBehindOf = (
  held: { key: string | undefined } | null,
  reportKey: string,
  failedRead: { key: string } | null,
): boolean => held === null || (held.key !== reportKey && failedRead?.key !== reportKey)

/** The session's orange: staged to add or selected. */
export const PICKED_COLOR = 0xf97316
/** Light orange: what a click would take. */
export const HOVER_COLOR = 0xffb066

/** The regions the session paints over the plan's own colours. */
interface SessionPaintInput {
  /** Selected, or staged to add with no folder open: orange. */
  picked: Iterable<number>
  /** Adopt's staged features for the open folder: in its colour, not orange. */
  own?: { regions: Iterable<number>; color: number }
  /** Staged to come out (Adopt removals, regions dropped while editing, unignored): bare. */
  dropping: Iterable<number>
  /** What a click would take, or a row lit: light orange; the pop-up open, its row in orange. */
  hover: Iterable<number>
  choosing: boolean
  /** The selection's colours where a view changes them (DFM's blue); else the oranges. */
  colors?: { picked: number; hover: number }
}

/**
 * The session's paint, over the plan's: fills for the regions it touches, and the set of
 * those regions, whose plan paint and hatch give way — a region staged to come out goes bare.
 */
export const sessionPaint = ({
  picked,
  own,
  dropping,
  hover,
  choosing,
  colors,
}: SessionPaintInput): {
  touched: Set<number>
  fills: Array<{ region: number; color: number; weight: number }>
} => {
  const pickedColor = colors?.picked ?? PICKED_COLOR
  const hoverColor = colors?.hover ?? HOVER_COLOR
  const pickedSet = new Set(picked)
  const ownSet = new Set(own?.regions ?? [])
  const hoverSet = new Set(hover)
  const touched = new Set([...pickedSet, ...ownSet, ...hoverSet, ...dropping])
  const fills: Array<{ region: number; color: number; weight: number }> = []
  for (const region of touched) {
    if (hoverSet.has(region)) {
      fills.push(
        choosing
          ? { region, color: pickedColor, weight: 0.9 }
          : { region, color: hoverColor, weight: 0.6 },
      )
    } else if (pickedSet.has(region)) {
      fills.push({ region, color: pickedColor, weight: 0.85 })
    } else if (own && ownSet.has(region)) {
      fills.push({ region, color: own.color, weight: 0.85 })
    }
  }
  return { touched, fills }
}

/**
 * A tray's regions as the session paints them: Toolpath Decides, every open region and those
 * staged to join it; Ignore, every ignored region and those staged to join, but those
 * staged to stop being ignored, which go bare — as Confirm splits them (`ignoreSplit`).
 */
export const trayPaint = (
  tray: TrayKind,
  selection: ReadonlyArray<number>,
  open: ReadonlyArray<number>,
  ignored: ReadonlyArray<number>,
): { picked: Array<number>; dropping: Array<number> } => {
  if (tray === 'open') {
    return { picked: [...open, ...selection], dropping: [] }
  }
  const { ignore, unignore } = ignoreSplit(selection, ignored)
  const stopping = new Set(unignore)
  return {
    picked: [...ignored.filter((region) => !stopping.has(region)), ...ignore],
    dropping: unignore,
  }
}
