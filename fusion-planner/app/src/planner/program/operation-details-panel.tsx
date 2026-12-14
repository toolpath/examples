import { XIcon } from '@phosphor-icons/react'
import { formatFeed, formatLength, formatSurfaceSpeed } from '@toolpath/quoting/units'
import { SHEETS, ToolDrawing } from '@toolpath/tool-drawing'
import { Alert, Button, cn, IconButton } from '@toolpath/ui'
import type { FC } from 'react'
import { colorValue } from '@toolpath/rules'

import type { ActionToolpath } from '../../quoting/api'
import { outsideLibraryShort } from '../../quoting/common/dfm-flags'
import { useDark } from '../../backend/fusion-theme'
import { RuleMark } from '../../quoting/common/rule-mark'
import { useUnits } from '../../quoting/common/units-context'
import type { FeedSpeed, SyntheticTool } from '../../quoting/estimate/adapter'
import { DetailFold as Fold } from '../../quoting/estimate/detail-fold'
import { formatDuration } from '../../quoting/estimate/duration'
import { MillingToolIcon } from '../../quoting/estimate/milling-tool-icon'
import { toDrawable } from '../../quoting/estimate/tool-drawing-input'
import {
  chipLoad,
  humanizeKind,
  surfaceSpeed,
  toolLibraryNote,
} from '../../quoting/estimate/tool-format'
import { toolpathLengths } from '../../quoting/estimate/toolpath-lines'
import type { ResolvedLine } from '../../quoting/estimate/types'
import type { DfmReason } from '../../quoting/estimate/dfm/dfm-explain'
import { type Detail, DetailList } from './detail-list'

/*
  Quoting's `estimate/operation-details-panel.tsx`: what a
  selected operation is and runs at, beside the part it cuts. Adapted at three seams:
  - Its Rules section lists the rules of the set chosen in Settings that this operation, the
    features it cuts and its tool break (`program-rules.ts`), each with its rule's mark, as the
    rules prototype's DFM section lists them; with none chosen there is none.
  - The tool's thumbnail always opens the tool's panel, which has the full drawing: the
    add-in always passes `onOpenTool`, so quoting's drawing dialog, its fallback, is left out. A
    tool the drawing can't draw honestly keeps a milling-tool icon that opens its panel.
  The rest is quoting's, rows and order as it has them.
*/

export interface OperationDetailsPanelProps {
  /** The selected operation's line. Everything shown is read off its `metadata`. */
  line: ResolvedLine
  /** The operation's toolpath geometry, for the measured lengths — null until it loads. */
  toolpath?: ActionToolpath | null
  onClose: () => void
  /** The tool's button opens the tool's own panel, with the way back. */
  onOpenTool?: () => void
  /** The rules this operation, the features it cuts and its tool break; none, no section. */
  rules?: ReadonlyArray<DfmReason>
}

export const OperationDetailsPanel: FC<OperationDetailsPanelProps> = ({
  line,
  toolpath,
  onClose,
  onOpenTool,
  rules = [],
}) => {
  const dark = useDark()
  const { units } = useUnits()
  const theme = dark ? 'dark' : 'light'
  const metadata = line.metadata ?? {}

  const tool = (metadata.tool as SyntheticTool | null | undefined) ?? null
  const feedSpeed = (metadata.feedSpeed as FeedSpeed | null | undefined) ?? null
  const toolName =
    typeof metadata.toolNumber === 'string'
      ? metadata.toolNumber
      : typeof metadata.toolName === 'string'
        ? metadata.toolName
        : null
  const setupNumber = typeof metadata.setupNumber === 'number' ? metadata.setupNumber : null
  const operationNumber =
    typeof metadata.operationNumber === 'number' ? metadata.operationNumber : null
  const toolChange = metadata.toolChange === true
  const machiningTime = typeof metadata.machiningTime === 'number' ? metadata.machiningTime : null
  const cuttingLength = typeof metadata.cuttingLength === 'number' ? metadata.cuttingLength : null
  const pathLength = typeof metadata.pathLength === 'number' ? metadata.pathLength : null
  const featureTags = Array.isArray(metadata.featureTags) ? metadata.featureTags : []
  const refusedReason = typeof metadata.refusedReason === 'string' ? metadata.refusedReason : null

  const libraryNote = toolLibraryNote(tool)
  // Drawn in its holder where the plan states its assembly, else alone from the summary.
  const drawn = tool ? toDrawable(tool) : null
  // A tool in its holder is long and narrow: its preview is taller, 64 × 132 px, than one alone.
  const inHolder = drawn !== null && 'holder' in drawn && drawn.holder !== null

  const operation: Array<Detail> = []
  if (machiningTime !== null)
    operation.push({ label: 'Machining time', value: formatDuration(machiningTime) })
  if (cuttingLength !== null)
    operation.push({ label: 'Cutting length', value: formatLength(cuttingLength, units) })
  if (pathLength !== null)
    operation.push({ label: 'Path length', value: formatLength(pathLength, units) })

  const toolDetails: Array<Detail> = []
  if (tool) {
    const cutter = tool.assembly?.tool
    const holder = tool.assembly?.holder
    const holderName = holder?.name ?? holder?.description
    if (cutter?.vendor) {
      toolDetails.push({ label: 'Vendor', value: cutter.vendor, long: true })
    }
    if (cutter?.productId) {
      toolDetails.push({ label: 'Product', value: cutter.productId, long: true })
    }
    if (holderName) {
      toolDetails.push({ label: 'Holder', value: holderName, long: true })
    }
    toolDetails.push({ label: 'Type', value: humanizeKind(tool.kind) })
    toolDetails.push({ label: 'Diameter', value: formatLength(tool.diameter, units) })
    if (tool.cornerRadius !== undefined && tool.cornerRadius > 0)
      toolDetails.push({ label: 'Corner radius', value: formatLength(tool.cornerRadius, units) })
    toolDetails.push({ label: 'Flute length', value: formatLength(tool.fluteLength, units) })
    if (tool.fluteCount !== undefined)
      toolDetails.push({ label: 'Flutes', value: String(tool.fluteCount) })
    if (tool.stickout !== undefined)
      toolDetails.push({ label: 'Stickout', value: formatLength(tool.stickout, units) })
  }
  const toolChangeDetails = [{ label: 'Tool change', value: toolChange ? 'Yes' : 'No' }]

  const feeds: Array<Detail> = []
  if (feedSpeed) {
    feeds.push({ label: 'Spindle speed', value: `${Math.round(feedSpeed.spindleSpeed)} rpm` })
    feeds.push({ label: 'Feed', value: formatFeed(feedSpeed.cuttingFeedRate, units) })
    if (tool) {
      const speed = surfaceSpeed(tool.diameter, feedSpeed.spindleSpeed)
      feeds.push({ label: 'Surface speed', value: formatSurfaceSpeed(speed, units) })
      const load = chipLoad(feedSpeed.cuttingFeedRate, feedSpeed.spindleSpeed, tool.fluteCount)
      if (load !== null)
        feeds.push({
          label: 'Chip load',
          value: `${formatLength(load, units)} · ${tool.fluteCount} flutes`,
        })
    }
    if (feedSpeed.stepover !== undefined) {
      const ofDiameter =
        tool && tool.diameter > 0
          ? ` · ${Math.round((feedSpeed.stepover / tool.diameter) * 100)}% of Ø`
          : ''
      feeds.push({
        label: 'Stepover',
        value: `${formatLength(feedSpeed.stepover, units)}${ofDiameter}`,
      })
    }
    if (feedSpeed.stepdown !== undefined)
      feeds.push({ label: 'Stepdown', value: formatLength(feedSpeed.stepdown, units) })
  }

  const measured: Array<Detail> = []
  if (toolpath) {
    const lengths = toolpathLengths(toolpath)
    measured.push({ label: 'Leads', value: formatLength(lengths.lead, units) })
    measured.push({ label: 'Links & rapids', value: formatLength(lengths.rapid, units) })
  }

  const features: Array<Detail> = []
  if (featureTags.length > 0)
    features.push({ label: 'Features', value: String(featureTags.length) })

  const heading =
    setupNumber !== null && operationNumber !== null
      ? `Setup ${setupNumber} · Operation ${operationNumber}`
      : 'Operation'

  return (
    <aside
      aria-label="Operation details"
      className="flex min-h-0 w-full flex-col overflow-hidden rounded-xl border border-gray-100 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex items-start justify-between gap-2 border-b border-gray-100 px-3 py-2 dark:border-zinc-800">
        <div className="min-w-0">
          <p className="text-xs tracking-wide text-gray-300 uppercase dark:text-zinc-400">
            {heading}
          </p>
          <h2 className="truncate text-base font-bold text-gray-600 dark:text-zinc-50">
            {line.name}
          </h2>
        </div>
        <IconButton
          onClick={onClose}
          aria-label="Close operation details"
          variant="muted"
          size="lg"
        >
          <XIcon aria-hidden />
        </IconButton>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-1 [&>*]:border-t [&>*]:border-gray-100 [&>*]:py-2.5 [&>*:first-child]:border-t-0 dark:[&>*]:border-zinc-800">
        {tool?.outsideCrib ? (
          <Alert
            variant="warning"
            role="status"
            title="Not in your tool libraries"
            className="text-xs"
          >
            {outsideLibraryShort(tool.outsideCrib.reasons)}
          </Alert>
        ) : null}
        {/* The add-in's own: an operation the Engine calculated no toolpath for says why. */}
        {refusedReason ? (
          <Alert variant="info" role="status" title="No toolpath" className="text-xs">
            {refusedReason}
          </Alert>
        ) : null}
        {rules.length > 0 ? (
          <Fold title="Rules">
            <ul className="space-y-1 text-xs">
              {rules.map((reason) => (
                <li key={reason.text} className="flex items-start gap-2">
                  <RuleMark color={colorValue(reason.color)} className="mt-0.5 size-3.5" />
                  <span className="text-gray-600 dark:text-zinc-100">{reason.text}</span>
                </li>
              ))}
            </ul>
          </Fold>
        ) : null}
        <Section title="Operation" details={operation} />
        <Section title="Speeds & feeds" details={feeds} />
        <Fold
          title="Tool"
          after={
            toolName ? (
              <span className="ml-2 font-semibold text-gray-600 normal-case dark:text-zinc-100">
                {toolName}
              </span>
            ) : null
          }
        >
          {tool && libraryNote ? (
            <div className="mb-1 min-w-0">
              <p className="truncate text-sm font-semibold text-gray-600 dark:text-zinc-100">
                {tool.name}
              </p>
              <p className="truncate text-xs text-gray-300 dark:text-zinc-400">{libraryNote}</p>
            </div>
          ) : null}
          <div className="flex items-start gap-3">
            {drawn && onOpenTool ? (
              <Button
                variant="secondary"
                aria-label={`View full tool drawing${toolName ? ` for ${toolName}` : ''}`}
                className={cn('w-16 overflow-hidden rounded-lg p-0', inHolder ? 'h-33' : 'h-20')}
                onClick={onOpenTool}
              >
                <div className="size-full" style={{ background: SHEETS[theme].ground }}>
                  {/* The tool number is above this thumbnail. Hide the empty caption so its
                      padding cannot shorten the SVG and trigger the drawing's horizontal layout. */}
                  <ToolDrawing
                    assembly={drawn}
                    theme={theme}
                    caption=""
                    className="size-full [&>figcaption]:hidden!"
                  />
                </div>
              </Button>
            ) : tool && onOpenTool ? (
              // A kind the drawing has no honest silhouette for keeps the way to its panel.
              <Button
                variant="secondary"
                aria-label={`Open the tool${toolName ? ` ${toolName}` : ''}`}
                className="h-20 w-16 overflow-hidden rounded-lg p-0"
                onClick={onOpenTool}
              >
                <MillingToolIcon className="size-10" />
              </Button>
            ) : null}
            <div className="min-w-0 flex-1">
              <DetailList details={toolDetails} />
            </div>
          </div>
          <div className="mt-1">
            <DetailList details={toolChangeDetails} />
          </div>
        </Fold>
        <Section title="Toolpath" details={[...measured, ...features]} />
      </div>
    </aside>
  )
}

interface Props {
  title: string
  details: Array<Detail>
}

const Section: FC<Props> = ({ title, details }) =>
  details.length === 0 ? null : (
    <Fold title={title}>
      <DetailList details={details} />
    </Fold>
  )
