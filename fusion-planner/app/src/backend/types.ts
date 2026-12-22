// What the Python side sends and answers. Mirrors code/toolpathplanner_lib/jobs.py and
// code/toolpathplanner_commands/commandPalette/entry.py — change both together.

import type { Workholding } from '../planner/engine-defaults'

/** Who signed in with Toolpath, for Connection to show. */
export interface Account {
  email: string | null
  name: string | null
  orgId: string
  orgName: string | null
}

/** Python's `signed_out` push: the Engine refused the key, which is forgotten. */
export interface SignedOutPush {
  settings: PublicSettings
  message: string
}

/** The Engine config.json names, and whether this computer is signed in to it. */
export interface PublicSettings {
  engineUrl: string
  hasKey: boolean
  /** Who signed in; null when signed out, or for a key pasted before sign-in existed. */
  account: Account | null
  /** Whether config.json has an `oauth_client_id` to sign in with. */
  canSignIn: boolean
}

export interface BodyRow {
  token: string
  name: string
  path: string
  visible: boolean
}

export interface BodiesInfo {
  document: string | null
  bodies: BodyRow[]
}

export interface BackendState {
  settings: PublicSettings
  bodies: BodiesInfo
  selectedBody: string | null
  jobs: { job: string; kind: JobKind; key: string }[]
  /** Whether Fusion's theme is dark (Dark Blue, or Match device theme on a dark system). */
  dark?: boolean
}

export interface PlanFiles {
  planId: string
  /** URL of the plan JSON on the local file server. */
  plan: string
  request: string
  /** Whether its CAM export has been downloaded (toolpaths calculated). */
  cam: boolean
  /** Its toolpaths' times and path files (`PlanToolpaths`), once calculated and kept; else null. */
  toolpaths: string | null
  /** Where its path files are, each named in `toolpaths`: this, then the name. */
  toolpathFiles: string
  /** What the palette sent with it: the draft version it is of. Null for a plan made without. */
  meta: PlanMeta | null
}

export interface PlanMeta {
  /** The draft version it is of; null for Toolpath's own plan (`auto`), of no draft. */
  draftVersion: number | null
  /** Toolpath's own plan, made with nothing stated: what Auto plan and Auto folders read. */
  auto?: boolean
  /** What it was asked with besides the folders (`requestKeyOf`): its settings. */
  requestKey?: string
  /** How the part was held as it was planned; missing on plans from before it was chosen (a vise). */
  workholding?: Workholding
}

export interface EngineIds {
  partId: string
  jobId?: string | null
  preparationId?: string | null
}

/** One planned body's cached files, as URLs on the local file server. */
export interface PartFiles {
  key: string
  name: string | null
  /** The body's entity token when it was exported. */
  token: string | null
  document: string | null
  engine: EngineIds | null
  report: string | null
  mesh: string | null
  /** Each feature's datasheet, by tag (`sheets.json`); null until read, or where Toolpath refused. */
  sheets: string | null
  draft: unknown
  plans: PlanFiles[]
}

export type JobKind =
  | 'export'
  | 'prepare'
  | 'plan'
  | 'autoplan'
  | 'directions'
  | 'tilt'
  | 'load'
  | 'generate'
  | 'pick'
  | 'library_index'
  | 'sign_in'
export type JobState = 'running' | 'done' | 'failed'

export interface JobEvent {
  job: string
  kind: JobKind
  key: string
  state: JobState
  message: string | null
  progress: number | null
  result: unknown
  error: string | null
}

interface Refusal {
  error: string
}

export const isRefusal = (x: unknown): x is Refusal =>
  typeof x === 'object' && x !== null && typeof (x as Refusal).error === 'string'

/** How the user moves the view in Fusion, as the palette's 3D view takes it. */
export interface Navigation {
  controls: 'fusion' | 'alias' | 'inventor' | 'solidworks' | 'tinkercad' | 'powermill'
  freeOrbit: boolean
  /** Fusion's "Reverse zoom direction". */
  zoomReversed: boolean
}

/** A milling setup in the open document that holds the planned body, as a calculation states it. */
export interface FusionSetup {
  id: string
  name: string
  /** Its WCS's Z, in the part's frame. */
  direction: [number, number, number]
}

/** A body as a setup machines it: its token, and `component`, which every copy of it shares. */
export interface SetupBody {
  token: string
  name: string
  component: string
  /** Its component's name, to tell apart two parts whose bodies share a name; absent where unread. */
  componentName?: string | null
}

/**
 * One of the user's setups in the open design (`document_setups`), listed by the part it machines:
 * the bodies its model holds, as the design sees them; `part`, its one body (null where it holds
 * none or several, which Toolpath never plans into: `reason` says so); and why Toolpath can't plan
 * into it (`reason`), or null. Where Toolpath can plan into it, its `direction` is its WCS Z on the
 * part, as the first setup machining any copy of the part holds it.
 */
export interface DocumentSetup extends FusionSetup {
  bodies: Array<SetupBody>
  part: SetupBody | null
  reason: string | null
}

/** What Settings reads of Fusion for a body before it is analyzed (`body_context`). */
export interface BodyContext {
  /** Its Fusion material's name. */
  material: string | null
  setups: FusionSetup[]
  /** The draft kept for it where it was opened before (`draft.json`, unparsed); null for none. */
  draft: unknown
  /**
   * How far it got before: analyzed, and the draft version its latest plan is of (null for no
   * plan), for Settings' Plan and Review tabs. Absent from an add-in before them.
   */
  reached?: { analyzed: boolean; planVersion: number | null }
}

/** What Settings reads of Fusion for the analyzed part (`fusion_context`). */
export interface FusionContext {
  /** Whether the planned body is in the open document as it was planned. */
  bodyFound: boolean
  /** Its Fusion material's name. */
  material: string | null
  setups: FusionSetup[]
  /** Every setup of the document, the other parts' too (`document_setups`). */
  documentSetups: DocumentSetup[]
}

export interface LibraryEntry {
  url: string
  name: string
}

/** A tool-library folder's contents. */
export interface LibraryFolder {
  libraries: LibraryEntry[]
  folders: LibraryEntry[]
}

/** A tool-library location's top level (Local, Cloud, Hub, Fusion). */
export interface LibraryLocation extends LibraryFolder {
  location: string
  url: string
}

/** Every tool library in one location, by name (`library_index`). */
export interface LibraryIndex {
  libraries: Array<LibraryEntry & { path: string }>
  /** Folders that couldn't be read: their libraries are missing. */
  failed: number
  /** When it was listed, epoch seconds: Hub and Cloud are kept as last listed until refreshed. */
  listedAt?: number
  /**
   * Hub and Cloud: `cache`, every library read from Fusion's own copy on disk; `fusion`, as last
   * listed through Fusion (its copy couldn't be read, or Refresh through Fusion was asked for).
   */
  source?: 'cache' | 'fusion'
}
