import { type DraftSetup, type PlanDirection, sameDirection } from '@toolpath/plan'
import { formatLength, type Units } from '@toolpath/quoting/units'

import { type RowSetup, rowSetupFrom } from '../quoting/plan/row-colors'
import type { PlanFolder } from './holds'

/*
  The Review step's operations, laid out as the estimate prototype's View program lists them: each
  setup of Toolpath's plan as its folder and the operations in it — a 3+2 setup's frames each a
  folder under the setup's (`planFoldersOf`: its operations by the direction each points from), as
  quoting's Results tree lists a setup's frames — named as quoting's estimate
  names its lines (`estimate/adapter.ts`, `estimate/tool-format.ts`) — a setup
  "Setup 2", an operation by its pass ("Adaptive Rough"), its tool by number, type and diameter
  ("@st-01 · Flat endmill · Ø6.35 mm"), or a shop library's tool by its own name. Times and
  toolpaths come once the plan's toolpaths are calculated (Confirm plan): `PlanToolpaths`.
  Each can be unticked to keep it out of Fusion (`leaveOutOf`): the Engine still calculates it.
  Not quoting's module: the estimate builds these as priced lines from its server's response.
*/

/** The parts of an Engine plan this reads; the rest of the plan is not typed here. */
interface PlanTool {
  kind?: string
  name?: string
  diameter?: number
}
interface PlanAction {
  idx: number
  /** The direction its tool points from: in a 3+2 setup, one of its frames' (Engine API 1.53). */
  direction?: PlanDirection | null
  intent?: string
  planCase?: string
  toolName?: string
  toolKey?: string
  tool?: PlanTool
  featureTags?: ReadonlyArray<string>
}
interface PlanSetup {
  idx: number
  direction?: PlanDirection | null
  /** The place of the setup Toolpath was told it is planned from; absent for one it added. */
  statedSetup?: number | null
  actions: ReadonlyArray<PlanAction>
}
interface PlanToolEntry {
  source?: { kind?: string }
  assembly?: { number?: number; tool?: { name?: string } }
  outsideCrib?: unknown
}
export interface PlanForOperations {
  setups: ReadonlyArray<PlanSetup>
  tools?: Record<string, PlanToolEntry>
}

export interface OperationRow {
  key: string
  /** Its place among its setup's operations: how the CAM export knows it. */
  place: number
  /** The pass, humanized: `AdaptiveRough` → "Adaptive Rough". */
  name: string
  /** Its tool's number ("@st-01", "T9"); null for none. */
  number: string | null
  /** Its tool as the estimate names it, past the number; null for none. */
  tool: string | null
  /** The features it cuts, by tag. */
  featureTags: ReadonlyArray<string>
  /** Its machining time, s; null before toolpaths are calculated. */
  seconds: number | null
  /** Its toolpath's file in the plan's `toolpaths` folder; null for none (yet). */
  toolpathFile: string | null
}

/** What the add-in keeps of a plan's toolpaths (`toolpaths.json`, `engine_jobs.keep_toolpaths`). */
export interface PlanToolpaths {
  setups: ReadonlyArray<{
    idx: number
    actions: ReadonlyArray<{ idx: number; machiningTime?: number | null; file?: string | null }>
  }>
}

export interface SetupOperations {
  /** `setup:<idx>`; a 3+2 setup's frame `setup:<idx>:<its place among the setup's frames>`. */
  key: string
  /** The setup's index in the plan, and in its CAM export. */
  setup: number
  /** Its folder's name: its setup's, a frame's ("Frame 2"), or "Setup N" for one Toolpath added. */
  name: string
  /**
   * The draft's setup it is of (`PlanFolder.from`), its colour read from it (`rowColorReader`);
   * null for a setup Toolpath added.
   */
  of: string | null
  direction: PlanDirection | null
  /**
   * `+Z`, `−X` where it faces an axis, else "Tilted" (View program's `directionLabel`); none for a
   * frame, as quoting's Results tree gives a frame's row none.
   */
  badge: string | null
  /**
   * The 3+2 setup it is a frame of, listed over its frames: keyed by its place in the plan
   * (`hold:<idx>`, as quoting's estimate keys a hold), named for it, held in its own direction.
   * Null for a folder of its own.
   */
  hold: { key: string; name: string; direction: PlanDirection } | null
  operations: Array<OperationRow>
  /** Its operations' time, s; null before toolpaths are calculated. */
  seconds: number | null
}

/** `+Z`, `−X`: the axis a direction faces, where it faces one; else "Tilted". */
export const directionLabel = (direction: PlanDirection | null): string | null => {
  if (!direction) {
    return null
  }
  const axes = [
    ['X', direction.x],
    ['Y', direction.y],
    ['Z', direction.z],
  ] as const
  const [axis, value] = axes.reduce((best, each) =>
    Math.abs(each[1]) > Math.abs(best[1]) ? each : best,
  )
  return Math.abs(value) > 0.999 ? `${value > 0 ? '+' : '−'}${axis}` : 'Tilted'
}

/** `WholePartRoughing` → "Whole Part Roughing" (the estimate's `humanize`). */
export const humanizePass = (pass: string): string =>
  pass
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()

/** `FlatEndmill` → "Flat endmill" (the estimate's `humanizeKind`). */
const humanizeKind = (kind: string): string => {
  const spaced = kind.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

const toolKeyOf = (action: PlanAction): string => action.toolKey ?? action.toolName ?? ''

const isLibraryTool = (entry: PlanToolEntry | undefined): boolean =>
  entry?.source?.kind === 'fusion'

/**
 * A number for every tool, in the order tools are first used (the estimate's `numberTools`): `@lt-`
 * for a shop library's, `@st-` for one Toolpath made, in one sequence; a library tool its library
 * numbers, with a number no other library tool in the plan has, goes by it (`T9`).
 */
export const numberTools = (plan: PlanForOperations): Map<string, string> => {
  const used: Array<string> = []
  for (const setup of plan.setups) {
    for (const action of setup.actions) {
      const key = toolKeyOf(action)
      if (key && !used.includes(key)) {
        used.push(key)
      }
    }
  }
  const ownNumber = (key: string): number | null => {
    const entry = plan.tools?.[key]
    const number = isLibraryTool(entry) ? entry?.assembly?.number : undefined
    return number !== undefined && Number.isSafeInteger(number) && number >= 0 ? number : null
  }
  const owners = new Map<number, number>()
  used.forEach((key) => {
    const own = ownNumber(key)
    if (own !== null) {
      owners.set(own, (owners.get(own) ?? 0) + 1)
    }
  })
  return new Map(
    used.map((key, at) => {
      const own = ownNumber(key)
      const prefix = isLibraryTool(plan.tools?.[key]) ? 'lt' : 'st'
      return [
        key,
        own !== null && owners.get(own) === 1
          ? `T${own}`
          : `@${prefix}-${String(at + 1).padStart(2, '0')}`,
      ]
    }),
  )
}

/** Each calculated action of `toolpaths`, by `<setup idx>:<action idx>`; none for no toolpaths. */
export const toolpathActionsByKey = <A extends { idx: number }>(
  toolpaths: { setups: ReadonlyArray<{ idx: number; actions: ReadonlyArray<A> }> } | null,
): Map<string, A> =>
  new Map(
    (toolpaths?.setups ?? []).flatMap((setup) =>
      setup.actions.map((action) => [`${setup.idx}:${action.idx}`, action] as const),
    ),
  )

/**
 * Each setup and its operations, in the plan's order; a setup named for its folder (`folders`, by
 * its place in the plan: `planFoldersOf`), a 3+2 setup's operations in a folder per frame under it.
 */
export const operationsOf = (
  plan: PlanForOperations,
  units: Units,
  folders: ReadonlyArray<PlanFolder> = [],
  toolpaths: PlanToolpaths | null = null,
): Array<SetupOperations> => {
  const numbers = numberTools(plan)
  const calculated = toolpathActionsByKey(toolpaths)
  const operationOf =
    (setup: PlanSetup) =>
    (action: PlanAction, place: number): OperationRow => {
      const key = toolKeyOf(action)
      const entry = plan.tools?.[key]
      const tool = action.tool
      const described = isLibraryTool(entry)
        ? (tool?.name ?? entry?.assembly?.tool?.name ?? action.toolName ?? null)
        : tool?.kind && tool.diameter !== undefined
          ? `${humanizeKind(tool.kind)} · Ø${formatLength(tool.diameter, units)}`
          : (action.toolName ?? null)
      const outside = entry?.outsideCrib ? 'outside tool library' : null
      const toolpath = calculated.get(`${setup.idx}:${action.idx}`)
      return {
        key: `action:${setup.idx}:${place}`,
        place,
        name: humanizePass(action.planCase || action.intent || 'Operation'),
        number: numbers.get(key) ?? null,
        tool: [described, outside].filter(Boolean).join(' · ') || null,
        featureTags: action.featureTags ?? [],
        seconds: typeof toolpath?.machiningTime === 'number' ? toolpath.machiningTime : null,
        toolpathFile: toolpath?.file ?? null,
      }
    }
  const rows = plan.setups.flatMap((setup, at): Array<Omit<SetupOperations, 'seconds'>> => {
    const folder = folders[at]
    const operations = setup.actions.map(operationOf(setup))
    const direction = setup.direction ?? null
    const of = folder?.from?.id ?? null
    if (!folder?.frames) {
      return [
        {
          key: `setup:${setup.idx}`,
          setup: setup.idx,
          name: folder?.name ?? `Setup ${setup.idx + 1}`,
          of,
          direction,
          badge: directionLabel(direction),
          hold: null,
          operations,
        },
      ]
    }
    const hold = {
      key: `hold:${setup.idx}`,
      name: folder.name,
      direction: folder.from?.direction ?? direction ?? folder.frames[0]!.direction,
    }
    return folder.frames.map((frame, k) => ({
      key: `setup:${setup.idx}:${k}`,
      setup: setup.idx,
      name: frame.name,
      of,
      direction: frame.direction,
      badge: null,
      hold,
      operations: frame.places.map((place) => operations[place]!),
    }))
  })
  return rows.map((setup) => ({
    ...setup,
    seconds: setup.operations.some((operation) => operation.seconds !== null)
      ? setup.operations.reduce((sum, operation) => sum + (operation.seconds ?? 0), 0)
      : null,
  }))
}

/** How many of a setup's operations are ticked: all, some or none. */
export const ticksOf = (
  setup: SetupOperations,
  unticked: ReadonlySet<string>,
): 'all' | 'some' | 'none' => {
  const off = setup.operations.filter((operation) => unticked.has(operation.key)).length
  return off === 0 ? 'all' : off === setup.operations.length ? 'none' : 'some'
}

/** The operations unticked, as the load takes them: `[setup, place]`, in the plan's order. */
export const leaveOutOf = (
  setups: ReadonlyArray<SetupOperations>,
  unticked: ReadonlySet<string>,
): Array<[number, number]> =>
  setups.flatMap((setup) =>
    setup.operations
      .filter((operation) => unticked.has(operation.key))
      .map((operation): [number, number] => [setup.setup, operation.place]),
  )

/**
 * The draft's setups as Review colours its folders (`rowColorReader`): each as Plan Part colours
 * its rows (`rowSetupFrom`), and a 3+2 setup with the ways Toolpath tilted it to that it has no
 * frame for (`tilted`), each then a frame's colour of its own after every row Plan Part states, as
 * quoting's Review colours them.
 */
export const reviewRowSetups = (
  setups: ReadonlyArray<DraftSetup>,
  folders: ReadonlyArray<Pick<SetupOperations, 'of' | 'hold' | 'direction'>>,
): Array<RowSetup> =>
  setups.map((setup) => {
    const row = rowSetupFrom(setup)
    const tilted: Array<PlanDirection> = []
    for (const folder of folders) {
      const way = folder.direction
      if (
        folder.of === setup.id &&
        folder.hold &&
        way &&
        !sameDirection(way, setup.direction) &&
        ![...row.frames, ...tilted].some((each) => sameDirection(each, way))
      ) {
        tilted.push(way)
      }
    }
    return tilted.length > 0 ? { ...row, tilted } : row
  })
