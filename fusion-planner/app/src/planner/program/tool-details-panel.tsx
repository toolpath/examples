import { ArrowLeftIcon, XIcon } from '@phosphor-icons/react'
import { formatFeed } from '@toolpath/quoting/units'
import { Button, IconButton } from '@toolpath/ui'
import type { FC } from 'react'

import { useUnits } from '../../quoting/common/units-context'
import type { FeedSpeed } from '../../quoting/estimate/adapter'
import { DetailFold as Fold } from '../../quoting/estimate/detail-fold'
import { formatDuration } from '../../quoting/estimate/duration'
import { humanizeKind, toolSpecs } from '../../quoting/estimate/tool-format'
import type { ToolRow } from '../../quoting/estimate/tool-list'
import { ToolSheet } from '../../quoting/estimate/tool-sheet'
import { ToolIcon } from '../tool-icon'

/*
  Quoting's `estimate/tool-details-panel.tsx`: one tool, what it
  is and every operation it runs, and its drawing (`ToolSheet`, with the material beside the tool's
  deepest feature). The sheet reads that feature's datasheet from the part's kept sheets
  (`datasheet`), not by `partId`. An operation left out of the load is listed as such.
*/

export interface ToolDetailsPanelProps {
  row: ToolRow
  onSelectAction: (sourceKey: string) => void
  onClose: () => void
  /** Opened from an operation's tool button: the way back to that operation. */
  onBack?: () => void
  /** The deepest feature the tool cuts: the material its sheet draws beside it. */
  reachTag: string | null
  /** That feature's datasheet, where the part's sheets are kept. */
  datasheet: unknown
}

export const ToolDetailsPanel: FC<ToolDetailsPanelProps> = ({
  row,
  onSelectAction,
  onClose,
  onBack,
  reachTag,
  datasheet,
}) => {
  const { units } = useUnits()
  const tool = row.tool
  const specs = tool ? toolSpecs(tool, units) : []

  return (
    <aside
      aria-label="Tool details"
      className="pointer-events-auto flex max-h-max min-h-0 w-full flex-auto flex-col rounded-xl border border-gray-100 bg-white text-sm shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      {onBack ? (
        <div className="border-b border-gray-100 px-2 py-1.5 dark:border-zinc-800">
          <Button variant="muted" size="sm" onClick={onBack}>
            <span className="flex items-center gap-1.5">
              <ArrowLeftIcon className="size-3.5" aria-hidden />
              Back to operation
            </span>
          </Button>
        </div>
      ) : null}
      <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2.5 dark:border-zinc-800">
        <ToolIcon
          kind={tool?.kind}
          size={16}
          className="shrink-0 text-gray-400 dark:text-zinc-400"
        />
        <span className="min-w-0 flex-1 truncate font-semibold text-gray-600 dark:text-zinc-50">
          {[row.number, tool?.library ? tool.name : tool ? humanizeKind(tool.kind) : row.name]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <IconButton aria-label="Close tool" size="sm" onClick={onClose}>
          <XIcon className="size-3.5" aria-hidden />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-1 [&>*]:border-t [&>*]:border-gray-100 [&>*]:py-2.5 [&>*:first-child]:border-t-0 dark:[&>*]:border-zinc-800">
        <Fold title="Specs">
          <dl className="grid grid-cols-[auto_1fr] content-start gap-x-3 gap-y-1 text-xs">
            {specs.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-gray-300 dark:text-zinc-400">{label}</dt>
                <dd className="truncate text-right text-gray-600 dark:text-zinc-100">{value}</dd>
              </div>
            ))}
            <dt className="text-gray-300 dark:text-zinc-400">Library</dt>
            <dd
              className={
                row.outside
                  ? 'text-right font-semibold text-warning-darken dark:text-warning'
                  : 'text-right text-gray-600 dark:text-zinc-100'
              }
            >
              {row.outside ? 'Outside tool library' : 'In library'}
            </dd>
          </dl>
        </Fold>
        {/* The tool's sheet, as the Kennametal Tool Finder draws it: dimensioned, its holder and
            the material beside its deepest feature as layers. */}
        {tool ? (
          <Fold title="Drawing">
            <ToolSheet tool={tool} datasheet={datasheet} reachTag={reachTag} />
          </Fold>
        ) : null}
        <Fold
          title="Operations"
          after={
            <span className="ml-1 font-semibold text-gray-600 normal-case dark:text-zinc-100">
              {row.actions.length}
            </span>
          }
        >
          {row.actions.map((action) => {
            const feed = (action.metadata?.feedSpeed as FeedSpeed | null | undefined) ?? null
            return (
              <button
                key={action.sourceKey}
                type="button"
                onClick={() => onSelectAction(action.sourceKey)}
                className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-2 rounded px-1 py-1.5 text-left text-xs hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-info/75 focus-visible:outline-none dark:hover:bg-zinc-800"
              >
                <span className={`min-w-0 flex-1 ${action.enabled ? '' : 'opacity-50'}`}>
                  <span className="block truncate text-gray-600 dark:text-zinc-100">
                    {action.name}
                    {action.enabled ? null : <span className="sr-only"> (not loaded)</span>}
                  </span>
                  <span className="block text-gray-300 dark:text-zinc-400">
                    {typeof action.metadata?.setupNumber === 'number'
                      ? `Folder ${action.metadata.setupNumber}`
                      : ''}
                    {feed
                      ? ` · ${Math.round(feed.spindleSpeed).toLocaleString()} rpm · ${formatFeed(feed.cuttingFeedRate, units)}`
                      : ''}
                  </span>
                </span>
                <span className="text-gray-600 tabular-nums dark:text-zinc-100">
                  {formatDuration(action.durationSeconds)}
                </span>
              </button>
            )
          })}
        </Fold>
      </div>
      <div className="flex justify-between border-t border-gray-100 px-3 py-2 text-xs dark:border-zinc-800">
        <span className="text-gray-300 dark:text-zinc-400">Cut time per part</span>
        <span className="font-semibold text-gray-600 tabular-nums dark:text-zinc-50">
          {formatDuration(row.seconds)}
        </span>
      </div>
    </aside>
  )
}
