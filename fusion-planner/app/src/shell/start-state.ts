import type { BackendState, BodyContext, JobEvent } from '../backend/types'
import type { StoredDraft } from '../planner/local-draft'
import type { Step } from '../planner/step-header'

/* What the start page shows and does, apart from the bridge. */

/** What opening the part says while it runs or once it fails; null with none under way. */
export const openingWords = (job: JobEvent | null): string | null => {
  if (!job || (job.kind !== 'export' && job.kind !== 'prepare')) {
    return null
  }
  if (job.state === 'failed') {
    return job.error ?? 'That body could not be opened.'
  }
  if (job.state !== 'running') {
    return null
  }
  const percent = job.progress != null ? ` ${Math.round(job.progress * 100)}%` : ''
  return `${job.message ?? 'Opening the part'}…${percent}`
}

/**
 * The part body Settings starts on, picked without asking (as the legacy add-in does): the design's
 * only solid body, else the body Fusion's selection is on; else none. Nothing is analyzed until Next.
 */
export function preselectedBody(
  state: BackendState | null,
): { token: string; name: string } | null {
  if (!state) return null
  const { bodies } = state.bodies
  const row =
    bodies.length === 1 ? bodies[0]! : bodies.find((body) => body.token === state.selectedBody)
  return row ? { token: row.token, name: row.name } : null
}

/**
 * Why a step's tab can't open the part from Settings, before Next, or null where it can: Plan on a
 * part analyzed before, Review on one whose latest plan is of its kept draft (`reached`), sent as
 * it was (`resume`, `resumesKept`), with no edits unplanned and the material and tool libraries it
 * was planned with (`settingsChanged`: Plan would put them on as an edit). Where it can, the tab opens the part on
 * that step; nothing goes there on its own (Paul, 2026-12-11: "I should choose where I go").
 */
export const settingsTabBlocked = (
  step: Step,
  part: {
    whyNotNext: string | null
    analyzing: boolean
    reached: BodyContext['reached'] | null
    resume: boolean
    kept: StoredDraft | null
    settingsChanged: boolean
  },
): string | null => {
  if (step === 'settings') {
    return null
  }
  if (part.whyNotNext) {
    return part.whyNotNext
  }
  if (part.analyzing) {
    return 'The part is being analyzed: it opens on Plan once it is'
  }
  if (part.reached?.analyzed !== true) {
    return 'Click Next to analyze the part first'
  }
  if (step === 'directions') {
    return null
  }
  if (!part.resume || !part.kept) {
    return 'Sent differently from its last plan: open it on Plan'
  }
  if (part.settingsChanged) {
    return 'Material or tool libraries changed since its last plan: open it on Plan'
  }
  return part.kept.edits === null && part.reached.planVersion === part.kept.saved.version
    ? null
    : 'No plan of the part as it stands: confirm one on Plan first'
}
