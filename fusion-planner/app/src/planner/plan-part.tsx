import {
  customKey,
  type DraftAction,
  type DraftSetup,
  type DropAt,
  type EnginePlan,
  type FaceDirection,
  featureTypeLabel,
  frameDirectionsOf,
  frameIdOf,
  framesOf,
  type HoleGroup,
  isTagFeature,
  MAX_SETUPS,
  matchDirection,
  nextName,
  planDetails,
  type PlanDirection,
  type PlanSetupView,
  regionsKey,
  sameDirection,
  SETUP_PROCESSES,
  setupReaches,
  staleCustomOf,
  staleThreadsOf,
  type StatedThread,
  statedThreadLookup,
  tagKey,
  tiltOf,
} from '@toolpath/plan'
import { allViews, assignedIn, locate, shownFaces } from '@toolpath/plan/parts'
import { Button, Tooltip } from '@toolpath/ui'
import { directionColor, type PartPick, type RegionHighlight } from '@toolpath/viewer'
import { type FC, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { countedName, holeShapeOf } from '../quoting/common/hole-names'
import { ResizablePanel } from '../quoting/common/resizable-panel'
import { useUnits } from '../quoting/common/units-context'
import type { HoleSplit } from '../quoting/common/hole-splits'
import { directionName } from '../quoting/plan/direction-name'
import { faceHatches, facePaints, holePaints, unreachablePaints } from '../quoting/plan/face-colors'
import type { FaceGraph } from '../quoting/plan/face-path'
import { featureHomes } from '../quoting/plan/dfm-plan'
import { FrameSettings, SetupSettings } from '../quoting/plan/folder-details'
import {
  groupRegions,
  holeIndexOf,
  holesBoxRowsOf,
  placeWithSplits,
  splitNote,
  splitOf,
} from '../quoting/plan/hole-groups'
import { HolesBox, type HolesBoxActions, type HolesBoxView } from '../quoting/plan/holes-box'
import {
  type FolderContext,
  holesRowViewsOf,
  readingFacing,
  readingsByFaces,
  type RowColorOf,
  type ThreadContext,
  threadLockOf,
  threadViewOf,
} from '../quoting/plan/holes-box-view'
import { MayAddSetupsSwitch } from '../quoting/plan/may-add-setups-switch'
import {
  cssColor,
  LEVEL_ICONS,
  type PartGroupRow,
  type PartGroupView,
  type PartTray,
  type PlanEdits,
  PlanTree,
  type RowKey,
} from '../quoting/plan/plan-tree'
import { joinText, regionLabel } from '../quoting/plan/plan-words'
import {
  aimFooter,
  allOpen,
  backLabel,
  boxOf,
  choiceRow,
  editingLabel,
  editPencils,
  footerOf,
  groupOut,
  hoverRegions,
  ignoreToggleOf,
  pickedDirection,
  pickLabel,
  pinToMenu,
  pinToTags,
  readFrom,
  regionStatus,
  sameSet,
  type ClickContext,
  isStaged,
  type SessionFrame,
  type SessionWorld,
  sessionPaint,
  type TrayKind,
  trayPaint,
  unreachableRegions,
} from '../quoting/plan/region-session'
import { customView } from '../quoting/plan/region-view'
import { planForFeatures, plannedForFolders } from './auto-plan'
import { confirmThenClose } from './folder-confirm'
import {
  AimBox,
  ChoicePopup,
  FeatureBox,
  type FeatureBoxView,
  FolderCard,
  GroupEditBox,
  type GroupEditView,
  TrayBox,
} from '../quoting/plan/right-column'
import { treeSelectionOf } from '../quoting/plan/selection'
import { HOLES, levelOf, MARK_DONE, OPEN_REGIONS, PART_ROW } from '../quoting/plan/tree-rows'
import type { Carried } from '../quoting/plan/use-folder-drag'
import { planDrop } from './plan-drop'
import { useRegionSession } from '../quoting/plan/use-region-session'
import { useSelection } from '../quoting/plan/use-selection'
import {
  selectionColorsOf,
  selectionTheme,
  useViewMode,
  viewModesOf,
} from '../quoting/plan/view-mode'
import { ViewModeToggle } from '../quoting/plan/view-mode-toggle'
import { UNANALYZED_ARROW_COLOR } from '../quoting/viewer/plan-arrows'
import { DEFAULT_MACHINE } from './engine-defaults'
import type { PartInputs } from './part-inputs'
import { addFolderBlocked } from './settings'
import { LEFT_COLUMN } from './left-column'
import { RIGHT_COLUMN, RightColumnFrame } from './right-column-frame'
import { PlanViewer } from './plan-viewer'
import type { LocalDraft } from './use-local-draft'

/*
  Plan Part in the add-in: quoting's page (`public-apps/quoting/src/plan/part-plan.tsx`) recomposed
  from its ported parts for one part, with no server, estimate or assembly. The tree of setups —
  each 3+2 setup with its frames — and the part's trays on the left; the part in the middle,
  painted by direction or by what is selected, every click read by the region session (Adopt,
  Create/Edit, Take over / Keep both, the trays); one box at a time on the right — a setup's or a
  frame's card, a tray, a feature, a Z axis being picked, the Holes box (every hole, a row per group
  of identical holes, with its setup and thread).

  Every setup is on the add-in's one machine and Settings' crib; a setup's card sets its
  workholding and Process Type. A 3+2 setup's frames are added by picking their Tool Z on the part
  (Add frame), by Adopt from a direction it reaches, or by dropping a setup on it — not by
  quoting's Add frames box, nor its tilt directions' features: it cuts from the part's analyzed
  directions only.

  Not yet here: directions not analyzed yet (a new setup must face a direction Toolpath has
  analyzed), colours chosen per setup, drawing a hole group alone, DFM.
*/

/** A direction's colour, as the viewer numbers directions; grey for one not analyzed. */
const colorOfIndex = (index: number): number =>
  index >= 0 ? directionColor(index) : UNANALYZED_ARROW_COLOR
const colorOf = (orientation: FaceDirection): number => colorOfIndex(orientation.directionIndex)

/**
 * The first way a setup or frame cuts from: its own, or — a 3+2 setup, whose rows are its
 * frames' — its first frame's.
 */
const firstWay = (view: PlanSetupView | null | undefined): FaceDirection | undefined =>
  view ? (view.orientations[0] ?? view.frames[0]?.orientations[0]) : undefined

/** A setup's or frame's colour, as its row and dot draw it: its direction's. */
const rowColorOf: RowColorOf = (view) => {
  const way = view.orientations[0]
  return way ? colorOf(way) : null
}

/** A 3+2 setup's frame facing a direction, by name ("Frame 2"), or null: where its features are. */
const frameNameIn = (setup: DraftSetup, direction: PlanDirection): string | null =>
  framesOf(setup).find((frame) => sameDirection(frame.direction, direction))?.name ?? null

/** How long a refusal stays by the pointer. */
const FLASH_MS = 2600

/** The Holes box's rows the part paints, by group key. */
interface HoleFocus {
  hover: string | null
  open: ReadonlySet<string>
  isolated: string | null
  /** A row opened from the part, to scroll to: its key, and when, so the same one scrolls again. */
  reveal?: { key: string; at: number }
}
const NO_HOLE_FOCUS: HoleFocus = { hover: null, open: new Set(), isolated: null }
/** The holes' paint while the Holes box is open: the selection's teal. */
const HOLES_TEAL = selectionColorsOf('dfm')!.picked
/** Said where holes can't be taken out of a group: splits are kept by the analysis that read them. */
const NO_ANALYSIS_TO_SPLIT = 'Holes can be taken out of a group once the part is analyzed.'

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** Keep the same list while its contents are the same, so the viewer isn't redrawn for nothing. */
const useSameList = <T,>(list: ReadonlyArray<T>): ReadonlyArray<T> => {
  const kept = useRef(list)
  const key = JSON.stringify(list)
  const keptKey = useRef(key)
  if (keptKey.current !== key) {
    keptKey.current = key
    kept.current = list
  }
  return kept.current
}

export interface PlanPartProps {
  name: string
  report: Record<string, unknown>
  inputs: PartInputs
  enginePlan: EnginePlan | null
  /**
   * Toolpath's own plan, made with nothing stated (`auto-plan.ts`): what Auto plan and Auto folders
   * build the draft from; null until it is made.
   */
  autoPlan: EnginePlan | null
  /**
   * Going into the user's Fusion setups: `autoPlan` is Toolpath's plan for them, and their folders,
   * while still empty, are filled from it as Plan opens.
   */
  fillFolders?: boolean
  planIsOfSaved: boolean
  draft: LocalDraft
  /** Which faces touch which, once the part's mesh is in. */
  faceGraph: FaceGraph | null
  onFaceGraph: (graph: FaceGraph) => void
  /** Under the tree: the plan's state, or a job's. */
  status: React.ReactNode
}

export const PlanPart: FC<PlanPartProps> = ({
  name,
  report,
  inputs,
  enginePlan,
  autoPlan,
  fillFolders = false,
  planIsOfSaved,
  draft: local,
  faceGraph,
  onFaceGraph,
  status,
}) => {
  const { model, rules, featureOf, isTrimmed } = inputs
  const draft = local.draft
  const editPlan = local.editPlan
  const { units } = useUnits()

  // --- what is open --------------------------------------------------------------------------
  const [openId, setOpenIdState] = useState<string>(PART_ROW)
  const [picked, setPicked] = useState<ReadonlySet<RowKey>>(new Set())
  const [aiming, setAiming] = useState(false)
  /** A Z axis picked for a new frame of this 3+2 setup (Add frame); null for a new setup's. */
  const [aimFrameOf, setAimFrameOf] = useState<string | null>(null)
  const [hovered, setHovered] = useState<PartPick | null>(null)
  const [shiftHeld, setShiftHeld] = useState(false)
  const [altHeld, setAltHeld] = useState(false)
  const [flash, setFlash] = useState<{
    text: string
    at: { x: number; y: number } | null
    key: number
  } | null>(null)
  const [rightWidth, setRightWidth] = useState<number>(RIGHT_COLUMN.defaultWidth)
  const pointer = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const down = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY }
    }
    const keys = (event: KeyboardEvent) => {
      setShiftHeld(event.shiftKey)
      setAltHeld(event.altKey)
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('keydown', keys)
    window.addEventListener('keyup', keys)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('keydown', keys)
      window.removeEventListener('keyup', keys)
    }
  }, [])
  useEffect(() => {
    if (!flash) {
      return
    }
    const timer = setTimeout(() => setFlash(null), FLASH_MS)
    return () => clearTimeout(timer)
  }, [flash])
  /** How many refusals have been said: what tells a Confirm that went through from one refused. */
  const refusals = useRef(0)
  const refuse = useCallback((text: string) => {
    refusals.current += 1
    setFlash({ text, at: pointer.current, key: Date.now() })
  }, [])

  // --- the plan as the views read it ----------------------------------------------------------
  const shown = useMemo(() => customView(draft, model.features), [draft, model.features])
  const page = useMemo(
    () =>
      planDetails({
        draft: shown.draft,
        saved: { ...customView(local.savedDraft, []).draft!, changed: !planIsOfSaved },
        plan: enginePlan,
        part: inputs.planPart,
        analysis: {
          regions: model.regions,
          features: shown.features,
          kernelVersion: model.kernelVersion,
          directions: inputs.directions,
        },
        planIsOfSaved,
      }),
    [shown, local.savedDraft, planIsOfSaved, enginePlan, inputs, model],
  )
  // Toolpath's own plan as setups to state, for Auto plan and Auto folders: read as the plan of a
  // draft with nothing in it, whatever the draft holds now.
  const autoSetups = useMemo(() => {
    if (!autoPlan) {
      return []
    }
    const nothing = customView(
      {
        ...local.savedDraft,
        setups: [],
        done: [],
        threads: [],
        mayAddSetups: true,
        holeSplits: [],
      },
      [],
    ).draft!
    return planDetails({
      draft: nothing,
      saved: { ...nothing, changed: false },
      plan: autoPlan,
      part: inputs.planPart,
      analysis: {
        regions: model.regions,
        features: model.features,
        kernelVersion: model.kernelVersion,
        directions: inputs.directions,
      },
      planIsOfSaved: true,
    }).results.setups
  }, [autoPlan, local.savedDraft, inputs, model])
  const setups = page.constraints.setups
  // Every row of the tree, in tree order, and those that hold features from one direction: the
  // frames, and each 3 axis setup.
  const folders = useMemo(() => allViews(setups), [setups])
  const frames = useMemo(
    () => folders.filter((folder) => folder.orientations.length > 0),
    [folders],
  )
  const open = folders.find((folder) => folder.id === openId) ?? null
  /** The open row in the draft: its setup, and the frame of it open, if one is. */
  const openAt = open ? locate(draft.setups, open.id) : undefined
  const coverage = page.constraints.coverage
  const openRegions = useMemo(
    () => coverage?.faces.open.map((face) => face.region) ?? [],
    [coverage],
  )
  const ignoredNow = page.constraints.done
  const homes = useMemo(() => featureHomes(setups), [setups])
  const homeOf = (tag: string) => homes.get(tag.toLowerCase()) ?? null
  const noprep = !rules.preparationId
  const ignoreOpen = openId === MARK_DONE
  const openTray = openId === OPEN_REGIONS
  const trayOpen: TrayKind | null = openTray ? 'open' : ignoreOpen ? 'ignore' : null
  const holesOpen = openId === HOLES
  /** The Holes box's rows under the pointer and opened: fresh each time the box opens. */
  const [holeFocus, setHoleFocus] = useState<HoleFocus>(NO_HOLE_FOCUS)
  const holesFocus = holesOpen ? holeFocus : NO_HOLE_FOCUS

  // --- holes ------------------------------------------------------------------------------------
  const preparationId = rules.preparationId ?? null
  const holeSplits = draft.holeSplits
  /*
    The part's holes as groups of identical holes, by the folder a hole is pinned in, else
    ignored or left to Toolpath; a hole taken out of its group by hand is a group of its own.
  */
  const holeIndex = useMemo(() => {
    const ignored = new Set(ignoredNow)
    const placeOf = (tag: string): string => {
      const regions = featureOf(tag)?.regions ?? []
      const home = homes.get(tagKey(tag))
      const place = home
        ? home.id
        : regions.length > 0 && regions.every((region) => ignored.has(region))
          ? 'ignored'
          : 'open'
      return placeWithSplits(tag, regions, place, holeSplits ?? [], preparationId)
    }
    return holeIndexOf(inputs.features.values(), placeOf)
  }, [inputs.features, featureOf, homes, ignoredNow, holeSplits, preparationId])
  /** A hole as its datasheet draws it; null for a feature that is no hole, or has no datasheet. */
  const drawnHoleOf = useCallback(
    (tag: string) => {
      const feature = featureOf(tag)
      return feature ? holeShapeOf(feature.type, inputs.sheets?.[tagKey(tag)], null) : null
    },
    [featureOf, inputs.sheets],
  )
  /** The Holes box's rows: each group of identical holes, each hole once, as drawn. */
  const holesRows = useMemo(
    () =>
      holesBoxRowsOf(holeIndex, (tag) => homes.has(tagKey(tag))).filter(
        (row) => drawnHoleOf(row.group.holes[0]!.tag) !== null,
      ),
    [holeIndex, homes, drawnHoleOf],
  )
  const holesCount = holesRows.reduce((sum, row) => sum + row.group.holes.length, 0)
  /** A group's name: "4× M6×1 tapped hole ↧12 mm". */
  const groupName = useCallback(
    (group: HoleGroup) =>
      countedName(featureOf(group.holes[0]!.tag)?.label ?? 'Hole', group.holes.length, true),
    [featureOf],
  )
  /** The Holes box's rows by the faces of each of their holes, the first row kept. */
  const holesRowByFaces = useMemo(() => {
    const byFaces = new Map<string, (typeof holesRows)[number]>()
    for (const row of holesRows) {
      for (const hole of row.group.holes) {
        const key = regionsKey(hole.regions)
        if (hole.regions.length > 0 && !byFaces.has(key)) {
          byFaces.set(key, row)
        }
      }
    }
    return byFaces
  }, [holesRows])
  /** The Holes box's row holding the hole with this tag, read from either way. */
  const holesRowOf = (tag: string) => holesRowByFaces.get(regionsKey(featureOf(tag)?.regions ?? []))
  const draftThreads = draft.threads
  /** The thread stated on a hole, by its faces, under the part's analysis. */
  const statedOn = useMemo(
    () => statedThreadLookup(draftThreads, preparationId),
    [draftThreads, preparationId],
  )
  const threadContext = useMemo(
    (): ThreadContext => ({
      statedOn,
      stale: staleThreadsOf(draftThreads, preparationId).length > 0,
      locked: threadLockOf(null, false, preparationId),
    }),
    [statedOn, draftThreads, preparationId],
  )

  const setOpenId = (id: string) => {
    setAiming(false)
    setAimFrameOf(null)
    setOpenIdState(id)
  }

  // --- the selection ----------------------------------------------------------------------------
  const select = useSelection({
    featureOf,
    openId,
    openSetup: null,
    inResults: false,
    holds: (folder, tag) => page.find.holds(folder, tag),
    homeFolderOf: (tag) => homeOf(tag)?.id ?? null,
    selectionOf: (tag) => {
      const spelled = featureOf(tag)?.tag ?? tag
      return { tag: spelled, region: null, readings: [spelled], chosen: true }
    },
    openFolder: (id) => setOpenId(id),
    openResultSetup: () => undefined,
    clearFrame: () => undefined,
    isolable: (tag) => !isTrimmed(tag),
  })
  const selectedFeature = select.selected.feature
  const selectedTag = selectedFeature?.tag ?? null
  const clearFeature = () => select.selectFeature(null)

  // --- the region session -----------------------------------------------------------------------
  const staleCustom = useMemo(
    () => staleCustomOf(draft.setups, rules.preparationId ?? null),
    [draft, rules],
  )
  const sessionWorld = useMemo((): SessionWorld => {
    const readings = model.features.map((feature) => ({
      key: feature.tag,
      regions: feature.regionIdxs ?? [],
      direction: featureOf(feature.tag)?.direction ?? feature.machiningDirection,
      type: feature.featureType,
      label: featureTypeLabel(feature.featureType),
      unplannable: rules.unplannable?.(tagKey(feature.tag)) === true,
    }))
    // Each setup, its features each from its direction; a 3+2 setup reaching what the add-in's
    // machine tilts to.
    const sessionFolders = draft.setups.map((setup): SessionFrame => {
      const tilt = tiltOf(setup, rules.maxTiltOf)
      return {
        id: setup.id,
        name: setup.name,
        direction: setup.direction,
        ...(setup.process === '3+2'
          ? {
              reaches: (direction: PlanDirection) => setupReaches(setup, tilt, direction),
              frameOf: (direction: PlanDirection) => frameNameIn(setup, direction),
            }
          : {}),
        tools: true,
        held: setup.features.map((feature, index) => {
          const direction = feature.direction ?? setup.direction
          if (isTagFeature(feature)) {
            const type = featureOf(feature.tag)?.type ?? null
            return {
              key: featureOf(feature.tag)?.tag ?? feature.tag,
              ref: { tag: feature.tag },
              regions: rules.regionsOf(feature.tag),
              type,
              label: type ? featureTypeLabel(type) : 'Feature',
              direction,
            }
          }
          const key = customKey(setup.id, index)
          return {
            key,
            ref: { custom: index },
            regions: feature.custom.regions,
            type: null,
            label: featureOf(key)?.label ?? 'Custom feature',
            direction,
            stale: staleCustom.some((each) => each.setupId === setup.id && each.index === index),
          }
        }),
      }
    })
    const trimmed = (planForFeatures(enginePlan, autoPlan)?.trimmedFeatures ?? []).map(
      (feature) => ({
        regions: feature.regionIdxs,
        direction: featureOf(feature.featureTag)?.direction ?? feature.machiningDirection,
        type: feature.featureType,
      }),
    )
    return {
      readings,
      folders: sessionFolders,
      ignored: ignoredNow,
      directionName,
      preparationId: rules.preparationId ?? null,
      trimmed,
      holeGroupOf: holeIndex.othersOf,
    }
  }, [model, enginePlan, autoPlan, draft, featureOf, rules, ignoredNow, staleCustom, holeIndex])
  /** The session's readings by their faces: where a hole's group can be put. */
  const readingsOfFaces = useMemo(
    () => readingsByFaces(sessionWorld.readings),
    [sessionWorld.readings],
  )
  /** Where the part's holes are, and where they can go, as the Holes box's folder cells say it. */
  const folderContext = useMemo(
    (): FolderContext => ({
      inResults: false,
      resultSetupOf: () => null,
      resultSetups: [],
      homes,
      folders,
      pathOf: page.find.path,
      colorOf: rowColorOf,
      readings: readingsOfFaces,
      sessionFolders: sessionWorld.folders,
    }),
    [homes, folders, page, readingsOfFaces, sessionWorld.folders],
  )
  const partRegions = useMemo(() => model.regions.map((region) => region.idx), [model])
  const sessionAt = useMemo((): ClickContext['at'] => {
    if (aiming) {
      return { kind: 'aim', folderId: null }
    }
    if (openId === OPEN_REGIONS) {
      return { kind: 'tray', tray: 'open' }
    }
    if (openId === MARK_DONE) {
      return { kind: 'tray', tray: 'ignore' }
    }
    // A setup stages its features; a frame of a 3+2 setup its setup's, from the frame's direction.
    return openAt
      ? {
          kind: 'folder',
          id: openAt.setup.id,
          ...(openAt.frame ? { direction: openAt.frame.direction } : {}),
        }
      : { kind: 'inspect' }
  }, [openId, openAt, aiming])
  const session = useRegionSession({
    world: sessionWorld,
    draft,
    rules,
    at: sessionAt,
    noprep,
    editPlan,
    refuse,
    adjacency: faceGraph,
    onTakeHolesOut: (_group, holes) => takeHolesOut(holes),
    onSelect: (candidate, region) => {
      // With the Holes box open, a click on a hole opens its group's row there instead.
      const row = holesOpen && candidate ? holesRowOf(candidate.key) : undefined
      if (row) {
        setHoleFocus((was) => ({
          ...was,
          open: new Set([...was.open, row.key]),
          reveal: { key: row.key, at: Date.now() },
        }))
        return
      }
      select.placeFeature({
        tag: candidate?.key ?? null,
        region,
        readings: candidate ? [candidate.key] : [],
        chosen: true,
      })
    },
  })
  /** The leave rule: true where staged work holds what the caller is about to do. */
  const held = () => session.hold()
  const toInspect = () => {
    if (held()) {
      return
    }
    session.clearMiss()
    clearFeature()
    setOpenId(PART_ROW)
  }
  /**
   * A folder's Confirm and Create feature, and the Ignore and Leave to Toolpath trays' Confirm: the
   * box closes after (`confirmThenClose`).
   */
  const confirmAndClose = () =>
    confirmThenClose(
      session.confirm,
      () => refusals.current,
      () => {
        session.clearMiss()
        clearFeature()
        setOpenId(PART_ROW)
      },
    )

  /** Every setup's pin of a feature, by the tag as that setup spells it. */
  const pinsOf = (tag: string): Array<{ tag: string; setupId: string }> =>
    folders.flatMap((folder) =>
      folder.orientations
        .flatMap((orientation) => orientation.features)
        .filter((row) => tagKey(row.tag) === tagKey(tag))
        .map((row) => ({ tag: row.tag, setupId: folder.setupId })),
    )
  /**
   * Take holes out of their group, one step: each a group of its own, left to Toolpath —
   * taken out of the folder it was pinned in, which the split remembers for Add back. Whether done.
   */
  const takeHolesOut = (
    holes: ReadonlyArray<{ tag: string; regions: ReadonlyArray<number> }>,
  ): boolean => {
    if (!preparationId) {
      refuse(NO_ANALYSIS_TO_SPLIT)
      return false
    }
    const coalesce = crypto.randomUUID()
    const placed = holes.map((hole) => ({ ...hole, home: homes.get(tagKey(hole.tag)) ?? null }))
    const pins = holes.flatMap((hole) => pinsOf(hole.tag))
    if (pins.length > 0) {
      const done = editPlan({ kind: 'remove', ids: [], features: pins }, { coalesce })
      if (!done || 'refused' in done) {
        if (done) {
          refuse(done.refused)
        }
        return false
      }
    }
    const taken = new Set(holes.flatMap((hole) => hole.regions))
    // Splits of an older analysis name other faces now: let go as these are written.
    return local.editHoleSplits(
      (splits) => [
        ...splits.filter(
          (split) =>
            split.preparationId === preparationId &&
            !split.regions.some((region) => taken.has(region)),
        ),
        ...placed.map(({ regions, home }) => ({
          regions: [...regions].sort((a, b) => a - b),
          preparationId,
          from: home?.id ?? null,
        })),
      ],
      { coalesce },
    )
  }
  /**
   * A hole taken out of its group back in it, one step: pinned again in the folder it was
   * taken from, and its split dropped. That folder gone, it is said, and the hole left to Toolpath;
   * pinned in a folder since, it stays there, and that is said.
   */
  const addBack = (tag: string, split: HoleSplit) => {
    const coalesce = crypto.randomUUID()
    const from = split.from ? locate(draft.setups, split.from) : undefined
    const pinnedSince = homes.get(tagKey(tag))
    if (pinnedSince) {
      refuse(`Back in its group, kept in ${pinnedSince.name}, where it was pinned since.`)
    } else if (from) {
      // A hole read from both ends goes back as its setup or frame reads it: the other reading is
      // refused.
      const direction = from.frame?.direction ?? from.setup.direction
      const reading = readingFacing(readingsOfFaces, split.regions, direction)
      const done = editPlan(
        {
          kind: 'adopt',
          setupId: from.setup.id,
          direction,
          pin: [reading?.key ?? tag],
          takeOut: [],
          share: false,
        },
        { coalesce },
      )
      if (done && 'refused' in done) {
        refuse(done.refused)
        return
      }
    } else if (split.from) {
      refuse('The setup it was taken from is gone: back in its group, left to Toolpath.')
    }
    local.editHoleSplits(
      (splits) =>
        splits.filter(
          (each) =>
            each.preparationId !== split.preparationId || !sameSet(each.regions, split.regions),
        ),
      { coalesce },
    )
  }
  /** A hole taken out of its group by hand: where from, as its split mark says; null for none. */
  const splitTip = useCallback(
    (tag: string): string | null => {
      const group = holeIndex.groupOf(tag)
      const split = splitOf(featureOf(tag)?.regions ?? [], holeSplits ?? [], preparationId)
      return group && split
        ? splitNote(holeIndex, group, split, featureOf(tag)?.label ?? 'Hole', folders)
        : null
    },
    [holeIndex, featureOf, holeSplits, preparationId, folders],
  )
  /** Start editing a group of identical holes: take holes out of it. */
  const editGroup = (group: HoleGroup) => {
    if (!held()) {
      session.startGroupEdit({ key: group.key, name: groupName(group), holes: group.holes })
    }
  }
  /** A hole's group as its feature box says it: its holes, its pencil, where it was taken from. */
  const groupBoxOf = (tag: string, group: HoleGroup): FeatureBoxView['holes'] => {
    const split = splitOf(featureOf(tag)?.regions ?? [], holeSplits ?? [], preparationId)
    return {
      count: group.holes.length,
      onEditGroup: group.holes.length < 2 ? null : () => editGroup(group),
      split: split
        ? {
            from: splitNote(holeIndex, group, split, featureOf(tag)?.label ?? 'Hole', folders),
            onAddBack: () => addBack(tag, split),
          }
        : null,
    }
  }
  /** State one thread on every hole of a group, or with null make them plain: one step. */
  const setThreads = (
    holes: ReadonlyArray<{ regions: ReadonlyArray<number> }>,
    threading: StatedThread | null,
  ) => {
    const done = editPlan({
      kind: 'setThreads',
      holes: holes.map((hole) => [...hole.regions]),
      threading,
    })
    if (done && 'refused' in done) {
      refuse(done.refused)
    }
  }
  /** A hole's thread as its feature box shows it, for every hole of its group. */
  const threadOf = (tag: string, group: HoleGroup | null): FeatureBoxView['thread'] => {
    const feature = featureOf(tag)
    const drawn = drawnHoleOf(tag)
    if (!feature || !drawn) {
      return null
    }
    const holes = group?.holes ?? [{ tag, regions: feature.regions }]
    return {
      view: threadViewOf(feature.regions, drawn, threadContext),
      actions: { onSet: (threading) => setThreads(holes, threading) },
    }
  }
  /** Open the Holes box as the one thing on, or close it, as a tray box opens. */
  const toggleHoles = () => {
    if (held()) {
      return
    }
    clearFeature()
    setPicked(new Set())
    setHoleFocus(NO_HOLE_FOCUS)
    setOpenId(holesOpen ? PART_ROW : HOLES)
  }

  // --- clicks on the part -----------------------------------------------------------------------
  const aimMatch = session.axis
    ? matchDirection(model.candidateDirections, pickedDirection(session.axis))
    : null
  // A new frame is refused only by its own setup's frames; a new setup by any row facing that way.
  const aimRows = aimFrameOf ? frames.filter((frame) => frame.setupId === aimFrameOf) : frames
  const aimTaken = aimMatch
    ? (aimRows.find((frame) =>
        frame.orientations.some(
          (o) => matchDirection([o.direction], aimMatch.direction).index === 0,
        ),
      ) ?? null)
    : null
  const onPick = (pick: PartPick) => {
    if (pick.doubled) {
      return
    }
    if (aiming) {
      if (!pick.modifiers.secondary) {
        session.pickAxis(pick.region, pick.faceAxis ?? null)
      }
      return
    }
    if (pick.modifiers.secondary) {
      return
    }
    if (picked.size > 0) {
      setPicked(new Set())
    }
    if (sessionAt.kind === 'folder' || sessionAt.kind === 'tray') {
      clearFeature()
    }
    session.click(
      pick.region,
      Boolean(pick.modifiers.shift),
      pick.pointer ? { x: pick.pointer.clientX, y: pick.pointer.clientY } : pointer.current,
      Boolean(pick.modifiers.alt),
    )
  }
  // The viewer is handed one forwarder, so a render that changes nothing it shows leaves it alone.
  const pickRef = useRef(onPick)
  useLayoutEffect(() => {
    pickRef.current = onPick
  })
  const forwardPick = useCallback((pick: PartPick) => pickRef.current(pick), [])
  const clickOffRef = useRef(() => {})
  clickOffRef.current = () => {
    if (session.choice) {
      return
    }
    if (selectedFeature) {
      clearFeature()
    }
  }
  const forwardMiss = useCallback(() => clickOffRef.current(), [])

  // --- paint ------------------------------------------------------------------------------------
  const viewMode = useViewMode(useMemo(() => viewModesOf({ results: false }), []))
  const paintMode = viewMode.mode
  const theme = useMemo(() => selectionTheme(selectionColorsOf(paintMode)), [paintMode])
  const paintFaces = coverage?.faces ?? null
  const editingRow = session.editing !== null
  const unreachableHere = useMemo(() => {
    const regions = unreachableRegions(sessionWorld, sessionAt, partRegions, editingRow)
    return regions ? new Set(regions) : null
  }, [sessionWorld, sessionAt, partRegions, editingRow])
  const regionHighlightsNow = useMemo((): Array<RegionHighlight> => {
    if (!paintFaces) {
      return []
    }
    const openFolderId = open?.id ?? null
    if (paintMode === 'selected') {
      if (selectedFeature || openFolderId === null) {
        return []
      }
      const own = shownFaces({
        faces: paintFaces,
        setups,
        openId: openFolderId,
        everyFrame: false,
        uncovered: false,
      }).filter((face) => face.kind === 'direction')
      return facePaints(own, colorOf, true)
    }
    const faces = shownFaces({
      faces: paintFaces,
      setups,
      openId: openFolderId,
      everyFrame: true,
      uncovered: false,
    })
    const kept = unreachableHere ? faces.filter((face) => face.kind !== 'otherDirection') : faces
    return facePaints(kept, colorOf, openFolderId !== null)
  }, [paintFaces, paintMode, selectedFeature, setups, open?.id, unreachableHere])
  // The Holes box open under Directions: only its holes coloured, each in its direction's colour, the
  // rest of the part bare.
  const holesInDirections =
    holesOpen && paintMode === 'directions'
      ? holePaints(
          holesRows.map((row) => {
            const direction = featureOf(row.group.holes[0]!.tag)?.direction
            return {
              regions: row.regions,
              color: colorOfIndex(direction ? inputs.planPart.directionIndex(direction) : -1),
            }
          }),
        )
      : null
  const regionHighlights = useSameList(holesInDirections ?? regionHighlightsNow)

  /** The group of identical holes the selected feature is one of, where it is a hole. */
  const selectedGroup = selectedTag ? holeIndex.groupOf(selectedTag) : null
  /** The selected feature's own regions — every hole's, a hole's group — or the region selected alone. */
  const featureRegions = selectedFeature
    ? selectedGroup
      ? groupRegions(selectedGroup)
      : selectedTag
        ? [...(featureOf(selectedTag)?.regions ?? [])]
        : selectedFeature.region !== null
          ? [selectedFeature.region]
          : []
    : []
  // The Holes box's rows under the pointer and opened: their groups orange over the teal.
  const holesLit = holesRows
    .filter((row) => row.key === holesFocus.hover || holesFocus.open.has(row.key))
    .flatMap((row) => row.regions)
  // A group being edited shows its holes staged out bare.
  const stagedOut = new Set(groupOut(session.staged).flatMap((hole) => hole.regions))
  const trayRegions =
    selectedFeature !== null
      ? null
      : sessionAt.kind === 'tray'
        ? trayPaint(sessionAt.tray, session.selection, openRegions, ignoredNow)
        : null
  const toolPreview =
    hovered && !session.choice
      ? hoverRegions(session.ctx, hovered.region, shiftHeld, altHeld)
      : null
  const folderWay = sessionAt.kind === 'folder' ? firstWay(open) : undefined
  const adopted = session.adopt.filter((item) => item.op === 'add').flatMap((item) => item.regions)
  const overlay = sessionPaint({
    picked: [
      ...(trayRegions
        ? trayRegions.picked
        : [...(session.group ? [] : session.selection), ...(folderWay ? [] : adopted)]),
      ...featureRegions.filter((region) => !stagedOut.has(region)),
      ...holesLit,
    ],
    // The Holes box open, every hole in the selection's teal; a folder open, what Adopt
    // stages in its colour.
    own: folderWay
      ? { regions: adopted, color: colorOf(folderWay) }
      : holesOpen && !selectedFeature && paintMode !== 'directions'
        ? { regions: holesRows.flatMap((row) => row.regions), color: HOLES_TEAL }
        : undefined,
    dropping: [
      ...(trayRegions?.dropping ?? []),
      ...session.adopt.filter((item) => item.op === 'remove').flatMap((item) => item.regions),
      ...(session.editing
        ? session.editing.regions.filter((region) => !session.selection.includes(region))
        : []),
    ],
    hover: [...(toolPreview ?? []), ...session.lit],
    choosing: session.choice !== null,
    colors: selectionColorsOf(paintMode),
  })
  const pickedAlone = paintMode === 'selected' && selectedFeature !== null
  const painted = new Set(regionHighlights.map((paint) => paint.region))
  const gray =
    unreachableHere && !pickedAlone
      ? [...unreachableHere].filter((region) => !painted.has(region))
      : []
  const plan = [...regionHighlights, ...unreachablePaints(gray)]
  const withRegionTools = useSameList(
    overlay
      ? [...plan.filter((paint) => !overlay.touched.has(paint.region)), ...overlay.fills]
      : plan,
  )
  const hatches = useMemo(() => {
    const { shared } = page.faces({
      tab: 'constraints',
      openId: open?.id ?? null,
      everyFrame: paintMode === 'directions',
    })
    return faceHatches(shared, colorOf)
  }, [page, open?.id, paintMode])
  const regionHatches = useSameList(
    overlay ? hatches.filter((hatch) => !overlay.touched.has(hatch.region)) : hatches,
  )
  const arrows = useSameList(
    aiming
      ? []
      : (open ? [open, ...open.frames] : frames).flatMap((folder) =>
          folder.orientations
            .map((orientation) => orientation.directionIndex)
            .filter((i) => i >= 0),
        ),
  )
  const selectedDirection = selectedTag ? (featureOf(selectedTag)?.direction ?? null) : null
  const selectedDirectionIndex = selectedDirection
    ? inputs.planPart.directionIndex(selectedDirection)
    : -1
  const frameDirection = firstWay(open)?.directionIndex ?? -1
  const activeDirection =
    selectedDirectionIndex >= 0
      ? selectedDirectionIndex
      : frameDirection >= 0
        ? frameDirection
        : null
  const pickedRegions = useSameList(session.axis?.region != null ? [session.axis.region] : [])
  const selection = useSameList(
    selectedTag && !isTrimmed(selectedTag) && !selectedTag.startsWith('custom:')
      ? [selectedTag]
      : [],
  )

  // --- the tree's edits -------------------------------------------------------------------------
  const takeOut = (id: string, tags: ReadonlyArray<string>) => {
    // A frame's row lists its setup's features.
    const setupId = locate(draft.setups, id)?.setup.id ?? id
    const coalesce = crypto.randomUUID()
    tags
      .filter((tag) => tag.startsWith('custom:'))
      .map((tag) => Number(tag.split(':').at(-1)))
      .sort((a, b) => b - a)
      .forEach((index) => editPlan({ kind: 'unassignCustom', setupId, index }, { coalesce }))
    const pins = tags.filter((tag) => !tag.startsWith('custom:'))
    if (pins.length > 0) {
      editPlan(
        { kind: 'remove', ids: [], features: pins.map((tag) => ({ tag, setupId })) },
        { coalesce },
      )
    }
  }
  const act = (action: DraftAction) => {
    const done = editPlan(action)
    if (done && 'refused' in done) {
      refuse(done.refused)
    }
    return done
  }
  /*
    Dragging rows and setups, as quoting's Plan Part does (`part-plan.tsx`, tryDrop / dropAction /
    landingFor / onDrop): a setup dropped before or after another moves there (`move`), one dropped
    on a 3+2 setup becomes its frames (`joinSetup`); a feature dropped on a row moves into that
    row's setup. Several carried land in order, as one undo step.
  */
  const tryDrop = (carried: ReadonlyArray<Carried>, at: DropAt) =>
    planDrop(draft, carried, at, rules, featureOf)
  const drop = (carried: ReadonlyArray<Carried>, at: DropAt) => {
    const checked = tryDrop(carried, at)
    if (!checked) {
      return
    }
    if ('refused' in checked) {
      refuse(checked.refused)
      return
    }
    // Reordering within a level doesn't wait; a row dropped in a setup pins it there, and a setup
    // made frames changes what holds it.
    const parentIn = (within: ReadonlyArray<DraftSetup>, id: string) => {
      const found = locate(within, id)
      return found?.frame ? found.setup.id : null
    }
    const reorder =
      checked.actions.every((action) => action.kind !== 'joinSetup') &&
      carried.every(
        (each) =>
          each.kind === 'folder' &&
          parentIn(draft.setups, each.id) === parentIn(checked.landed, each.id),
      )
    if (!reorder && held()) {
      return
    }
    // However many are carried, one step undo takes back.
    const coalesce = crypto.randomUUID()
    for (const action of checked.actions) {
      const result = editPlan(action, { coalesce })
      if (!result) {
        return
      }
      if ('refused' in result) {
        refuse(result.refused)
        return
      }
    }
    setPicked(new Set())
    // The first moved setup opens (FLD29) — joined to a 3+2 setup, that setup; a moved row's
    // setup, where it lands. Not over staged work.
    if (!isStaged(session.staged)) {
      const first = carried[0]!
      const joined = checked.actions.find((action) => action.kind === 'joinSetup')
      setOpenId(
        first.kind === 'folder'
          ? joined && joined.kind === 'joinSetup'
            ? joined.setupId
            : first.id
          : (assignedIn(checked.landed, first.tag) ?? ('id' in at ? at.id : PART_ROW)),
      )
    }
  }

  // The user may always add setups; "Toolpath may add setups" holds back only the Engine.
  const addBlocked = addFolderBlocked({ folders: draft.setups.length, maxFolders: MAX_SETUPS })
  /** Add setup: a Z axis picked on the part, or that picking stopped. */
  const onAddSetup = () => {
    if (!held()) {
      setAimFrameOf(null)
      setAiming(!aiming)
    }
  }
  /** A 3+2 setup's Add frame: a Tool Z picked on the part, with the setup's card left for it. */
  const onAddFrame = (setupId: string) => {
    if (!held()) {
      setAimFrameOf(setupId)
      setAiming(true)
    }
  }
  const edits: PlanEdits = {
    onRemove: (id) => {
      if (held()) {
        return
      }
      const removed = locate(draft.setups, id)
      act({ kind: 'remove', ids: [id] })
      if (openId === id) {
        setOpenId(removed?.frame ? removed.setup.id : PART_ROW)
      }
    },
    onRemoveAll: () => {
      if (!held()) {
        editPlan((latest) => ({ kind: 'remove', ids: latest.setups.map((setup) => setup.id) }))
        setOpenId(PART_ROW)
      }
    },
    onMove: (id, by) => act({ kind: 'moveWithin', id, by }),
    onDrop: drop,
    dropCheck: (carried, at) => {
      const next = tryDrop(carried, at)
      if (!next || 'refused' in next) {
        return next
      }
      // What a setup dropped on a 3+2 setup's row adds to it, read from the plan it makes.
      const join = next.actions.find((action) => action.kind === 'joinSetup')
      const setupId = join?.kind === 'joinSetup' ? join.setupId : null
      const before = draft.setups.find((setup) => setup.id === setupId)
      const after = next.landed.find((setup) => setup.id === setupId)
      return before && after ? { joins: joinText(before, after) } : null
    },
    onRename: (id, next) => act({ kind: 'rename', id, name: next }),
    onRecolor: () => refuse('Setup colours come later'),
    onTakeOut: (id, tags) => {
      if (!held()) {
        takeOut(id, tags)
      }
    },
    onEditGroup: (folderId, tags) => {
      const [first] = tags
      const group = first === undefined ? null : holeIndex.groupOf(first)
      const lead = group?.holes[0]
      if (!group || !lead || held()) {
        return
      }
      select.selectFeature(lead.tag, { in: folderId })
      editGroup(group)
    },
  }
  const regionRowsOf = (regions: ReadonlyArray<number>): Array<PartGroupRow> =>
    regions.map((region) => ({
      key: String(region),
      label: regionLabel([region]),
      type: 'face',
      region,
    }))
  /** The Holes tray row's rows: a group each, which a press selects. */
  const holesTrayRows: Array<PartGroupRow> = holesRows.map((row) => ({
    key: `holes:${row.key}`,
    label: groupName(row.group),
    type: featureOf(row.group.holes[0]!.tag)?.type,
    tags: row.group.holes.map((hole) => hole.tag),
    split: splitTip(row.group.holes[0]!.tag),
  }))
  const groups: Array<PartGroupView> = [
    // The Holes row, where the part has holes: counted by holes, not rows.
    ...(holesRows.length > 0
      ? [{ kind: 'holes' as const, rows: holesTrayRows, active: holesOpen, count: holesCount }]
      : []),
    { kind: 'open', rows: coverage ? regionRowsOf(openRegions) : null, active: openTray },
    { kind: 'ignored', rows: coverage ? regionRowsOf(ignoredNow) : null, active: ignoreOpen },
  ]
  const tray: PartTray = {
    onToggleHoles: toggleHoles,
    onToggleIgnoring: () => {
      if (!held()) {
        clearFeature()
        setOpenId(ignoreOpen ? PART_ROW : MARK_DONE)
      }
    },
    onToggleOpen: () => {
      if (!held()) {
        clearFeature()
        setOpenId(openTray ? PART_ROW : OPEN_REGIONS)
      }
    },
    onClearIgnored:
      ignoredNow.length > 0
        ? () => {
            if (!held()) {
              act({ kind: 'unmarkDone', regions: [...ignoredNow] } as DraftAction)
            }
          }
        : undefined,
    onShowIgnored: (region) => {
      if (!held()) {
        select.placeFeature({ tag: null, region, readings: [], chosen: true })
      }
    },
    onShowFeature: (tag) => {
      if (!held()) {
        select.selectFeature(tag)
      }
    },
    onUnignore: (region) => {
      if (!held()) {
        act({ kind: 'unmarkDone', regions: [region] } as DraftAction)
      }
    },
    shown: selectedFeature ? { tag: selectedFeature.tag, region: selectedFeature.region } : null,
  }

  // --- Auto folders / Auto plan -----------------------------------------------------------------
  // Offered while nothing is stated; ready once Toolpath's own plan is in. Either turns "Toolpath may
  // add setups" off (off by default after Auto plan): its setups are Toolpath's
  // whole plan, kept to until the user turns it on. One edit, undone as one.
  const stateable = draft.setups.length === 0
  const autoWaiting =
    autoSetups.length === 0 ? 'Toolpath is still making its own plan of the part' : null
  /**
   * What Toolpath's own plan was made from (`fromPlan`'s `madeFrom`): the setups stated — none for
   * Auto folders, the user's for their folders — on the add-in's machine and the part's crib.
   */
  const madeFromOf = (stated: ReadonlyArray<DraftSetup>) => ({
    setups: stated,
    own: { machineProfileId: rules.defaults.machineProfileId, toolCrib: draft.inputs.toolCrib },
  })
  const fromPlan = (assignments: boolean) => {
    if (held() || autoWaiting) {
      return
    }
    const coalesce = `auto-plan:${crypto.randomUUID()}`
    const done = editPlan(
      {
        kind: 'fromPlan',
        planned: autoSetups,
        assignments,
        idSeed: crypto.randomUUID(),
        madeFrom: madeFromOf([]),
        ...(assignments ? { trimmed: autoPlan?.trimmedFeatures ?? [] } : {}),
        checks: page.constraints.checkContext,
      },
      { coalesce },
    )
    if (done && 'refused' in done) {
      refuse(done.refused)
      return
    }
    if (done) {
      editPlan({ kind: 'setMayAddSetups', mayAddSetups: false }, { coalesce })
    }
  }

  /*
    Going into the user's Fusion setups, Plan opens planned: the folders seeded from their setups, while all
    are still empty, become Toolpath's plan for them, each feature pinned where it planned it. One
    edit, undone as one, back to the empty folders. Each setup's folder keeps its place and name, an
    empty one where Toolpath planned nothing from there; setups Toolpath added follow them (where
    the user let it add folders: seeding turns that off). Once per plan: emptied again by hand, the
    folders stay empty.
  */
  const filledFrom = useRef<string | null>(null)
  useEffect(() => {
    if (
      !fillFolders ||
      !autoPlan ||
      autoSetups.length === 0 ||
      filledFrom.current === autoPlan.planId
    ) {
      return
    }
    const empty =
      draft.setups.length > 0 &&
      draft.setups.every((setup) => setup.features.length === 0 && !setup.frames?.length)
    if (!empty) {
      return
    }
    filledFrom.current = autoPlan.planId
    const theirs = draft.setups.map(({ name, direction }) => ({ name, direction }))
    const coalesce = `fill-setups:${crypto.randomUUID()}`
    // Whether Toolpath may add setups: kept as the user's setups left it, whatever `remove` does.
    const mayAddSetups = draft.mayAddSetups
    const stated = draft.setups
    editPlan({ kind: 'remove', ids: draft.setups.map((setup) => setup.id) }, { coalesce })
    const filled = editPlan(
      {
        kind: 'fromPlan',
        planned: plannedForFolders(theirs, autoSetups),
        assignments: true,
        idSeed: crypto.randomUUID(),
        madeFrom: madeFromOf(stated),
        trimmed: autoPlan.trimmedFeatures ?? [],
        checks: page.constraints.checkContext,
      },
      { coalesce },
    )
    if (!filled || 'refused' in filled) {
      local.undo()
      if (filled) {
        refuse(filled.refused)
      }
      return
    }
    // Each folder by the user's setup facing its way, in their order.
    const named = new Set<string>()
    for (const setup of theirs) {
      const folder = filled.after.setups.find(
        (each) =>
          !named.has(each.id) && matchDirection([setup.direction], each.direction).index === 0,
      )
      if (folder) {
        named.add(folder.id)
        editPlan({ kind: 'rename', id: folder.id, name: setup.name }, { coalesce })
      }
    }
    editPlan({ kind: 'setMayAddSetups', mayAddSetups }, { coalesce })
  })

  // --- the right column -------------------------------------------------------------------------
  const folderColor = (id: string): string => {
    const folder = folders.find((each) => each.id === id)
    return cssColor((folder ? rowColorOf(folder) : null) ?? UNANALYZED_ARROW_COLOR)
  }
  const box = boxOf({
    aim: aiming,
    group: session.group !== null,
    holes: holesOpen,
    feature: selectedFeature !== null,
    folder: open ? { tools: true } : null,
    tray: trayOpen,
    part: false,
    locked: false,
  })

  const featureBoxView = ((): FeatureBoxView | null => {
    if (!selectedFeature) {
      return null
    }
    const tag = selectedTag
    const regions = [...featureRegions]
    // A hole's group is read as the hole selected is: its Pin to… and where it is read from.
    const own = selectedGroup && tag ? [...(featureOf(tag)?.regions ?? [])] : regions
    const custom = tag !== null && tag.startsWith('custom:')
    const type = tag && !custom ? featureOf(tag)?.type : undefined
    const exactType = sessionWorld.readings.find((reading) =>
      sameSet(reading.regions, regions),
    )?.type
    const shownType = custom ? exactType : (type ?? exactType)
    const toggleIgnore = ignoreToggleOf(sessionWorld, regions)
    const run = (action: DraftAction) => {
      const done = act(action)
      if (custom && done && !('refused' in done)) {
        clearFeature()
      }
    }
    return {
      back: backLabel({
        folderName: open?.name ?? null,
        tray: trayOpen,
        holes: holesOpen,
        part: false,
      }),
      title: tag
        ? custom
          ? (featureOf(tag)?.label ?? 'Custom feature')
          : (featureOf(tag)?.label ?? featureTypeLabel(type ?? 'feature'))
        : `Region ${selectedFeature.region}`,
      status: regionStatus(sessionWorld, regions),
      pencils: noprep
        ? []
        : editPencils(sessionWorld, regions).map((pencil) => ({
            key: `${pencil.folderId} ${pencil.key}`,
            label: pencil.label,
            color: folderColor(pencil.folderId),
            onEdit: () => {
              if (!held()) {
                session.startEdit(
                  pencil.folderId,
                  { key: pencil.key, ref: pencil.ref, regions: pencil.regions, label: pencil.name },
                  pencil.folderId,
                )
                clearFeature()
                if (openId !== pencil.folderId) {
                  setOpenId(pencil.folderId)
                }
              }
            },
          })),
      actions: {
        pinTo: pinToMenu(sessionWorld, own, noprep),
        onPin: (item) => {
          const folder = sessionWorld.folders.find((each) => each.id === item.folderId)
          if (folder?.held.some((each) => sameSet(each.regions, own))) {
            return
          }
          if (!folder) {
            return
          }
          run({
            kind: 'adopt',
            setupId: folder.id,
            direction: folder.direction,
            pin: pinToTags(sessionWorld, item.folderId, item.tag),
            takeOut: [],
            share: false,
          })
        },
        pinColor: folderColor,
        leaveOpenDisabled: allOpen(sessionWorld, regions),
        onLeaveOpen: () => run({ kind: 'openRegions', regions }),
        ignoreLabel: toggleIgnore.label,
        onIgnore: () => run(toggleIgnore.action),
      },
      locked: null,
      featureType: shownType ? featureTypeLabel(shownType) : '—',
      readFrom: readFrom(sessionWorld, own),
      regions,
      holes: selectedGroup && tag ? groupBoxOf(tag, selectedGroup) : null,
      thread: tag ? threadOf(tag, selectedGroup) : null,
    }
  })()

  const folderCard = (() => {
    if (!open || !openAt) {
      return null
    }
    const { setup, frame } = openAt
    const level = levelOf(open)
    const colorNumber = rowColorOf(open) ?? (firstWay(open) ? colorOf(firstWay(open)!) : null)
    const color = colorNumber === null ? undefined : cssColor(colorNumber)
    const count = (frame ?? setup).features.length
    const subtitle = `${level === 'frame' ? 'Frame' : 'Setup'} · ${
      count === 0 ? 'no features' : plural(count, 'feature')
    }`
    const settings = frame ? (
      <FrameSettings frame={frame} color={color} />
    ) : (
      <div className="flex flex-col gap-3">
        <SetupSettings
          setup={setup}
          // The add-in's one machine, and Settings' tool libraries: no choice of either per setup.
          machineFields={
            <p className="text-xs text-gray-500 dark:text-zinc-400">
              {DEFAULT_MACHINE.name}, with the tool libraries chosen in Settings.
            </p>
          }
          machine={{ name: DEFAULT_MACHINE.name, processes: SETUP_PROCESSES }}
          color={color}
          onWorkholding={(workholding) =>
            act({
              kind: 'setWorkholding',
              setupId: setup.id,
              workholding,
              processes: SETUP_PROCESSES,
            })
          }
          onViseGrip={(viseGrip) => act({ kind: 'setViseGrip', setupId: setup.id, viseGrip })}
          onProcess={(process) =>
            act({ kind: 'setProcess', setupId: setup.id, process, processes: SETUP_PROCESSES })
          }
        />
        {setup.process === '3+2' ? (
          <div>
            <Tooltip tip="Pick a face or hole on the part for the new frame’s Tool Z">
              <span className="inline-flex">
                <Button variant="secondary" size="sm" onClick={() => onAddFrame(setup.id)}>
                  Add frame
                </Button>
              </span>
            </Tooltip>
          </div>
        ) : null}
      </div>
    )
    const overlaps = session.overlaps.map((line) => ({
      ...line,
      color: folderColor(line.folderId),
    }))
    const staging =
      session.editing !== null
        ? {
            kind: 'editing' as const,
            label: editingLabel(session.editing, sessionWorld),
            regions: session.selection,
            effects: session.effects,
          }
        : session.mode === 'adopt'
          ? {
              kind: 'adopt' as const,
              rows: session.adopt.map((item) => ({
                key: item.key,
                label: item.label,
                op: item.op,
                regions: [...item.regions],
              })),
              effects: session.effects,
              overlaps,
              miss: session.adoptMiss,
            }
          : {
              kind: 'create' as const,
              regions: session.selection,
              effects: session.effects,
              overlaps,
            }
    return (
      <FolderCard
        name={open.name}
        icon={LEVEL_ICONS[level]}
        subtitle={subtitle}
        color={color}
        onClose={toInspect}
        // A frame's card goes back to its setup's, where frames are added.
        back={
          frame
            ? {
                label: setup.name,
                onBack: () => {
                  if (!held()) {
                    session.clearMiss()
                    clearFeature()
                    setOpenId(setup.id)
                  }
                },
              }
            : undefined
        }
        settings={settings}
        tools={
          box === 'folder'
            ? {
                mode: session.mode,
                onMode: session.setMode,
                noprep,
                overlap: session.overlap,
                onOverlap: session.setOverlap,
                staging,
                nudging: session.nudging,
                onLight: session.setLit,
                footer: footerOf(
                  { kind: 'folder', mode: session.mode },
                  session.staged,
                  ignoredNow,
                ),
                onDiscard: session.discard,
                onConfirm: confirmAndClose,
              }
            : null
        }
      />
    )
  })()

  /** The 3+2 setup a new frame's Tool Z is picked for (Add frame); undefined for a new setup's. */
  const frameAim = aimFrameOf ? draft.setups.find((setup) => setup.id === aimFrameOf) : undefined
  const confirmAim = () => {
    if (!aimMatch || aimTaken) {
      return
    }
    if (inputs.planPart.directionIndex(aimMatch.direction) < 0) {
      refuse('Toolpath hasn’t analyzed that direction yet: adding new directions comes next')
      return
    }
    const id = crypto.randomUUID()
    const added = editPlan(
      frameAim
        ? { kind: 'addFrame', setupId: frameAim.id, direction: aimMatch.direction }
        : { kind: 'addSetup', direction: aimMatch.direction, id },
    )
    if (!added || 'refused' in added) {
      if (added) {
        refuse(added.refused)
      }
      return
    }
    setOpenId(frameAim ? frameIdOf(frameAim.id, aimMatch.direction) : id)
  }
  const stopAiming = () => {
    session.discard()
    setAiming(false)
    setAimFrameOf(null)
  }
  const aimBox = (
    <AimBox
      // The name it is added with, as the plan names a new one.
      name={
        frameAim
          ? `Frame ${frameDirectionsOf(frameAim).length + 1}`
          : nextName(
              draft.setups.map((setup) => setup.name),
              'Setup',
            )
      }
      icon={LEVEL_ICONS[frameAim ? 'frame' : 'setup']}
      color={aimMatch ? cssColor(colorOfIndex(aimMatch.index)) : undefined}
      onClose={stopAiming}
      rowLabel={frameAim ? 'Tool Z' : 'Setup Z'}
      direction={aimMatch && session.axis ? pickLabel(session.axis) : null}
      onFlip={session.flipAxis}
      miss={session.axisMiss}
      taken={aimTaken ? { name: aimTaken.name, onOpen: () => setOpenId(aimTaken.id) } : null}
      nudging={session.nudging}
      footer={aimFooter(
        frameAim ? 'addFrame' : 'add',
        session.axis !== null,
        aimTaken?.name ?? null,
      )}
      onDiscard={session.discard}
      onConfirm={confirmAim}
    />
  )

  /** The Holes box's rows: made again as what they read changes, never for a hover. */
  const holesRowViews = useMemo(
    () =>
      holesOpen
        ? holesRowViewsOf(holesRows, {
            units,
            locked: false,
            nameOf: groupName,
            drawnHoleOf,
            splitTipOf: splitTip,
            thread: threadContext,
            folder: folderContext,
          })
        : [],
    [holesOpen, holesRows, units, groupName, drawnHoleOf, splitTip, threadContext, folderContext],
  )
  /** What the Holes box's rows do, as the page has them now. */
  const holesActionsNow: HolesBoxActions = {
    onHover: (key) => setHoleFocus((was) => ({ ...was, hover: key })),
    onToggle: (key) =>
      setHoleFocus((was) => {
        const opened = new Set(was.open)
        if (!opened.delete(key)) {
          opened.add(key)
        }
        return { ...was, open: opened }
      }),
    onIsolate: () => refuse('Drawing a group alone comes later'),
    onFolder: (key, folderId) => {
      const row = holesRows.find((each) => each.key === key)
      if (!row) {
        return
      }
      const lead = row.group.holes[0]!
      const folder = folderId
        ? sessionWorld.folders.find((each) => each.id === folderId)
        : undefined
      const reading = folder
        ? readingFacing(readingsOfFaces, lead.regions, folder.direction)
        : undefined
      const done =
        folder && reading
          ? editPlan({
              kind: 'adopt',
              setupId: folder.id,
              direction: folder.direction,
              pin: pinToTags(sessionWorld, folder.id, reading.key),
              takeOut: [],
              share: false,
            })
          : folderId === null
            ? editPlan({ kind: 'openRegions', regions: row.regions })
            : null
      if (done && 'refused' in done) {
        refuse(done.refused)
      }
    },
    onThread: (key, threading) => {
      const row = holesRows.find((each) => each.key === key)
      if (row) {
        setThreads(row.group.holes, threading)
      }
    },
    // The group opens in its feature box, over the Holes box; ‹ Holes goes back.
    onDetails: (key) => {
      const row = holesRows.find((each) => each.key === key)
      if (row) {
        select.selectFeature(row.group.holes[0]!.tag, { in: select.selected.folder })
      }
    },
    onClose: toggleHoles,
  }
  const holesActionsRef = useRef(holesActionsNow)
  useLayoutEffect(() => {
    holesActionsRef.current = holesActionsNow
  })
  // One set for the box's life, each the page's latest: its rows are not drawn again for a hover.
  const holesActions = useMemo((): HolesBoxActions => {
    const now = () => holesActionsRef.current
    return {
      onHover: (key) => now().onHover(key),
      onToggle: (key) => now().onToggle(key),
      onIsolate: (key) => now().onIsolate(key),
      onFolder: (key, folderId) => now().onFolder(key, folderId),
      onThread: (key, threading) => now().onThread(key, threading),
      onDetails: (key: string) => now().onDetails?.(key),
      onClose: () => now().onClose(),
    }
  }, [])
  const holesBoxView: HolesBoxView = {
    heading: `${plural(holesCount, 'hole')} in ${plural(holesRows.length, 'group')}`,
    unit: units,
    note: null,
    hover: holesFocus.hover,
    open: holesFocus.open,
    isolated: holesFocus.isolated,
    reveal: holesFocus.reveal,
    rows: holesRowViews,
  }
  /** The group being edited, as its box shows it: each hole a chip, those staged out struck through. */
  const groupEditView = ((): GroupEditView | null => {
    const editing = session.group
    if (!editing) {
      return null
    }
    const out = new Set(groupOut(session.staged).map((hole) => hole.tag))
    return {
      title: editing.name,
      holes: editing.holes.map((hole, at) => ({
        tag: hole.tag,
        label: `Hole ${at + 1}`,
        regions: hole.regions,
        out: out.has(hole.tag),
      })),
      nudging: session.nudging,
      footer: footerOf({ kind: 'group' }, session.staged, ignoredNow),
      onToggle: session.toggle,
      onDiscard: session.discard,
      onConfirm: session.confirm,
    }
  })()

  const rightBox =
    box === 'aim' ? (
      aimBox
    ) : box === 'group' && groupEditView ? (
      <GroupEditBox view={groupEditView} onLight={session.setLit} />
    ) : box === 'holes' ? (
      <HolesBox view={holesBoxView} actions={holesActions} />
    ) : box === 'feature' && featureBoxView ? (
      <FeatureBox view={featureBoxView} onBack={clearFeature} onLight={session.setLit} />
    ) : box === 'folder' || box === 'folded' ? (
      folderCard
    ) : box === 'tray' && trayOpen ? (
      <TrayBox
        tray={trayOpen}
        onClose={toInspect}
        lockedTip={null}
        staging={{
          regions: session.selection,
          struck:
            trayOpen === 'ignore'
              ? session.selection.filter((region) => ignoredNow.includes(region))
              : [],
          split: session.effects.split,
          nudging: session.nudging,
          onLight: session.setLit,
          footer: footerOf({ kind: 'tray', tray: trayOpen }, session.staged, ignoredNow),
          onDiscard: session.discard,
          onConfirm: confirmAndClose,
        }}
      />
    ) : // Nothing open: no box (no "Click the part or a row to see a feature" prompt).
    null

  const choice = session.choice
  const choicePopup = choice ? (
    <ChoicePopup
      title={`Region ${choice.region} is in ${choice.candidates.length} features`}
      at={choice.at}
      rows={choice.candidates.map((candidate) => ({
        key: candidate.key,
        regions: candidate.regions,
        ...choiceRow(
          sessionWorld,
          candidate,
          sessionAt.kind !== 'folder' || choice.act === 'select',
        ),
      }))}
      onLight={session.setLit}
      onPick={session.choose}
      onCancel={session.cancelChoice}
      onClickOff={session.clickOffChoice}
    />
  ) : null

  // Escape steps back through what is staged, then closes what is open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || session.choice) {
        return
      }
      if (session.editing) {
        session.cancelEdit()
      } else if (session.selection.length > 0) {
        session.clearSelection()
      } else if (session.adopt.length > 0) {
        session.clearAdopt()
      } else if (aiming) {
        stopAiming()
      } else if (selectedFeature) {
        clearFeature()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const treeSelection = treeSelectionOf(select.selected, folders, homeOf)
  const onHover = useCallback((pick: PartPick | null) => setHovered(pick), [])

  return (
    <div className="flex h-full min-h-0">
      {/* Left: the tree, Toolpath may add setups, the setup buttons, the plan's state. */}
      <div className="flex h-full min-h-0 shrink-0">
        <ResizablePanel id="left-column" side="left" {...LEFT_COLUMN} widthOnly>
          <aside className="pointer-events-auto flex h-full min-h-0 w-full flex-col border-r border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              <PlanTree
                partName={name}
                groups={groups}
                tray={tray}
                setups={setups}
                openId={open?.id ?? (openId === PART_ROW ? PART_ROW : '')}
                selection={treeSelection}
                colorOf={rowColorOf}
                onOpenPart={() => {
                  if (!held()) {
                    session.clearMiss()
                    clearFeature()
                    setOpenId(PART_ROW)
                  }
                }}
                onOpen={(id) => {
                  if (held()) {
                    return
                  }
                  session.clearMiss()
                  select.selectFolder(id === openId ? null : id)
                }}
                onSelect={(next) => {
                  if (!held()) {
                    const tag = featureOf(next.tag)?.tag ?? next.tag
                    select.placeFeature({ tag, region: null, readings: [tag], chosen: true })
                  }
                }}
                picked={picked}
                onPick={setPicked}
                edits={edits}
              />
              {setups.length === 0 ? (
                <p className="px-1 py-1.5 text-xs text-gray-500 dark:text-zinc-400">
                  No setups: Toolpath decides everything.
                </p>
              ) : null}
            </div>
            {/* Under the setups, creating setups or going into the user's own: whether the Engine
                is kept to these setups or may add setups of its own. With none, it makes them all:
                the switch changes nothing, and is not shown. */}
            {draft.setups.length > 0 ? (
              <div className="shrink-0 border-t border-gray-100 px-2 py-2 dark:border-zinc-800">
                <MayAddSetupsSwitch
                  value={draft.mayAddSetups}
                  locked={noprep ? 'Analyze the part again to keep Toolpath to your setups' : null}
                  onChange={(mayAddSetups) => {
                    if (!held()) {
                      act({ kind: 'setMayAddSetups', mayAddSetups })
                    }
                  }}
                />
              </div>
            ) : null}
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1 border-t border-gray-100 px-2 py-2 dark:border-zinc-800">
              {stateable ? (
                <>
                  <Tooltip tip={autoWaiting ?? 'Add each setup of Toolpath’s own plan, no pins.'}>
                    <span className="inline-flex">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={autoWaiting !== null}
                        onClick={() => fromPlan(false)}
                      >
                        Auto setups
                      </Button>
                    </span>
                  </Tooltip>
                  <Tooltip
                    tip={autoWaiting ?? 'Add Toolpath’s own plan: its setups, each feature pinned.'}
                  >
                    <span className="inline-flex">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={autoWaiting !== null}
                        onClick={() => fromPlan(true)}
                      >
                        Auto plan
                      </Button>
                    </span>
                  </Tooltip>
                </>
              ) : null}
              <Tooltip
                tip={
                  addBlocked ??
                  (aiming
                    ? 'Stop picking a Z axis'
                    : 'Pick a face or hole for the new setup’s Z axis')
                }
              >
                <span className="inline-flex">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={addBlocked !== null}
                    onClick={onAddSetup}
                  >
                    {aiming ? 'Cancel' : 'Add setup'}
                  </Button>
                </span>
              </Tooltip>
            </div>
            {status ? (
              <div className="shrink-0 border-t border-gray-100 px-3 py-2 text-xs text-gray-500 dark:border-zinc-800 dark:text-zinc-400">
                {status}
              </div>
            ) : null}
          </aside>
        </ResizablePanel>
      </div>

      {/* Middle and right: the part across the whole width, the view toggle, and over the part's right
          side one box at a time with the plan's actions under it — the part goes behind them. */}
      <div className="relative min-w-0 flex-1">
        <PlanViewer
          report={report}
          regionHighlights={withRegionTools}
          regionHatches={regionHatches}
          pickedRegions={pickedRegions.length > 0 ? pickedRegions : undefined}
          selection={selection.length > 0 ? selection : undefined}
          activeDirection={activeDirection}
          arrows={arrows}
          theme={theme}
          onPick={forwardPick}
          onHover={onHover}
          onMiss={forwardMiss}
          onFaceGraph={onFaceGraph}
        />
        {setups.length > 0 ? (
          <div
            className="pointer-events-none absolute top-0 left-0 z-30 flex justify-center pt-3"
            style={{ right: rightWidth }}
          >
            <div className="pointer-events-auto">
              <ViewModeToggle
                mode={paintMode}
                modes={viewModesOf({ results: false })}
                onChoose={viewMode.choose}
              />
            </div>
          </div>
        ) : null}
        {flash ? (
          <div
            role="status"
            className="pointer-events-none fixed z-50 rounded-md bg-gray-800 dark:bg-zinc-700 px-2 py-1 text-xs text-white dark:text-zinc-50 shadow"
            style={{ left: (flash.at?.x ?? 200) + 12, top: (flash.at?.y ?? 120) + 12 }}
          >
            {flash.text}
          </div>
        ) : null}

        {/* Right: one box at a time over the part; the plan's actions are in the step bar.
            Clicks between the boxes reach the part. */}
        <RightColumnFrame onWidth={setRightWidth}>{rightBox}</RightColumnFrame>
      </div>
      {choicePopup}
    </div>
  )
}
