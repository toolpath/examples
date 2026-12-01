import type { Holder, Tool } from '@toolpath/tool-support'
import { readFeature, type FeatureReading } from '@toolpath/tool-matching/feature'
import { mapFeature, type Way } from '@toolpath/tool-matching/feature-map'
import { keyOf, type MatchingLibrary } from '@toolpath/tool-matching/library'
import type { PartFeature, PartReport } from '@toolpath/tool-matching/part'
import type { Gap } from '@toolpath/tool-matching/solution'
import { solveFor } from '@toolpath/tool-matching/solve'

export interface WayOfMaking {
  /** Drill, helical mill, mill, finish, chamfer, tap… */
  way: Way
  /** Every tool in the library that makes the feature this way, best first. */
  tools: Array<{ tool: Tool; holder: Holder }>
  /** Why no tool fits, when none does. */
  gap: Gap | null
}

/** Every tool in the library that machines one feature, for each way of making it. */
export const toolsForFeature = (
  feature: PartFeature,
  report: PartReport,
  library: MatchingLibrary,
): { reading: FeatureReading; ways: Array<WayOfMaking> } => {
  // What the feature asks of a tool: its size, depth and reach, from its machining direction.
  const reading = readFeature(feature, report.directionZBounds)

  // `mapFeature` gives each way of making it: a hole is drilled or helically milled, a wall
  // milled, and so on. `solveFor` finds the tools that fit each way (by default only the best 3).
  const ways = mapFeature(reading).map((mapping) => {
    const { solutions, gap } = solveFor(mapping, { library, limit: Infinity })
    // A tool that fits in more than one holder is listed once, in its best one.
    const tools = solutions.filter(
      (solution, index) =>
        solutions.findIndex((other) => keyOf(other.tool) === keyOf(solution.tool)) === index,
    )
    return { way: mapping.way, tools, gap }
  })

  return { reading, ways }
}
