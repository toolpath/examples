import { useCallback, useEffect, useRef, useState } from 'react'
import { backend, fetchJson, onJob, onPush } from './backend/backend'
import { timing } from './backend/diagnostics'
import { setDark } from './backend/fusion-theme'
import type { BackendState, JobEvent, PartFiles, SignedOutPush } from './backend/types'

import { PlanPage } from './planner/plan-page'
import {
  type ChosenBody,
  type Crib,
  type PartSettings,
  settingsForBody,
  settingsForPickedBody,
} from './planner/settings'
import { rememberedCrib, rememberedRuleSet } from './planner/settings-page'
import { ClosePaletteButton } from './shell/close-palette-button'
import { SettingsPanel } from './shell/settings-panel'
import { OpeningPage } from './shell/opening-page'
import { StartPage } from './shell/start-page'
import { preselectedBody } from './shell/start-state'

/** The Engine report with its mesh links pointed at the cached copy (presigned links expire). */
function localReport(report: Record<string, unknown>, files: PartFiles): Record<string, unknown> {
  return { ...report, meshGlbUrl: files.mesh, meshStlUrl: null }
}

interface OpenPart {
  files: PartFiles
  report: Record<string, unknown>
  /** The settings it was opened with, put onto its draft as it opens. */
  start: PartSettings
}

/**
 * Every page, with the palette's × over its top right corner, on Toolpath's own background: never
 * Fusion's palette colour, which shows through anything left transparent (`html`'s background
 * isn't painted in Fusion's palette browser).
 */
export const App = () => (
  <div className="relative flow-root h-full bg-gray-50 dark:bg-zinc-975">
    <Pages />
    <div className="absolute top-2.5 right-3 z-30">
      <ClosePaletteButton />
    </div>
  </div>
)

/** The page the palette is on: Connection, Settings, the part opening, or the part's Plan. */
const Pages = () => {
  const [state, setState] = useState<BackendState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showConnection, setShowConnection] = useState(false)
  // Why Connection is showing, where the Engine refused the key and Python forgot it.
  const [signedOut, setSignedOut] = useState<string | null>(null)
  const [job, setJob] = useState<JobEvent | null>(null)
  const [part, setPart] = useState<OpenPart | null>(null)
  /** What Settings starts with before a part is analyzed; a new value starts it afresh. */
  const [startFrom, setStartFrom] = useState<{ settings: PartSettings; at: number } | null>(null)
  /** The settings Next was pressed with, waiting for their part's analysis. */
  const opening = useRef<PartSettings | null>(null)
  /** Next pressed and its part not open yet: Plan is shown, under the way-to-Plan card. */
  const [openingShown, setOpeningShown] = useState(false)
  /** When Next was pressed, for timings.log. */
  const nextAt = useRef<number | null>(null)

  const refresh = useCallback(() => {
    backend.state().then(
      (read) => {
        timing(
          'palette connected to Fusion (since the page began loading)',
          performance.now() / 1000,
        )
        if (typeof read.dark === 'boolean') {
          setDark(read.dark)
        }
        setState(read)
      },
      (e: Error) => setError(e.message),
    )
  }, [])
  useEffect(refresh, [refresh])
  // The Engine refused the key (401): Python has forgotten it, and Connection asks to sign in again.
  useEffect(
    () =>
      onPush('signed_out', (data) => {
        const { settings, message } = data as SignedOutPush
        setState((was) => (was ? { ...was, settings } : was))
        if (!settings.hasKey) setSignedOut(message)
      }),
    [],
  )
  // Light or dark as Fusion is: told again whenever its theme changes.
  useEffect(
    () => onPush('theme', (data) => setDark((data as { dark?: unknown }).dark === true)),
    [],
  )
  // Settings starts on the design's only body, or the one selected in Fusion: picked, not analyzed.
  useEffect(() => {
    if (state && !startFrom) {
      setStartFrom({
        settings: settingsForBody(
          preselectedBody(state),
          rememberedCrib(),
          null,
          rememberedRuleSet(),
        ),
        at: 0,
      })
    }
  }, [state, startFrom])
  const takeFiles = useCallback(
    (files: PartFiles) => setPart((was) => (was ? { ...was, files } : was)),
    [],
  )
  /** The open part analyzed anew (at its tilt): its files, and its report read again. */
  const takeAnalysis = useCallback(
    (files: PartFiles) =>
      fetchJson<Record<string, unknown>>(files.report!).then((report) =>
        setPart((was) =>
          was && was.files.key === files.key
            ? { ...was, files, report: localReport(report, files) }
            : was,
        ),
      ),
    [],
  )

  // The palette always follows Fusion's active document: another document in front goes to
  // its Settings, whatever was open — a part in Plan or Review, or one being analyzed (that job runs
  // on, and its analysis is kept, but it no longer opens here). Settings starts on what Next was
  // last pressed with in that document, so a part opened before is a Next away; else on its body.
  const documentNow = useRef<string | null>(null)
  documentNow.current = state?.bodies.document ?? null
  const lastSettings = useRef(new Map<string, PartSettings>())
  useEffect(
    () =>
      onPush('document', () => {
        const before = documentNow.current
        backend.state().then(
          (read) => {
            setState(read)
            const now = read.bodies.document
            if (now === before) {
              return
            }
            opening.current = null
            nextAt.current = null
            setOpeningShown(false)
            setJob(null)
            setPart(null)
            setStartFrom((was) => ({
              settings:
                (now ? lastSettings.current.get(now) : undefined) ??
                settingsForBody(preselectedBody(read), rememberedCrib(), null, rememberedRuleSet()),
              at: (was?.at ?? 0) + 1,
            }))
          },
          (e: Error) => setError(e.message),
        )
      }),
    [],
  )

  useEffect(
    () =>
      onJob((e) => {
        // Only the analysis Next started is this page's to show: not one left behind in another
        // document, nor the open part's jobs or Settings' library reads.
        if ((e.kind !== 'export' && e.kind !== 'prepare') || !opening.current) {
          return
        }
        setJob(e)
        const start = opening.current
        // Only the analysis of the body Next was pressed with opens: one started in another
        // document may finish meanwhile.
        const done = e.kind === 'prepare' && e.state === 'done' ? (e.result as PartFiles) : null
        if (done && start && (!done.token || done.token === start.body?.token)) {
          opening.current = null
          const files = done
          fetchJson<Record<string, unknown>>(files.report!).then(
            (report) => {
              if (nextAt.current !== null) {
                timing(
                  'palette Next to Plan (export, analysis, report)',
                  (performance.now() - nextAt.current) / 1000,
                )
                nextAt.current = null
              }
              setPart({ files, report: localReport(report, files), start })
              setOpeningShown(false)
            },
            (err: Error) => {
              setOpeningShown(false)
              setError(err.message)
            },
          )
        }
        if (e.state === 'failed' && (e.kind === 'export' || e.kind === 'prepare')) {
          // Back to Settings, which says why.
          opening.current = null
          setOpeningShown(false)
        }
      }),
    [],
  )

  /** The open part closed, back to Settings before analysis, starting from `settings`. */
  const backToSettings = useCallback((settings: PartSettings) => {
    setPart(null)
    setJob(null)
    setStartFrom((was) => ({ settings, at: (was?.at ?? 0) + 1 }))
  }, [])
  /** Another body picked in the open part's Settings: back to Settings, on it, with setups of its own. */
  const otherBody = useCallback(
    (body: ChosenBody | null, toolCrib: Crib) =>
      backToSettings(settingsForPickedBody(body, toolCrib, rememberedRuleSet())),
    [backToSettings],
  )
  /** Another part's setups ticked in the open part's Settings: back to Settings, on that part. */
  const otherPart = useCallback(
    (leftOut: Array<string>, toolCrib: Crib) =>
      backToSettings({
        ...settingsForBody(null, toolCrib, null, rememberedRuleSet()),
        setupMode: 'fusion',
        leftOutSetups: leftOut,
      }),
    [backToSettings],
  )

  if (error) return <p className="p-6 text-sm">{error}</p>
  if (!state || !startFrom)
    return <p className="p-6 text-sm text-gray-500 dark:text-zinc-300">Connecting to Fusion…</p>
  const needsKey = !state.settings.hasKey
  if (needsKey || showConnection)
    return (
      <SettingsPanel
        settings={state.settings}
        notice={needsKey ? signedOut : null}
        onSaved={(settings) => {
          setState({ ...state, settings })
          setShowConnection(false)
          setSignedOut(null)
        }}
        onClose={needsKey ? undefined : () => setShowConnection(false)}
      />
    )

  if (part)
    return (
      <PlanPage
        key={part.files.key}
        files={part.files}
        report={part.report}
        start={part.start}
        onFiles={takeFiles}
        onAnalyzed={takeAnalysis}
        onOtherBody={otherBody}
        onOtherPart={otherPart}
      />
    )

  if (openingShown) return <OpeningPage job={job} />

  return (
    <StartPage
      key={startFrom.at}
      document={state.bodies.document}
      initial={startFrom.settings}
      job={job}
      connection={state.settings.account?.orgName ?? 'Toolpath'}
      onConnection={() => setShowConnection(true)}
      onNext={(settings) => {
        opening.current = settings
        nextAt.current = performance.now()
        setJob(null)
        setOpeningShown(true)
        if (state.bodies.document) {
          lastSettings.current.set(state.bodies.document, settings)
        }
        backend.openPart(settings.body!.token).catch((e: Error) => {
          opening.current = null
          setOpeningShown(false)
          setError(e.message)
        })
      }}
    />
  )
}
