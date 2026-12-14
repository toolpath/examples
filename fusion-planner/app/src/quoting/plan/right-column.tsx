import {
  ArrowsDownUpIcon,
  CaretDownIcon,
  CaretRightIcon,
  FolderOpenIcon,
  MinusCircleIcon,
  PencilSimpleIcon,
  PlusCircleIcon,
} from '@phosphor-icons/react'
import { moveInList } from '../../planner/list-keys'
import { Button, cn, IconButton, Menu, Toggle, Tooltip } from '@toolpath/ui'
import { useEffect, useMemo, type FC, type ReactNode } from 'react'
import type { TapPoint } from '@toolpath/viewer'
import { Analyzing } from '../common/analyzing'
import { Note } from '../common/note'
import { useUnits } from '../common/units-context'
import { CloseButton } from './close-button'
import { EffectNotes } from './effect-notes'
import { DirectionRows, GLASS } from './folder-details'
import { OnOverlap } from './on-overlap'
import { SplitMark } from './right-column-split-mark'
import { SelectedCount } from './selected-count'
import {
  ThreadFields,
  ThreadPicker,
  ThreadWarning,
  type ThreadActions,
  type ThreadView,
} from './threads'
import {
  plural,
  type ConfirmEffects,
  type Footer,
  type Overlap,
  type OverlapLine,
  type PinToItem,
  type SelectionMode,
  type Split,
} from './region-session'

/*
  Plan Part's right column, one box at a time: the prompt, the
  feature box, the part's details, a folder card, a tray box, a Z axis being picked. Each box that stages ends with one
  footer, Discard and Confirm named for its action. What it means is `region-session.ts`.
*/

const LABEL = 'text-xs font-semibold uppercase tracking-wider text-gray-400 dark:text-zinc-400'

interface Props {
  name: string
  subtitle?: string
  color: string | undefined
  closeLabel: string
  onClose: () => void
}

/** A folder's header: its icon in its colour, its name, what it is in, and its ✕. */
const FolderHeader: FC<Props> = ({ name, subtitle, color, closeLabel, onClose }) => (
  <header className="flex items-start gap-2 p-3">
    <FolderOpenIcon
      weight="fill"
      className="mt-0.5 size-5 shrink-0 text-gray-400 dark:text-zinc-400"
      style={color ? { color } : undefined}
      aria-hidden
    />
    <div className="min-w-0 flex-1">
      <h2 className="truncate text-base font-bold text-gray-600 dark:text-zinc-50">{name}</h2>
      {subtitle ? (
        <p className="truncate text-sm text-gray-400 dark:text-zinc-400">{subtitle}</p>
      ) : null}
    </div>
    <CloseButton label={closeLabel} onClick={onClose} />
  </header>
)

export interface StagingBoxProps {
  nudging: boolean
  label: string
  /** Its name as a tour's anchor (`data-tour`). */
  tour?: string
  children: ReactNode
}

/** A staging box: teal, or the attention colour for a moment with "Confirm or Discard first.". */
const StagingBox: FC<StagingBoxProps> = ({ nudging, label, tour, children }) => (
  <div
    role="group"
    aria-label={label}
    data-tour={tour}
    data-nudging={nudging || undefined}
    className={cn(
      'mx-3 mb-3 flex flex-col gap-2 rounded-lg p-3 text-sm',
      nudging ? 'border-2 border-attention' : 'border border-info/60',
    )}
  >
    {nudging ? (
      <Note kind="attention" className="font-semibold">
        Confirm or Discard first.
      </Note>
    ) : null}
    {children}
  </div>
)

export interface RegionChipsProps {
  regions: ReadonlyArray<number>
  struck?: ReadonlyArray<number>
  splits?: ReadonlyArray<Split>
  onLight: (regions: Array<number>) => void
}

/**
 * Chips of regions, each lit on the part while the pointer is on it; ignored ones struck through,
 * and one whose feature Confirm splits marked (`SplitMark`).
 */
const RegionChips: FC<RegionChipsProps> = ({ regions, struck = [], splits = [], onLight }) => (
  <Tooltip tip={regions.length > 0 ? 'Point at a region to light it on the part.' : null}>
    <ul aria-label="Selected regions" className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
      {regions.map((region) => (
        <li
          key={region}
          onMouseEnter={() => onLight([region])}
          onMouseLeave={() => onLight([])}
          className={cn(
            'flex cursor-default items-center gap-1 rounded border border-info/40 bg-white px-1.5 py-0.5 tabular-nums text-gray-700 dark:bg-zinc-900 dark:text-zinc-200',
            struck.includes(region) && 'text-gray-400 line-through dark:text-zinc-400',
          )}
        >
          Region {region}
          <SplitMark splits={splits} regions={[region]} />
        </li>
      ))}
    </ul>
  </Tooltip>
)

/** A box's footer row, at its foot. */
const FOOTER =
  'flex shrink-0 items-center justify-between gap-2 border-t border-gray-100 px-3 py-3 dark:border-zinc-800'

export interface BoxFooterProps {
  footer: Footer
  onDiscard: () => void
  onConfirm: () => void
}

/** The one footer of a box that stages. */
const BoxFooter: FC<BoxFooterProps> = ({ footer, onDiscard, onConfirm }) => (
  // Each button wrapped: a disabled one fires no pointer events for its tooltip to open on.
  <div className={FOOTER}>
    <Tooltip
      tip={
        footer.live ? 'Drop what is staged here; the plan stays as it was.' : 'Nothing is staged.'
      }
    >
      <span>
        <Button variant="secondary" disabled={!footer.live} onClick={onDiscard}>
          Discard
        </Button>
      </span>
    </Tooltip>
    <Tooltip tip={footer.tip}>
      <span>
        <Button variant="success" disabled={!footer.live} onClick={onConfirm}>
          {footer.label}
        </Button>
      </span>
    </Tooltip>
  </div>
)

/** The feature box (spec "Right column"): its actions act at once. */
export interface FeatureBoxView {
  back: string | null
  title: string
  status: string
  /** `key` names the folder and the feature in it: a folder's name can be another's too. */
  pencils: ReadonlyArray<{ key: string; label: string; color: string; onEdit: () => void }>
  /** Null on a locked plan: no actions, and `locked` says why. */
  actions: {
    pinTo: ReadonlyArray<PinToItem>
    onPin: (item: Extract<PinToItem, { kind: 'folder' }>) => void
    pinColor: (folderId: string) => string
    leaveOpenDisabled: boolean
    onLeaveOpen: () => void
    ignoreLabel: 'Ignore' | 'Unignore'
    onIgnore: () => void
  } | null
  locked: string | null
  featureType: string
  readFrom: string
  regions: ReadonlyArray<number>
  /**
   * A hole: how many holes its group holds and the group's pencil (null for a group of one, or a
   * locked plan), and — taken out of its group by hand — where from and Add back. Null for any other
   * feature.
   */
  holes: {
    count: number
    onEditGroup: (() => void) | null
    split: { from: string; onAddBack: (() => void) | null } | null
  } | null
  /** A hole's thread, for every hole of its group; null for any other feature. */
  thread: { view: ThreadView; actions: ThreadActions } | null
}

export interface FeatureBoxProps {
  view: FeatureBoxView
  onBack: () => void
  onLight: (regions: Array<number>) => void
}

export const FeatureBox: FC<FeatureBoxProps> = ({ view, onBack, onLight }) => {
  const { units } = useUnits()
  return (
    <section aria-label="Feature" className={GLASS}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <header className="flex items-start gap-2 p-3 pb-2">
          <div className="min-w-0 flex-1">
            {view.back ? (
              <span className="mb-1.5 flex">
                <Button variant="muted" size="sm" onClick={onBack}>
                  {view.back}
                </Button>
              </span>
            ) : null}
            <div className="flex items-center gap-0.5">
              {/* A hole group's name is long: it wraps, never cut short. */}
              <h2 className="min-w-0 break-words text-base font-bold text-gray-600 dark:text-zinc-50">
                {view.title}
              </h2>
              {view.pencils.map((pencil) => (
                <span key={pencil.key} className="relative inline-flex">
                  <Tooltip tip={pencil.label}>
                    <IconButton
                      aria-label={pencil.label}
                      variant="muted"
                      size="sm"
                      onClick={pencil.onEdit}
                    >
                      <PencilSimpleIcon />
                    </IconButton>
                  </Tooltip>
                  <span
                    aria-hidden
                    className="pointer-events-none absolute bottom-0.5 right-0.5 size-1.5 rounded-full"
                    style={{ backgroundColor: pencil.color }}
                  />
                </span>
              ))}
            </div>
          </div>
          <CloseButton label="Close feature" onClick={onBack} />
        </header>
        <div className="flex flex-col gap-2 px-3 pb-3">
          <span className={LABEL}>Plan</span>
          <p className="text-sm font-medium text-gray-700 dark:text-zinc-100">{view.status}</p>
          {view.actions ? (
            <div className="flex flex-wrap gap-1.5">
              <Menu>
                <Tooltip tip="Pin it to a folder facing its direction, taking it from other folders.">
                  <Menu.Trigger
                    nativeButton
                    render={
                      <Button variant="secondary" className="flex items-center gap-1">
                        <span>Pin to…</span>
                        <CaretDownIcon className="size-3" aria-hidden />
                      </Button>
                    }
                  />
                </Tooltip>
                <Menu.Popover className="min-w-64">
                  {view.actions.pinTo.map((item) =>
                    item.kind === 'folder' ? (
                      <Menu.Item key={item.folderId} onClick={() => view.actions!.onPin(item)}>
                        <span className="flex w-full items-center gap-2">
                          <span
                            aria-hidden
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: view.actions!.pinColor(item.folderId) }}
                          />
                          {item.label}
                          <span className="ml-auto text-gray-400 dark:text-zinc-400">
                            {item.sub}
                          </span>
                        </span>
                      </Menu.Item>
                    ) : (
                      <Menu.Item key="none" disabled>
                        <span className="flex w-full items-center gap-2">
                          {item.label}
                          <span className="ml-auto text-gray-400 dark:text-zinc-400">
                            {item.sub}
                          </span>
                        </span>
                      </Menu.Item>
                    ),
                  )}
                </Menu.Popover>
              </Menu>
              <Tooltip
                tip={
                  view.actions.leaveOpenDisabled
                    ? 'Left to Toolpath already'
                    : 'Take it out of every folder and Ignore, leaving it to Toolpath.'
                }
              >
                {/* Wrapped: a disabled button fires no pointer events for the tooltip to open on. */}
                <span className="inline-flex">
                  <Button
                    variant="secondary"
                    disabled={view.actions.leaveOpenDisabled}
                    onClick={view.actions.onLeaveOpen}
                  >
                    Leave to Toolpath
                  </Button>
                </span>
              </Tooltip>
              <Tooltip
                tip={
                  view.actions.ignoreLabel === 'Ignore'
                    ? 'Mark it already at its final surface, so no setup cuts it.'
                    : 'Stop ignoring it, leaving it to Toolpath.'
                }
              >
                <Button variant="secondary" onClick={view.actions.onIgnore}>
                  {view.actions.ignoreLabel}
                </Button>
              </Tooltip>
            </div>
          ) : null}
          {view.locked ? (
            <p className="text-sm text-gray dark:text-zinc-300">{view.locked}</p>
          ) : null}
        </div>
        <dl className="grid grid-cols-2 gap-y-1.5 border-t border-gray-100 px-3 py-3 text-sm dark:border-zinc-800">
          <dt className="text-gray-400 dark:text-zinc-400">Type</dt>
          <dd className="text-right">{view.featureType}</dd>
          <dt className="text-gray-400 dark:text-zinc-400">Read from</dt>
          <dd className="text-right">{view.readFrom}</dd>
          <dt className="text-gray-400 dark:text-zinc-400">Regions</dt>
          <dd className="text-right">
            <span
              className="cursor-default border-b border-dotted border-gray-400 dark:border-zinc-500"
              onMouseEnter={() => onLight([...view.regions])}
              onMouseLeave={() => onLight([])}
            >
              {plural(view.regions.length, 'region')}
            </span>
          </dd>
        </dl>
        {view.thread ? (
          <div className="flex flex-col gap-2 border-t border-gray-100 px-3 py-3 text-sm dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <span className="w-16 shrink-0 text-gray-400 dark:text-zinc-400">Thread</span>
              <span className="min-w-0 flex-1">
                <ThreadPicker
                  view={view.thread.view}
                  actions={view.thread.actions}
                  label={view.title}
                />
              </span>
              <ThreadWarning view={view.thread.view} />
            </div>
            <ThreadFields view={view.thread.view} actions={view.thread.actions} units={units} />
          </div>
        ) : null}
        {view.holes && view.holes.count > 1 ? (
          <div className="flex items-center gap-2 border-t border-gray-100 px-3 py-2.5 text-sm dark:border-zinc-800">
            <span className="flex-1 text-gray-400 dark:text-zinc-400">
              {plural(view.holes.count, 'hole')}
            </span>
            {view.holes.onEditGroup ? (
              <Tooltip tip="Edit the group: take holes out of it.">
                <IconButton
                  aria-label="Edit group"
                  variant="muted"
                  size="sm"
                  onClick={view.holes.onEditGroup}
                >
                  <PencilSimpleIcon />
                </IconButton>
              </Tooltip>
            ) : null}
          </div>
        ) : null}
        {view.holes?.split ? (
          <div className="flex flex-col gap-1.5 border-t border-gray-100 px-3 py-3 text-sm dark:border-zinc-800">
            <span className="text-gray-400 dark:text-zinc-400">{view.holes.split.from}</span>
            {view.holes.split.onAddBack ? (
              <span className="flex">
                <Button variant="secondary" onClick={view.holes.split.onAddBack}>
                  Add back to group
                </Button>
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  )
}

/** A hole group's edit: its holes as chips, those staged out struck through. */
export interface GroupEditView {
  title: string
  holes: ReadonlyArray<{ tag: string; label: string; regions: ReadonlyArray<number>; out: boolean }>
  nudging: boolean
  footer: Footer
  onToggle: (regions: ReadonlyArray<number>) => void
  onDiscard: () => void
  onConfirm: () => void
}

export interface GroupEditBoxProps {
  view: GroupEditView
  onLight: (regions: Array<number>) => void
}

/**
 * A hole group's editing box, laid out as a feature's edit is: its holes as chips, lit on the part
 * from the pointer, a click on one — or on the hole on the part — staging it out or back.
 */
export const GroupEditBox: FC<GroupEditBoxProps> = ({ view, onLight }) => {
  const out = view.holes.filter((hole) => hole.out).length
  return (
    <section aria-label="Editing hole group" className={GLASS}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <header className="flex items-start gap-2 p-3 pb-2">
          <h2 className="min-w-0 flex-1 break-words text-base font-bold text-gray-600 dark:text-zinc-50">
            {view.title}
          </h2>
          <CloseButton label="Discard the edit" onClick={view.onDiscard} />
        </header>
        <StagingBox nudging={view.nudging} label="Editing">
          <span className={cn(LABEL, 'break-words text-gray-700 dark:text-zinc-200')}>
            Editing {view.title}
          </span>
          <span className="text-gray dark:text-zinc-300">
            {out > 0 ? `${plural(out, 'hole')} to take out` : 'No holes taken out yet.'}
          </span>
          {/* A row of chips: ← → as well as ↑ ↓ move between them. */}
          <ul
            aria-label="Holes in this group"
            className="flex max-h-32 flex-wrap gap-1 overflow-y-auto"
            onKeyDown={(e) => moveInList(e, { across: true })}
          >
            {view.holes.map((hole) => (
              <li key={hole.tag}>
                <button
                  type="button"
                  data-row
                  aria-pressed={hole.out}
                  onClick={() => view.onToggle(hole.regions)}
                  onMouseEnter={() => onLight([...hole.regions])}
                  onMouseLeave={() => onLight([])}
                  className={cn(
                    'rounded border border-info/40 bg-white px-1.5 py-0.5 tabular-nums text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75 dark:bg-zinc-900 dark:text-zinc-200',
                    hole.out && 'text-gray-400 line-through dark:text-zinc-400',
                  )}
                >
                  {hole.label}
                </button>
              </li>
            ))}
          </ul>
        </StagingBox>
      </div>
      <BoxFooter footer={view.footer} onDiscard={view.onDiscard} onConfirm={view.onConfirm} />
    </section>
  )
}

/** An overlap On overlap lists, with the colour of the folder it comes from. */
export type ColoredOverlap = OverlapLine & { color: string }

/** What the folder card's staging box shows (spec "Right column"). */
type FolderStaging =
  | {
      kind: 'editing'
      label: string
      regions: ReadonlyArray<number>
      effects: ConfirmEffects
    }
  | {
      kind: 'adopt'
      rows: ReadonlyArray<{
        key: string
        label: string
        op: 'add' | 'remove'
        regions: Array<number>
      }>
      effects: ConfirmEffects
      overlaps: ReadonlyArray<ColoredOverlap>
      miss: string | null
    }
  | {
      kind: 'create'
      regions: ReadonlyArray<number>
      effects: ConfirmEffects
      overlaps: ReadonlyArray<ColoredOverlap>
    }

export interface FolderCardProps {
  name: string
  subtitle: string | undefined
  color: string | undefined
  onClose: () => void
  folded: { open: boolean; summary: string; onToggle: () => void; settings: ReactNode }
  /**
   * Toolpath analyzing the folder's direction, in its tools' place: what it says, or null.
   * Its features are what Adopt and Create/Edit work on, so they wait for it.
   */
  analyzing?: string | null
  /**
   * Toolpath did not analyze the folder's direction and is not analyzing it: in its tools'
   * place, with the last refusal, and Retry and Delete — each absent where nothing can change.
   */
  failed?: { refusal: string | null; onRetry?: () => void; onDelete?: () => void }
  /**
   * Null for a locked revision, and for a folder holding folders except while one of its rows is
   * edited: the folded line only.
   */
  tools: {
    /** Selection Mode shown: not in a folder holding folders, whose rows' pencils are its only edits. */
    modes: boolean
    mode: SelectionMode
    onMode: (mode: SelectionMode) => void
    noprep: boolean
    overlap: Overlap
    onOverlap: (overlap: Overlap) => void
    staging: FolderStaging
    nudging: boolean
    onLight: (regions: Array<number>) => void
    footer: Footer
    onDiscard: () => void
    onConfirm: () => void
  } | null
}

/** A folder card: its folded line, Selection Mode, its staging box and footer. */
export const FolderCard: FC<FolderCardProps> = ({
  name,
  subtitle,
  color,
  onClose,
  folded,
  analyzing = null,
  failed,
  tools,
}) => {
  const staging = tools?.staging
  return (
    <section aria-label={`${name} details`} className={GLASS}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <FolderHeader
          name={name}
          subtitle={subtitle}
          color={color}
          closeLabel="Close folder"
          onClose={onClose}
        />
        <div className="flex flex-col gap-1.5 px-3 pb-3">
          <div data-tour="plan-process" className="flex items-center gap-1.5">
            <Tooltip
              tip={
                folded.open
                  ? "Hide the folder's process type and direction."
                  : "Show and change the folder's process type and direction."
              }
            >
              <IconButton
                variant="muted"
                size="sm"
                aria-expanded={folded.open}
                aria-label={`${folded.open ? 'Fold' : 'Unfold'} process type`}
                onClick={folded.onToggle}
              >
                {folded.open ? <CaretDownIcon aria-hidden /> : <CaretRightIcon aria-hidden />}
              </IconButton>
            </Tooltip>
            <span className={LABEL}>Process Type</span>
            <span className="ml-auto text-sm text-gray-700 dark:text-zinc-200">
              {folded.open ? '' : folded.summary}
            </span>
          </div>
          {folded.open ? folded.settings : null}
        </div>
        {analyzing ? (
          <>
            <div className="mx-3 mb-3 h-px bg-gray-100 dark:bg-zinc-800" />
            <div role="status" className="flex flex-col gap-1.5 px-3 pb-3">
              <Analyzing label={analyzing} detail="the folder's features are on their way" />
            </div>
          </>
        ) : failed ? (
          <>
            <div className="mx-3 mb-3 h-px bg-gray-100 dark:bg-zinc-800" />
            <Note kind="failed" role="status" className="px-3 pb-3">
              <span className="block font-semibold">Toolpath could not analyze this direction</span>
              {/* Where nothing can be done about it — a locked revision — the heading alone. */}
              {failed.onRetry || failed.onDelete ? (
                <span className="block">
                  Nothing can be pinned here until it is analyzed. Retry, or delete the folder.
                </span>
              ) : null}
              {failed.refusal ? <span className="block">Last try: {failed.refusal}</span> : null}
            </Note>
          </>
        ) : tools ? (
          <>
            <div className="mx-3 mb-3 h-px bg-gray-100 dark:bg-zinc-800" />
            {/* Shown while editing too; leaving the edit by it waits. A folder holding
                folders has none: its rows' pencils are its only edits. */}
            {tools.modes ? (
              <>
                <div data-tour="plan-mode" className="flex flex-col gap-1.5 px-3 pb-3">
                  <span className={LABEL}>Selection Mode</span>
                  {/* Off for a part analyzed before region plans: Adopt is all it has. */}
                  <Tooltip
                    tip={tools.noprep ? 'Analyze the part again to create or edit features.' : null}
                  >
                    <Toggle
                      aria-label="Selection mode"
                      size="lg"
                      className="w-full"
                      value={tools.mode}
                      onValueChange={(next) => tools.onMode(next as SelectionMode)}
                      disabled={tools.noprep}
                    >
                      <Toggle.Item value="adopt" className="flex-1">
                        <Tooltip
                          tip={
                            tools.noprep
                              ? null
                              : 'Click a feature on the part to pin it here, or to unpin it.'
                          }
                        >
                          <span>Adopt</span>
                        </Tooltip>
                      </Toggle.Item>
                      <Toggle.Item value="create" className="flex-1">
                        <Tooltip
                          tip={
                            tools.noprep
                              ? null
                              : 'Make or edit a feature by region. One feature staged in Adopt comes along.'
                          }
                        >
                          <span>Create/Edit</span>
                        </Tooltip>
                      </Toggle.Item>
                    </Toggle>
                  </Tooltip>
                </div>
                {tools.noprep ? (
                  <Note kind="hint" className="mx-3 -mt-1 mb-3">
                    Analyzed before region plans: whole features only.
                  </Note>
                ) : null}
              </>
            ) : null}
            {staging?.kind === 'editing' ? (
              <StagingBox nudging={tools.nudging} label="Editing">
                <span className={cn(LABEL, 'text-gray-700 dark:text-zinc-200')}>
                  Editing {staging.label}
                </span>
                <SelectedCount regions={staging.regions} drawing />
                <RegionChips
                  regions={staging.regions}
                  splits={staging.effects.split}
                  onLight={tools.onLight}
                />
                {/* Save always takes over: no On overlap, what it takes said as it stands. */}
                <EffectNotes effects={staging.effects} />
              </StagingBox>
            ) : staging?.kind === 'adopt' ? (
              <StagingBox nudging={tools.nudging} label="Adopt">
                {staging.rows.length === 0 ? (
                  <span className="text-gray dark:text-zinc-300">No features selected yet.</span>
                ) : null}
                {/* What comes in: + in the folder's colour. What goes: − and muted. */}
                <ul
                  aria-label="Features to adopt or remove"
                  className="flex max-h-32 flex-col gap-0.5 overflow-y-auto"
                >
                  {staging.rows.map((row) => (
                    <li
                      key={row.key}
                      data-op={row.op}
                      onMouseEnter={() => tools.onLight(row.regions)}
                      onMouseLeave={() => tools.onLight([])}
                      className="flex cursor-default items-center gap-2"
                    >
                      {row.op === 'add' ? (
                        <PlusCircleIcon
                          weight="fill"
                          className="size-4 shrink-0 text-info"
                          style={color ? { color } : undefined}
                          aria-hidden
                        />
                      ) : (
                        <MinusCircleIcon
                          className="size-4 shrink-0 text-gray-400 dark:text-zinc-400"
                          aria-hidden
                        />
                      )}
                      <span
                        className={cn(
                          'min-w-0 truncate',
                          row.op === 'add'
                            ? 'text-gray-700 dark:text-zinc-100'
                            : 'text-gray-400 dark:text-zinc-400',
                        )}
                      >
                        <span className="sr-only">{row.op === 'add' ? 'Add: ' : 'Remove: '}</span>
                        {row.label}
                      </span>
                      <SplitMark splits={staging.effects.split} regions={row.regions} />
                    </li>
                  ))}
                </ul>
                {staging.miss ? <Note kind="hint">{staging.miss}</Note> : null}
                <EffectNotes effects={staging.effects} />
                {/* No On overlap for a part analyzed before region plans. */}
                {tools.noprep ? null : (
                  <OnOverlap
                    setting={tools.overlap}
                    onChange={tools.onOverlap}
                    lines={staging.overlaps}
                    color={color}
                  />
                )}
              </StagingBox>
            ) : staging?.kind === 'create' ? (
              <StagingBox nudging={tools.nudging} label="Create/Edit" tour="plan-staging">
                <SelectedCount regions={staging.regions} drawing tour="plan-picked" />
                <RegionChips
                  regions={staging.regions}
                  splits={staging.effects.split}
                  onLight={tools.onLight}
                />
                <EffectNotes effects={staging.effects} />
                {/* No On overlap for a part analyzed before region plans. */}
                {tools.noprep ? null : (
                  <OnOverlap
                    setting={tools.overlap}
                    onChange={tools.onOverlap}
                    lines={staging.overlaps}
                    color={color}
                  />
                )}
              </StagingBox>
            ) : null}
          </>
        ) : null}
      </div>
      {failed ? (
        failed.onDelete || failed.onRetry ? (
          <div className={FOOTER}>
            {failed.onDelete ? (
              <Button variant="secondary" onClick={failed.onDelete}>
                Delete folder
              </Button>
            ) : null}
            {failed.onRetry ? (
              <Button variant="secondary" onClick={failed.onRetry}>
                Retry analysis
              </Button>
            ) : null}
          </div>
        ) : null
      ) : tools && !analyzing ? (
        <BoxFooter footer={tools.footer} onDiscard={tools.onDiscard} onConfirm={tools.onConfirm} />
      ) : null}
    </section>
  )
}

export interface TrayBoxProps {
  tray: 'open' | 'ignore'
  onClose: () => void
  /** Why the plan is locked, or null. */
  lockedTip: string | null
  /** Null on a locked plan. */
  staging: {
    regions: ReadonlyArray<number>
    struck: ReadonlyArray<number>
    /** Each feature whose rest Confirm cuts into several, marked on its chips. */
    split: ReadonlyArray<Split>
    nudging: boolean
    onLight: (regions: Array<number>) => void
    footer: Footer
    onDiscard: () => void
    onConfirm: () => void
  } | null
}

/** A tray box: Open or Ignore, selecting by region. */
export const TrayBox: FC<TrayBoxProps> = ({ tray, onClose, lockedTip, staging }) => {
  const title = tray === 'open' ? 'Toolpath Decides' : 'Ignore'
  return (
    <section aria-label={title} className={GLASS}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <header className="flex items-start gap-2 p-3">
          <span
            aria-hidden
            className={cn(
              'mt-0.5 size-4 shrink-0 rounded',
              tray === 'open'
                ? 'border-[1.5px] border-dashed border-gray-400 dark:border-zinc-500'
                : 'bg-slate-500 dark:bg-zinc-500',
            )}
          />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-bold text-gray-600 dark:text-zinc-50">
              {title}
            </h2>
            <p className="truncate text-sm text-gray-400 dark:text-zinc-400">
              {tray === 'open'
                ? 'No statement: the planner decides'
                : 'Regions already at their final surface'}
            </p>
          </div>
          <CloseButton label="Close" onClick={onClose} />
        </header>
        {staging ? (
          <StagingBox nudging={staging.nudging} label={title}>
            <SelectedCount regions={staging.regions} />
            <RegionChips
              regions={staging.regions}
              struck={staging.struck}
              splits={staging.split}
              onLight={staging.onLight}
            />
          </StagingBox>
        ) : (
          <p className="px-3 pb-3 text-sm text-gray-600 dark:text-zinc-300">{lockedTip}</p>
        )}
      </div>
      {staging ? (
        <BoxFooter
          footer={staging.footer}
          onDiscard={staging.onDiscard}
          onConfirm={staging.onConfirm}
        />
      ) : null}
    </section>
  )
}

export interface AimBoxProps {
  name: string
  /** The colour the folder is drawn in: the picked direction's, or the folder's own for a tilt. */
  color: string | undefined
  onClose: () => void
  /** A new folder's process; null for a tilt, whose process is its setup's. */
  process: ReactNode | null
  /** “Setup Z”, or “Tool orientation” for a tilt. */
  rowLabel: string
  /** The direction picked, as a folder names its own; null with nothing picked yet. */
  direction: string | null
  onFlip: () => void
  /** A click on a face with no axis. */
  miss: boolean
  taken: { name: string; onOpen: () => void } | null
  nudging: boolean
  footer: Footer
  onDiscard: () => void
  onConfirm: () => void
}

/**
 * A Z axis being picked (spec "Picking a Z axis"), laid out as the folder card it becomes: the
 * folder's name, its process, and its Setup Z — or, for a tilt, its tool orientation — filled from a
 * face clicked on the part, with Flip. Under it, what's wrong with the pick.
 */
export const AimBox: FC<AimBoxProps> = ({
  name,
  color,
  onClose,
  process,
  rowLabel,
  direction,
  onFlip,
  miss,
  taken,
  nudging,
  footer,
  ...actions
}) => (
  <section aria-label={`${name} details`} className={GLASS}>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <FolderHeader name={name} color={color} closeLabel="Stop picking" onClose={onClose} />
      <div className="flex flex-col gap-2 px-3 pb-3">
        {process ? (
          <>
            <span className={LABEL}>Process Type</span>
            {process}
          </>
        ) : null}
        <div
          data-tour="plan-aim"
          data-nudging={nudging || undefined}
          className={cn('rounded', nudging && 'outline outline-2 outline-info')}
        >
          <DirectionRows
            rows={[
              {
                key: 'z',
                label: rowLabel,
                color: direction ? color : undefined,
                direction: direction ?? 'Click a face',
                action: direction ? (
                  <Tooltip tip="Reverse the direction: the tool comes from the other side.">
                    <IconButton aria-label="Flip" variant="muted" size="sm" onClick={onFlip}>
                      <ArrowsDownUpIcon aria-hidden />
                    </IconButton>
                  </Tooltip>
                ) : undefined,
              },
            ]}
          />
        </div>
        {nudging ? (
          <Note kind="attention" className="font-semibold">
            Confirm or Discard first.
          </Note>
        ) : null}
        {!direction && !miss ? (
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Click a flat face on the part for {rowLabel}, or a hole along its axis.
          </p>
        ) : null}
        {miss ? (
          <p role="status" className="text-sm text-warning-darken dark:text-warning">
            Pick a flat face or a round one.
          </p>
        ) : null}
        {taken ? (
          // The button beside the live region, not in it: only the sentence is announced.
          <div className="flex items-center gap-2 text-sm text-warning-darken dark:text-warning">
            <p role="status">{taken.name} already faces this way.</p>
            <Button variant="secondary" size="sm" onClick={taken.onOpen}>
              Open {taken.name}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
    <BoxFooter footer={footer} {...actions} />
  </section>
)

export interface ChoicePopupProps {
  title: string
  at: { x: number; y: number } | null
  rows: ReadonlyArray<{ key: string; label: string; sub: string; regions: Array<number> }>
  onLight: (regions: Array<number>) => void
  onPick: (key: string) => void
  onCancel: () => void
  /** A press off it cancels; on the part (its canvas), where, so the click it makes does nothing else. */
  onClickOff: (onPart: TapPoint | null) => void
}

/** The candidate pop-up by the pointer: ↑/↓ and hover light each; a click or Enter chooses. */
export const ChoicePopup: FC<ChoicePopupProps> = ({
  title,
  at,
  rows,
  onLight,
  onPick,
  onCancel,
  onClickOff,
}) => {
  // A row lit goes with the pop-up: it closes without the pointer leaving the row.
  useEffect(() => () => onLight([]), [onLight])
  // Opened by the pointer, else in the middle of the window.
  const anchor = useMemo(() => {
    const x = at?.x ?? window.innerWidth / 2
    const y = at?.y ?? window.innerHeight * 0.4
    return { getBoundingClientRect: () => DOMRect.fromRect({ x, y, width: 0, height: 0 }) }
  }, [at])
  return (
    <Menu
      open
      // The part stays live under it: a press there is read for whether it was on the canvas.
      modal={false}
      onOpenChange={(open, { reason, event }) => {
        if (open || reason === 'item-press') {
          return
        }
        if (reason === 'outside-press' && event instanceof MouseEvent) {
          const onPart = event.target instanceof Element && event.target.closest('canvas') !== null
          onClickOff(onPart ? { clientX: event.clientX, clientY: event.clientY } : null)
        } else {
          onCancel()
        }
      }}
    >
      <Menu.Popover
        anchor={anchor}
        side="bottom"
        align="start"
        sideOffset={14}
        alignOffset={14}
        collisionPadding={16}
        aria-label={title}
        className="w-72 p-2"
      >
        <p className="mx-1.5 mb-1.5 mt-0.5 text-sm font-semibold text-gray-900 dark:text-zinc-50">
          {title}
        </p>
        {rows.map((row) => (
          <Menu.Item
            key={row.key}
            data-choice-row
            onMouseEnter={() => onLight(row.regions)}
            onFocus={() => onLight(row.regions)}
            onMouseLeave={() => onLight([])}
            onClick={() => onPick(row.key)}
            className="h-10 gap-2 rounded-md text-sm"
          >
            <span className="font-medium">{row.label}</span>
            <span className="ml-auto text-xs text-gray-500 dark:text-zinc-300">{row.sub}</span>
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Item onClick={onCancel}>Cancel</Menu.Item>
      </Menu.Popover>
    </Menu>
  )
}
