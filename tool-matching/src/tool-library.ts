import { ToolLibrarySchema } from '@toolpath/tool-support'
import { readFusionLibrary } from '@toolpath/tool-support/import/fusion'
import { matchable, type MatchingLibrary } from '@toolpath/tool-matching/library'
import { withReach } from '@toolpath/tool-matching/reach'

export interface Library {
  name: string
  /** How many tools the file holds. */
  toolCount: number
  /** The tools matching can use, each with the holder Fusion lists it in. */
  matching: MatchingLibrary
}

/** Reads a Fusion tool library (its `.json` export) into the library matching reads. */
export const readToolLibrary = async (file: File): Promise<Library> => {
  // One tool and its holder per Fusion entry, in millimetres. Entries tool-support doesn't model,
  // such as probes, come back as null.
  const assemblies = readFusionLibrary(JSON.parse(await file.text())).filter((a) => a !== null)
  if (assemblies.length === 0) throw new Error('No tools found. Is this a Fusion tool library?')

  const library = ToolLibrarySchema.parse({
    tools: assemblies.map((a) => a.tool),
    holders: assemblies.flatMap((a) => (a.holder ? [a.holder] : [])),
    collets: assemblies.flatMap((a) => (a.collet ? [a.collet] : [])),
  })

  return {
    name: file.name.replace(/\.json$/i, ''),
    toolCount: library.tools.length,
    // `matchable` keeps the cutters matching knows (drills, taps, end mills, chamfer mills), and
    // `withReach` works out how far each one reaches. Done once per library.
    matching: withReach(matchable(library)),
  }
}
