import type { Units } from '@toolpath/quoting/units'
import type { DfmFlag } from '../../quoting/common/dfm-flags'
import {
  featureReasons,
  flagEntries,
  indexFlags,
  lineEntries,
  reasonsUnder,
  rowReasons,
  summarizeHits,
  type DfmReason,
} from '../../quoting/estimate/dfm/dfm-explain'
import type { ResolvedLine } from '../../quoting/estimate/types'

/*
  The rules' marks on Review's rows, as View program marks them in the rules prototype
  (the badges of quoting's `estimate/dfm`): a folder carries every reason of
  its operations and what it leaves unmachined, an operation its own and those of the features it
  cuts and the tool it cuts them with, a tool row its tool's. Said in quoting's words, but for
  what nothing machines: quoting adds "left out of time and price", and there is no price here.
*/

export interface RowRules {
  folder: (sourceKey: string) => Array<DfmReason>
  operation: (sourceKey: string) => Array<DfmReason>
  /** A tool's, by its name in the plan. */
  tool: (toolName: string) => Array<DfmReason>
  /** A feature's, by tag: its own and those of the tools and operations that cut it. */
  feature: (tag: string) => Array<DfmReason>
}

const QUOTING_NOT_MACHINED = ' · left out of time and price'

/** A reason as the add-in says it: what nothing machines is only that. */
const said = (reasons: Array<DfmReason>): Array<DfmReason> =>
  reasons.map((reason) =>
    reason.unmachined ? { ...reason, text: reason.text.replace(QUOTING_NOT_MACHINED, '') } : reason,
  )

export const rowRules = (
  lines: ReadonlyArray<ResolvedLine>,
  flags: ReadonlyArray<DfmFlag>,
  units: Units,
): RowRules => {
  const entries = lineEntries(lines, flags)
  const children = new Map<string, Array<ResolvedLine>>()
  for (const line of lines) {
    if (line.parentSourceKey) {
      children.set(line.parentSourceKey, [...(children.get(line.parentSourceKey) ?? []), line])
    }
  }
  const { byTool } = indexFlags(flags)
  return {
    folder: (key) =>
      said(reasonsUnder(key, (parent) => children.get(parent) ?? [], entries, units)),
    operation: (key) => said(rowReasons(entries.get(key) ?? [], units)),
    tool: (name) => {
      const flag = byTool.get(name)
      return flag ? said(summarizeHits(flagEntries([flag]), units)) : []
    },
    feature: (tag) => said(featureReasons(flags, tag, units)),
  }
}
