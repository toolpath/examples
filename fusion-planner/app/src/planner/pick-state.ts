import type { BodyRow, JobEvent } from '../backend/types'

/* Where a pick of a body in the Fusion view stands (`part-select.tsx`), apart from the bridge. */

export type PickPurpose = 'part' | 'stock'

/** Where a pick stands. */
export type PickState =
  | { kind: 'idle' }
  | { kind: 'picking'; job: string | null }
  | { kind: 'failed'; error: string }

/**
 * What a job event does to a pick waiting on `job`: the body picked (null for Esc) and the state
 * after, or nothing for an event of another job. The job's id is known only once the request
 * answers, so a pick still waiting for it takes the first `pick` event for its purpose.
 */
export const pickEvent = (
  state: PickState,
  purpose: PickPurpose,
  event: JobEvent,
): { state: PickState; picked?: BodyRow | null } | null => {
  if (state.kind !== 'picking' || event.kind !== 'pick' || event.key !== purpose) {
    return null
  }
  if (state.job !== null && event.job !== state.job) {
    return null
  }
  if (event.state === 'failed') {
    return {
      state: { kind: 'failed', error: event.error ?? 'Fusion could not take the selection' },
    }
  }
  if (event.state === 'done') {
    return { state: { kind: 'idle' }, picked: (event.result as BodyRow | null) ?? null }
  }
  return { state: { kind: 'picking', job: event.job } }
}

/**
 * What a body's pick button does: start a pick, cancel its own pick waiting in Fusion (the prompt
 * holds the rest of Fusion until it ends), or nothing while another body's pick waits — Fusion takes
 * one at a time.
 */
export const pickButton = (own: PickState, otherPicking: boolean): 'pick' | 'cancel' | 'locked' =>
  own.kind === 'picking' ? 'cancel' : otherPicking ? 'locked' : 'pick'
