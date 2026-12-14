import type { BackendState, JobEvent } from '../backend/types'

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
