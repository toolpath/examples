/*
  Not quoting's module: only the `ActionToolpath` type, copied verbatim from quoting's `src/api.ts`,
  so ported files that import it resolve. The add-in reads each action's toolpath from the file the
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
