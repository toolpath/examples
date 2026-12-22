import { ArrowsDownUpIcon } from '@phosphor-icons/react'
import { Button, cn, IconButton, Input, Tooltip, FormField } from '@toolpath/ui'
import { useState, type FC, type ReactNode } from 'react'
import { Analyzing } from '../common/analyzing'
import { Note } from '../common/note'
import {
  DEFAULT_VISE_GRIP_MM,
  type DirectionAnalysis,
  type DraftFrame,
  type DraftSetup,
  isViseGrip,
  type ViseGrip,
  type Workholding,
  type MachineProcess,
  type PlanDirection,
  SETUP_PROCESSES,
  type SetupProcess,
} from '@toolpath/plan'
import { SegmentedChoice } from '../common/segmented-choice'
import { WorkholdingPicker } from '../profiles/workholding'
import { AnalyzeRow } from './analyze-row'
import { directionName } from './direction-name'
import { PROCESS_WORDS } from './plan-words'

/** The prototype's frosted panel, laid over the model. */
export const GLASS =
  'flex min-h-0 w-full flex-auto flex-col overflow-hidden rounded-xl border border-white/70 bg-white/70 shadow-lg backdrop-blur-md dark:border-zinc-700/60 dark:bg-zinc-900/70'

/** Why a setup can't take a process its machine can't run: said on the choice. */
const notOnMachine = (machine: string | null): string =>
  machine ? `${machine} can’t run this` : 'This setup’s machine can’t run this'

/** Why a setup on a vacuum table can't be 3+2: said on the choice. */
const NO_TILT_ON_TABLE = 'A vacuum table doesn’t tilt'

/** Why a process can't be taken now, or null: its machine can't run it, or 3+2 on a vacuum table. */
const processBlocked = (
  value: SetupProcess,
  processes: ReadonlyArray<MachineProcess> | null,
  machineName: string | null,
  workholding: Workholding,
): string | null =>
  processes && !processes.includes(value)
    ? notOnMachine(machineName)
    : value === '3+2' && workholding === 'vacuumTable'
      ? NO_TILT_ON_TABLE
      : null

export interface ProcessChoiceProps {
  process: SetupProcess
  /** What the setup's machine runs; null for no machine, which runs both. */
  processes: ReadonlyArray<MachineProcess> | null
  machineName: string | null
  workholding: Workholding
  onProcess?: ((process: SetupProcess) => void) | undefined
}

/**
 * How a setup holds the part: 3 axis or 3+2, those its machine runs (`processes`, both with no
 * machine), and 3+2 off a vacuum table. Read-only without `onProcess`.
 */
const ProcessChoice: FC<ProcessChoiceProps> = ({
  process,
  processes,
  machineName,
  workholding,
  onProcess,
}) => (
  <SegmentedChoice
    label="Process Type"
    segments={SETUP_PROCESSES.map((value) => ({
      value,
      label: PROCESS_WORDS[value],
      blocked:
        value === process ? null : processBlocked(value, processes, machineName, workholding),
    }))}
    on={(value) => value === process}
    onPick={onProcess}
  />
)

export interface FolderDotProps {
  color: string | undefined
}

/** A setup's or frame's colour as a small dot, gray where it has none yet. */
export const FolderDot: FC<FolderDotProps> = ({ color }) => (
  <span
    aria-hidden
    className="size-2 shrink-0 rounded-full bg-gray-300 dark:bg-zinc-600"
    style={color ? { backgroundColor: color } : undefined}
  />
)

export interface DirectionRowsProps {
  rows: ReadonlyArray<{
    key: string
    label: string
    /** The label for screen readers only, where the section heading says it. */
    labelHidden?: boolean | undefined
    color: string | undefined
    direction: string
    action?: ReactNode | undefined
  }>
}

/**
 * The ways a setup or frame is cut from — its orientation — each with its colour and the
 * direction's name; `action` sits at a row's end (Pick on part, a Z axis box's Flip).
 */
export const DirectionRows: FC<DirectionRowsProps> = ({ rows }) => (
  <dl className="rounded border border-gray-100 px-2 py-1 text-sm dark:border-zinc-800">
    {rows.map((row) => {
      const hasAction = Boolean(row.action)
      return (
        <div key={row.key} className="flex items-center gap-2 py-1">
          <FolderDot color={row.color} />
          <dt className={row.labelHidden ? 'sr-only' : 'flex-1 text-gray dark:text-zinc-300'}>
            {row.label}
          </dt>
          <dd
            className={cn(
              'font-medium tabular-nums text-gray-600 dark:text-zinc-100',
              row.labelHidden && 'flex-1',
            )}
          >
            {row.direction}
          </dd>
          {/* A dl's group holds only dt and dd; `contents` lays the action out as it was. */}
          {hasAction ? <dd className="contents">{row.action}</dd> : null}
        </div>
      )
    })}
  </dl>
)

export interface FlipButtonProps {
  onFlip?: (() => void) | undefined
}

/** Flip: reverses a Z axis, the tool coming from the other side. An icon button, named for readers. */
export const FlipButton: FC<FlipButtonProps> = ({ onFlip }) => (
  <Tooltip tip="Flip direction">
    <IconButton
      aria-label="Flip"
      variant="secondary"
      size="lg"
      disabled={!onFlip}
      {...(onFlip ? { onClick: onFlip } : {})}
    >
      <ArrowsDownUpIcon aria-hidden weight="bold" />
    </IconButton>
  </Tooltip>
)

interface Props {
  label: string
  color: string | undefined
  direction: PlanDirection
  /** Reverse the direction; absent where nothing can be changed. */
  onFlip?: (() => void) | undefined
  /**
   * Flip shown: not on a 3+2 setup's card, whose machine Z is flipped only while its face is
   * being picked.
   */
  flips?: boolean
  /** Pick the direction again on the part; absent where nothing can be changed. */
  onPick?: (() => void) | undefined
}

/**
 * A setup's direction, as its card shows it under Machine Z axis: its colour, the direction's name,
 * Flip, and Pick on part, which picks it again on the part.
 */
const OrientationRow: FC<Props> = ({ label, color, direction, onFlip, flips = true, onPick }) => (
  <DirectionRows
    rows={[
      {
        key: 'z',
        label,
        labelHidden: true,
        color,
        direction: directionName(direction),
        action: (
          <>
            {flips ? <FlipButton onFlip={onFlip} /> : null}
            <Button
              variant="secondary"
              size="sm"
              disabled={!onPick}
              {...(onPick ? { onClick: onPick } : {})}
            >
              Pick on part
            </Button>
          </>
        ),
      },
    ]}
  />
)

/** A vise grip as typed, over the grip shown when it was typed, and whether it was left since. */
interface TypedGrip {
  over: string
  min: string
  max: string
  left: boolean
}

export interface ViseGripFieldsProps {
  grip: ViseGrip | undefined
  onViseGrip?: ((grip: ViseGrip) => void) | undefined
}

/**
 * A vise setup's grip, Min and Max in millimetres: Toolpath's own (`DEFAULT_VISE_GRIP_MM`) where it
 * states none. Leaving a field, or Enter, states both as shown; a pair that is not `0 < min <= max`
 * is marked and not stated. Read-only without `onViseGrip`.
 */
const ViseGripFields: FC<ViseGripFieldsProps> = ({ grip, onViseGrip }) => {
  const shown = grip ?? DEFAULT_VISE_GRIP_MM
  const over = `${shown.min} ${shown.max}`
  const [typed, setTyped] = useState<TypedGrip | null>(null)
  // What was typed over another grip (stated since, or undone) is let go.
  const text =
    typed?.over === over
      ? typed
      : { over, min: String(shown.min), max: String(shown.max), left: false }
  const pair = { min: Number(text.min), max: Number(text.max) }
  const valid = isViseGrip(pair)
  const leave = () => {
    if (!valid) {
      setTyped({ ...text, left: true })
      return
    }
    // Let go as it is stated: Undo back to the grip it was typed over shows that grip.
    setTyped(null)
    if (pair.min !== shown.min || pair.max !== shown.max) {
      onViseGrip?.(pair)
    }
  }
  const field = (key: 'min' | 'max', label: string) => (
    <FormField label={label}>
      <Input
        variant="secondary"
        id={`setup-vise-grip-${key}`}
        name={`viseGrip.${key}`}
        type="number"
        step="any"
        textEnd
        suffix="mm"
        value={text[key]}
        invalid={text.left && !valid}
        disabled={!onViseGrip}
        onValueChange={(next) => setTyped({ ...text, [key]: next ?? '', left: false })}
        onBlur={leave}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur()
          }
        }}
      />
    </FormField>
  )
  return (
    <div className="grid grid-cols-2 gap-3">
      {field('min', 'Min grip')}
      {field('max', 'Max grip')}
    </div>
  )
}

/** A card's section label, as Selection Mode's is. */
const SECTION = 'text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-zinc-400'

export interface SetupSettingsProps {
  setup: Pick<DraftSetup, 'id' | 'workholding' | 'viseGrip' | 'process' | 'direction'>
  /** The setup's machine and tool crib (`SetupMachine`), above the rest. */
  machineFields: ReactNode
  /** What the setup's machine runs, and its name; null for none. */
  machine: { name: string; processes: ReadonlyArray<MachineProcess> } | null
  color: string | undefined
  analysis?: DirectionAnalysis | undefined
  onWorkholding?: ((workholding: Workholding) => void) | undefined
  onViseGrip?: ((grip: ViseGrip) => void) | undefined
  onProcess?: ((process: SetupProcess) => void) | undefined
  onFlip?: (() => void) | undefined
  onPick?: (() => void) | undefined
  onAnalyze?: (() => void) | undefined
}

/**
 * A setup's settings, its card's top: its machine and tool crib (`machineFields`), then its
 * workholding (in a vise, with its grip: `ViseGripFields`), its Process Type — limited to what its
 * machine runs — and its Machine Z axis, the part side facing up. Each change is one plan
 * edit; absent handlers leave it read-only.
 */
export const SetupSettings: FC<SetupSettingsProps> = ({
  setup,
  machineFields,
  machine,
  color,
  analysis,
  onWorkholding,
  onViseGrip,
  onProcess,
  onFlip,
  onPick,
  onAnalyze,
}) => (
  <div className="flex flex-col gap-3">
    {machineFields}
    <hr className="border-gray-100 dark:border-zinc-800" />
    <WorkholdingPicker
      value={setup.workholding}
      disabled={!onWorkholding}
      onChange={(workholding) => onWorkholding?.(workholding)}
    />
    {setup.workholding === 'syntheticVise' ? (
      <ViseGripFields key={setup.id} grip={setup.viseGrip} onViseGrip={onViseGrip} />
    ) : null}
    <div className="flex flex-col gap-1.5">
      <span className={SECTION}>Process Type</span>
      <ProcessChoice
        process={setup.process}
        processes={machine?.processes ?? null}
        machineName={machine?.name ?? null}
        workholding={setup.workholding}
        onProcess={onProcess}
      />
    </div>
    <div className="flex flex-col gap-1.5">
      <span className={SECTION}>Machine Z axis</span>
      <OrientationRow
        label="Part side facing up"
        color={color}
        direction={setup.direction}
        onFlip={onFlip}
        flips={setup.process !== '3+2'}
        onPick={onPick}
      />
    </div>
    <AnalyzeRow analysis={analysis} onAnalyze={onAnalyze} />
  </div>
)

export interface FrameSettingsProps {
  frame: Pick<DraftFrame, 'direction'>
  color: string | undefined
  /** Pick its direction again on the part; absent, it is not offered. */
  onPick?: (() => void) | undefined
}

/** A frame's settings, its card's top: its tool orientation, and Pick on part where it is given. */
export const FrameSettings: FC<FrameSettingsProps> = ({ frame, color, onPick }) => (
  <div className="flex flex-col gap-1.5">
    <span className={SECTION}>Tool orientation</span>
    <DirectionRows
      rows={[
        {
          key: 'z',
          label: 'Tool Z',
          color,
          direction: directionName(frame.direction),
          action: onPick ? (
            <Button variant="secondary" size="sm" onClick={onPick}>
              Pick on part
            </Button>
          ) : undefined,
        },
      ]}
    />
  </div>
)

/**
 * The features of the directions a 3+2 setup's machine tilts to, on their way (`analyzing`) or
 * failed, with the last refusal and Retry (`onRetry`, absent where nothing can change).
 */
export interface TiltState {
  analyzing: boolean
  refusal?: string | null | undefined
  onRetry?: (() => void) | undefined
}

export interface TiltStatusProps {
  tilt: TiltState
}

/** Where a 3+2 setup's tilt directions' features stand, as a direction's analysis says it. */
export const TiltStatus: FC<TiltStatusProps> = ({ tilt }) =>
  tilt.analyzing ? (
    <div role="status">
      <Analyzing label="Analyzing…" detail="its features are on their way" />
    </div>
  ) : (
    <Note
      kind="failed"
      role="status"
      {...(tilt.onRetry ? { action: { label: 'Retry analysis', onClick: tilt.onRetry } } : {})}
    >
      <span className="block font-semibold">Toolpath could not analyze this setup’s tilts</span>
      {tilt.refusal ? <span className="block">Last try: {tilt.refusal}</span> : null}
    </Note>
  )
