import {
  type EnginePlan,
  type FaceGroup,
  holeKindOf,
  type NotMachinedWhy,
  planDetails,
  sameDirection,
  whyOf,
} from '@toolpath/plan'
import { Alert } from '@toolpath/ui'
import {
  DIRECTION_COLORS,
  directionColor,
  type PartPick,
  type RegionHighlight,
} from '@toolpath/viewer'
import { allViews, shownFaces } from '@toolpath/plan/parts'
import { type FC, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  causesOf,
  groupNotMachined,
  notMachinedAdvice,
  notMachinedDetail,
  type NotMachinedEntry,
  notMachinedReason,
} from '../quoting/estimate/dfm/not-machined'
import type { RegionFrameRequest } from '../quoting/estimate/part-viewer'
import { isDirection } from '../quoting/estimate/setup-direction'
import type { ResolvedLine } from '../quoting/estimate/types'
import { dfmPaint, notMachinedPaint } from '../quoting/plan/dfm-plan'
import { rowColorReader } from '../quoting/plan/row-colors'
import { directionName } from '../quoting/plan/direction-name'
import { DONE_COLOR, faceHatches, facePaints } from '../quoting/plan/face-colors'
import { frameRequestFor } from '../quoting/plan/feature-view'
import { NotMachinedList, type RowGroup } from '../quoting/plan/not-machined-list'
import { NotMachinedPanel } from '../quoting/plan/plan-tools'
import type { NotMachinedReason } from '../quoting/plan/plan-words'
import { customView } from '../quoting/plan/region-view'
import {
  selectionColorsOf,
  selectionTheme,
  useViewMode,
  type ViewMode,
} from '../quoting/plan/view-mode'
import { UNANALYZED_ARROW_COLOR } from '../quoting/viewer/plan-arrows'
import { reviewRowSetups, type SetupOperations } from './operations'
import type { PartInputs } from './part-inputs'
import {
  cycleSeconds,
  programLines,
  type ProgramPlanInput,
  type ProgramToolpaths,
} from './program/program-lines'
import { ProgramView } from './program/program-view'
import { useProgram } from './program/use-program'
import { rowRules } from './program/program-rules'
import { type ListRow, listRowsOf, rowOfRegion } from './review-rows'
import { checkGeometry, type CheckPlanInput, checkTimes, ruleFlags } from './rule-check'
import { rulesChecked } from './rule-sets'
import { useRuleSets } from './use-rule-sets'
import { useUnits } from '../quoting/common/units-context'
import type { LocalDraft } from './use-local-draft'
import { ProgramCanvas } from './program-canvas'

/*
  Review: Toolpath's plan, as the estimate prototype's View program shows a program
  (`program/program-view.tsx`): the part across the whole room; on the left its operations under
  their folders and its tools, each operation and folder ticked to load into Fusion or not; on the
  right an operation's or a tool's details, a tool with its drawing. No timeline or simulation
 . View program's lines are built from the plan and its kept toolpaths
  (`program/program-lines.ts`), its selection and focus kept by `program/use-program.ts`.
  Over the part, at the top, quoting's Review Plan views (`view-mode.ts`), painted as its
  `part-plan.tsx` paints them:
  - Selected: bare, but for the selected folder's own work in its colour; with the Not machined list
    open, what Not Machined paints.
  - Directions: every setup's work in its direction's colour, shared faces hatched.
  - Not Machined: the faces the plan leaves, red, and what is selected, the rest of the part hidden.
  - Rules, with a rule set chosen in Settings: the plan checked against it in
    the palette (`rule-check.ts`, quoting's checker), each flagged feature in its worst rule's
    colour and what nothing machines red; the rows and an operation's details carry the rules'
    marks (`program/program-rules.ts`), and a mark pressed shows its features on the part.
  On the right, opened from the Not machined row,
  quoting's Not machined list — each feature left, grouped by why, with the limit it met and how to
  get it machined. Its rows and reasons are worked out as quoting's `part-plan.tsx` works them out,
  but for the DFM flags: there is no estimate here, so no flag adds to a reason (`flag: undefined`).
*/

/** The views Review offers: quoting's Review Plan's; Rules only with a rule set chosen in Settings. */
const REVIEW_MODES: ReadonlyArray<ViewMode> = ['selected', 'directions', 'notMachined']
const RULES_MODES: ReadonlyArray<ViewMode> = ['selected', 'directions', 'dfm', 'notMachined']

const TRIMMED_ISOLATE = 'Isolate can’t show a feature the plan trimmed yet'

interface Props {
  children: ReactNode
}

/** Nothing to look at yet: no plan read, or a plan that machines everything. */
const Note: FC<Props> = ({ children }) => (
  <p className="p-4 text-sm text-gray-500 dark:text-zinc-400">{children}</p>
)

export interface ReviewPlanProps {
  report: Record<string, unknown>
  inputs: PartInputs
  enginePlan: EnginePlan | null
  planIsOfSaved: boolean
  draft: LocalDraft
  /** The plan's operations by folder (`operationsOf`), and those unticked: not to be loaded. */
  operations: ReadonlyArray<SetupOperations>
  unticked: ReadonlySet<string>
  onUnticked: (keys: ReadonlySet<string>) => void
  /** Where the plan's toolpath files are (each operation names its own); null before they are kept. */
  toolpathFiles: string | null
  /** The plan's toolpaths as kept (`toolpaths.json`): each action's times, lengths and file. */
  planToolpaths: ProgramToolpaths | null
  /** The crib's Fusion libraries' names, in the crib's order: a library tool's library by its place. */
  libraryNames: ReadonlyArray<string>
  /** Under the tree: what Load in Fusion does, or why it can't now. */
  status: string | null
  /** The part's name, on the tree's top row as the Plan step has it. */
  name: string
}

export const ReviewPlan: FC<ReviewPlanProps> = ({
  report,
  inputs,
  enginePlan,
  planIsOfSaved,
  draft,
  operations,
  unticked,
  onUnticked,
  toolpathFiles,
  planToolpaths,
  libraryNames,
  status,
  name,
}) => {
  const { model, featureOf, isTrimmed } = inputs

  // --- the plan as the views read it, as Plan Part reads it --------------------------------------
  const shown = useMemo(
    () => customView(draft.draft, model.features),
    [draft.draft, model.features],
  )
  const page = useMemo(
    () =>
      planDetails({
        draft: shown.draft,
        saved: { ...customView(draft.savedDraft, []).draft!, changed: !planIsOfSaved },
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
    [shown, draft.savedDraft, planIsOfSaved, enginePlan, inputs, model],
  )
  const results = page.results
  // Every setup and frame, for the one a feature's direction would land in (`assignTarget`).
  const folders = useMemo(() => allViews(page.constraints.setups), [page])
  const resultCoverage = results.coverage

  // --- the list's rows and why each is left (quoting's part-plan.tsx) ----------------------------
  const rows = results.notMachined
  const listRows = useMemo(
    () => listRowsOf(rows, resultCoverage, enginePlan?.setups, (tag) => featureOf(tag)?.regions),
    [rows, resultCoverage, enginePlan, featureOf],
  )

  const whyOfRow = (row: ListRow): NotMachinedWhy =>
    row.roughedIn === undefined
      ? whyOf(
          row.tag,
          enginePlan?.setups ?? [],
          row.tag ? (featureOf(row.tag)?.direction ?? null) : null,
          {
            regions: row.faces.map((face) => face.region),
            trimmed: enginePlan?.trimmedFeatures ?? [],
          },
        )
      : { kind: 'notFinished', setup: row.roughedIn }

  const reasonOfRow = (row: ListRow): { reason: NotMachinedReason; detail: string | null } => {
    const why = whyOfRow(row)
    const causes = causesOf(row.tag, enginePlan?.issues)
    const reason = notMachinedReason({ why, flag: undefined, causes })
    return { reason, detail: notMachinedDetail({ reason, why, flag: undefined, causes }) }
  }
  const rowReasons = useMemo(
    () => listRows.map(reasonOfRow),
    // `reasonOfRow` reads the plan and the features, as these say.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listRows, enginePlan, featureOf],
  )
  const unfinishedCount = listRows.length - rows.length

  const adviceOfRow = (row: ListRow): string => {
    const tag = row.tag
    const direction = tag ? (featureOf(tag)?.direction ?? null) : null
    const facing = direction ? page.find.assignTarget(direction) : null
    return notMachinedAdvice({
      tag,
      why: whyOfRow(row),
      flag: undefined,
      causes: causesOf(tag, enginePlan?.issues),
      directionName: direction ? directionName(direction) : null,
      folderFacing: facing ? (folders.find((folder) => folder.id === facing)?.name ?? null) : null,
      // Toolpath may add a setup where no setup is stated, or the plan says it may.
      mayAddFolders: draft.draft.setups.length === 0 || draft.draft.mayAddSetups,
    })
  }
  const alikeRows = (a: FaceGroup, b: FaceGroup): boolean => {
    const one = a.tag ? featureOf(a.tag) : null
    const other = b.tag ? featureOf(b.tag) : null
    if (!one || !other || one.type !== other.type || one.label !== other.label) {
      return false
    }
    return one.direction && other.direction
      ? sameDirection(one.direction, other.direction)
      : one.direction === other.direction
  }
  const listGroups: Array<RowGroup> = useMemo(
    () =>
      groupNotMachined(
        listRows.map(
          (row, at): NotMachinedEntry<number> => ({
            item: at,
            ...rowReasons[at]!,
            advice: adviceOfRow(row),
          }),
        ),
        (a, b) => alikeRows(listRows[a]!, listRows[b]!),
      ),
    // `adviceOfRow` reads the plan, the draft and its folders; `alikeRows` the features.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listRows, rowReasons, enginePlan, draft.draft, folders, featureOf],
  )

  // --- View program: the lines, the selection and the focus ---------------------------
  const program = useMemo(
    () =>
      programLines(
        operations,
        (enginePlan as ProgramPlanInput | null) ?? NO_PLAN,
        planToolpaths,
        unticked,
        libraryNames,
      ),
    [operations, enginePlan, planToolpaths, unticked, libraryNames],
  )
  const trimmed = useMemo(
    () =>
      (enginePlan?.trimmedFeatures ?? []).map((feature) => ({
        tag: feature.featureTag,
        regions: feature.regionIdxs,
        from: feature.fromFeatureTag,
      })),
    [enginePlan],
  )
  const featureName = useCallback((tag: string) => featureOf(tag)?.label ?? tag, [featureOf])
  const state = useProgram({
    lines: program.lines,
    setups: program.setups,
    files: program.files,
    base: toolpathFiles,
    featureName,
    trimmed,
  })
  const { selected } = state

  // --- the rules of the set chosen in Settings, checked against the plan --------------------------
  const { units } = useUnits()
  const ruleSets = useRuleSets()
  const rules = useMemo(
    () => rulesChecked(ruleSets.sets ?? [], draft.ruleSetId),
    [ruleSets.sets, draft.ruleSetId],
  )
  const flags = useMemo(() => {
    if (!enginePlan || rules.length === 0) {
      return []
    }
    const partId = typeof report.partId === 'string' ? report.partId : ''
    const times = checkTimes(enginePlan as CheckPlanInput, planToolpaths, libraryNames, partId)
    const uncut = rows.flatMap((row) => (row.tag ? [row.tag] : []))
    return ruleFlags(times, checkGeometry(report, inputs.sheets), rules, uncut)
  }, [enginePlan, rules, report, planToolpaths, libraryNames, rows, inputs.sheets])
  const marks = useMemo(
    () => (rules.length > 0 ? rowRules(program.lines, flags, units) : null),
    [rules.length, program.lines, flags, units],
  )
  // A rule's mark pressed: the features it is about, shown on the part until something else is.
  const [shownTags, setShownTags] = useState<ReadonlyArray<string> | null>(null)
  useEffect(() => {
    if (selected.size > 0) {
      setShownTags(null)
    }
  }, [selected])

  // --- what is open, lit and framed -----------------------------------------------------------
  const [openItems, setOpenItems] = useState<ReadonlyArray<number> | null>(null)
  const [hover, setHover] = useState<ReadonlyArray<number> | null>(null)
  const [reveal] = useState<{ reason: NotMachinedReason; at: number } | null>(null)
  const [frame, setFrame] = useState<RegionFrameRequest | null>(null)
  const [isolatedTag, setIsolatedTag] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const [ignoredShowing, setIgnoredShowing] = useState(false)
  const openIndex = openItems?.[0] ?? null
  const openRows = (openItems ?? []).flatMap((at) => listRows[at] ?? [])
  // A folder selected alone: painted as Review Plan paints an open folder, not lit as a selection.
  const [onlyKey] = selected
  const openSetup =
    selected.size === 1 && onlyKey !== undefined
      ? (operations.find((setup) => setup.key === onlyKey) ?? null)
      : null
  const operationTags = !openSetup && selected.size > 0 ? state.litTags : null
  const selection = useMemo(
    () =>
      shownTags && selected.size === 0
        ? [...shownTags]
        : openSetup
          ? []
          : operationTags
            ? [...operationTags]
            : openRows.flatMap((row) => row.tag ?? []),
    [shownTags, selected, openSetup, operationTags, openRows],
  )
  const bareRegions = openRows
    .filter((row) => row.tag === null)
    .flatMap((row) => row.faces.map((f) => f.region))
  const picked = hover ?? (bareRegions.length > 0 ? bareRegions : null)
  // --- the view: quoting's Review Plan views, at the top over the part -------------------------
  const modes = rules.length > 0 ? RULES_MODES : REVIEW_MODES
  const viewMode = useViewMode(modes)
  const paintMode = viewMode.mode
  const theme = useMemo(() => selectionTheme(selectionColorsOf(paintMode)), [paintMode])
  const paintFaces = resultCoverage?.faces ?? null
  // The plan's setups as their faces show, a 3+2 setup's in its frames (`faceSetups`), one to one
  // with `results.setups`.
  const resultSetups = results.faceSetups
  /** The plan setup the folder selected stands for, by its place; a frame's, by its direction. */
  const openResultId = useMemo(() => {
    const at = openSetup ? results.setups.findIndex((setup) => setup.idx === openSetup.setup) : -1
    const setup = resultSetups[at]
    if (!openSetup || !setup) {
      return null
    }
    const frame = openSetup.hold
      ? setup.frames.find((each) =>
          each.orientations.some(
            (orientation) =>
              openSetup.direction !== null &&
              sameDirection(orientation.direction, openSetup.direction),
          ),
        )
      : undefined
    return frame?.id ?? setup.id
  }, [openSetup, results.setups, resultSetups])
  const notMachinedPainted = paintMode === 'notMachined' || (paintMode === 'selected' && listOpen)
  const paint: ReadonlyArray<RegionHighlight> = useMemo(() => {
    if (!paintFaces) {
      return []
    }
    if (notMachinedPainted) {
      return notMachinedPaint(paintFaces.notMachined, null)
    }
    if (paintMode === 'dfm') {
      // The rules' flags, each feature in its worst rule's colour, painted face by face (a trimmed
      // feature too); then what nothing machines, red, over them, as quoting's Rules view paints.
      const byFace = dfmPaint(flags, null).flatMap((each) =>
        [...(featureOf(each.tag)?.regions ?? [])].map((region) => ({
          region,
          color: each.color,
          weight: each.weight,
        })),
      )
      return [...byFace, ...notMachinedPaint(paintFaces.notMachined, null)]
    }
    if (paintMode === 'selected') {
      if (operationTags || openResultId === null) {
        return []
      }
      const own = shownFaces({
        faces: paintFaces,
        setups: resultSetups,
        openId: openResultId,
        everyFrame: false,
        uncovered: false,
      }).filter((face) => face.kind === 'direction')
      return facePaints(own, colorOfFace, true)
    }
    const faces = shownFaces({
      faces: paintFaces,
      setups: resultSetups,
      openId: openResultId,
      everyFrame: true,
      uncovered: false,
    })
    return facePaints(faces, colorOfFace, openResultId !== null)
  }, [
    paintFaces,
    notMachinedPainted,
    paintMode,
    operationTags,
    openResultId,
    resultSetups,
    flags,
    featureOf,
  ])
  // Ignore pressed: the faces ignored, slate, as quoting's View program paints them.
  const ignoredFaces = draft.savedDraft.done
  const ignoredPaint = useMemo(
    () => ignoredFaces.map((region) => ({ region, color: DONE_COLOR, weight: 1 })),
    [ignoredFaces],
  )
  const regionHighlights = ignoredShowing ? ignoredPaint : paint
  const hatches = useMemo(() => {
    if (paintMode !== 'directions') {
      return NO_HATCHES
    }
    const { shared } = page.faces({ tab: 'results', openId: openResultId, everyFrame: true })
    return faceHatches(shared, colorOfFace)
  }, [page, paintMode, openResultId])
  // Not Machined: what the plan leaves and what is selected, alone; else a feature isolated.
  const isolated = useMemo(() => {
    if (paintMode === 'notMachined') {
      const left = (paintFaces?.notMachined ?? []).map((face) => face.region)
      const chosen = selection.flatMap((tag) => [...(featureOf(tag)?.regions ?? [])])
      return [...new Set([...left, ...chosen, ...(picked ?? [])])]
    }
    return isolatedTag ? [...(featureOf(isolatedTag)?.regions ?? [])] : null
    // `picked` and `selection` are read with what they come from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paintMode, paintFaces, selection, isolatedTag, featureOf])

  // A click on the part: with the Not machined list open, the row it is in; else View program's
  // feature focus.
  const { onPickFeature, pickInProgram } = state
  const onPick = useCallback(
    (pick: PartPick) => {
      if (listOpen) {
        const at = rowOfRegion(listRows, pick.region)
        setOpenItems(at >= 0 ? [at] : null)
        return
      }
      setOpenItems(null)
      setShownTags(null)
      onPickFeature(pick)
    },
    [listOpen, listRows, onPickFeature],
  )
  const pickRef = useRef(pickInProgram)
  pickRef.current = pickInProgram
  const onMiss = useCallback(() => {
    setOpenItems(null)
    setShownTags(null)
    pickRef.current(new Set())
  }, [])
  const showRule = useCallback(
    (tags: Array<string>) => {
      setOpenItems(null)
      pickRef.current(new Set())
      setShownTags(tags)
      const regions = tags.flatMap((tag) => [...(featureOf(tag)?.regions ?? [])])
      if (regions.length > 0) {
        setFrame(frameRequestFor(regions, featureOf(tags[0]!)?.direction ?? null))
      }
    },
    [featureOf],
  )

  const colorOfTag = (tag: string): number => {
    const direction = featureOf(tag)?.direction
    const index = direction ? inputs.planPart.directionIndex(direction) : -1
    return index >= 0 ? directionColor(index) : UNANALYZED_ARROW_COLOR
  }
  /**
   * Each setup's and frame's colour, as Plan draws its row (`rowColorReader` of the setups planned):
   * a frame its own, a 3+2 setup's line its own, a way Toolpath tilted it to with no frame for it
   * one of its own after them (`reviewRowSetups`); a setup Toolpath added its direction's loose one.
   */
  const rowColors = useMemo(
    () =>
      rowColorReader({
        rowSetups: reviewRowSetups(draft.savedDraft.setups, operations),
        resultSetups: [],
        picks: { rows: [], directions: [] },
        palette: DIRECTION_COLORS,
        directionIndex: inputs.planPart.directionIndex,
        directionCount: model.candidateDirections.length,
      }),
    [draft.savedDraft.setups, operations, inputs, model],
  )
  const folderColor = (line: ResolvedLine): string => {
    const direction = isDirection(line.metadata?.direction) ? line.metadata.direction : null
    // A folder's line is keyed as its operations are; a 3+2 setup's by its first frame's.
    const setupId =
      operations.find((setup) => setup.key === line.sourceKey || setup.hold?.key === line.sourceKey)
        ?.of ?? undefined
    return hex(
      direction
        ? rowColors.colorOf({
            direction,
            directionIndex: inputs.planPart.directionIndex(direction),
            setupId,
          })
        : UNANALYZED_ARROW_COLOR,
    )
  }

  if (!enginePlan) {
    return <Note>Confirm plan on the Plan step to review what Toolpath&apos;s plan machines.</Note>
  }
  const notMachinedPanel =
    listRows.length === 0 ? (
      <div className="rounded-xl border border-gray-100 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <Note>Toolpath&apos;s plan machines every face that needs machining.</Note>
      </div>
    ) : (
      <NotMachinedPanel
        features={rows.length}
        unfinished={unfinishedCount}
        onClose={() => setListOpen(false)}
      >
        <NotMachinedList
          rows={listRows}
          groups={listGroups}
          openIndex={openIndex}
          reveal={reveal}
          onOpen={(items) => {
            pickInProgram(new Set())
            setOpenItems(items)
          }}
          onHover={setHover}
          lookOf={(tag) => {
            const feature = featureOf(tag)
            return feature
              ? {
                  label: feature.label,
                  color: colorOfTag(tag),
                  hole: holeKindOf(feature.type) !== null,
                }
              : undefined
          }}
          onZoom={(regions, tag) =>
            setFrame(frameRequestFor(regions, tag ? featureOf(tag)?.direction : null))
          }
          isolated={isolatedTag}
          onIsolate={(tag, index) => {
            setOpenItems([index])
            setIsolatedTag((now) => (now === tag ? null : tag))
          }}
          isolateBlocked={(tag) => (isTrimmed(tag) ? TRIMMED_ISOLATE : null)}
        />
      </NotMachinedPanel>
    )
  return (
    <div className="relative h-full min-h-0">
      <ProgramView
        lines={program.lines}
        program={state}
        unticked={unticked}
        onUnticked={onUnticked}
        cycleSeconds={cycleSeconds(program.lines)}
        mode={paintMode}
        modes={modes}
        onMode={viewMode.choose}
        notMachined={{
          count: listRows.length,
          showing: listOpen,
          onToggle: () => setListOpen((now) => !now),
        }}
        ignored={{
          count: ignoredFaces.length,
          showing: ignoredShowing,
          onToggle: () => setIgnoredShowing((now) => !now),
        }}
        notMachinedPanel={notMachinedPanel}
        folderColor={folderColor}
        notice={
          results.changed ? (
            <Alert variant="warning" role="status" className="text-xs">
              Plan changed since this was planned: Confirm plan again to review it.
            </Alert>
          ) : null
        }
        status={status}
        partName={name}
        rules={marks ?? null}
        onShowRule={showRule}
        sheets={inputs.sheets}
        viewer={
          <ProgramCanvas
            viewDirection={state.viewDirection}
            report={report}
            withoutFeatures={inputs.viewerWithout}
            regionHighlights={regionHighlights}
            regionHatches={hatches}
            pickedRegions={picked ?? undefined}
            selection={selection.length > 0 ? selection : undefined}
            onPick={onPick}
            onMiss={onMiss}
            frame={frame}
            isolated={isolated}
            theme={theme}
            toolpaths={state.drawnToolpaths}
          />
        }
      />
    </div>
  )
}

const NO_HATCHES: [] = []
const NO_PLAN: ProgramPlanInput = { setups: [] }
const colorOfFace = (orientation: { directionIndex: number }): number =>
  orientation.directionIndex >= 0
    ? directionColor(orientation.directionIndex)
    : UNANALYZED_ARROW_COLOR
const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`
