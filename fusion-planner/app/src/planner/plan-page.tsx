import type { FeatureSheets } from '@toolpath/dfm/model'
import { type DirectionsKnown, type EnginePlan, type PlanDirection, sameJson } from '@toolpath/plan'
import { ArrowLeftIcon, ArrowUUpLeftIcon, ArrowUUpRightIcon } from '@phosphor-icons/react'
import { Button } from '@toolpath/ui'
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { backend, fetchJson } from '../backend/backend'
import { timed, timing } from '../backend/diagnostics'
import { useFusionAgain } from '../backend/fusion-again'
import { usePaletteWidth } from '../backend/palette-width'
import type { FusionContext, JobEvent, JobKind, PartFiles } from '../backend/types'
import { useUnits } from '../quoting/common/units-context'
import type { FaceGraph } from '../quoting/plan/face-path'
import {
  type ChosenBody,
  type Crib,
  inputsWithSettings,
  type PartSettings,
  seededFolderIds,
  setupKey,
  setupModeOf,
  setupSeedsOf,
  startsWithSeeds,
  tickedSetups,
  workholdingOf,
} from './settings'
import { rememberCrib, rememberRuleSet, SettingsPage } from './settings-page'
import { emptyDraft, freshDraft, parseStoredDraft, type SetupMode } from './local-draft'
import { sheetsOf } from './feature-names'
import { partInputsOf } from './part-inputs'
import { PlanPart } from './plan-part'
import { ReviewPlan } from './review-plan'
import { reviewBlocked } from './review-rows'
import { type Step, StepFooter, StepHeader } from './step-header'
import { fusionLayoutOf, planFoldersOf } from './holds'
import { leaveOutOf, operationsOf, type PlanForOperations, type PlanToolpaths } from './operations'
import { autoPlanFor, planForFeatures, requestKeyOf, seedFoldersOf, userPlans } from './auto-plan'
import { DEFAULT_WORKHOLDING, MACHINE_ID } from './engine-defaults'
import { fusionLibrariesOf, planRequestOf, specFeaturesOf } from './request'
import { useLocalDraft } from './use-local-draft'
import { afterConfirm, loadBlocked } from './confirm-plan'
import { JobCard, standInJob } from './job-card'
import { useDirectionAsks } from './use-direction-asks'
import { usePartJob } from './use-part-job'
import { useTiltAsk } from './use-tilt-ask'

/*
  The Plan page of one part once it is analyzed, in steps under one header, each reachable from the
  others: Settings (bodies, material, where CAM goes, the tool libraries, ranked: `settings-page.tsx`),
  Plan (Plan Part, `plan-part.tsx`) and Review. It opens on Plan with the settings Next
  was pressed with put onto the draft (`start`). It reads Toolpath's last plan, the part's analysis
  and what Settings needs of Fusion, and holds the draft. As it opens, Toolpath plans the part on
  those settings, so Plan has Auto plan and Auto folders. Confirm plan (Plan) applies
  the draft and plans it, and opens Review on that plan as soon as it is made: its operations,
  toolpaths (drawn as they come) and what it leaves. A user's plan is made with its toolpaths, in
  one request, as quoting makes every plan (`engine_jobs.make_plan`). Toolpath's own plan, which
  Auto plan and Auto folders read, is made without: measured the same plan, and faster (2026-12-08).
  Load in
  Fusion (Review) then loads that plan's toolpaths into the document, one Fusion setup per folder (a
  3+2 folder's tilts in Fusion folders of their own: `holds.ts`). Only a plan of the draft as it
  stands is loaded.
*/

const NOTHING_UNTICKED: ReadonlySet<string> = new Set()

const SETUPS_CHANGED =
  'Plan didn’t match your Fusion setups, so its folders now start from them. Check Plan, then Confirm plan again.'

/** A part with no inputs read yet: no directions to ask about. */
const NO_DIRECTIONS: DirectionsKnown = { analyzed: [], discovered: [], pending: false }
const NO_WAYS: ReadonlyArray<PlanDirection> = []

/** Said while Confirm plan waits for the part's analyses (`PartAnalyses`) to come in. */
export const ANALYZING_FIRST =
  'Toolpath is analyzing the part: Confirm plan once its new features are in.'

/** The part's plan (Confirm plan) and Load in Fusion jobs. */
const PLAN_JOBS: ReadonlyArray<JobKind> = ['plan', 'generate']
/** Toolpath's own plan (`auto-plan.ts`), for Auto plan and Auto folders. */
const AUTO_JOBS: ReadonlyArray<JobKind> = ['autoplan']

const jobWords = (e: JobEvent | null): string | null => {
  if (!e) {
    return null
  }
  if (e.state === 'failed') {
    return e.error
  }
  if (e.state === 'running') {
    const pct = e.progress != null ? ` ${Math.round(e.progress * 100)}%` : ''
    const doing = e.kind === 'plan' ? 'Planning' : 'Loading CAM'
    return `${e.message ?? doing}…${pct}`
  }
  return null
}

interface Loaded {
  document: string
  into: Array<string>
  /** What didn’t come in as the folders say: a 3+2 setup Toolpath planned other than stated. */
  notes?: Array<string>
}

const loadedWords = (e: JobEvent | null): string | null => {
  const loaded =
    (e?.state === 'done' ? (e.result as { loaded?: Loaded } | null)?.loaded : null) ?? null
  if (!loaded) {
    return null
  }
  const into = loaded.into.length > 0 ? `, into ${loaded.into.join(', ')}` : ''
  const notes = loaded.notes?.length ? ` ${loaded.notes.join('. ')}.` : ''
  return `CAM loaded in ${loaded.document}${into}: see the Manufacture workspace.${notes}`
}

export interface PlanPageProps {
  files: PartFiles
  report: Record<string, unknown>
  /** The settings the part was opened with: put onto its draft once, as it opens. */
  start: PartSettings
  onFiles: (files: PartFiles) => void
  /** The part analyzed anew (at its tilt): its files, and its report read again. */
  onAnalyzed: (files: PartFiles) => Promise<void>
  /** Another part body picked in Settings (null: cleared): analyzed only on Next, back in Settings. */
  onOtherBody: (body: ChosenBody | null, toolCrib: Crib) => void
  /** Another part's setups ticked in Settings: back to Settings before analysis, on that part. */
  onOtherPart: (leftOut: Array<string>, toolCrib: Crib) => void
}

export const PlanPage = ({
  files,
  report,
  start,
  onFiles,
  onAnalyzed,
  onOtherBody,
  onOtherPart,
}: PlanPageProps) => {
  // The last plan of the user's draft: Toolpath's own plans, for Auto plan, are kept apart.
  const latest = userPlans(files.plans).at(-1) ?? null
  const [enginePlan, setEnginePlan] = useState<EnginePlan | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  useEffect(() => {
    if (!latest) {
      setEnginePlan(null)
      return
    }
    let cancelled = false
    fetchJson<EnginePlan>(latest.plan).then(
      (plan) => !cancelled && setEnginePlan(plan),
      (e: Error) => !cancelled && setReadError(e.message),
    )
    return () => {
      cancelled = true
    }
    // Read again only for a new plan file, not each time the plans list is drawn again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest?.plan])

  // What is kept of the last plan's toolpaths, once calculated: its actions' times and path files.
  const [planToolpaths, setPlanToolpaths] = useState<{
    planId: string
    read: PlanToolpaths
  } | null>(null)
  useEffect(() => {
    if (!latest?.toolpaths) {
      setPlanToolpaths(null)
      return
    }
    let cancelled = false
    const planId = latest.planId
    fetchJson<PlanToolpaths>(latest.toolpaths).then(
      (read) => !cancelled && setPlanToolpaths({ planId, read }),
      () => !cancelled && setPlanToolpaths(null),
    )
    return () => {
      cancelled = true
    }
  }, [latest?.toolpaths, latest?.planId])
  const toolpathsRead =
    planToolpaths !== null && planToolpaths.planId === latest?.planId ? planToolpaths.read : null

  // Toolpath's own plan for the settings as they stand (`auto-plan.ts`): what Auto plan reads.
  const [autoKey, setAutoKey] = useState<string | null>(null)
  const autoFiles = autoPlanFor(files.plans, autoKey)
  // Its plan file as read: the plan, or null where it couldn't be read.
  const [autoRead, setAutoRead] = useState<{ url: string; plan: EnginePlan | null } | null>(null)
  useEffect(() => {
    if (!autoFiles) {
      setAutoRead(null)
      return
    }
    let cancelled = false
    const url = autoFiles.plan
    fetchJson<EnginePlan>(url).then(
      (plan) => !cancelled && setAutoRead({ url, plan }),
      () => !cancelled && setAutoRead({ url, plan: null }),
    )
    return () => {
      cancelled = true
    }
    // Read again only for a new plan file, not each time the plans list is drawn again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFiles?.plan])
  const autoReadNow = autoRead !== null && autoRead.url === autoFiles?.plan
  const autoPlan = autoReadNow && autoRead.plan?.planId === autoFiles.planId ? autoRead.plan : null
  // Read, but not as its plan (unreadable, or of another): nothing asks for it again, so Plan isn't
  // held waiting for it.
  const autoReadFailed = autoReadNow && autoPlan === null

  const [sheets, setSheets] = useState<FeatureSheets | null>(null)
  useEffect(() => {
    if (!files.sheets) {
      setSheets(null)
      return
    }
    let cancelled = false
    // Without them the part is still planned: features named by type, holes with no size.
    fetchJson<unknown>(files.sheets).then(
      (raw) => !cancelled && setSheets(sheetsOf(raw)),
      () => !cancelled && setSheets(null),
    )
    return () => {
      cancelled = true
    }
    // Read again with the report: an analysis anew (at the tilt) keeps them at the same place.
  }, [files.sheets, report])

  const [context, setContext] = useState<FusionContext | null>(null)
  const [contextError, setContextError] = useState<string | null>(null)
  // Read again whenever the palette is shown again or clicked into (`useFusionAgain`): the setups
  // Settings lists are the document's as they stand, saved or not. The same read keeps the one
  // object, so nothing that follows it moves.
  const fusionAgain = useFusionAgain()
  useEffect(() => {
    let cancelled = false
    backend.fusionContext(files.key).then(
      (read) => {
        if (!cancelled) {
          setContext((was) => (sameJson(was, read) ? was : read))
          setContextError(null)
        }
      },
      (e: Error) => !cancelled && setContextError(e.message),
    )
    return () => {
      cancelled = true
    }
  }, [files.key, fusionAgain])

  const [faceGraph, setFaceGraph] = useState<FaceGraph | null>(null)
  const { units } = useUnits()
  const inputs = useMemo(
    () =>
      timed('part inputs', () =>
        partInputsOf(report, planForFeatures(enginePlan, autoPlan), faceGraph, sheets, units),
      ),
    [report, enginePlan, autoPlan, faceGraph, sheets, units],
  )
  // The part's further analyses, asked from Plan Part but kept here, as Review and Settings take
  // its place: a job that ends meanwhile is still read, and its direction not asked for again.
  const refusals = useRef<(text: string) => void>(() => {})
  const refuse = useCallback((text: string) => refusals.current(text), [])
  const tiltAsk = useTiltAsk({ partKey: files.key, report, onAnalyzed, refuse })
  const directionAsks = useDirectionAsks({
    partKey: files.key,
    report,
    directions: inputs?.directions ?? NO_DIRECTIONS,
    tiltDirections: inputs?.model.tiltDirections ?? NO_WAYS,
    tilting: tiltAsk.running,
    onAnalyzed,
    refuse,
  })
  const analyses = { tilt: tiltAsk, directions: directionAsks, refusals }
  // Confirm plan waits for them: a plan made meanwhile would read the part as it was, and could
  // name a direction Toolpath has no features of yet.
  const analyzing = tiltAsk.running || !directionAsks.settled
  // Next starts fresh (`freshDraft`): the draft kept for the part isn't reopened, only its inputs;
  // unless the part is sent as it was before (`start.resume`, `resumesKept`): then its kept draft
  // reopens as it was, folders and edits, on Plan, or on Review where Settings' Review tab opened it
  // (`start.openOn`) and its plan is still the draft's.
  const resumed = start.resume === true
  const [opened] = useState(() => {
    const kept = parseStoredDraft(files.draft)
    return resumed ? kept : freshDraft(kept)
  })
  // A setup added first takes Settings' crib and workholding on the add-in's one machine; one added
  // after copies the setup before it. Read as each edit is made, so `workholding` (below) is the
  // render's.
  const draft = useLocalDraft(files.key, opened, inputs?.rules ?? null, (held) => ({
    machineProfileId: MACHINE_ID,
    toolCrib: held.toolCrib,
    workholding,
    process: '3axis',
  }))
  const { job, planMade } = usePartJob(files.key, PLAN_JOBS, onFiles)
  const { job: autoJob } = usePartJob(files.key, AUTO_JOBS, onFiles)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [step, setStep] = useState<Step>('directions')
  // Settings narrow beside the Fusion canvas; Plan and Review wide.
  usePaletteWidth(step === 'settings' ? 'narrow' : 'wide')
  const setupMode = setupModeOf(draft.setupMode, context?.setups ?? [])
  // The user's setups ticked in Settings: the folders start from these, and CAM goes only into them.
  const theirSetups = tickedSetups(context?.setups ?? [], draft.leftOutSetups)
  // How Toolpath holds the part as it plans: as chosen creating setups, no vise of its own in theirs.
  const workholding = workholdingOf(setupMode, draft.workholding)

  // The settings Next was pressed with go onto the draft as it opens: material and crib as one edit,
  // undone as one; where CAM goes and the stock body beside it. Folders are seeded from the user's
  // setups only after, on the draft as these leave it.
  const [startApplied, setStartApplied] = useState(false)
  useEffect(() => {
    if (!inputs || startApplied) {
      return
    }
    const coalesce = `settings:${crypto.randomUUID()}`
    const withSettings = inputsWithSettings(draft.draft.inputs, start)
    if (withSettings) {
      draft.editInputs(withSettings, { coalesce })
    }
    if (start.setupMode) {
      draft.setSetupMode(start.setupMode)
    }
    draft.setStock(start.stock)
    draft.setLeftOutSetups(start.leftOutSetups)
    draft.setWorkholding(start.workholding)
    draft.setRuleSetId(start.ruleSetId)
    setStartApplied(true)
  }, [inputs, startApplied, draft, start])

  // Going into the user's setups, the folders start as those setups: one folder per setup, named
  // for it, and no others — whenever the folders don't start so, or, with adding folders off, aren't
  // just those (on choosing them, on Fusion read, on going to Directions). One edit, undone as one,
  // that turns "Toolpath may add folders" off: Toolpath plans into their setups
  // alone until the user turns it on. Creating setups instead, the folders standing for the user's
  // setups go.
  const [seedNote, setSeedNote] = useState<string | null>(null)
  /** Start Directions from the user's setups (`fusion`), or take them out (`create`); true where it changed the folders. */
  const seedFromSetups = (mode: SetupMode, setups = context ? theirSetups : undefined): boolean => {
    if (!inputs || !setups) {
      return false
    }
    const seeds = setupSeedsOf(
      setups,
      inputs.model.candidateDirections,
      (direction) => inputs.planPart.directionIndex(direction) >= 0,
    )
    if (mode === 'create') {
      // Creating setups, none of the user's stands as a folder.
      setSeedNote(null)
      const theirs = seededFolderIds(draft.draft.setups, seeds.folders)
      if (theirs.length > 0) {
        draft.editPlan(
          { kind: 'remove', ids: theirs },
          { coalesce: `create-setups:${crypto.randomUUID()}` },
        )
      }
      return theirs.length > 0
    }
    setSeedNote(
      seeds.left.length > 0
        ? `No folder for ${seeds.left.join(', ')}: Toolpath hasn’t analyzed that direction, or another setup faces it.`
        : null,
    )
    if (seeds.folders.length === 0 || startsWithSeeds(draft.draft.setups, seeds.folders)) {
      return false
    }
    const coalesce = `fusion-setups:${crypto.randomUUID()}`
    if (draft.draft.setups.length > 0) {
      draft.editPlan(
        { kind: 'remove', ids: draft.draft.setups.map((setup) => setup.id) },
        { coalesce },
      )
    }
    for (const folder of seeds.folders) {
      const id = crypto.randomUUID()
      const added = draft.editPlan(
        { kind: 'addSetup', direction: folder.direction, id },
        { coalesce },
      )
      if (!added || 'refused' in added) {
        setSeedNote(added ? added.refused : null)
        return true
      }
      draft.editPlan({ kind: 'rename', id, name: folder.name }, { coalesce })
    }
    draft.editPlan({ kind: 'setMayAddSetups', mayAddSetups: false }, { coalesce })
    return true
  }
  const seededOnRead = useRef(false)
  const [seeded, setSeeded] = useState(false)
  // After every render until the setups and inputs are read, then once (`seededOnRead`).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if ((context || contextError) && inputs && startApplied && !seededOnRead.current) {
      seededOnRead.current = true
      // Reopened as kept: its folders are as the user left them, seeded then.
      if (!resumed) {
        seedFromSetups(setupMode)
      }
      setSeeded(true)
    }
  })
  const chooseSetupMode = (mode: SetupMode) => {
    draft.setSetupMode(mode)
    seedFromSetups(mode)
  }
  /** Tick or untick the user's setups: a folder standing for one unticked goes, one ticked is seeded. */
  const chooseSetups = (leftOut: Array<string>) => {
    const all = context?.setups ?? []
    draft.setLeftOutSetups(leftOut)
    if (!inputs) {
      return
    }
    const unticked = all.filter(
      (setup) =>
        leftOut.includes(setupKey(setup)) && !draft.leftOutSetups.includes(setupKey(setup)),
    )
    const gone = setupSeedsOf(
      unticked,
      inputs.model.candidateDirections,
      (direction) => inputs.planPart.directionIndex(direction) >= 0,
    ).folders
    const theirs = seededFolderIds(draft.draft.setups, gone)
    if (theirs.length > 0) {
      draft.editPlan(
        { kind: 'remove', ids: theirs },
        { coalesce: `untick-setups:${crypto.randomUUID()}` },
      )
    }
    seedFromSetups('fusion', tickedSetups(all, leftOut))
  }
  const goTo = (next: Step) => {
    backToKept.current = false
    if (next === 'directions') {
      seedFromSetups(setupMode)
    }
    setStep(next)
  }

  const planIsOfSaved =
    !draft.unsaved &&
    latest?.meta?.draftVersion === draft.savedDraft.version &&
    // Plans from before workholding was chosen were all made in a vise.
    (latest.meta.workholding ?? DEFAULT_WORKHOLDING) === workholding &&
    enginePlan?.planId === latest?.planId

  // Opened from Settings' Review tab: on Review once its plan, still the draft's, is read (it may
  // still be planning, its job carrying on while the part was closed). Not once the user moves on,
  // nor once the draft is edited: an Undo back to the planned draft never jumps there unasked.
  const backToKept = useRef(resumed && start.openOn === 'review')
  useEffect(() => {
    if (draft.unsaved) {
      backToKept.current = false
    }
    if (backToKept.current && step === 'directions' && planIsOfSaved) {
      backToKept.current = false
      setStep('review')
    }
  }, [step, planIsOfSaved, draft.unsaved])

  const busy = job?.state === 'running'
  // Confirm plan's job has made its plan, the last one, and is calculating its toolpaths.
  const calculating = busy && job?.kind === 'plan' && planMade === job.job
  const toolpathsKept = latest?.toolpaths != null

  /** Apply the draft and have Toolpath plan it, its toolpaths too with `withToolpaths`; false where it was refused. */
  const planDraft = async (): Promise<boolean> => {
    if (!inputs) {
      return false
    }
    setRefusal(null)
    const saved = await draft.apply(inputs.kernelVersion)
    const built = planRequestOf(
      saved,
      {
        preparationId: inputs.preparationId,
        kernelVersion: inputs.kernelVersion,
        features: specFeaturesOf(report),
      },
      { workholding },
    )
    if ('refused' in built) {
      setRefusal(built.refused)
      return false
    }
    try {
      await backend.plan(
        files.key,
        built.request,
        { draftVersion: saved.version, workholding },
        fusionLibrariesOf(saved.inputs.toolCrib),
        true,
      )
      return true
    } catch (e) {
      setRefusal((e as Error).message)
      return false
    }
  }
  // Toolpath's own plan, for Auto plan and Auto folders: asked of the settings as they stand, with
  // nothing stated; made (plan only, below) once the settings are on the draft,
  // and again whenever they change to settings it hasn't planned. The user's draft is planned only
  // by Confirm plan. Going into the user's setups, it is their plan (`auto-plan.ts`): their folders
  // stated, empty, and Toolpath's own added only where the draft lets it; Plan Part fills the folders
  // from it (`fillFolders`).
  const seededSetups = setupMode === 'fusion' && context !== null ? theirSetups : null
  const seeds = useMemo(
    () =>
      inputs && seededSetups
        ? setupSeedsOf(
            seededSetups,
            inputs.model.candidateDirections,
            (direction) => inputs.planPart.directionIndex(direction) >= 0,
          ).folders
        : [],
    // The ticked setups, by what makes their seeds: a new list each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inputs, JSON.stringify(seededSetups?.map((setup) => [setup.name, setup.direction]) ?? null)],
  )
  const forSeeds = seeds.length > 0
  const mayAddSetups = forSeeds ? draft.draft.mayAddSetups : true
  const autoBuilt = useMemo(() => {
    if (!inputs) {
      return null
    }
    const built = planRequestOf(
      forSeeds
        ? {
            ...emptyDraft(),
            inputs: draft.draft.inputs,
            setups: seedFoldersOf(seeds, workholding),
            mayAddSetups,
          }
        : { ...emptyDraft(), inputs: draft.draft.inputs },
      {
        preparationId: inputs.preparationId,
        kernelVersion: inputs.kernelVersion,
        features: specFeaturesOf(report),
      },
      { workholding },
    )
    return 'refused' in built ? null : built.request
  }, [inputs, draft.draft.inputs, report, forSeeds, seeds, mayAddSetups, workholding])
  const builtKey = useMemo(
    () => (autoBuilt ? requestKeyOf(autoBuilt, { stated: forSeeds }) : null),
    [autoBuilt, forSeeds],
  )
  // `autoKey` (what Toolpath's own plan is looked up by) is state, a render behind the request: the
  // part's inputs are read with the plan it finds.
  useEffect(() => setAutoKey(builtKey), [builtKey])
  const autoAsked = useRef<string | null>(null)
  useEffect(() => {
    // Asked only once the key looked up by is the request's own: asked a render early (seeding your
    // setups turns adding folders off, so the request changes), the plan was kept under the key of
    // the request before, and Plan waited for one never asked (Bracket, 2026-12-09).
    if (
      !seeded ||
      !autoBuilt ||
      !autoKey ||
      autoKey !== builtKey ||
      autoFiles ||
      autoAsked.current === autoKey
    ) {
      return
    }
    if (autoJob?.state === 'running') {
      return
    }
    autoAsked.current = autoKey
    backend
      .plan(
        files.key,
        autoBuilt,
        { draftVersion: null, auto: true, requestKey: autoKey },
        fusionLibrariesOf(draft.draft.inputs.toolCrib),
        // Plan only (2026-12-08, for speed): Auto plan and Auto folders read its setups, never its
        // toolpaths. Measured on feature rich part and Bladev2, the same plan as planned with
        // toolpaths (setups, directions, operations, tools, issues), in 15.5 s against 46–59 s and
        // 3.6 s, and not billed. A user's plan (Confirm plan) stays planned with its toolpaths.
        false,
      )
      .catch((e: Error) => setRefusal(e.message))
  })
  const autoStatus =
    autoJob?.state === 'failed'
      ? `Toolpath’s own plan, for Auto plan, failed: ${autoJob.error}`
      : autoReadFailed
        ? 'Toolpath’s own plan, for Auto plan, can’t be read.'
        : autoPlan
          ? null
          : forSeeds
            ? 'Toolpath is planning your Fusion setups…'
            : 'Toolpath is making its own plan of the part, for Auto plan and Auto folders…'

  /** Going into the user's setups: false where they changed since Directions read them (Directions then starts from them). */
  const setupsStillMatch = async (): Promise<boolean> => {
    if (setupMode !== 'fusion') {
      return true
    }
    // Which setup each of Toolpath's goes into is by direction: plan from the setups as they stand
    // now, not as Directions last read them.
    let fresh: FusionContext
    try {
      fresh = await backend.fusionContext(files.key)
    } catch (e) {
      setRefusal(`Can't read your Fusion setups: ${(e as Error).message}`)
      return false
    }
    setContext(fresh)
    if (seedFromSetups('fusion', tickedSetups(fresh.setups, draft.leftOutSetups))) {
      setStep('directions')
      setRefusal(SETUPS_CHANGED)
      return false
    }
    return true
  }

  // Confirm plan: Review opens at once, locked under the card until Toolpath's plan of the draft is
  // read (`confirming`); unlocked straight away where the last plan already is of it.
  const [confirming, setConfirming] = useState(false)
  // The job event as Confirm plan was pressed: a plan that failed before it isn't this plan's.
  const jobAtConfirm = useRef<JobEvent | null>(null)
  /** When Confirm plan was pressed, for timings.log. */
  const confirmedAt = useRef<number | null>(null)
  const confirmPlan = async () => {
    setRefusal(null)
    confirmedAt.current = performance.now()
    jobAtConfirm.current = job
    if (!(await setupsStillMatch())) {
      return
    }
    // Review at once, under Confirm plan's one card, locked until the plan is made.
    setConfirming(true)
    setStep('review')
    // Planned with its toolpaths in one request, as quoting plans: a plan of the draft made without
    // them is planned again, not given toolpaths after — the Engine plans differently for
    // toolpaths, and that plan is quoting's. One whose toolpaths are being calculated opens as it is.
    if (planIsOfSaved && (toolpathsKept || calculating)) {
      return
    }
    if (!(await planDraft())) {
      setConfirming(false)
      setStep('directions')
    }
  }
  useEffect(() => {
    if (!confirming) {
      return
    }
    const next = afterConfirm({
      planIsOfSaved,
      // Kept, read or not: one that can't be read leaves Review without its paths, not Plan locked.
      toolpathsKept,
      calculating,
      busy,
      failed: job !== jobAtConfirm.current && job?.kind === 'plan' && job.state === 'failed',
    })
    if (next !== 'wait') {
      setConfirming(false)
    }
    if (next === 'stop') {
      // Back to Plan, which says why.
      setStep('directions')
    }
    if (next === 'review' && confirmedAt.current !== null) {
      timing(
        'palette Confirm plan to its plan on Review',
        (performance.now() - confirmedAt.current) / 1000,
      )
      confirmedAt.current = null
    }
  }, [confirming, planIsOfSaved, toolpathsKept, calculating, busy, job])

  // Review's operations, and those unticked there: kept with the plan they were unticked in.
  const operations = useMemo(
    () =>
      enginePlan
        ? operationsOf(
            enginePlan as unknown as PlanForOperations,
            units,
            planFoldersOf(draft.savedDraft.setups, enginePlan.setups),
            toolpathsRead,
          )
        : [],
    [enginePlan, units, draft.savedDraft.setups, toolpathsRead],
  )
  const [untickedOf, setUntickedOf] = useState<{
    planId: string | null
    keys: ReadonlySet<string>
  }>({
    planId: null,
    keys: new Set(),
  })
  const unticked =
    untickedOf.planId === (enginePlan?.planId ?? null) ? untickedOf.keys : NOTHING_UNTICKED
  const leaveOut = leaveOutOf(operations, unticked)
  // The crib's Fusion libraries, as the plan was asked with them: View program names a library tool's.
  const savedCrib = draft.savedDraft.inputs.toolCrib
  const libraryNames = useMemo(
    () => fusionLibrariesOf(savedCrib).map((library) => library.name),
    [savedCrib],
  )
  const operationCount = operations.reduce((sum, setup) => sum + setup.operations.length, 0)

  /** Load in Fusion: the toolpaths of the plan reviewed, into the document, but for those unticked. */
  const load = async () => {
    setRefusal(null)
    if (!latest || !planIsOfSaved || !(await setupsStillMatch())) {
      return
    }
    backend
      .generate(
        files.key,
        { planId: latest.planId },
        setupMode === 'fusion',
        fusionLayoutOf(draft.savedDraft.setups, enginePlan?.setups ?? []),
        leaveOut,
        draft.leftOutSetups,
      )
      .catch((e: Error) => setRefusal(e.message))
  }

  const status =
    refusal ??
    (analyzing ? ANALYZING_FIRST : null) ??
    jobWords(job) ??
    loadedWords(job) ??
    readError ??
    seedNote ??
    (draft.draft.setups.length === 0 ? autoStatus : null)
  // No tips: Plan and Review say only what is going on or wrong, else nothing.

  // Fusion's setups are read before CAM is loaded: whether it goes into them depends on them.
  const contextRead = context !== null || contextError !== null
  // Undo and Redo at the footer's left, apart from Confirm plan.
  const undoRedo: ReactNode = (
    <>
      <Button variant="secondary" size="md" disabled={!draft.canUndo} onClick={draft.undo}>
        <span className="flex items-center gap-1.5">
          <ArrowUUpLeftIcon className="size-4" aria-hidden />
          Undo
        </span>
      </Button>
      <Button variant="secondary" size="md" disabled={!draft.canRedo} onClick={draft.redo}>
        <span className="flex items-center gap-1.5">
          <ArrowUUpRightIcon className="size-4" aria-hidden />
          Redo
        </span>
      </Button>
    </>
  )
  // Back to Settings beside Confirm plan, as Review has Edit plan beside Load in Fusion.
  const confirmActions: ReactNode = (
    <>
      <Button variant="secondary" size="md" onClick={() => goTo('settings')}>
        <span className="flex items-center gap-1.5">
          <ArrowLeftIcon className="size-4" aria-hidden />
          Edit settings
        </span>
      </Button>
      <Button
        variant="success"
        size="md"
        isLoading={confirming}
        disabled={busy || confirming || analyzing}
        onClick={() => void confirmPlan()}
      >
        Confirm plan
      </Button>
    </>
  )
  // No Undo or Redo on Settings: each setting is put back by choosing it again.
  const settingsActions: ReactNode = (
    <Button variant="success" size="md" onClick={() => goTo('directions')}>
      Next: Plan
    </Button>
  )
  const blockedLoad =
    loadBlocked({ planIsOfSaved, toolpathsKept, busy, contextRead }) ??
    (operationCount > 0 && leaveOut.length === operationCount ? 'Tick an operation to load' : null)
  const reviewStatus = refusal ?? jobWords(job) ?? loadedWords(job) ?? blockedLoad
  const reviewActions: ReactNode = (
    <>
      <Button variant="secondary" size="md" onClick={() => goTo('directions')}>
        <span className="flex items-center gap-1.5">
          <ArrowLeftIcon className="size-4" aria-hidden />
          Edit plan
        </span>
      </Button>
      <Button
        variant="success"
        size="md"
        isLoading={busy && job?.kind === 'generate'}
        disabled={blockedLoad !== null}
        onClick={() => void load()}
      >
        Load in Fusion
      </Button>
    </>
  )

  // Plan opens under the way-to-Plan card until Toolpath's own plan is read (one card, three
  // steps, from Next): before its job starts, and while a kept one is read.
  const autoWaiting =
    step === 'directions' &&
    autoBuilt !== null &&
    !autoPlan &&
    !autoReadFailed &&
    autoJob?.state !== 'failed' &&
    refusal === null
  // The stage card's job (job-card.tsx): the plan or load running; while Confirm plan waits for its
  // job to start, or for Review's files once it's done, a plan job of its own; on Plan, else,
  // Toolpath's own plan for Auto plan. Confirm plan's card locks Review until its plan is read, then
  // stays in the middle, locking nothing, while the toolpaths are calculated.
  const cardJob: JobEvent | null =
    job?.state === 'running'
      ? job
      : confirming
        ? job === jobAtConfirm.current || !job
          ? standInJob('plan', files.key, { job: 'confirm' })
          : job.state === 'done'
            ? { ...job, state: 'running', message: 'Downloading toolpaths', progress: null }
            : null
        : step === 'directions' && autoJob?.state === 'running'
          ? autoJob
          : autoWaiting
            ? standInJob('autoplan', files.key, { job: 'auto' })
            : null

  if (!inputs) {
    return (
      <p className="p-4 text-sm text-gray-500 dark:text-zinc-300">
        This part&apos;s analysis can&apos;t be read.
      </p>
    )
  }
  return (
    <div className="flex h-full min-h-0 flex-col">
      <StepHeader
        step={step}
        onStep={goTo}
        blocked={(each) => (each === 'review' ? reviewBlocked(enginePlan !== null) : null)}
      />
      <div className="min-h-0 flex-1">
        <JobCard job={cardJob} blocking={cardJob?.kind === 'plan' ? confirming : undefined}>
          {step === 'settings' ? (
            <SettingsPage
              values={{
                body: files.token ? { token: files.token, name: files.name ?? 'Part' } : null,
                stock: draft.stock,
                materialId: draft.draft.inputs.materialId,
                toolCrib: draft.draft.inputs.toolCrib,
                setupMode,
                leftOutSetups: draft.leftOutSetups,
                workholding: workholdingOf('create', draft.workholding),
                ruleSetId: draft.ruleSetId,
              }}
              actions={{
                onBody: (body) =>
                  body?.token !== files.token && onOtherBody(body, draft.draft.inputs.toolCrib),
                onStock: draft.setStock,
                onMaterial: (materialId) => draft.editInputs({ ...draft.draft.inputs, materialId }),
                onCrib: (toolCrib) => {
                  rememberCrib(toolCrib)
                  // The add-in has one crib: every setup's is the part's, in the same step.
                  const coalesce = `crib:${crypto.randomUUID()}`
                  draft.editInputs({ ...draft.draft.inputs, toolCrib }, { coalesce })
                  for (const setup of draft.draft.setups) {
                    draft.editPlan(
                      { kind: 'setToolCrib', setupId: setup.id, toolCrib },
                      { coalesce },
                    )
                  }
                },
                onSetupMode: chooseSetupMode,
                onLeftOutSetups: chooseSetups,
                onWorkholding: draft.setWorkholding,
                onRuleSet: (ruleSetId) => {
                  rememberRuleSet(ruleSetId)
                  draft.setRuleSetId(ruleSetId)
                },
              }}
              // Every part's setups stay listed: ticking another part's opens that one instead.
              setups={context ? context.documentSetups : contextError ? [] : null}
              open={{
                setups: (context?.setups ?? []).map(setupKey),
                onOtherPart: (leftOut) => onOtherPart(leftOut, draft.draft.inputs.toolCrib),
              }}
              fusion={context}
              fusionError={
                contextError ??
                (context && !context.bodyFound
                  ? 'the part body isn’t in the open document as it was analyzed'
                  : null)
              }
              status={refusal}
              stepActions={settingsActions}
            />
          ) : step === 'review' ? (
            <ReviewPlan
              name={files.name ?? 'Part'}
              report={report}
              inputs={inputs}
              enginePlan={enginePlan}
              planIsOfSaved={planIsOfSaved}
              draft={draft}
              operations={operations}
              toolpathFiles={latest?.toolpathFiles ?? null}
              planToolpaths={toolpathsRead}
              libraryNames={libraryNames}
              unticked={unticked}
              onUnticked={(keys) => setUntickedOf({ planId: enginePlan?.planId ?? null, keys })}
              status={reviewStatus}
            />
          ) : (
            <PlanPart
              name={files.name ?? 'Part'}
              report={report}
              analyses={analyses}
              inputs={inputs}
              enginePlan={enginePlan}
              autoPlan={autoPlan}
              fillFolders={forSeeds}
              planIsOfSaved={planIsOfSaved}
              draft={draft}
              faceGraph={faceGraph}
              onFaceGraph={setFaceGraph}
              status={status}
            />
          )}
        </JobCard>
      </div>
      {/* Settings has its buttons in its own status bar; Plan and Review in a bar of their own. */}
      {step === 'settings' ? null : step === 'review' ? (
        <StepFooter>{reviewActions}</StepFooter>
      ) : (
        <StepFooter start={undoRedo}>{confirmActions}</StepFooter>
      )}
    </div>
  )
}
