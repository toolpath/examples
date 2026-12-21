import type { Workholding } from '@toolpath/plan'
import type { ToolCrib } from '@toolpath/quoting/inputs'

/*
  Not quoting's module: only the `ActionToolpath` and `AssemblyDefaults` types, copied verbatim from
  quoting's `src/api.ts`, so ported files that import them resolve. The add-in reads each action's toolpath from the file the
  Engine gave, kept in the part's cache (`engine_jobs.keep_toolpaths`), not through quoting's server.
*/

/**
 * One action's toolpath: a flat `[x, y, z, …]` point array in part coordinates, and the sections
 * that tile it, each a run of one move kind from index `start` to `end`, as Engine names it (see the
 * server's `ActionToolpath`).
 */
export interface ActionToolpath {
  points: Array<number>
  sections: Array<{ start: number; end: number; kind: string }>
}

/** An assembly's defaults for the setups made in its parts' plans. */
export interface AssemblyDefaults {
  machineProfileId: string | null
  toolCrib: ToolCrib
  workholding: Workholding | null
}
