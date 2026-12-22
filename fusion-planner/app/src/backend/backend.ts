// Typed calls to the Python side, all through fusion-bridge (TS-1), and the job event stream.

import { onFusionPush, sendToFusion } from '../api/fusion-bridge'
import { timing } from './diagnostics'
import {
  type BackendState,
  type BodiesInfo,
  type BodyContext,
  type DocumentSetup,
  type FusionContext,
  isRefusal,
  type JobEvent,
  type LibraryEntry,
  type LibraryFolder,
  type LibraryIndex,
  type LibraryLocation,
  type Navigation,
  type PartFiles,
  type PlanMeta,
  type PublicSettings,
} from './types'

class BackendError extends Error {}

/** The screen the palette's page is on (its usable area) and the page's window, in CSS pixels. */
export interface PaletteScreen {
  screenLeft: number
  screenWidth: number
  windowLeft: number
  windowWidth: number
}

/** A call this slow, from asking to answer, is noted in timings.log: it includes waiting for Fusion. */
const CALL_LOGGED_MS = 300

async function call<T>(action: string, data?: unknown): Promise<T> {
  const began = performance.now()
  const answer = await sendToFusion(action, data)
  const ms = performance.now() - began
  if (ms >= CALL_LOGGED_MS && action !== 'log') {
    timing(`call ${action} (with waiting)`, ms / 1000)
  }
  if (answer === null) throw new BackendError('Not running inside Fusion')
  if (isRefusal(answer)) throw new BackendError(answer.error)
  return answer as T
}

type Started = { job: string }

export const backend = {
  state: () => call<BackendState>('get_state'),
  /** Forget the key and who signed in. */
  signOut: () => call<{ settings: PublicSettings }>('sign_out'),
  /**
   * Sign in with Toolpath in the browser: the settings with the new key once the browser comes
   * back, or `cancelled` (in the browser, or `cancelSignIn`).
   */
  signIn: () =>
    call<Started>('sign_in').then((started) =>
      jobResult<{ settings: PublicSettings } | { cancelled: true }>(started.job, SIGN_IN_WAIT_MS),
    ),
  cancelSignIn: () => call<{ ok: true }>('cancel_sign_in'),
  bodies: () => call<{ bodies: BodiesInfo; selectedBody: string | null }>('list_bodies'),
  /** How the user moves the view in Fusion (Preferences > General). */
  navigation: () => call<{ navigation: Navigation }>('navigation'),
  /**
   * Narrow the palette for Settings, beside the Fusion canvas, or widen it for Plan and Review,
   * from the side nearer the edge of `screen`, the screen it is on, and kept on it.
   */
  paletteWidth: (mode: 'narrow' | 'wide', screen?: PaletteScreen) =>
    call<{ ok: true }>('palette_width', { mode, screen }),
  /** Hide the palette (its own ×: Fusion's Close is off). */
  closePalette: () => call<{ ok: true }>('close_palette'),
  openPart: (token: string) => call<Started>('open_part', { token }),
  /** Have the user click a body in the Fusion view: a `pick` job whose result is its row, or null for Esc. */
  pickBody: (purpose: 'part' | 'stock') => call<Started>('pick_body', { purpose }),
  /** End the body pick Fusion is waiting on, as Esc would; its job then answers no pick. */
  cancelPick: () => call<{ cancelled: boolean }>('cancel_pick'),
  partFiles: (key: string) => call<PartFiles>('part_files', { key }),
  saveDraft: (key: string, draft: unknown) => call<{ ok: true }>('save_draft', { key, draft }),
  /** Plan the part; with `toolpaths` (Confirm plan) with its toolpaths, in one request as quoting plans. */
  plan: (
    key: string,
    request: unknown,
    meta: PlanMeta,
    libraries: LibraryEntry[],
    toolpaths = false,
  ) =>
    call<Started>('plan', { key, request, meta, libraries, toolpaths, auto: meta.auto === true }),
  addDirections: (key: string, directions: { x: number; y: number; z: number }[]) =>
    call<Started>('add_directions', { key, directions }),
  /** Analyze the part at a tilt (a `tilt` job): billed, so asked only as an edit needs it. */
  addTilt: (key: string, maxTiltDeg: number) => call<Started>('add_tilt', { key, maxTiltDeg }),
  loadCam: (key: string, planId: string) => call<Started>('load_cam', { key, planId }),
  /** The part's body's material and setups, and the machines (Settings, once analyzed). */
  fusionContext: (key: string) => call<FusionContext>('fusion_context', { key }),
  /** A body's material and the setups holding it, before it is analyzed (Settings). */
  bodyContext: (token: string) => call<BodyContext>('body_context', { token }),
  /** Each tool-library location's top level; can take seconds while Fusion fetches its cloud. */
  toolLibraries: () => call<{ locations: LibraryLocation[] }>('tool_libraries'),
  /** The user's own milling setups in the open design, each with the bodies it machines. */
  documentSetups: () =>
    call<{ setups: DocumentSetup[] }>('document_setups', {}).then((read) => read.setups),
  /**
   * Hub and Cloud from Fusion's copy on disk, read off Fusion's main thread (a `library_index` job),
   * else as last listed; with `refresh`, listed through Fusion, which takes minutes.
   */
  libraryIndex: (place: string, refresh = false) =>
    call<LibraryIndex | Started>('library_index', { place, refresh }).then((answer) =>
      'job' in answer ? jobResult<LibraryIndex>(answer.job) : answer,
    ),
  libraryFolder: (url: string) => call<LibraryFolder>('library_folder', { url }),
  /** The user's rule sets as last kept on this computer; null where none were kept yet. */
  ruleSets: () => call<{ sets: unknown[] | null }>('rule_sets').then((read) => read.sets),
  saveRuleSets: (sets: unknown[]) => call<{ ok: true }>('save_rule_sets', { sets }),
  /** Fusion's open dialog for a rule-set file: its name and text, or null where the user cancelled. */
  importRuleFile: () =>
    call<Started>('import_rule_file').then((started) =>
      jobResult<{ name: string; text: string } | null>(started.job),
    ),
  /** Fusion's save dialog, then the file written: its name, or null where the user cancelled. */
  exportRuleFile: (fileName: string, text: string) =>
    call<Started>('export_rule_file', { fileName, text }).then((started) =>
      jobResult<{ name: string } | null>(started.job),
    ),
  /**
   * Calculate toolpaths and load them into the document: of `planId`, a plan made of the draft as it
   * stands, else of a plan made first from `request` with the crib's Fusion libraries.
   */
  generate: (
    key: string,
    plan: { planId: string } | { request: unknown; meta: PlanMeta; libraries: LibraryEntry[] },
    useSetups: boolean,
    layout: unknown,
    /** Operations not to load, each `[setup, place]` in the plan: calculated, kept out of Fusion. */
    leaveOut: Array<[number, number]> = [],
    /** The user's setups unticked in Settings: nothing is loaded into them. */
    leftOutSetups: Array<string> = [],
  ) => call<Started>('generate', { key, ...plan, useSetups, layout, leaveOut, leftOutSetups }),
}

type Listener = (e: JobEvent) => void
const listeners = new Set<Listener>()
const pushHandlers = new Map<string, (data: unknown) => void>()

onFusionPush((action, data) => {
  if (action === 'job') {
    const e = data as JobEvent
    for (const l of listeners) l(e)
    if (e.state !== 'running') {
      ended(e)
    }
    return
  }
  pushHandlers.get(action)?.(data)
})

/** Handle one other push action from Python (e.g. the dev snapshot); returns the unsubscribe. */
export function onPush(action: string, handler: (data: unknown) => void): () => void {
  pushHandlers.set(action, handler)
  return () => {
    if (pushHandlers.get(action) === handler) {
      pushHandlers.delete(action)
    }
  }
}

/**
 * Jobs' last events, by job id, once ended: a short job can end before its start is answered, so
 * the few last ended are kept for `jobResult` to find.
 */
const endedJobs = new Map<string, JobEvent>()
const ENDED_KEPT = 20
const endWaiting = new Map<string, (e: JobEvent) => void>()
const ended = (e: JobEvent) => {
  const waiting = endWaiting.get(e.job)
  if (waiting) {
    endWaiting.delete(e.job)
    waiting(e)
    return
  }
  endedJobs.set(e.job, e)
  if (endedJobs.size > ENDED_KEPT) {
    endedJobs.delete(endedJobs.keys().next().value!)
  }
}

/**
 * How long `jobResult` waits for a job's end: one lost (Fusion stopping, the add-in reloaded) fails
 * the wait, so the page can ask again, rather than wait forever.
 */
export const JOB_WAIT_MS = 60_000

/** A sign-in waits on the person in the browser: Python gives up after 5 minutes, this a little later. */
const SIGN_IN_WAIT_MS = 330_000

/** What the job `id` answered once done; its error once failed. */
function jobResult<T>(id: string, waitMs = JOB_WAIT_MS): Promise<T> {
  return new Promise<JobEvent>((resolve, reject) => {
    const end = endedJobs.get(id)
    if (end) {
      endedJobs.delete(id)
      resolve(end)
      return
    }
    const timer = setTimeout(() => {
      endWaiting.delete(id)
      reject(new BackendError('Fusion didn’t answer: try again'))
    }, waitMs)
    endWaiting.set(id, (e) => {
      clearTimeout(timer)
      resolve(e)
    })
  }).then((e) => {
    if (e.state === 'failed') throw new BackendError(e.error ?? 'Fusion couldn’t do that')
    return e.result as T
  })
}

/** Hear every job event; returns the unsubscribe. */
export function onJob(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Read a JSON file the local file server serves. */
export async function fetchJson<T>(url: string): Promise<T> {
  const began = performance.now()
  const name = url.split('/').slice(-2).join('/')
  const r = await fetch(url, { cache: 'no-store' })
  if (!r.ok) throw new BackendError(`${r.status} reading ${name}`)
  const out = (await r.json()) as T
  const ms = performance.now() - began
  if (ms >= 20) {
    timing(`read ${name}`, ms / 1000)
  }
  return out
}
