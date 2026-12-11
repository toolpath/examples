import { Button } from '@toolpath/ui'
import { useEffect, useRef, useState } from 'react'

import { backend } from '../backend/backend'
import { usePaletteWidth } from '../backend/palette-width'
import type { BodyContext, DocumentSetup, JobEvent } from '../backend/types'
import { parseStoredDraft, type StoredDraft } from '../planner/local-draft'
import { onePartLeftOut, partGroups, sentGroup, tickedIn } from '../planner/document-parts'
import {
  nextBlocked,
  type PartSettings,
  settingsForBody,
  settingsWithKept,
  resumesKept,
  setupKey,
  setupModeOf,
} from '../planner/settings'
import { rememberCrib, rememberRuleSet, SettingsPage } from '../planner/settings-page'
import { type Step, StepHeader } from '../planner/step-header'
import { openingWords, settingsTabBlocked } from './start-state'

export interface StartPageProps {
  document: string | null
  /** What Settings starts with: the body picked without asking, or the settings carried from a part. */
  initial: PartSettings
  /** The part's export or analysis, running or failed. */
  job: JobEvent | null
  onNext: (settings: PartSettings) => void
  onConnection: () => void
  environment: string
}

/**
 * Settings before the part is analyzed: where CAM goes, then the part and stock bodies or the user's
 * setups to go into, material and tool libraries, held here and sent nowhere. Going into the user's
 * setups, the part body is the one the ticked setups machine. Next analyzes the part body (`onNext`);
 * once that is done the part opens on Plan with these settings on its draft.
 */
export const StartPage = ({
  document,
  initial,
  job,
  onNext,
  onConnection,
  environment,
}: StartPageProps) => {
  usePaletteWidth('narrow')
  const [settings, setSettings] = useState<PartSettings>(initial)
  const [fusion, setFusion] = useState<BodyContext | null>(null)
  const [fusionError, setFusionError] = useState<string | null>(null)

  // The user's setups in the open design, read before any body: going into them, they say the body.
  // Read again whenever the palette is clicked into: setups made or deleted in Fusion meanwhile show.
  const [setups, setSetups] = useState<Array<DocumentSetup> | null>(null)
  const [setupsRead, setSetupsRead] = useState(0)
  useEffect(() => {
    const again = () => setSetupsRead((count) => count + 1)
    window.addEventListener('focus', again)
    return () => window.removeEventListener('focus', again)
  }, [])
  useEffect(() => {
    if (document === null) {
      setSetups([])
      return
    }
    let cancelled = false
    backend.documentSetups().then(
      (read) =>
        // The same setups as before keep the list as it is (and the ticks' body with it).
        !cancelled &&
        setSetups((was) => (JSON.stringify(was) === JSON.stringify(read) ? was : read)),
      (e: Error) => {
        if (!cancelled) {
          setSetups([])
          setFusionError(e.message)
        }
      },
    )
    return () => {
      cancelled = true
    }
  }, [document, setupsRead])

  // The setups by part: only those Toolpath can plan into; those it can't are listed, never used.
  const { groups } = partGroups(setups ?? [])
  // Until the setups are read, going into them is assumed where it was chosen or never chosen, so the
  // body pickers don't show for a moment before the setups do.
  const setupMode =
    setups === null
      ? (settings.setupMode ?? 'fusion')
      : setupModeOf(
          settings.setupMode,
          groups.flatMap((group) => group.setups),
        )
  const intoTheirs = setupMode === 'fusion'
  // Going into the user's setups, one part is sent: the one whose setups are ticked (the first
  // part's, before any is unticked), planned on the copy its first ticked setup machines; every other
  // part's setups are left out (`onePartLeftOut`).
  const leftOutSetups = onePartLeftOut(setups ?? [], settings.leftOutSetups)
  const sent = sentGroup(groups, leftOutSetups)
  const ticked = sent ? tickedIn(sent, leftOutSetups) : []
  const copy = ticked[0]?.part ?? null
  const body = intoTheirs ? copy && { token: copy.token, name: copy.name } : settings.body

  // A body newly picked takes its kept draft's settings, or its Fusion material, unless the material
  // was chosen since.
  const materialChosen = useRef(false)
  const token = body?.token ?? null
  // The part's kept draft, as its body's context read it: Next reopens it where the part is sent as
  // before (`resumesKept`). Arriving from another part (going into the user's setups), the part's
  // setups ticked as it was last sent, once.
  const [kept, setKept] = useState<StoredDraft | null>(null)
  const restoreTicks = useRef(initial.setupMode === 'fusion')
  const sentIds = useRef<Array<string>>([])
  sentIds.current = intoTheirs && sent ? sent.setups.map(setupKey) : []
  useEffect(() => {
    setFusion(null)
    setKept(null)
    if (!token) {
      return
    }
    let cancelled = false
    backend.bodyContext(token).then(
      (read) => {
        if (cancelled) {
          return
        }
        setFusion(read)
        const keptDraft = read.draft ? parseStoredDraft(read.draft) : null
        setKept(keptDraft)
        const own = sentIds.current
        if (restoreTicks.current && keptDraft?.setupMode === 'fusion' && own.length > 0) {
          const keptOut = own.filter((id) => (keptDraft.leftOutSetups ?? []).includes(id))
          if (keptOut.length < own.length) {
            setSettings((was) => ({
              ...was,
              leftOutSetups: [...was.leftOutSetups.filter((id) => !own.includes(id)), ...keptOut],
            }))
          }
        }
        restoreTicks.current = false
        if (materialChosen.current) {
          return
        }
        // A body opened before starts on what its draft said; a new one on its Fusion material.
        setSettings((was) => {
          const fromFusion = {
            ...was,
            materialId: settingsForBody(null, [], read.material).materialId,
          }
          return read.draft
            ? settingsWithKept(fromFusion, parseStoredDraft(read.draft))
            : fromFusion
        })
      },
      (e: Error) => !cancelled && setFusionError(e.message),
    )
    return () => {
      cancelled = true
    }
  }, [token])

  const analyzing = job?.state === 'running' && (job.kind === 'export' || job.kind === 'prepare')
  const chosen: PartSettings = { ...settings, body, setupMode, leftOutSetups }
  const blocked =
    setups === null && intoTheirs
      ? 'Reading your Fusion setups…'
      : nextBlocked(chosen, intoTheirs ? { ticked: ticked.length } : null)
  // No tips at the bottom: only an analysis that failed. Why Next can't go yet
  // is its tooltip.
  const status = job?.state === 'failed' ? openingWords(job) : null
  const whyNotNext = document === null ? 'Open a design in Fusion first.' : blocked

  // How far the part got before, for the tabs: Plan opens on a part analyzed, Review on one whose
  // latest plan is of its kept draft, sent as it was (`resumesKept`) with no edits unplanned.
  const resume = resumesKept(kept, chosen, sentIds.current)
  const tabBlocked = (step: Step): string | null =>
    settingsTabBlocked(step, {
      whyNotNext,
      analyzing,
      reached: fusion?.reached ?? null,
      resume,
      kept,
    })
  /** Open the part: on Plan, or on Review (`review`), where it was opened before as it is sent. */
  const open = (openOn?: 'review') => onNext({ ...chosen, resume, ...(openOn ? { openOn } : {}) })

  return (
    <div className="flex h-full min-h-0 flex-col">
      <StepHeader
        step="settings"
        onStep={(step) =>
          step === 'review' ? open('review') : step === 'directions' ? open() : undefined
        }
        blocked={tabBlocked}
      />
      <div className="min-h-0 flex-1">
        <SettingsPage
          values={{
            body,
            stock: settings.stock,
            materialId: settings.materialId,
            toolCrib: settings.toolCrib,
            setupMode,
            leftOutSetups,
            workholding: settings.workholding,
            ruleSetId: settings.ruleSetId,
          }}
          actions={{
            onBody: (picked) => {
              materialChosen.current = false
              // The setups choice above stays: a body is picked within it.
              setSettings((was) => ({
                ...settingsForBody(picked, was.toolCrib),
                materialId: was.materialId,
                setupMode: was.setupMode,
                leftOutSetups: was.leftOutSetups,
                workholding: was.workholding,
                ruleSetId: was.ruleSetId,
              }))
            },
            onStock: (stock) => setSettings((was) => ({ ...was, stock })),
            onMaterial: (materialId) => {
              materialChosen.current = true
              setSettings((was) => ({ ...was, materialId }))
            },
            onCrib: (toolCrib) => {
              rememberCrib(toolCrib)
              setSettings((was) => ({ ...was, toolCrib }))
            },
            onSetupMode: (mode) => setSettings((was) => ({ ...was, setupMode: mode })),
            onLeftOutSetups: (leftOutSetups) => setSettings((was) => ({ ...was, leftOutSetups })),
            onWorkholding: (workholding) => setSettings((was) => ({ ...was, workholding })),
            onRuleSet: (ruleSetId) => {
              rememberRuleSet(ruleSetId)
              setSettings((was) => ({ ...was, ruleSetId }))
            },
          }}
          setups={setups}
          fusion={body ? fusion : null}
          fusionError={fusionError}
          disabled={analyzing || document === null}
          status={status}
          statusAction={
            <Button variant="muted" size="sm" className="shrink-0" onClick={onConnection}>
              Connection · {environment}
            </Button>
          }
          stepActions={
            <span title={whyNotNext ?? undefined} className="inline-flex">
              <Button
                variant="success"
                size="md"
                isLoading={analyzing}
                disabled={analyzing || whyNotNext !== null}
                onClick={() => open()}
              >
                Next: Plan
              </Button>
            </span>
          }
        />
      </div>
    </div>
  )
}
