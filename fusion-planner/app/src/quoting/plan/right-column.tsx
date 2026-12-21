import {
  CaretDownIcon,
  type Icon,
  MinusCircleIcon,
  PencilSimpleIcon,
  PlusCircleIcon,
} from '@phosphor-icons/react'
import { Button, cn, IconButton, Menu, Toggle, Tooltip } from '@toolpath/ui'
import { useEffect, useMemo, type FC, type ReactNode } from 'react'
import type { TapPoint } from '@toolpath/viewer'
import { Analyzing } from '../common/analyzing'
import { Note } from '../common/note'
import { useUnits } from '../common/units-context'
import { AddFrames, type AddFramesView } from './add-frames'
import { CardHeader } from './card-header'
import { CloseButton } from './close-button'
import { EffectNotes } from './effect-notes'
import { DirectionRows, FlipButton, GLASS, TiltStatus, type TiltState } from './folder-details'
import { GroupChips } from './group-chips'
import { OnOverlap } from './on-overlap'
import { SplitMark } from './right-column-split-mark'
import { SelectedCount } from './selected-count'
import { LABEL, StagingBox } from './staging-box'
import {
  ThreadFields,
  ThreadPicker,
  ThreadWarning,
  type ThreadActions,
  type ThreadView,
} from './threads'
import {
  isSelectionMode,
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

export interface RegionChipsProps {
  regions: ReadonlyArray<number>
  struck?: ReadonlyArray<number> | undefined
  splits?: ReadonlyArray<Split> | undefined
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
          className={cn(
            'flex cursor-default rounded border border-info/40 bg-white tabular-nums text-gray-700 dark:bg-zinc-900 dark:text-zinc-200',
            struck.includes(region) && 'text-gray-400 line-through dark:text-zinc-400',
          )}
        >
          {/* Lit while the pointer is on it: hover only, the list item keeping its role. */}
          <span
            onMouseEnter={() => onLight([region])}
            onMouseLeave={() => onLight([])}
            className="flex items-center gap-1 px-1.5 py-0.5"
          >
            Region {region}
            <SplitMark splits={splits} regions={[region]} />
          </span>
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
        (footer.discard ?? footer.live)
          ? 'Drop what is staged here; the plan stays as it was.'
          : 'Nothing is staged.'
      }
    >
      <span>
        <Button variant="secondary" disabled={!(footer.discard ?? footer.live)} onClick={onDiscard}>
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

/** The feature box: its actions act at once. */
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
  const { actions } = view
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
          {actions ? (
            <div className="flex flex-wrap gap-1.5">
              <Menu>
                <Tooltip tip="Pin it to a frame facing its direction, taking it from other frames.">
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
                  {actions.pinTo.map((item) =>
                    item.kind === 'folder' ? (
                      <Menu.Item key={item.folderId} onClick={() => actions.onPin(item)}>
                        <span className="flex w-full items-center gap-2">
                          <span
                            aria-hidden
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: actions.pinColor(item.folderId) }}
                          />
                          {item.label}
                          <span className="ml-auto text-gray-400 dark:text-zinc-400">
                            {item.sub}
                          </span>
                        </span>
                      </Menu.Item>
                    ) : (
                      <Menu.Item key={`none:${item.label}`} disabled>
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
                  actions.leaveOpenDisabled
                    ? 'Left to Toolpath already'
                    : 'Take it out of every frame and Ignore, leaving it to Toolpath.'
                }
              >
                {/* Wrapped: a disabled button fires no pointer events for the tooltip to open on. */}
                <span className="inline-flex">
                  <Button
                    variant="secondary"
                    disabled={actions.leaveOpenDisabled}
                    onClick={actions.onLeaveOpen}
                  >
                    Leave to Toolpath
                  </Button>
                </span>
              </Tooltip>
              <Tooltip
                tip={
                  actions.ignoreLabel === 'Ignore'
                    ? 'Mark it already at its final surface, so no setup cuts it.'
                    : 'Stop ignoring it, leaving it to Toolpath.'
                }
              >
                <Button variant="secondary" onClick={actions.onIgnore}>
                  {actions.ignoreLabel}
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

/** A group's holes as they are staged in its edit: those staged out struck through. */
export interface GroupChipsView {
  title: string
  holes: ReadonlyArray<{ tag: string; label: string; regions: ReadonlyArray<number>; out: boolean }>
  onToggle: (regions: ReadonlyArray<number>) => void
}

/** A hole group's edit in a box of its own. */
export interface GroupEditView extends GroupChipsView {
  nudging: boolean
  footer: Footer
  onDiscard: () => void
  onConfirm: () => void
}

export interface GroupEditBoxProps {
  view: GroupEditView
  onLight: (regions: Array<number>) => void
}

/** A hole group pinned nowhere: its edit in a box of its own, laid out as a feature's edit is. */
export const GroupEditBox: FC<GroupEditBoxProps> = ({ view, onLight }) => (
  <section aria-label="Editing hole group" className={GLASS}>
    <div className="min-h-0 flex-1 overflow-y-auto">
      <header className="flex items-start gap-2 p-3 pb-2">
        <h2 className="min-w-0 flex-1 break-words text-base font-bold text-gray-600 dark:text-zinc-50">
          {view.title}
        </h2>
        <CloseButton label="Discard the edit" onClick={view.onDiscard} />
      </header>
      <GroupChips group={view} nudging={view.nudging} onLight={onLight} />
    </div>
    <BoxFooter footer={view.footer} onDiscard={view.onDiscard} onConfirm={view.onConfirm} />
  </section>
)

/** An overlap On overlap lists, with the colour of the folder it comes from. */
export type ColoredOverlap = OverlapLine & { color: string }

/** What the folder card's staging box shows. */
export type FolderStaging =
  /** A hole group of the setup's, edited from its pencil. */
  | ({ kind: 'group' } & GroupChipsView)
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
      /**
       * A 3+2 setup's: the features of the directions its machine tilts to, on their way
       * (`analyzing`) or failed, with the last refusal and Retry; absent once they are in.
       */
      tilt?: TiltState | undefined
    }
  | {
      kind: 'create'
      regions: ReadonlyArray<number>
      effects: ConfirmEffects
      overlaps: ReadonlyArray<ColoredOverlap>
    }

export interface FolderCardProps {
  name: string
  icon: Icon
  subtitle: string | undefined
  color: string | undefined
  onClose: () => void
  /** A frame's: back to its setup's card. */
  back?: { label: string; onBack: () => void } | undefined
  /** Its settings, at the top. */
  settings: ReactNode
  /**
   * Toolpath analyzing the direction, in its tools' place: what it says, or null. Its
   * features are what Adopt and Create/Edit work on, so they wait for it.
   */
  analyzing?: string | null | undefined
  /**
   * Toolpath did not analyze the direction and is not analyzing it: in its tools' place,
   * with the last refusal, and Retry and Delete — each absent where nothing can change.
   */
  failed?:
    | {
        refusal: string | null
        onRetry?: (() => void) | undefined
        onDelete?: (() => void) | undefined
        /** Delete's words: "Delete setup", "Delete frame". */
        deleteLabel: string
      }
    | undefined
  /**
   * A 3+2 setup's: Add frames in place of Selection Mode — a click on the part adds a frame facing
   * the face, with its feature — and how its tilt is read.
   */
  addFrames?: AddFramesView | undefined
  /** Null for a locked revision: settings only. */
  tools: {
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

/**
 * A setup's or a frame's card: its header, its settings (`SetupSettings`, `FrameSettings`), and —
 * where its features are worked on, a setup — Selection Mode, its staging box and footer.
 */
export const FolderCard: FC<FolderCardProps> = ({
  name,
  icon,
  subtitle,
  color,
  onClose,
  back,
  settings,
  analyzing = null,
  failed,
  addFrames,
  tools,
}) => {
  const staging = tools?.staging
  return (
    <section aria-label={`${name} details`} className={GLASS}>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <CardHeader
          name={name}
          icon={icon}
          subtitle={subtitle}
          color={color}
          closeLabel="Close"
          onClose={onClose}
          back={back}
        />
        <div className="px-3 pb-3">{settings}</div>
        {analyzing ? (
          <>
            <div className="mx-3 mb-3 h-px bg-gray-100 dark:bg-zinc-800" />
            <div role="status" className="flex flex-col gap-1.5 px-3 pb-3">
              <Analyzing label={analyzing} detail="its features are on their way" />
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
                  Nothing can be pinned here until it is analyzed. Retry, or delete it.
                </span>
              ) : null}
              {failed.refusal ? <span className="block">Last try: {failed.refusal}</span> : null}
            </Note>
          </>
        ) : addFrames ? (
          <AddFrames view={addFrames} />
        ) : tools ? (
          <>
            <div className="mx-3 mb-3 h-px bg-gray-100 dark:bg-zinc-800" />
            {/* Shown while editing too; leaving the edit by it waits. */}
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
                  onValueChange={(next) => {
                    if (isSelectionMode(next)) {
                      tools.onMode(next)
                    }
                  }}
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
            {staging?.kind === 'group' ? (
              <GroupChips group={staging} nudging={tools.nudging} onLight={tools.onLight} />
            ) : staging?.kind === 'editing' ? (
              <StagingBox nudging={tools.nudging} label="Editing">
                <span className={cn(LABEL, 'normal-case text-gray-700 dark:text-zinc-200')}>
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
                {staging.tilt ? <TiltStatus tilt={staging.tilt} /> : null}
                {staging.rows.length === 0 ? (
                  <span className="text-gray dark:text-zinc-300">No features selected yet.</span>
                ) : null}
                {/* What comes in: + in the frame's colour. What goes: − and muted. */}
                <ul
                  aria-label="Features to adopt or remove"
                  className="flex max-h-32 flex-col gap-0.5 overflow-y-auto"
                >
                  {staging.rows.map((row) => (
                    <li key={row.key} data-op={row.op}>
                      {/* Lit while the pointer is on it: hover only, the list item keeping its role. */}
                      <div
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
                      </div>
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
                <SelectedCount regions={staging.regions} drawing />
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
                {failed.deleteLabel}
              </Button>
            ) : null}
            {failed.onRetry ? (
              <Button variant="secondary" onClick={failed.onRetry}>
                Retry analysis
              </Button>
            ) : null}
          </div>
        ) : null
      ) : addFrames && !analyzing ? (
        <BoxFooter
          footer={addFrames.footer}
          onDiscard={addFrames.onDiscard}
          onConfirm={addFrames.onConfirm}
        />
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
  icon: Icon
  /** The colour the folder is drawn in: the picked direction's, or the folder's own for a tilt. */
  color: string | undefined
  onClose: () => void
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
 * A Z axis being picked, laid out as the folder card it becomes: the
 * folder's name and its Setup Z — or, for a tilt, its tool orientation — filled from a
 * face clicked on the part, with Flip. Under it, what's wrong with the pick.
 */
export const AimBox: FC<AimBoxProps> = ({
  name,
  icon,
  color,
  onClose,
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
      <CardHeader
        name={name}
        icon={icon}
        color={color}
        closeLabel="Stop picking"
        onClose={onClose}
      />
      <div className="flex flex-col gap-2 px-3 pb-3">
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
                action: direction ? <FlipButton onFlip={onFlip} /> : undefined,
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
