import type { RotatingToolAssembly } from '@toolpath/tool-support'

import type { FeedSpeed, PlanSetup, SyntheticTool } from '../../quoting/estimate/adapter'
import type { ResolvedLine } from '../../quoting/estimate/types'
import { type SetupOperations, toolpathActionsByKey } from '../operations'

/*
  View program's lines, from the plan and its toolpaths as the add-in keeps them (`plan.json`,
  `toolpaths.json`), in the shape the ported View program files read: quoting's `ResolvedLine`.
  Quoting's estimate builds them from its server's response (`estimate/adapter.ts`,
  `toBaselineLines`): a folder line per setup (`setup:N`), and under it an action line per
  operation, in the plan's order, carrying what the panels read in its `metadata` — the Engine's
  action id, its place ("Setup 2 · Operation 3"), its tool and number (`@st-01`, `T9`, numbered by
  `operationsOf`), its feeds and speeds, its times and lengths, the features it cuts. A 3+2
  setup's frames are folders under its own line (`hold:N`), as the estimate puts a hold's setups
  under it, each listing the operations cut from its direction; the player still takes the setup's
  operations in machining order.

  What is the estimate's alone is left neutral: no rates, prices or totals (every `total` is 0, no
  patches). An operation unticked (not to load into Fusion) is a disabled line, as an operation of
  a folder unticked on the Estimate is in View program: listed dimmed, hatched on the
  timeline, left out of the folder's and the cycle's time, passed over by the steps and Play. A
  folder is disabled when none of its operations is ticked, a 3+2 setup when none of its frames'
  is.

  The keys are the Review list's (`operationsOf`): `setup:<setup idx>` (a frame's
  `setup:<setup idx>:<frame>`) and `action:<setup idx>:<place>`, so a tick is the same key either way. (Quoting keys an action by
  its `idx`; the add-in by its place in its setup, which is what Load in Fusion leaves out by.)
*/

/** The parts of an Engine plan this reads. */
interface PlanTool {
  key?: string
  kind?: string
  name?: string
  diameter?: number
  fluteLength?: number
  fluteCount?: number
  stickout?: number
  cornerRadius?: number
  roundingRadius?: number
  tipAngleDeg?: number
  threadPitch?: number
  undercutReach?: number
}
interface PlanAction {
  actionId?: string
  idx: number
  intent?: string
  planCase?: string
  toolName?: string
  toolKey?: string
  tool?: PlanTool
  feedSpeed?: FeedSpeed | null
  featureTags?: ReadonlyArray<string>
}
interface PlanToolEntry {
  source?: { kind?: string; toolLibraryId?: string }
  assembly?: RotatingToolAssembly
  outsideCrib?: unknown
}
export interface ProgramPlanInput {
  setups: ReadonlyArray<{
    idx: number
    direction?: { x: number; y: number; z: number } | null
    unmachined?: ReadonlyArray<string>
    actions: ReadonlyArray<PlanAction>
  }>
  tools?: Record<string, PlanToolEntry>
  toolLibraries?: ReadonlyArray<{ toolLibraryId?: string }>
}

/** An action as the toolpaths response reports it (`toolpaths.json`), its URLs stripped. */
export interface ToolpathAction {
  actionId?: string
  idx: number
  machiningTime?: number | null
  cuttingLength?: number | null
  pathLength?: number | null
  empty?: boolean
  refusedReason?: string | null
  file?: string | null
}
export interface ProgramToolpaths {
  setups: ReadonlyArray<{ idx: number; actions: ReadonlyArray<ToolpathAction> }>
}

interface ProgramLines {
  /** The folders and their operations, in the plan's order. */
  lines: Array<ResolvedLine>
  /** The plan's setups as playback reads them (`machiningOrder`, `actionDirection`). */
  setups: Array<PlanSetup>
  /** Each action's toolpath file, by Engine id: null for one with none (refused, empty). */
  files: ReadonlyMap<string, string | null>
}

/** What quoting's server names a library it has no record of (`UNKNOWN_LIBRARY`). */
export const UNKNOWN_LIBRARY = 'Uploaded library'

/** A line's pricing, none: the estimate's alone (a fresh one per line, as a line's arrays are its own). */
const neutral = (): Pick<
  ResolvedLine,
  | 'quantity'
  | 'ratePerHour'
  | 'unitPrice'
  | 'valueMode'
  | 'totalScope'
  | 'patch'
  | 'overriddenFields'
  | 'total'
  | 'isUserCreated'
> => ({
  quantity: 1,
  ratePerHour: null,
  unitPrice: null,
  valueMode: 'duration',
  totalScope: 'perPart',
  patch: {},
  overriddenFields: [],
  total: 0,
  isUserCreated: false,
})

/**
 * Whether an action swaps the tool: a setup's first always (none carried from the frame before
 * in a 3+2 setup, as the estimate carries one through a hold), then on a new tool.
 */
const changesTool = (actions: ReadonlyArray<PlanAction>, position: number): boolean =>
  position === 0 || actions[position - 1]?.toolName !== actions[position]?.toolName

/**
 * The kernel's tool for an action, as quoting's server caches it: the action's own summary, with
 * the plan's statement of its assembly, the library it came from (a Fusion library's tool: its name
 * by the plan's library order, `libraryNames` being the crib's Fusion libraries in the crib's
 * order), and whether it was made past the crib.
 */
export const toolOf = (
  action: PlanAction,
  plan: ProgramPlanInput,
  libraryNames: ReadonlyArray<string>,
): SyntheticTool | null => {
  const tool = action.tool
  if (
    !tool ||
    tool.kind === undefined ||
    tool.diameter === undefined ||
    tool.fluteLength === undefined
  ) {
    return null
  }
  const key = tool.key ?? action.toolKey ?? action.toolName ?? ''
  const entry = plan.tools?.[action.toolKey ?? key]
  const libraryAt =
    entry?.source?.kind === 'fusion'
      ? (plan.toolLibraries ?? []).findIndex(
          (library) => library.toolLibraryId === entry.source?.toolLibraryId,
        )
      : -1
  const reasons = (entry?.outsideCrib as { reasons?: unknown } | undefined)?.reasons
  return {
    ...tool,
    key,
    kind: tool.kind,
    name: tool.name ?? action.toolName ?? 'Tool',
    diameter: tool.diameter,
    fluteLength: tool.fluteLength,
    ...(entry?.assembly ? { assembly: entry.assembly } : {}),
    ...(entry?.source?.kind === 'fusion'
      ? { library: { name: libraryNames[libraryAt] ?? UNKNOWN_LIBRARY, version: null } }
      : {}),
    ...(entry?.outsideCrib
      ? {
          outsideCrib: {
            reasons: Array.isArray(reasons)
              ? reasons.filter((r): r is string => typeof r === 'string')
              : [],
          },
        }
      : {}),
  }
}

/**
 * A 3+2 setup's line, over its frames' folder lines as quoting's estimate puts a hold over its
 * setups' (`hold:<setup idx>`): held in its own direction, its time its frames', loaded while any
 * of them is.
 */
const holdLine = (
  hold: NonNullable<SetupOperations['hold']>,
  frames: ReadonlyArray<ResolvedLine>,
): ResolvedLine => ({
  ...neutral(),
  sourceKey: hold.key,
  type: 'setup',
  enabled: frames.length === 0 || frames.some((frame) => frame.enabled),
  name: hold.name,
  durationSeconds: frames.some((frame) => frame.durationSeconds !== null)
    ? frames.reduce((sum, frame) => sum + (frame.durationSeconds ?? 0), 0)
    : null,
  sortOrder: 10 + Number(hold.key.slice('hold:'.length)) * 100 - 1,
  parentSourceKey: 'group:machining',
  metadata: { direction: hold.direction },
})

/** View program's lines for the Review list's setups (`operationsOf`), ticks as they stand. */
export const programLines = (
  operations: ReadonlyArray<SetupOperations>,
  plan: ProgramPlanInput,
  toolpaths: ProgramToolpaths | null,
  unticked: ReadonlySet<string>,
  libraryNames: ReadonlyArray<string> = [],
): ProgramLines => {
  const lines: Array<ResolvedLine> = []
  const setups: Array<PlanSetup> = []
  const files = new Map<string, string | null>()
  const calculated = toolpathActionsByKey(toolpaths)
  /**
   * What each of the plan's setups plays, by its idx, each action at its place: a 3+2 setup's frames
   * list its actions apart, and the player takes them in machining order.
   */
  const playedBy = new Map<number, Map<number, PlanSetup['actions'][number]>>()
  /** Each 3+2 setup's line, by its key: where it goes in `lines`, and its frames' folder lines. */
  const holds = new Map<
    string,
    { at: number; hold: NonNullable<SetupOperations['hold']>; frames: Array<ResolvedLine> }
  >()
  for (const folder of operations) {
    if (folder.hold && !holds.has(folder.hold.key)) {
      // Its place, before its first frame; made again once its frames are known.
      holds.set(folder.hold.key, { at: lines.length, hold: folder.hold, frames: [] })
      lines.push(holdLine(folder.hold, []))
    }
    const planSetup = plan.setups.find((setup) => setup.idx === folder.setup)
    const actions = planSetup?.actions ?? []
    const ops: Array<ResolvedLine> = []
    const played = playedBy.get(folder.setup) ?? new Map<number, PlanSetup['actions'][number]>()
    playedBy.set(folder.setup, played)
    folder.operations.forEach((operation) => {
      const action = actions[operation.place]
      const path = action ? calculated.get(`${folder.setup}:${action.idx}`) : undefined
      const actionId = action?.actionId ?? path?.actionId ?? `${folder.setup}:${operation.place}`
      const machiningTime = typeof path?.machiningTime === 'number' ? path.machiningTime : null
      const file = path && !path.empty && !path.refusedReason ? (path.file ?? null) : null
      files.set(actionId, file)
      played.set(operation.place, {
        actionId,
        idx: action?.idx ?? operation.place,
        toolName: action?.toolName ?? '',
        machiningTime,
      })
      ops.push({
        ...neutral(),
        sourceKey: operation.key,
        type: 'action',
        enabled: !unticked.has(operation.key),
        name: operation.name,
        durationSeconds: operation.seconds,
        sortOrder: 10 + folder.setup * 100 + operation.place + 1,
        parentSourceKey: folder.key,
        metadata: {
          actionId,
          setupNumber: folder.setup + 1,
          operationNumber: operation.place + 1,
          toolChange: changesTool(actions, operation.place),
          toolName: action?.toolName ?? null,
          toolNumber: operation.number,
          tool: action ? toolOf(action, plan, libraryNames) : null,
          feedSpeed: action?.feedSpeed ?? null,
          planCase: action?.planCase || action?.intent || 'Operation',
          machiningTime,
          cuttingLength: path?.cuttingLength ?? null,
          pathLength: path?.pathLength ?? null,
          featureTags: [...operation.featureTags],
          calculated: machiningTime !== null,
          refusedReason: path?.refusedReason ?? null,
        },
      })
    })
    const enabled = ops.filter((op) => op.enabled)
    const timed = ops.some((op) => op.durationSeconds !== null)
    const line: ResolvedLine = {
      ...neutral(),
      sourceKey: folder.key,
      type: 'setup',
      enabled: ops.length === 0 || enabled.length > 0,
      name: folder.name,
      durationSeconds: timed
        ? enabled.reduce((sum, op) => sum + (op.durationSeconds ?? 0), 0)
        : null,
      sortOrder: 10 + folder.setup * 100,
      parentSourceKey: folder.hold?.key ?? 'group:machining',
      metadata: {
        ...(folder.direction ? { direction: folder.direction } : {}),
        ...(planSetup?.unmachined?.length ? { unmachined: [...planSetup.unmachined] } : {}),
      },
    }
    lines.push(line, ...ops)
    if (folder.hold) {
      holds.get(folder.hold.key)!.frames.push(line)
    }
    if (!setups.some((setup) => setup.idx === folder.setup)) {
      // A 3+2 setup is held in its own direction, its frames' folders each in theirs.
      const direction = folder.hold?.direction ?? folder.direction
      setups.push({ idx: folder.setup, actions: [], ...(direction ? { direction } : {}) })
    }
  }
  for (const setup of setups) {
    const played = playedBy.get(setup.idx) ?? new Map()
    setup.actions = [...played.keys()].sort((a, b) => a - b).map((place) => played.get(place)!)
  }
  for (const { at, hold, frames } of holds.values()) {
    lines[at] = holdLine(hold, frames)
  }
  return { lines, setups, files }
}

/** The cycle: what the ticked operations take, s (quoting's `summaryRates(…).machining.seconds`). */
export const cycleSeconds = (lines: ReadonlyArray<ResolvedLine>): number =>
  lines
    .filter((line) => line.type === 'action' && line.enabled)
    .reduce((sum, line) => sum + (line.durationSeconds ?? 0), 0)
