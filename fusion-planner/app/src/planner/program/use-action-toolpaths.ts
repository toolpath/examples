import { useCallback, useEffect, useMemo, useState } from 'react'

import { fetchJson } from '../../backend/backend'
import type { ActionToolpath } from '../../quoting/api'

/*
  View program's toolpaths, by Engine action id, read from the plan's kept files (`toolpaths/` in
  the part cache, `engine_jobs.keep_toolpaths`) rather than fetched by action id from quoting's
  server (quoting's `estimate/use-action-toolpaths.ts`). The same answers that hook gives, so the
  ported playback reads them as it reads quoting's: a path once read; null for an action with none
  (refused, empty: no file); undefined until read; and a read that failed is not "none" — it stays
  undefined, `failedOf` says so, and it is read again the next time it is wanted.
*/

interface ActionToolpaths {
  /** The wanted actions' paths that have been read, in their order: what the part draws. */
  toolpaths: ReadonlyArray<ActionToolpath>
  /** One action's path: undefined until read, null when it has none. */
  toolpathOf: (actionId: string) => ActionToolpath | null | undefined
  /** Whether reading one action's path failed, rather than its not having been read yet. */
  failedOf: (actionId: string) => boolean
}

/** Each file read once while the palette is open: a toolpath never changes once calculated. */
const reads = new Map<string, Promise<ActionToolpath>>()

const read = (url: string): Promise<ActionToolpath> => {
  let known = reads.get(url)
  if (!known) {
    known = fetchJson<ActionToolpath>(url)
    // A failure is forgotten, so the file is read again when next wanted.
    known.catch(() => reads.delete(url))
    reads.set(url, known)
  }
  return known
}

interface Held {
  base: string | null
  paths: ReadonlyMap<string, ActionToolpath | null>
  failed: ReadonlySet<string>
}

/**
 * The paths of `actionIds` (drawn) and `prefetch` (the next ones playback will reach), read from
 * `base` + each action's file in `files`; nothing without `base`.
 */
export const useActionToolpaths = (
  base: string | null,
  files: ReadonlyMap<string, string | null>,
  actionIds: ReadonlyArray<string>,
  prefetch: ReadonlyArray<string> = [],
): ActionToolpaths => {
  const [held, setHeld] = useState<Held>(() => ({ base, paths: new Map(), failed: new Set() }))
  // Another plan's files are another cache.
  const own: Held = held.base === base ? held : { base, paths: new Map(), failed: new Set() }
  const wanted = JSON.stringify([actionIds, prefetch])
  useEffect(() => {
    if (!base) {
      return
    }
    let live = true
    const [ids, ahead] = JSON.parse(wanted) as [Array<string>, Array<string>]
    for (const id of new Set([...ids, ...ahead])) {
      const file = files.get(id)
      if (!file || own.paths.has(id)) {
        continue
      }
      read(base + file).then(
        (path) =>
          live &&
          setHeld((was) => {
            const from =
              was.base === base ? was : { base, paths: new Map(), failed: new Set<string>() }
            const failed = new Set(from.failed)
            failed.delete(id)
            // A path with no points has nothing to draw or play: none, as an empty action is.
            const answer = path.points?.length ? path : null
            return { base, paths: new Map(from.paths).set(id, answer), failed }
          }),
        () =>
          live &&
          setHeld((was) => {
            const from =
              was.base === base ? was : { base, paths: new Map(), failed: new Set<string>() }
            return { ...from, base, failed: new Set(from.failed).add(id) }
          }),
      )
    }
    return () => {
      live = false
    }
    // `wanted` stands for the ids; the paths already read are skipped as they are now.
  }, [base, files, wanted])

  const { paths, failed } = own
  const toolpathOf = useCallback(
    (actionId: string): ActionToolpath | null | undefined => {
      const file = files.get(actionId)
      if (!file) {
        return null
      }
      return paths.get(actionId)
    },
    [files, paths],
  )
  const failedOf = useCallback(
    (actionId: string) => failed.has(actionId) && !paths.has(actionId),
    [failed, paths],
  )
  const idsKey = actionIds.join(',')
  const toolpaths = useMemo(
    () =>
      (idsKey === '' ? [] : idsKey.split(','))
        .map((id) => paths.get(id))
        .filter((path): path is ActionToolpath => path !== null && path !== undefined),
    [paths, idsKey],
  )
  return useMemo(() => ({ toolpaths, toolpathOf, failedOf }), [toolpaths, toolpathOf, failedOf])
}
