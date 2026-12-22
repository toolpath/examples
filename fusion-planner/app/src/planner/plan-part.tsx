import {
  applyDraftAction,
  customKey,
  type DraftAction,
  type DraftFrame,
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
import {
  DIRECTION_COLORS,
  type FaceAxis,
  type PartPick,
  type RegionHighlight,
} from '@toolpath/viewer'
import { type FC, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { countedName, holeShapeOf } from '../quoting/common/hole-names'
import { ResizablePanel } from '../quoting/common/resizable-panel'
import { useUnits } from '../quoting/common/units-context'
import type { HoleSplit } from '../quoting/common/hole-splits'
import type { AddFramesView } from '../quoting/plan/add-frames'
import { directionName } from '../quoting/plan/direction-name'
import { faceHatches, facePaints, unreachablePaints } from '../quoting/plan/face-colors'
import type { FaceGraph } from '../quoting/plan/face-path'
import { featureHomes } from '../quoting/plan/dfm-plan'
import { AnalyzeRow } from '../quoting/plan/analyze-row'
import { FrameSettings, SetupSettings, type TiltState } from '../quoting/plan/folder-details'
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
  dropping,
  frameNameIn,
  setupBrings,
  stagedActions,
  stagedDirection,
  stageDrop,
  stageFace,
  stageSetup,
  tryActions,
  type StagedFrame,
} from '../quoting/plan/quick-frames'
import { tiltReachOf, withAdded } from '../quoting/plan/tilt-reach-of'
import {
  type PickedColors,
  rowColorKey,
  rowColorReader,
  rowColorsOf,
  rowSetupFrom,
} from '../quoting/plan/row-colors'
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
import { joinText, refusalText, regionLabel } from '../quoting/plan/plan-words'
import {
  aimFooter,
  allOpen,
  type AxisPick,
  backLabel,
  boxOf,
  choiceRow,
  editingLabel,
  editPencils,
  footerOf,
  groupOut,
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
  type SelectionMode,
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
import { useSameJson } from '../quoting/common/use-same-list'
import { UNANALYZED_ARROW_COLOR } from '../quoting/viewer/plan-arrows'
import { shownReach } from '../quoting/viewer/part-paint'
import { DEFAULT_MACHINE } from './engine-defaults'
import {
  addFramesFooter,
  frameDirections,
  heldForTilt,
  hoverLit,
  liveStaged,
  openFromList,
  quickFrameStep,
  reachListed,
  stagedKey,
  stagedReachFrames,
} from './frame-way'
import { type CardEdits, cardRunOf, withCardEdits } from './card-edits'
import { holesInDirections } from './holes-paint'
import type { PartInputs } from './part-inputs'
import { addFolderBlocked } from './settings'
import { LEFT_COLUMN } from './left-column'
import { RIGHT_COLUMN, RightColumnFrame } from './right-column-frame'
import { PlanViewer } from './plan-viewer'
import type { EditPlanResult } from '../quoting/plan/use-plan-draft'
import { arrowColorsOf, arrowsOf } from './setup-arrows'
import type { LocalDraft } from './use-local-draft'
import { folderAnalysisOf } from './folder-analysis'
import type { DirectionAsks } from './use-direction-asks'
import type { TiltAsk } from './use-tilt-ask'

/*
  Plan Part in the add-in: quoting's page (`public-apps/quoting/src/plan/part-plan.tsx`) recomposed
  from its ported parts for one part, with no server, estimate or assembly. The tree of setups —
  each 3+2 setup with its frames — and the part's trays on the left; the part in the middle,
  painted by direction or by what is selected, every click read by the region session (Adopt,
  Create/Edit, Take over / Keep both, the trays); one box at a time on the right — a setup's or a
  frame's card, a tray, a feature, a Z axis being picked, the Holes box (every hole, a row per group
  of identical holes, with its setup and thread).

  Every setup is on the add-in's one machine and Settings' crib; a setup's card sets its
  workholding and Process Type. A 3+2 setup's card is quoting's Add frames in place of Selection
  Mode: a click on a face lists a frame facing it (`quickFrame`), or a 3 axis setup it reaches to
  move in, all added on Confirm as one undo step, or, on a face of a frame it has, selects the
  feature it holds there; hover lights the face alone (`hoverLit`). Features are added inside a frame, from its card. Frames are added too by picking
  their Tool Z on the part (Add frame, under the tree) or by dropping a setup on the 3+2 setup. A
  frame snaps to the part's directions and its tilt directions, else faces the face's own axis. As
  an edit needs it, never as a page or setup opens, the part is read at the 3+2 setups' tilt
  (`useTiltAsk`, a metered analysis): its tilt directions' features are then offered by a 3+2
  setup's Adopt alone, as quoting offers them.
  A 3+2 setup open, or one of its frames, draws its reach round the part in place of arrows, as
  quoting does (`tiltReachOf`): a dome as wide each way as the machine tilts, with a numbered line
  for each frame and machine Z's; the frames listed on its card, or a Tool Z being picked, drawn
  among them; a frame's row pointed at in the tree standing out.

  A new setup or frame facing a direction Toolpath hasn't analyzed has it analyzed, once
  (`useDirectionAsks`): its card says "Analyzing…" until its features are in. The page keeps both
  asks (`PartAnalyses`), so an analysis that ends while Review or Settings is open is still read.

  Not yet here: picking a row's colour (each row takes its own, as quoting's `rowColorsOf` gives
  it), drawing a hole group alone, DFM.
*/

/** The add-in keeps no colours picked for rows: each row takes its own (`rowColorsOf`). */
const NO_PICKS: PickedColors = { rows: [], directions: [] }
const NO_STAGED: ReadonlyArray<StagedFrame> = []

/**
 * The first way a setup or frame cuts from: its own, or — a 3+2 setup, whose rows are its
 * frames' — its first frame's.
 */
const firstWay = (view: PlanSetupView | null | undefined): FaceDirection | undefined =>
  view ? (view.orientations[0] ?? view.frames[0]?.orientations[0]) : undefined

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

/**
 * The part's further analyses, kept by the Plan page so they outlive Plan Part: its tilt's ask, its
 * directions' asks, and where their refusals are said (Plan Part's, while it is open).
 */
export interface PartAnalyses {
  tilt: TiltAsk
  directions: DirectionAsks
  refusals: { current: (text: string) => void }
}

export interface PlanPartProps {
  name: string
  report: Record<string, unknown>
  /** The part's further analyses, kept by the page: its tilt's and its directions'. */
  analyses: PartAnalyses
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
  analyses,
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
  const { model, tiltFeatures, viewerWithout, rules, featureOf, isTrimmed } = inputs
  const draft = local.draft
  const editPlan = local.editPlan
  const { units } = useUnits()

  // --- what is open --------------------------------------------------------------------------
  const [openId, setOpenIdState] = useState<string>(PART_ROW)
  const [picked, setPicked] = useState<ReadonlySet<RowKey>>(new Set())
  const [aiming, setAiming] = useState(false)
  /** A Z axis picked for a new frame of this 3+2 setup (Add frame); null for a new setup's. */
  const [aimFrameOf, setAimFrameOf] = useState<string | null>(null)
  /** Add frames on a 3+2 setup's card: the frames staged there, by its id (`quickFrame`). */
  const [stagedFrames, setStagedFrames] = useState<{
    setupId: string
    frames: ReadonlyArray<StagedFrame>
  }>(() => ({ setupId: '', frames: [] }))
  /** A setup card's own setting edits, not confirmed yet, and their Undo run (`card-edits.ts`). */
  const [cardEdits, setCardEdits] = useState<CardEdits | null>(null)
  /**
   * A setup on Move Setups to Frames shown on the part: its features painted in its colour beside
   * the open 3+2 setup's, by the 3+2 setup's id, to show what is in that setup.
   */
  const [shownJoin, setShownJoin] = useState<{ setupId: string; id: string } | null>(null)
  /** A frame on Add frames clicked, had or listed: its arrow drawn alone, by its row's key. */
  const [shownFrame, setShownFrame] = useState<{ setupId: string; key: string } | null>(null)
  /**
   * A face clicked on a 3+2 setup's card that another setup already faces: whether to move that
   * setup in, or add a new frame, asked in the card.
   */
  const [framePrompt, setFramePrompt] = useState<{
    setupId: string
    other: string
    direction: PlanDirection
    pick: AxisPick
  } | null>(null)
  /** Add frames' work put down: its list, its prompt, and what it shows on the part. */
  const clearAddFrames = () => {
    setStagedFrames({ setupId: '', frames: [] })
    setFramePrompt(null)
    setShownJoin(null)
    setShownFrame(null)
  }
  /** Add frames' list nudging: something tried to leave with frames staged. */
  const [framesNudging, setFramesNudging] = useState(false)
  const framesNudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [hovered, setHovered] = useState<PartPick | null>(null)
  /** The tree's row the pointer is on: a folder's or a frame's id. */
  const [hoveredRow, setHoveredRow] = useState<string | null>(null)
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

  // --- the part read at the 3+2 setups' tilt ---------------------------------------------------
  // The page's ask for it (quoting's `useTiltAsk`): its report then lists the features of the
  // directions the machine tilts to, which a 3+2 setup's Adopt offers. Its refusals, and the
  // directions' asks', are said here while Plan Part is open.
  const { tilt: tiltAsk, directions: directionAsks } = analyses
  useEffect(() => {
    analyses.refusals.current = refuse
    return () => {
      analyses.refusals.current = () => {}
    }
  }, [analyses.refusals, refuse])
  /** The tilt `setups` need: the add-in's one machine's, with any 3+2 setup; else none. */
  const neededTiltOf = (setups: ReadonlyArray<DraftSetup>) =>
    Math.max(
      0,
      ...setups.map((setup) => (setup.process === '3+2' ? tiltOf(setup, rules.maxTiltOf) : 0)),
    )
  const neededTilt = neededTiltOf(draft.setups)
  /** Ask for the part read at the 3+2 setups' tilt, where it is needed and not asked yet. */
  const ensureTilt = () => {
    if (neededTilt > 0) {
      tiltAsk.ensure(neededTilt)
    }
  }
  /**
   * The tilt directions, which a frame snaps to, not in yet: on their way, or not asked. A frame's
   * Confirm waits for them (`heldForTilt`), so a frame never faces a near copy of one, which would be
   * analyzed apart (billed). Failed, a frame faces the face's own axis.
   */
  const partTilt = neededTilt > 0 ? tiltAsk.standingOf(neededTilt) : 'analyzed'
  const tiltPending = partTilt === 'analyzing' || partTilt === 'unanalyzed'
  /** What a folder's card says of its own direction's analysis (`folderAnalysisOf`). */
  const folderAnalysis = (setup: DraftSetup, frame: DraftFrame | null | undefined) =>
    folderAnalysisOf(
      !frame && setup.process === '3+2',
      directionAsks.standingOf(frame ? frame.direction : setup.direction),
    )
  /*
    An edit of the person's that can make a 3+2 setup need the tilt — adding one, turning one 3+2 —
    asks for it, as the draft after it needs it; never a page opening, a draft read or restored, or
    a stage moved. Not where the edit was refused, or left the draft as it was.
  */
  const askTiltAfter = (done: EditPlanResult | null) => {
    if (done && !('refused' in done) && done.before !== done.after) {
      const tilt = neededTiltOf(done.after.setups)
      if (tilt > 0) {
        tiltAsk.ensure(tilt)
      }
    }
  }
  /** Where the part's read at a 3+2 setup's tilt stands; `analyzed` for a 3 axis one. */
  const tiltStandingOf = (setup: DraftSetup) => (setup.process === '3+2' ? partTilt : 'analyzed')
  /** Where a 3+2 setup's tilt directions' features stand (`TiltStatus`); absent once in, or 3 axis. */
  const tiltStateOf = (setup: DraftSetup): TiltState | undefined => {
    const standing = tiltStandingOf(setup)
    return standing === 'analyzing'
      ? { analyzing: true }
      : standing === 'failed'
        ? {
            analyzing: false,
            refusal: tiltAsk.refusal,
            onRetry: () => tiltAsk.retry(neededTilt),
          }
        : undefined
  }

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
  /**
   * Every row's colour, as quoting colours them (`rowColorReader`): each setup and frame its own from
   * the palette, a 3+2 setup sharing its with its frame facing the way it is held; what no row
   * states, in its direction's loose colour. The tree, the paint, a 3+2 setup's card and reach, the
   * arrows and Review read the same.
   */
  const rowColors = useMemo(
    () =>
      rowColorReader({
        rowSetups: draft.setups.map(rowSetupFrom),
        resultSetups: [],
        picks: NO_PICKS,
        palette: DIRECTION_COLORS,
        directionIndex: inputs.planPart.directionIndex,
        directionCount: model.candidateDirections.length,
      }),
    [draft.setups, inputs, model],
  )
  const colorOf = rowColors.colorOf
  /** A setup's or frame's colour, as its row, dot and card draw it; null for one with none. */
  const rowColorOf: RowColorOf = useCallback(
    (view) =>
      rowColors.rowColor(
        view.setupId,
        view.isFrame ? view.orientations[0]?.direction : undefined,
      ) ?? (view.orientations[0] ? rowColors.colorOf(view.orientations[0]) : null),
    [rowColors],
  )
  /** The colour of what setup `setupId` cuts from a direction: its row's, else the direction's. */
  const colorIn =
    (setupId: string | undefined) =>
    (direction: PlanDirection): number =>
      colorOf({ direction, directionIndex: inputs.planPart.directionIndex(direction), setupId })
  /**
   * The colour the row of `setupId` facing a direction has, or would have, in `setups`: the draft,
   * or a preview of what Confirm makes; the row's colour in the draft where the preview has none.
   */
  const rowColorIn = (setups: ReadonlyArray<DraftSetup>, setupId: string) => {
    const setup = setups.find((each) => each.id === setupId)
    const row = setup ? rowSetupFrom(setup) : undefined
    const colors = rowColorsOf(
      setups.map(rowSetupFrom),
      NO_PICKS,
      DIRECTION_COLORS,
      inputs.planPart.directionIndex,
    )
    return (direction: PlanDirection): number =>
      (row ? colors.get(rowColorKey(row, direction)) : undefined) ?? colorIn(setupId)(direction)
  }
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
    // Add frames' work, and a setup's changes to Confirm, are the card's: another card opened, or
    // none, puts them down. The changes stay made.
    if (id !== openId) {
      clearAddFrames()
      setCardEdits(null)
    }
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
    // The tilt directions' features: only a 3+2 setup reaching them offers them (`folderReadings`).
    const tiltReadings = tiltFeatures.map((feature) => ({
      key: feature.tag,
      regions: feature.regionIdxs ?? [],
      direction: feature.machiningDirection,
      type: feature.featureType,
      label: featureTypeLabel(feature.featureType),
      tilt: true,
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
      tiltReadings,
      folders: sessionFolders,
      ignored: ignoredNow,
      directionName,
      preparationId: rules.preparationId ?? null,
      trimmed,
      holeGroupOf: holeIndex.othersOf,
    }
  }, [
    model,
    tiltFeatures,
    enginePlan,
    autoPlan,
    draft,
    featureOf,
    rules,
    ignoredNow,
    staleCustom,
    holeIndex,
  ])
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
    [homes, folders, page, readingsOfFaces, sessionWorld.folders, rowColorOf],
  )
  const partRegions = useMemo(() => model.regions.map((region) => region.idx), [model])
  /** The open folder's direction being analyzed, or failed: no features to stage from it yet. */
  // Clicks on the part inspect while the open folder's own direction is analyzed, or failed.
  const openAwaits = openAt ? folderAnalysis(openAt.setup, openAt.frame).box !== null : false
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
    // A folder awaiting its features: its clicks select, as Inspect's do, as quoting's
    // `awaitsTools`.
    if (openAwaits) {
      return { kind: 'inspect' }
    }
    // A setup stages its features; a frame of a 3+2 setup its setup's, from the frame's direction.
    return openAt
      ? {
          kind: 'folder',
          id: openAt.setup.id,
          ...(openAt.frame ? { direction: openAt.frame.direction } : {}),
        }
      : { kind: 'inspect' }
  }, [openId, openAt, aiming, openAwaits])
  /** The 3+2 setup whose features are staged, in it or in a frame of it. */
  const sessionTilted =
    sessionAt.kind === 'folder'
      ? draft.setups.find((setup) => setup.id === sessionAt.id && setup.process === '3+2')
      : undefined
  const session = useRegionSession({
    tiltOut: sessionTilted !== undefined && tiltStandingOf(sessionTilted) !== 'analyzed',
    // A click on a face is an edit begun, as staging one is (`stagedInTiltedSetup`).
    onMiss: () => {
      if (sessionTilted) {
        ensureTilt()
      }
    },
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
  /**
   * The 3+2 setup whose card is open, where a click on the part adds frames (in place of Selection
   * Mode); null elsewhere, or while a Z axis is picked or an edit is open (a feature's or a hole
   * group's), which takes the clicks, as Create/Edit does.
   */
  const quickFramesSetup =
    !aiming &&
    !session.editing &&
    !session.group &&
    openAt &&
    !openAt.frame &&
    openAt.setup.process === '3+2'
      ? openAt.setup
      : null
  /**
   * The frames staged on the open 3+2 setup's card that still stand on the draft (`liveStaged`): one
   * the draft lost under the list (an undo, a row removed) is let go. None elsewhere.
   */
  const framesStaged = useMemo(
    () =>
      quickFramesSetup && stagedFrames.setupId === quickFramesSetup.id
        ? liveStaged(stagedFrames.frames, quickFramesSetup, draft.setups, frameDirections(model))
        : NO_STAGED,
    [quickFramesSetup, stagedFrames, draft.setups, model],
  )
  /**
   * The draft as Confirm would leave it, Add frames' list added to the open 3+2 setup: the names
   * and colours the list's frames show, on its card and on the reach. The draft where it refuses.
   */
  const framesLanded = useMemo(() => {
    if (!quickFramesSetup) {
      return draft
    }
    const tried = tryActions(draft, stagedActions(framesStaged, quickFramesSetup.id), rules)
    return 'draft' in tried ? tried.draft : draft
  }, [draft, framesStaged, quickFramesSetup, rules])
  /** The way of the frame shown from Add frames on the open 3+2 setup's card; null for none. */
  const frameShownWay = (() => {
    if (!quickFramesSetup || shownFrame?.setupId !== quickFramesSetup.id) {
      return null
    }
    const staged = framesStaged.find((frame) => stagedKey(frame) === shownFrame.key)
    if (staged) {
      return staged.kind === 'drop' ? null : stagedDirection(staged, draft.setups)
    }
    return (
      frameDirectionsOf(quickFramesSetup).find(
        (direction) => JSON.stringify(direction) === shownFrame.key,
      ) ?? null
    )
  })()
  /** The setup shown from Move Setups to Frames on the open 3+2 setup's card; null for none. */
  const joinShown =
    quickFramesSetup &&
    shownJoin?.setupId === quickFramesSetup.id &&
    draft.setups.some((each) => each.id === shownJoin.id)
      ? shownJoin.id
      : null
  /** The leave rule for Add frames' list: frames staged hold the leaving, the list nudging. */
  const holdFrames = (): boolean => {
    if (framesStaged.length === 0) {
      return false
    }
    setFramesNudging(true)
    if (framesNudgeTimer.current) {
      clearTimeout(framesNudgeTimer.current)
    }
    framesNudgeTimer.current = setTimeout(() => setFramesNudging(false), 2500)
    return true
  }
  /** The leave rule: true where staged work holds what the caller is about to do. */
  const held = () => session.hold() || holdFrames()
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
  // A frame may face a tilt direction of the part's too, which no setup is held along.
  const aimMatch = session.axis
    ? matchDirection(
        aimFrameOf ? frameDirections(model) : model.candidateDirections,
        pickedDirection(session.axis),
      )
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
  /**
   * The colour the picked direction (`aimMatch`) gives the row it makes, as the box and the reach show it while
   * it is picked: the row's own once it is in (`rowColorsOf` of the setups as they would be), a new
   * setup's or a new frame's. Null where the draft refuses it, or with none picked.
   */
  const aimColor = ((): number | null => {
    if (!aimMatch) {
      return null
    }
    const direction = aimMatch.direction
    const aimed = '\u0000aimed'
    const tried = applyDraftAction(
      draft,
      aimFrameOf
        ? { kind: 'addFrame', setupId: aimFrameOf, direction }
        : { kind: 'addSetup', direction, id: aimed },
      rules,
    )
    if ('refused' in tried) {
      return null
    }
    const after = tried.draft.setups
    const aimedSetup = aimFrameOf ? after.find((setup) => setup.id === aimFrameOf) : undefined
    return (
      rowColorsOf(
        after.map(rowSetupFrom),
        NO_PICKS,
        DIRECTION_COLORS,
        inputs.planPart.directionIndex,
      ).get(aimedSetup ? rowColorKey(aimedSetup, direction) : aimed) ?? null
    )
  })()
  /**
   * The features a click's face is in, the viewer's pick for the click first, as the plan spells
   * them: what a click on a 3+2 setup's card selects where a frame faces that way (`showClicked`).
   */
  const readingsAt = (pick: PartPick): Array<string> => [
    ...new Set([...pick.ranked, ...pick.owners].map((tag) => featureOf(tag)?.tag ?? tag)),
  ]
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
    // A 3+2 setup's card: a click lists a frame facing the face (`quickFrame`), not Adopt.
    if (quickFramesSetup) {
      const readings = readingsAt(pick)
      // The feature selected clicked again: kept as it is.
      if (selectedTag !== null && readings.includes(selectedTag)) {
        return
      }
      clearFeature()
      quickFrame(quickFramesSetup, pick.region, pick.faceAxis ?? null, readings)
      return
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
    // A setup shown from Move Setups to Frames: its own faces in its colour, over the open 3+2
    // setup's paint.
    const withJoinShown = (paints: Array<RegionHighlight>): Array<RegionHighlight> => {
      if (joinShown === null) {
        return paints
      }
      const extra = facePaints(
        shownFaces({
          faces: paintFaces,
          setups,
          openId: joinShown,
          everyFrame: false,
          uncovered: false,
        }).filter((face) => face.kind === 'direction'),
        colorOf,
        true,
      )
      const taken = new Set(extra.map((paint) => paint.region))
      return [...paints.filter((paint) => !taken.has(paint.region)), ...extra]
    }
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
      return withJoinShown(facePaints(own, colorOf, true))
    }
    const faces = shownFaces({
      faces: paintFaces,
      setups,
      openId: openFolderId,
      everyFrame: true,
      uncovered: false,
    })
    const kept = unreachableHere ? faces.filter((face) => face.kind !== 'otherDirection') : faces
    return withJoinShown(facePaints(kept, colorOf, openFolderId !== null))
  }, [
    paintFaces,
    paintMode,
    selectedFeature,
    setups,
    open?.id,
    unreachableHere,
    joinShown,
    colorOf,
  ])
  const holesPainted =
    holesOpen && paintMode === 'directions'
      ? holesInDirections(
          holesRows.map((row) => ({ tag: row.group.holes[0]!.tag, regions: row.regions })),
          {
            directionOf: (tag) => featureOf(tag)?.direction,
            homeColorOf: (tag) => {
              const home = homeOf(tag)
              const view = home ? folders.find((each) => each.id === home.id) : undefined
              return view ? rowColorOf(view) : null
            },
            directionColorOf: colorIn(undefined),
          },
        )
      : null
  const regionHighlights = useSameList(holesPainted ?? regionHighlightsNow)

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
  // On a 3+2 setup's card, the face under the pointer alone: what a click lists a frame for.
  const toolPreview =
    hovered && !session.choice
      ? hoverLit(session.ctx, hovered.region, shiftHeld, altHeld, quickFramesSetup !== null)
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
      ? { regions: adopted, color: colorOf({ ...folderWay, setupId: open?.setupId }) }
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
  }, [page, open?.id, paintMode, colorOf])
  const regionHatches = useSameList(
    overlay ? hatches.filter((hatch) => !overlay.touched.has(hatch.region)) : hatches,
  )
  /*
    A 3+2 setup's reach round the part, as quoting draws it (`tiltReachOf`, `TiltReachView`): the
    section of a sphere its tool reaches, as wide each way as the machine tilts (`MAX_TILT_DEG`),
    with a numbered line for each of its frames and one for machine Z, each in its row's colour.
  */
  /** The open 3+2 setup, or the setup of the frame open: its reach drawn in place of arrows. */
  const reaching = openAt?.setup.process === '3+2' ? openAt.setup : null
  const reachFrames = reaching ? framesOf(reaching) : []
  /*
    The frame of the open 3+2 setup facing the way the selected feature is cut, for a feature the
    setup holds: drawn alone, as a feature selected shows only its own way. Frames listed on the
    card draw the whole reach (`reachStaged`): nothing is selected while they hold the card.
  */
  const selectedWay =
    selectedTag !== null && openAt && page.find.holds(openAt.setup.id, selectedTag)
      ? featureOf(selectedTag)?.direction
      : undefined
  const selectedFrame =
    selectedWay && openAt && !openAt.frame
      ? reachFrames.find((frame) => sameDirection(frame.direction, selectedWay))
      : undefined
  const tiltReach = reaching
    ? tiltReachOf(reaching, reachFrames, {
        maxTiltOf: rules.maxTiltOf,
        colorOf: colorIn(reaching.id),
        open: openAt?.frame?.id ?? selectedFrame?.id ?? null,
        // A frame open, or the selected feature's: its line drawn alone.
        alone: true,
      })
    : null
  /** A new frame's Tool Z picked (Add frame): drawn among its setup's frames as if added. */
  const reachAimed = (() => {
    const setup = aiming && aimFrameOf ? draft.setups.find((each) => each.id === aimFrameOf) : null
    if (!setup) {
      return null
    }
    const existing = framesOf(setup)
    const aimed = aimMatch
      ? [{ id: 'aim', name: `Frame ${existing.length + 1}`, direction: aimMatch.direction }]
      : []
    const inDraft = colorIn(setup.id)
    return tiltReachOf(setup, withAdded(existing, aimed), {
      maxTiltOf: rules.maxTiltOf,
      // The frame picked in the colour its card shows (`aimColor`), the others in their own.
      colorOf: (direction) =>
        aimMatch && aimColor !== null && sameDirection(direction, aimMatch.direction)
          ? aimColor
          : inDraft(direction),
      // The hold the frame is picked against.
      picking: true,
    })
  })()
  /*
    On a 3+2 setup's card, Add frames' list: each frame listed, and a setup shown from Move Setups
    to Frames, drawn as if added, named as the frame it would become.
  */
  const reachStaged = (() => {
    if (!quickFramesSetup || (framesStaged.length === 0 && joinShown === null)) {
      return null
    }
    const listed = reachListed(framesStaged, joinShown)
    // The list with a setup shown among it is tried apart: Confirm adds the list alone.
    const tried =
      listed === framesStaged
        ? null
        : tryActions(draft, stagedActions(listed, quickFramesSetup.id), rules)
    const landed = tried === null ? framesLanded : 'draft' in tried ? tried.draft : draft
    const after = landed.setups.find((each) => each.id === quickFramesSetup.id)
    const staged = stagedReachFrames(quickFramesSetup, listed, draft.setups, after)
    return tiltReachOf(quickFramesSetup, withAdded(framesOf(quickFramesSetup), staged), {
      maxTiltOf: rules.maxTiltOf,
      // Each in the colour its row will have once added.
      colorOf: rowColorIn(landed.setups, quickFramesSetup.id),
    })
  })()
  /** The reach of the 3+2 setup open: its frames being picked or listed among them. */
  const reachOpen = aiming ? reachAimed : (reachStaged ?? tiltReach)
  /** The place on `reach` of the frame facing `way`; -1 for none. */
  const placeOn = (reach: typeof reachOpen, way: PlanDirection | null | undefined): number =>
    way && reach ? reach.frames.findIndex((each) => sameDirection(each.direction, way)) : -1
  /*
    The frame whose row in the tree the pointer is on, and its 3+2 setup: its line stands out while
    it is. With no reach drawn for it, its setup's whole reach is drawn, the frame's line standing
    out. None while picking a Z axis.
  */
  const hoveredAt = !aiming && hoveredRow ? locate(draft.setups, hoveredRow) : undefined
  const hoveredSetup =
    hoveredAt?.frame && hoveredAt.setup.process === '3+2' ? hoveredAt.setup : undefined
  const hoveredFrames = hoveredSetup ? framesOf(hoveredSetup) : []
  /** The place on the open 3+2 setup's reach of the frame pointed at; -1 for none. */
  const hoveredOn =
    reaching && hoveredSetup?.id === reaching.id
      ? placeOn(reachOpen, hoveredFrames.find((frame) => frame.id === hoveredRow)?.direction)
      : -1
  const reachHovered =
    hoveredSetup && hoveredOn < 0
      ? tiltReachOf(hoveredSetup, hoveredFrames, {
          maxTiltOf: rules.maxTiltOf,
          colorOf: colorIn(hoveredSetup.id),
          open: hoveredRow,
        })
      : null
  /** The reach round the part: the one pointed at, else the open setup's. */
  const reachNow = reachHovered ?? reachOpen
  /** The place on the reach of the frame shown from the 3+2 setup's card; -1 for none. */
  const shownAt = reachHovered ? -1 : placeOn(reachNow, frameShownWay)
  /** The frame pointed at, else the one shown: it stands out, as an open frame's does. */
  const standsOut = hoveredOn >= 0 ? hoveredOn : shownAt
  // The add-in has no toolbar Arrows: its arrows always stand by the part, so does a reach.
  const reachDrawn = useSameJson(
    shownReach({
      reach: reachNow && standsOut >= 0 ? { ...reachNow, open: standsOut } : reachNow,
      arrows: true,
    }),
  )
  // A 3+2 setup's machine Z and frames are lines on its reach, never arrows: none while one is
  // open or pointed at, nor while a Z axis is picked.
  // One per setup with nothing open, a 3+2 setup's its machine Z (`arrowsOf`), as quoting draws them.
  const arrows = useSameList(
    aiming || reaching || reachHovered
      ? []
      : arrowsOf(open ? [open] : setups, draft.setups, inputs.planPart.directionIndex),
  )
  /**
   * The arrows' colours: each of the part's directions in the colour of the first setup held along
   * it, else its loose colour (`rowColorReader`), as quoting colours them.
   */
  const arrowColors = useSameJson(
    arrowColorsOf(
      model.candidateDirections,
      draft.setups,
      rowColors.rowColors,
      rowColors.looseColors,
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
  /**
   * A setting edit on setup `setupId`'s card (its process, workholding, vise grip): made at once,
   * in one Undo run with the card's others while that run is still the draft's last step, so the
   * card's Discard takes them all back (`card-edits.ts`).
   */
  const editSetting = (setupId: string, action: DraftAction) => {
    const run = cardRunOf(cardEdits, setupId, local.editRun) ?? crypto.randomUUID()
    const done = editPlan(action, { coalesce: run })
    if (done && 'refused' in done) {
      refuse(done.refused)
    } else if (done) {
      setCardEdits({ setupId, run })
    }
    return done
  }
  /** The open setup card's changes' run, while its Confirm and Discard still have them. */
  const openCardRun =
    openAt && !openAt.frame ? cardRunOf(cardEdits, openAt.setup.id, local.editRun) : null
  /** The open setup card's changes taken back, where they are still one step to take. */
  const discardCardEdits = () => {
    if (openCardRun !== null) {
      local.undo()
    }
    setCardEdits(null)
  }
  /** The card closed, as its Confirm closes it, with nothing staged to add. */
  const closeCard = () => {
    session.clearMiss()
    clearFeature()
    setOpenId(PART_ROW)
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
    // setup, where it lands. Not over staged work, frames staged on a 3+2 setup's card too.
    if (!isStaged(session.staged) && framesStaged.length === 0) {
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
  /** A new setup's Z axis being picked (Add setup), or a new frame's Tool Z (Add frame). */
  const addingSetup = aiming && aimFrameOf === null
  const addingFrame = aiming && aimFrameOf !== null
  /** The 3+2 setup open, or the setup of the frame open: where Add frame adds one. */
  const frameSetup = openAt?.setup.process === '3+2' ? openAt.setup : null
  /** Add setup: a Z axis picked on the part, or, pressed again, that picking stopped. */
  const onAddSetup = () => {
    if (!held()) {
      setAimFrameOf(null)
      setAiming(!addingSetup)
    }
  }
  /** A 3+2 setup's Add frame: a Tool Z picked on the part, or, pressed again, that stopped. */
  const onAddFrame = (setupId: string) => {
    if (!held()) {
      // Its tilt directions, which the frame snaps to, asked for where not in yet.
      ensureTilt()
      setAimFrameOf(setupId)
      setAiming(!addingFrame)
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
  /*
    Something staged in an open 3+2 setup's tools, or a frame's — a click on the part, a feature
    opened to edit — is an edit of the person's: the part read at the setups' tilt is asked for then,
    where it is not in yet (`ensureTilt`), never as the setup or frame opens. A hole group's edit
    only takes holes out, reading nothing at the tilt: it asks nothing.
  */
  const stagedInTiltedSetup =
    box === 'folder' &&
    openAt?.setup.process === '3+2' &&
    session.group === null &&
    isStaged(session.staged)
  useEffect(() => {
    if (stagedInTiltedSetup) {
      ensureTilt()
    }
    // As something is first staged; `ensureTilt` is new each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stagedInTiltedSetup])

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

  // --- Add frames, on a 3+2 setup's card (quoting's `quick-frames.ts`) --------------------------
  /** The 3 axis setups with features that could move into 3+2 setup `setup` on `landed`. */
  const joinableInto = (setup: DraftSetup, landed: typeof draft) =>
    landed.setups.filter(
      (other) =>
        other.id !== setup.id &&
        other.process === '3axis' &&
        other.features.length > 0 &&
        !(
          'refused' in
          tryActions(landed, [{ kind: 'joinSetup', id: other.id, setupId: setup.id }], rules)
        ),
    )
  /**
   * Confirm on a 3+2 setup's card: the frames listed added, in one undo step: in the card's own
   * changes' run (`run`), where it has them, so Undo takes the setup's changes and its frames back
   * together. True where they were.
   */
  const confirmFrames = (setup: DraftSetup, run: string | null = null): boolean => {
    if (framesStaged.length === 0) {
      return false
    }
    if (tiltPending) {
      ensureTilt()
      return false
    }
    const actions = stagedActions(framesStaged, setup.id)
    const tried = tryActions(draft, actions, rules)
    if ('refused' in tried) {
      refuse(refusalText(tried.refused, { setups: draft.setups, maxTiltOf: rules.maxTiltOf }))
      return false
    }
    const coalesce = run ?? crypto.randomUUID()
    for (const action of actions) {
      const done = editPlan(action, { coalesce })
      if (!done || 'refused' in done) {
        if (done) {
          refuse(done.refused)
        }
        return false
      }
    }
    // The new frames' directions analyzed where Toolpath hasn't yet, in one job: their features
    // follow.
    directionAsks.analyze(
      framesStaged.flatMap((frame) => {
        const way = frame.kind === 'drop' ? null : stagedDirection(frame, draft.setups)
        return way ? [way] : []
      }),
    )
    clearAddFrames()
    return true
  }
  /**
   * A face of 3+2 setup `setup` clicked on its card that its frame facing `way` faces already: the
   * feature the setup holds there (`readings`, the frame's own first) selected, as its row in the
   * tree selects it; else that frame shown, as its row on the card shows it. Selecting waits on the
   * leave rule, as the card goes.
   */
  const showClicked = (
    setup: DraftSetup,
    region: number,
    way: PlanDirection,
    readings: ReadonlyArray<string>,
  ) => {
    const frameId = frameIdOf(setup.id, way)
    const inSetup = readings.filter((tag) => page.find.holds(setup.id, tag))
    const tags = [
      ...inSetup.filter((tag) => page.find.holds(frameId, tag)),
      ...inSetup.filter((tag) => !page.find.holds(frameId, tag)),
    ]
    if (tags.length === 0) {
      setShownFrame({ setupId: setup.id, key: JSON.stringify(way) })
      return
    }
    if (held()) {
      return
    }
    select.placeFeature({ tag: tags[0]!, region, readings: tags, chosen: tags.length < 2 })
  }
  /**
   * A click on a 3+2 setup's card, as `quickFrameStep` decides it: the face's own axis snapped to
   * the part's directions and tilt directions (`frameDirections`), then a frame facing it listed
   * (`stageFace`), or, listed already, taken off; refused; what was clicked shown (`showClicked`)
   * where the setup has that frame; the setup listed to move in that brings it shown; or asked
   * whether to move in a setup facing that way. Frames only: features are added in the frame.
   */
  const quickFrame = (
    setup: DraftSetup,
    region: number,
    faceAxis: FaceAxis | null,
    readings: ReadonlyArray<string>,
  ) => {
    if (faceAxis) {
      // Its tilt directions' features, asked for where not in yet: the frame's, once opened.
      ensureTilt()
    }
    const step = quickFrameStep({
      setup,
      region,
      faceAxis,
      directions: frameDirections(model),
      staged: framesStaged,
      setups: draft.setups,
      joinableAfter: (staged) => {
        const preview = tryActions(draft, stagedActions(staged, setup.id), rules)
        return 'draft' in preview ? joinableInto(setup, preview.draft) : []
      },
      // Tried as Confirm would add them, so one beyond the machine's tilt is never listed.
      refusalOf: (staged) => {
        const tried = tryActions(draft, stagedActions(staged, setup.id), rules)
        return 'refused' in tried
          ? refusalText(tried.refused, { setups: draft.setups, maxTiltOf: rules.maxTiltOf })
          : null
      },
    })
    switch (step.kind) {
      case 'refuse':
        // The prompt for an earlier face goes with it, as quoting's does before a refusal.
        setFramePrompt(null)
        refuse(step.words)
        return
      case 'show':
        setFramePrompt(null)
        showClicked(setup, region, step.way, readings)
        return
      case 'ignore':
        // The setup listed to move in that brings that frame: its row shown, its arrow alone.
        setShownFrame({ setupId: setup.id, key: step.key })
        return
      case 'prompt':
        setFramePrompt({
          setupId: setup.id,
          other: step.other,
          direction: step.way,
          pick: step.pick,
        })
        return
      case 'stage':
        setFramePrompt(null)
        setStagedFrames({ setupId: setup.id, frames: step.frames })
    }
  }
  /**
   * A 3+2 setup card's Add frames: the frames it has (Edit, Remove), those staged, each named as it
   * will be once added, the prompt for a face a setup already faces, and the 3 axis setups with
   * features it can take in as frames. Only the open 3+2 setup's card has it (`quickFramesSetup`),
   * so the list as Confirm leaves it is `framesLanded`.
   */
  const addFramesOf = (setup: DraftSetup): AddFramesView => {
    const after = framesLanded.setups.find((each) => each.id === setup.id)
    // Each frame in its row's colour, those listed as they will be once added (`rowColorIn`).
    const rowColor = rowColorIn(framesLanded.setups, setup.id)
    const colorFor = (direction: PlanDirection) => cssColor(rowColor(direction))
    const existing = frameDirectionsOf(setup).map((direction, index) => {
      const count =
        locate(draft.setups, frameIdOf(setup.id, direction))?.frame?.features.length ?? 0
      return {
        key: JSON.stringify(direction),
        name: `Frame ${index + 1}`,
        detail: count === 0 ? 'no features' : plural(count, 'feature'),
        color: colorFor(direction),
        dropping: dropping(framesStaged, direction),
        shown: frameShownWay !== null && sameDirection(frameShownWay, direction),
      }
    })
    const rows = framesStaged.flatMap((frame) => {
      const direction = frame.kind === 'drop' ? null : stagedDirection(frame, draft.setups)
      if (!direction) {
        return []
      }
      const joined =
        frame.kind === 'setup' ? draft.setups.find((each) => each.id === frame.setupId) : undefined
      return [
        {
          key: stagedKey(frame),
          name: frameNameIn(after, direction) ?? 'New frame',
          // A face's region, or what a moved setup brings: frames only, nothing else comes in.
          from:
            frame.kind === 'face'
              ? regionLabel([frame.pick.region])
              : joined
                ? setupBrings(joined)
                : 'a setup',
          color: colorFor(direction),
          shown: frameShownWay !== null && sameDirection(frameShownWay, direction),
        },
      ]
    })
    const joinable = joinableInto(setup, framesLanded)
    const asked =
      framePrompt && framePrompt.setupId === setup.id
        ? draft.setups.find((each) => each.id === framePrompt.other)
        : undefined
    /** The direction of the frame it has whose row is `key` (Edit, Remove). */
    const directionOfKey = (key: string): PlanDirection | null =>
      frameDirectionsOf(setup).find((each) => JSON.stringify(each) === key) ?? null
    return {
      existing,
      rows,
      tilt: tiltStateOf(setup),
      prompt:
        framePrompt && asked
          ? {
              setupName: asked.name,
              onMove: () => {
                setStagedFrames({ setupId: setup.id, frames: stageSetup(framesStaged, asked.id) })
                setFramePrompt(null)
              },
              onFrame: () => {
                setStagedFrames({
                  setupId: setup.id,
                  frames: stageFace(framesStaged, {
                    direction: framePrompt.direction,
                    pick: framePrompt.pick,
                  }),
                })
                setFramePrompt(null)
              },
            }
          : null,
      setups: joinable.map((other) => ({
        id: other.id,
        name: other.name,
        detail: `${directionName(other.direction)} · ${plural(other.features.length, 'feature')}`,
        shown: joinShown === other.id,
      })),
      onShowFrame: (key) =>
        setShownFrame(
          shownFrame?.setupId === setup.id && shownFrame.key === key
            ? null
            : { setupId: setup.id, key },
        ),
      onShow: (id) => setShownJoin(joinShown === id ? null : { setupId: setup.id, id }),
      nudging: framesNudging,
      onLight: session.setLit,
      onRemove: (key) =>
        setStagedFrames({
          setupId: setup.id,
          frames: framesStaged.filter((frame) => stagedKey(frame) !== key),
        }),
      onOpen: (key) => {
        const direction = directionOfKey(key)
        // A frame it has: with nothing listed, it opens. Else the card holds, its footer nudging:
        // the list is added by Confirm alone (`openFromList`), and a listed frame has no Edit.
        if (openFromList(framesStaged) === 'hold') {
          holdFrames()
          return
        }
        if (direction) {
          session.clearMiss()
          clearFeature()
          setOpenId(frameIdOf(setup.id, direction))
        }
      },
      onDrop: (key) => {
        const direction = directionOfKey(key)
        if (direction) {
          setStagedFrames({ setupId: setup.id, frames: stageDrop(framesStaged, direction) })
        }
      },
      onJoin: (id) => setStagedFrames({ setupId: setup.id, frames: stageSetup(framesStaged, id) }),
      // Lit, too, by the setup's own changes, with nothing listed (`withCardEdits`).
      footer: withCardEdits(
        heldForTilt(addFramesFooter(framesStaged), tiltPending),
        openCardRun !== null,
        framesStaged.length > 0,
      ),
      onDiscard: () => {
        clearAddFrames()
        discardCardEdits()
      },
      // Done, the card closes, as a folder's Confirm closes it; refused, it stays open. With
      // nothing listed, the setup's changes are kept as made.
      onConfirm: () => {
        if (framesStaged.length === 0 || confirmFrames(setup, openCardRun)) {
          closeCard()
        }
      },
    }
  }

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
    /** A 3+2 setup's own card adds frames by a click (`quickFrame`), but for an edit open in it. */
    const framesCard = quickFramesSetup !== null
    /** Its own direction's analysis: a 3+2 setup's own never in its tools' place. */
    const analysis = folderAnalysis(setup, frame)
    const way = frame ? frame.direction : setup.direction
    const onAnalyze = () =>
      analysis.row === 'retry' ? directionAsks.retry(way) : directionAsks.analyze([way])
    const settings = frame ? (
      <>
        <FrameSettings frame={frame} color={color} />
        <AnalyzeRow analysis={analysis.row ? 'unanalyzed' : undefined} onAnalyze={onAnalyze} />
      </>
    ) : (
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
        analysis={analysis.row ? 'unanalyzed' : undefined}
        onAnalyze={onAnalyze}
        // Each made at once, the card's Confirm lit to keep them and Discard to take them back.
        onWorkholding={(workholding) =>
          editSetting(setup.id, {
            kind: 'setWorkholding',
            setupId: setup.id,
            workholding,
            processes: SETUP_PROCESSES,
          })
        }
        onViseGrip={(viseGrip) =>
          editSetting(setup.id, { kind: 'setViseGrip', setupId: setup.id, viseGrip })
        }
        onProcess={(process) =>
          askTiltAfter(
            editSetting(setup.id, {
              kind: 'setProcess',
              setupId: setup.id,
              process,
              processes: SETUP_PROCESSES,
            }),
          )
        }
      />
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
              // A 3+2 setup's tilt as it is read, in its frames too.
              tilt: tiltStateOf(setup),
            }
          : {
              kind: 'create' as const,
              regions: session.selection,
              effects: session.effects,
              overlaps,
            }
    return (
      <FolderCard
        analyzing={analysis.box === 'analyzing' ? `Analyzing ${directionName(way)}…` : null}
        failed={
          analysis.box === 'failed'
            ? {
                refusal: directionAsks.refusalOf(way),
                onRetry: () => directionAsks.retry(way),
                onDelete: () => edits.onRemove(open.id),
                deleteLabel: `Delete ${level}`,
              }
            : undefined
        }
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
        // A 3+2 setup's card adds frames by a click (`quickFrame`), in place of Selection Mode.
        addFrames={box === 'folder' && framesCard ? addFramesOf(setup) : undefined}
        tools={
          box === 'folder' && !framesCard
            ? {
                mode: session.mode,
                onMode: (mode: SelectionMode) => {
                  session.setMode(mode)
                  // An edit of the person's in a 3+2 setup or a frame: its tilt asked for where not
                  // in yet.
                  if (setup.process === '3+2') {
                    ensureTilt()
                  }
                },
                noprep,
                overlap: session.overlap,
                onOverlap: session.setOverlap,
                staging,
                nudging: session.nudging,
                onLight: session.setLit,
                // Lit, too, by the setup's own changes, with nothing staged (`withCardEdits`).
                footer: withCardEdits(
                  footerOf({ kind: 'folder', mode: session.mode }, session.staged, ignoredNow),
                  openCardRun !== null,
                  isStaged(session.staged),
                ),
                onDiscard: () => {
                  session.discard()
                  discardCardEdits()
                },
                onConfirm:
                  openCardRun !== null && !isStaged(session.staged) ? closeCard : confirmAndClose,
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
    // A frame waits for the tilt directions it may snap to (`heldForTilt`).
    if (frameAim && tiltPending) {
      ensureTilt()
      return
    }
    const id = crypto.randomUUID()
    const added = editPlan(
      frameAim
        ? { kind: 'addFrame', setupId: frameAim.id, direction: aimMatch.direction }
        : { kind: 'addSetup', direction: aimMatch.direction, id },
    )
    // A setup added 3+2 needs the tilt, asked as the draft shows it.
    askTiltAfter(added)
    if (!added || 'refused' in added) {
      if (added) {
        refuse(added.refused)
      }
      return
    }
    setOpenId(frameAim ? frameIdOf(frameAim.id, aimMatch.direction) : id)
    // Its direction analyzed where Toolpath hasn't yet: its features follow.
    directionAsks.analyze([aimMatch.direction])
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
      color={aimMatch ? cssColor(aimColor ?? colorIn(undefined)(aimMatch.direction)) : undefined}
      onClose={stopAiming}
      rowLabel={frameAim ? 'Tool Z' : 'Setup Z'}
      direction={aimMatch && session.axis ? pickLabel(session.axis) : null}
      onFlip={session.flipAxis}
      miss={session.axisMiss}
      taken={aimTaken ? { name: aimTaken.name, onOpen: () => setOpenId(aimTaken.id) } : null}
      nudging={session.nudging}
      footer={heldForTilt(
        aimFooter(frameAim ? 'addFrame' : 'add', session.axis !== null, aimTaken?.name ?? null),
        frameAim !== undefined && tiltPending,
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
                onHoverFolder={setHoveredRow}
                edits={edits}
                // A folder's direction not in yet, or failed, said on its row, as quoting's tree says it.
                analysisOf={directionAsks.analysisOf}
                failedOf={(direction) => directionAsks.standingOf(direction) === 'failed'}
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
                  (addingSetup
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
                    {addingSetup ? 'Cancel' : 'Add setup'}
                  </Button>
                </span>
              </Tooltip>
              {/* A 3+2 setup or one of its frames open: a frame added by its Tool Z, as quoting's
                  Add frame does. Its card adds frames by a click on a face, too. */}
              {frameSetup ? (
                <Tooltip
                  tip={
                    addingFrame
                      ? 'Stop picking a Tool Z'
                      : 'Pick a face or hole on the part for the new frame’s Tool Z'
                  }
                >
                  <span className="inline-flex">
                    <Button variant="secondary" size="sm" onClick={() => onAddFrame(frameSetup.id)}>
                      {addingFrame ? 'Cancel' : 'Add frame'}
                    </Button>
                  </span>
                </Tooltip>
              ) : null}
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
          withoutFeatures={viewerWithout}
          regionHighlights={withRegionTools}
          regionHatches={regionHatches}
          pickedRegions={pickedRegions.length > 0 ? pickedRegions : undefined}
          selection={selection.length > 0 ? selection : undefined}
          activeDirection={activeDirection}
          arrows={arrows}
          arrowColors={arrowColors}
          tiltReach={reachDrawn}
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
