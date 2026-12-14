import { SHEETS, ToolDrawing } from '@toolpath/tool-drawing'
import { ClearanceOverlay, tightestGaps, type Gaps } from '@toolpath/tool-drawing/clearance'
import { assemblyOutline, type Drawable } from '@toolpath/tool-drawing/geometry'
import { readReachCurve } from '@toolpath/dfm/model'
import { formatLength } from '@toolpath/quoting/units'
import { materialProfile, type ReachCurve } from '@toolpath/tool-support'
import { cn } from '@toolpath/ui'
import { useState, type FC } from 'react'
import { useDark } from '../../backend/fusion-theme'
import { useUnits } from '../common/units-context'
import type { SyntheticTool } from './adapter'
import { toDrawable } from './tool-drawing-input'

/**
 * The room the shop keeps between the tool and the material beside it, as the Kennametal Tool
 * Finder keeps it: 0.02" each way, drawn dashed outside the wall.
 */
const CLEARANCE = { radial: 0.508, axial: 0.508 }

const NO_GAPS: Gaps = { axial: null, radial: null }

/**
 * The drawing's box, px: a fixed height, and never as wide. The drawing runs the tool's axis along
 * the box's longer side (`orientationFor`), so a box as wide as a panel dragged out turned the tool
 * on its side; held narrower than it is tall, the tool stands, centred, however wide the panel.
 */
export const SHEET_BOX = { height: 416, maxWidth: 384 } as const

/**
 * A datasheet's `reachCurve`, or null where it states none worth drawing: read as the DFM checks
 * read it (`readReachCurve`), in the drawing's terms.
 */
export const reachCurveOf = (datasheet: unknown): ReachCurve | null => {
  const curve = readReachCurve(datasheet)
  return curve ? { horizontalOffset: curve.offsets, verticalOffset: curve.heights } : null
}

/** What a part of the stack is called beside its clearance. */
const PART_WORDS: Record<string, string> = {
  tip: 'tip',
  flutes: 'flutes',
  neck: 'neck',
  shank: 'shank',
  collet: 'collet',
  nose: 'holder',
  body: 'holder',
  flange: 'holder',
}

/**
 * The least room the tool has beside the material: the tighter of its two gaps — sideways to a
 * wall, and up from the material to what stands over it — with where it is measured. Null where
 * neither was measured.
 */
export const minimumClearance = (
  gaps: Gaps,
): { gap: number; clears: boolean; part: string; way: 'sideways' | 'above' } | null => {
  const { axial, radial } = gaps
  const tightest = axial && radial ? (radial.gap < axial.gap ? radial : axial) : (axial ?? radial)
  if (!tightest) {
    return null
  }
  return {
    gap: tightest.gap,
    // Both must clear: a roomy tightest gap one way says nothing of the other's.
    clears: (axial?.clears ?? true) && (radial?.clears ?? true),
    part: PART_WORDS[tightest.part] ?? tightest.part,
    way: tightest === radial ? 'sideways' : 'above',
  }
}

/** The tool alone where it comes in a holder, for the Holder layer turned off. */
const withoutHolder = (drawable: Drawable): Drawable =>
  'tool' in drawable && typeof drawable.tool === 'object' ? drawable.tool : drawable

const hasHolder = (drawable: Drawable): boolean =>
  'holder' in drawable && Boolean((drawable as { holder?: unknown }).holder)

interface Props {
  label: string
  on: boolean
  disabled?: boolean
  title: string
  onToggle: () => void
}

/** A layer's switch, as the Kennametal Tool Finder's: pressed while the layer is drawn. */
const LayerSwitch: FC<Props> = ({ label, on, disabled = false, title, onToggle }) => (
  <button
    type="button"
    aria-pressed={on}
    disabled={disabled}
    title={title}
    onClick={onToggle}
    className={cn(
      'flex h-6 items-center gap-1.5 rounded border px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75 disabled:cursor-default',
      // Off for want of anything to draw, faded; the Tool, always drawn, stays pressed.
      !on && 'disabled:opacity-40',
      on
        ? 'border-info bg-info-lighten text-gray-600 dark:bg-info/15 dark:text-zinc-50'
        : 'border-gray-200 bg-white text-gray hover:bg-gray-50 dark:hover:bg-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300',
    )}
  >
    <span
      aria-hidden
      className={cn(
        'size-2.5 rounded-sm border',
        on ? 'border-info bg-info' : 'border-gray-300 dark:border-zinc-600',
      )}
    />
    {label}
  </button>
)

export interface ToolSheetProps {
  tool: SyntheticTool
  /**
   * The datasheet of the feature whose material the Part layer draws (`reachTag`): the add-in's
   * kept sheet, read from the part's cache rather than fetched (quoting's `useFeatureDatasheet`).
   */
  datasheet: unknown
  /** The feature whose material the Part layer draws; null where none is known. */
  reachTag: string | null
  className?: string
}

/**
 * A tool's 2D sheet, as the Kennametal Tool Finder draws one, in this app's colours: the
 * tool dimensioned, its holder as a layer that can be put away, and — the Part layer — the
 * material beside the feature it cuts, from the feature's reach curve, with the two tightest gaps
 * between them measured. The reach curve is the deepest feature the tool cuts (`reachTag`).
 */
export const ToolSheet: FC<ToolSheetProps> = ({ tool, datasheet, reachTag, className }) => {
  const dark = useDark()
  const { units } = useUnits()
  const theme = dark ? 'dark' : 'light'
  const [holderOn, setHolderOn] = useState(true)
  const [partOn, setPartOn] = useState(true)
  const curve = reachTag ? reachCurveOf(datasheet) : null
  const drawable = toDrawable(tool)
  if (!drawable) {
    return null
  }
  const holder = hasHolder(drawable)
  const shown = holder && !holderOn ? withoutHolder(drawable) : drawable
  const cuttingRadius = tool.diameter / 2
  const outline = curve ? assemblyOutline(drawable) : null
  const part =
    curve && outline
      ? {
          profile: materialProfile(curve, cuttingRadius),
          gaps: tightestGaps(outline.segments, curve, cuttingRadius, CLEARANCE),
        }
      : null
  const least = part ? minimumClearance(part.gaps) : null
  const partWhy = !reachTag
    ? 'No feature to read the material beside'
    : 'The analysis read no material beside this feature'
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Drawn">
        <LayerSwitch
          label="Tool"
          on
          disabled
          title="The tool is always drawn"
          onToggle={() => {}}
        />
        <LayerSwitch
          label="Holder"
          on={holder && holderOn}
          disabled={!holder}
          title={holder ? `${holderOn ? 'Hide' : 'Show'} the holder` : 'No holder stated'}
          onToggle={() => setHolderOn((was) => !was)}
        />
        <LayerSwitch
          label="Part"
          on={Boolean(part) && partOn}
          disabled={!part}
          title={part ? `${partOn ? 'Hide' : 'Show'} the material beside the feature` : partWhy}
          onToggle={() => setPartOn((was) => !was)}
        />
      </div>
      {/* Taller than wide (SHEET_BOX): the Tool Finder draws it standing, the material beside it. */}
      <div
        className="mx-auto w-full overflow-hidden rounded-lg"
        style={{ ...SHEET_BOX, background: SHEETS[theme].ground }}
      >
        <ToolDrawing
          assembly={shown}
          theme={theme}
          caption=""
          dimensions
          dimensionSides="one"
          className="size-full [&>figcaption]:hidden!"
        >
          {part && partOn ? (
            <ClearanceOverlay
              profile={part.profile}
              cuttingRadius={cuttingRadius}
              // The material alone, without its gaps or the room kept clear: the minimum clearance reads under the
              // drawing instead.
              gaps={NO_GAPS}
              formatLength={(mm) => formatLength(mm, units)}
            />
          ) : null}
        </ToolDrawing>
      </div>
      {/* Under the drawing, the one figure it is drawn for: how close the tool comes. */}
      {least ? (
        <div className="flex items-baseline gap-2 text-xs">
          <span className="text-gray-300 dark:text-zinc-400">Minimum clearance</span>
          <span className="text-gray-300 dark:text-zinc-400">
            {least.part}, {least.way === 'sideways' ? 'to the wall' : 'over the material'}
          </span>
          <span
            className={cn(
              'ml-auto font-semibold tabular-nums',
              least.clears ? 'text-gray-600 dark:text-zinc-100' : 'text-danger',
            )}
            title={
              least.clears
                ? undefined
                : `Less than the ${formatLength(CLEARANCE.radial, units)} kept clear`
            }
          >
            {formatLength(least.gap, units)}
          </span>
        </div>
      ) : part ? (
        // Only what stands above the flutes is measured: the flutes cut, so they meet the wall.
        <div className="flex items-baseline gap-2 text-xs text-gray-300 dark:text-zinc-400">
          <span>Minimum clearance</span>
          {/* Only what stands above the flutes is measured; a Toolpath-made tool states no holder. */}
          <span className="ml-auto">
            {holder ? 'Not measured' : 'Not measured · no holder stated'}
          </span>
        </div>
      ) : null}
    </div>
  )
}
