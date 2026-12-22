import {
  ArrowDownIcon,
  ArrowsInLineHorizontalIcon,
  ArrowsSplitIcon,
  ArrowUpIcon,
  CaretDownIcon,
  CaretRightIcon,
  CheckSquareIcon,
  CubeIcon,
  DotsThreeIcon,
  PencilSimpleIcon,
  type Icon,
  VectorTwoIcon,
  WarningCircleIcon,
  WarningOctagonIcon,
  XIcon,
} from '@phosphor-icons/react'
import { FeatureIcon } from './feature-icons'
import { cn, IconButton, Input, Menu, Tooltip } from '@toolpath/ui'
import { countedName } from '../common/hole-names'
import { ReturnIcon } from '../common/return-icon'
import { focusOnMount } from '../common/focus-on-mount'
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type FC,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
  type SetStateAction,
} from 'react'
import { allViews } from '@toolpath/plan/parts'
import {
  type DirectionAnalysis,
  type DropAt,
  featureSections,
  type FeatureSectionView,
  isReadHole,
  type PlanDirection,
  type PlanFeatureRow,
  type PlanSetupView,
  rowsOf,
  tagKey,
} from '@toolpath/plan'
import { flattenFolders } from './drag-list'
import { dropRowOf, isTopDrop, levelOf, PART_ROW, type TreeLevel } from './tree-rows'
import { OTHER_PART, overOtherPart } from './tree-slots'
import { DndContext, DragOverlay } from '@dnd-kit/core'
import { SortableContext, useSortable, type SortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { type Carried, type FolderDrag, INDENT_PX, useFolderDrag } from './use-folder-drag'
import { DONE_COLOR } from './face-colors'
import { isCustomKey } from './region-view'
import { RuleMark } from '../common/rule-mark'
import { NOT_MACHINED_COLOR } from '@toolpath/rules'
import { DisabledAction } from './disabled-action'
import { ItemTip } from './item-tip'
import { RowMenuTrigger } from './row-menu-trigger'
import { FeatureRow } from './feature-row'
import { FeatureGroupBlock } from './feature-group-block'
import { DropRow } from './drop-row'
import { FolderGhost } from './folder-ghost'
import { FolderColorPicker } from './folder-color-picker'
import { FeaturesTip } from './features-tip'
import { Summary } from './summary'

/** A viewer colour (`0xRRGGBB`) as CSS. */
export const cssColor = (color: number): string => `#${color.toString(16).padStart(6, '0')}`

/** Each level's icon, wherever a setup or frame is shown: the tree, its card, Review Plan. */
export const LEVEL_ICONS: Record<TreeLevel, Icon> = {
  setup: ArrowsInLineHorizontalIcon,
  frame: VectorTwoIcon,
}

/** Each level in a sentence: a row's menu and tips name what it acts on. */
const LEVEL_WORDS: Record<TreeLevel, string> = { setup: 'setup', frame: 'frame' }

/** The deepest a row sits: a frame, in a setup. */
const TREE_DEPTH = 1

/** Said by every control that would change the plan in a way it cannot be changed yet. */
export const NOT_YET = 'Not something a plan can change yet'

/** Said by the controls of a revision that can no longer be changed. */
const LOCKED = 'Read-only revision'

/** The changes the tree can make to the plan's setups and frames. Absent, it is read-only. */
export interface PlanEdits {
  /** Edit a frame's feature region by region, from its row's pencil. */
  onEditFeature?: ((folderId: string, tag: string) => void) | undefined
  /** Edit a hole group — take holes out of it — from its row's pencil, by its holes' tags. */
  onEditGroup?: ((folderId: string, tags: ReadonlyArray<string>) => void) | undefined
  onRemove: (setupId: string) => void
  onRemoveAll: () => void
  onMove: (setupId: string, by: number) => void
  /** Drop the folders and rows carried (`carriedWith`) where they were carried to. */
  onDrop: (carried: ReadonlyArray<Carried>, at: DropAt) => void
  /**
   * What landing there would do, said as they are carried: why they can't (`refused`, on the ghost),
   * or what a setup dropped on a 3+2 setup's row adds to it (`joins`, on that row); null otherwise.
   */
  dropCheck: (carried: ReadonlyArray<Carried>, at: DropAt) => DropCheck | null
  onRename: (setupId: string, name: string) => void
  /**
   * Pick a setup's or frame's colour, by its id: saved on the part at once, not held for Apply —
   * it is no constraint.
   */
  onRecolor: (id: string, color: number) => void
  /**
   * Take pinned features out of a folder: each is unpinned, left to Toolpath. A list, so a line
   * standing for several features takes them all.
   */
  onTakeOut: (setupId: string, tags: ReadonlyArray<string>) => void
}

/** A row of the tree as picked: a folder, or a feature in one. */
export type RowKey = `s:${string}` | `f:${string}:${string}`
const folderKey = (setupId: string): RowKey => `s:${setupId}`
export const featureKey = (setupId: string, tag: string): RowKey => `f:${setupId}:${tag}`
export const parseRowKey = (
  key: RowKey,
): { kind: 'folder'; setupId: string } | { kind: 'feature'; setupId: string; tag: string } => {
  // A tag may hold ':' itself (a folder's own feature's key, `custom:<folder>:<n>`): it is the rest.
  const [kind, setupId = '', ...tag] = key.split(':')
  return kind === 'f'
    ? { kind: 'feature', setupId, tag: tag.join(':') }
    : { kind: 'folder', setupId }
}

/**
 * A row of a part group: a feature, by its name and kind, and — Ignore's — its region; or — Not
 * machined's — a reason, with how many features it leaves.
 */
export type PartGroupRow = Pick<PlanFeatureRow, 'label'> & {
  type?: PlanFeatureRow['type'] | undefined
  key: string
  region?: number | undefined
  /** A row of features, by tag: a group of identical holes, the first of them what it selects. */
  tags?: ReadonlyArray<string> | undefined
  /** A hole taken out of its group by hand: where from, for its split mark. */
  split?: string | null | undefined
  count?: number | undefined
  /** A reason's features, by name, for its tooltip. */
  features?: ReadonlyArray<string> | undefined
}

/** The part's own lists: what Toolpath does not machine, and the faces it ignores. */
export type PartGroupKind = 'notMachined' | 'ignored' | 'open' | 'holes'

/**
 * One of the part's own lists, under it beside its folders, as features. Drawn like a folder but
 * not one: nothing is carried in or out of it, and the arrow keys pass it by. Pressed, it opens
 * its panel or closes it.
 */
export interface PartGroupView {
  kind: PartGroupKind
  /** Null until it is known: no count, and nothing to list yet. */
  rows: ReadonlyArray<PartGroupRow> | null
  /** Its panel is open: the Not machined list, or Ignore. */
  active: boolean
  /** How many features it holds, where its rows are not one each: else its rows are counted. */
  count?: number | undefined
  /** What its row's tooltip says, where its own doesn't. */
  tip?: string | undefined
}

/** What the part's lists do, from the page. Each is absent where it can't be done now. */
export interface PartTray {
  /** Open or close the Not machined list. */
  onToggleList?: (() => void) | undefined
  /** Open the Not machined list at one of its reasons. */
  onShowNotMachined?: ((index: number) => void) | undefined
  /** Open or close Ignore's panel. */
  onToggleIgnoring?: (() => void) | undefined
  /** Show or hide Open's panel. */
  onToggleOpen?: (() => void) | undefined
  /** Show or hide the Holes box. */
  onToggleHoles?: (() => void) | undefined
  /** Empty the ignored faces, from Ignore's menu. Absent, it has no menu. */
  onClearIgnored?: (() => void) | undefined
  /** Select an ignored region on the part, from its Ignore row: nothing edited. */
  onShowIgnored?: ((region: number) => void) | undefined
  /** Select a feature, from a row of Toolpath Decides that lists one: nothing edited. */
  onShowFeature?: ((tag: string) => void) | undefined
  /** Stop ignoring a region, from its Ignore row's ✕. Absent, the rows have none. */
  onUnignore?: ((region: number) => void) | undefined
  /** The Not machined row's button, where focus goes back as the list closes. */
  listButton?: Ref<HTMLButtonElement> | undefined
  /** The feature or face selected: the row listing it is drawn selected. */
  shown?: { tag: string | null; region: number | null } | null | undefined
}

/** Whether a part group's row lists what is selected: its feature, else its face. */
const partRowShown = (row: PartGroupRow, shown: PartTray['shown']): boolean => {
  if (!shown) {
    return false
  }
  if (row.tags) {
    return shown.tag !== null && row.tags.includes(shown.tag)
  }
  return row.region !== undefined && row.region === shown.region
}

/**
 * The Not machined list opened — from its row, or from outside the tree, as the checklist's Show —
 * unfolds the part folded by hand, so the list's row is there to read and to take focus back as the
 * list closes. Nothing else is unfolded.
 */
const useUnfoldForList = (
  groups: ReadonlyArray<PartGroupView>,
  partKey: string,
  setFolded: Dispatch<SetStateAction<ReadonlyMap<string, boolean>>>,
): void => {
  const listOpen = groups.some((group) => group.kind === 'notMachined' && group.active)
  useEffect(() => {
    if (listOpen) {
      setFolded((was) => {
        if (!was.has(partKey)) {
          return was
        }
        const next = new Map(was)
        next.delete(partKey)
        return next
      })
    }
  }, [listOpen, partKey, setFolded])
}

/** The modifier keys of a click: ⌘/Ctrl toggles a row in the pick, Shift picks a range. */
export type PickClick = { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }

/** The row a selection is on: a feature, under the setup it is machined in. */
export interface PlanSelection {
  setupId: string
  tag: string
}

export const ROW =
  'group flex select-none items-center gap-1 rounded border py-1 pl-1 pr-1 transition'
export const ROW_ACTIVE = 'border-info/60 bg-info/15'
/** A row whose button has the keyboard's focus: the row shows it, not a ring round its name. */
export const ROW_FOCUS = 'has-[[data-tree-row]:focus-visible]:bg-info/10'
export const ROW_IDLE =
  'border-transparent hover:border-gray-100 hover:bg-gray-50 dark:hover:border-zinc-800 dark:hover:bg-zinc-800/60'
/**
 * A row's own control, hidden until the row is pointed at or the control itself has keyboard
 * focus — not kept up by focus left elsewhere in the row, as a click on its name or icon leaves it.
 */
export const ON_ROW_HOVER =
  'opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100'
export const NESTED =
  'ml-4 mt-0.5 flex flex-col gap-0.5 border-l border-gray-100 pl-2 dark:border-zinc-800'
const RADIO =
  'ml-0.5 size-3.5 shrink-0 cursor-pointer appearance-none rounded-full border border-gray-300 bg-white transition checked:border-[4px] checked:border-info focus-visible:outline-none dark:border-zinc-500 dark:bg-zinc-900 dark:checked:border-info'

/**
 * A row's own button pressed keeps the keys, as a browser that focuses no button it clicks (Safari,
 * Firefox on macOS) would not: caught round a tree, so a row's other controls — its caret, menu,
 * colour picker, rename field — keep their own focus.
 */
const focusPressedRow = (event: MouseEvent<HTMLElement>) => {
  const row =
    event.target instanceof Element ? event.target.closest<HTMLElement>('[data-tree-row]') : null
  if (row && event.currentTarget.contains(row)) {
    row.focus()
  }
}

export interface PlanTreeProps {
  partName: string
  /** The part's one-line summary, beside its name: its stock and material. */
  partSummary?: string | undefined
  /** Each row's one-line summary, by id (`treeSummaries`). */
  summaries?: ReadonlyMap<string, string> | undefined
  /** The part's own lists, first under it and set apart from its folders. */
  groups?: ReadonlyArray<PartGroupView> | undefined
  /** What the part's lists do. */
  tray?: PartTray | undefined
  /** The setups as the tree lists them (`draftView`). */
  setups: ReadonlyArray<PlanSetupView>
  /** The open row's id, or `PART_ROW`, the part active. */
  openId: string
  selection: PlanSelection | null
  /**
   * A row's colour: a 3+2 setup's, for it and each of its frames, else its direction's (grey while
   * its features are not in); null with none.
   */
  colorOf: (folder: PlanSetupView) => number | null
  onOpenPart: () => void
  onOpen: (setupId: string) => void
  onSelect: (selection: PlanSelection) => void
  /** The rows picked together — ⌘/Ctrl or Shift clicks — which Delete removes. */
  picked: ReadonlySet<RowKey>
  onPick: (picked: ReadonlySet<RowKey>) => void
  edits?: PlanEdits | undefined
  /** Why the tree can't be edited, without `edits`: {@link LOCKED}, or Toolpath working on the part. */
  lockedTip?: string | undefined
  /** Where Toolpath's analysis of a direction stands: a folder facing one not in yet says so. */
  analysisOf?: ((direction: PlanDirection) => DirectionAnalysis) | undefined
  /** Whether a folder facing a direction reads as failed: not analyzed, nor on its way. */
  failedOf?: ((direction: PlanDirection) => boolean) | undefined
  /** The folder whose row the pointer is on, or null as it leaves: its arrow bounces. */
  onHoverFolder?: ((setupId: string | null) => void) | undefined
  /** Marks after the part's name: in an assembly's tree, its count and pipeline. */
  partNote?: ReactNode | undefined
  /**
   * More of the part's own actions, in its row's menu before Delete all setups: in an assembly, its
   * stock and marking; null where none applies. With none and no setups, the row has no menu.
   */
  partActions?: ReactNode | undefined
  /**
   * The part is the one active: its open folder, selection and picks read as such. Another part of
   * an assembly keeps its own, shown plain until it is active again.
   */
  current?: boolean | undefined
  /**
   * The other folders holding a row's regions (its multi-touch tag and
   * "Also pinned to …"), and what a folder row says of its own features made on an older analysis.
   */
  notes?: RowNotes | undefined
}

/**
 * The plan as a tree: the part, then its setups — each one way the part is held — and each
 * 3+2 setup its frames (`framesOf`), then the features each machines. A 3 axis setup lists its
 * features itself. Opening a row (its name, or its radio) is what the rest of the
 * page follows.
 */
export const PlanTree: FC<PlanTreeProps> = ({
  partName,
  partSummary,
  summaries,
  partNote,
  partActions,
  current = true,
  groups = [],
  tray = {},
  setups,
  openId,
  selection,
  colorOf,
  onOpenPart,
  onOpen,
  onSelect,
  picked,
  onPick,
  edits,
  lockedTip = LOCKED,
  analysisOf,
  failedOf,
  onHoverFolder,
  notes,
}) => {
  /*
    Folders start folded and open themselves for what is being looked at — the open folder, the
    selected feature's, and the folders they are in — unless somebody folded one by hand since.
  */
  const [folded, setFolded] = useState<ReadonlyMap<string, boolean>>(new Map())
  useUnfoldForList(groups, PART_ROW, setFolded)
  /** The folders what is looked at is in, itself included. */
  const lookedAt = (ids: ReadonlyArray<string | null | undefined>) => {
    const folders = allViews(setups)
    const within = new Set<string>()
    for (const id of ids) {
      let at = folders.find((folder) => folder.id === id)
      while (at && !within.has(at.id)) {
        within.add(at.id)
        const parentId = at.parentId
        at = parentId ? folders.find((folder) => folder.id === parentId) : undefined
      }
    }
    return within
  }
  /** The feature groups the selected feature is listed under, in its folder. */
  const selectedGroups = (): Array<string> => {
    const folder = selection
      ? allViews(setups).find((each) => each.id === selection.setupId)
      : undefined
    return folder && selection ? groupsHolding(folder, selection.tag) : []
  }
  const unfolded = lookedAt([openId, selection?.setupId])
  /** Rows holding rows — setups holding frames — start open: the plan's shape shows. */
  const holding = new Set(
    allViews(setups)
      .filter((row) => row.frames.length > 0)
      .map((row) => row.id),
  )
  // A feature group starts open: the rows are what a frame is for.
  const isOpen = (key: string) =>
    folded.get(key) ??
    (key === PART_ROW || unfolded.has(key) || holding.has(key) || isGroupKey(key))
  const toggle = (key: string) => setFolded((was) => new Map(was).set(key, !isOpen(key)))
  // Only a new thing looked at unfolds what was folded by hand; an edit to the tree does not.
  // Unfolded while rendering, the thing last looked at kept to tell a new one.
  const looking = { openId, setupId: selection?.setupId, tag: selection?.tag }
  const [unfoldedFor, setUnfoldedFor] = useState<typeof looking | null>(null)
  if (
    unfoldedFor?.openId !== looking.openId ||
    unfoldedFor.setupId !== looking.setupId ||
    unfoldedFor.tag !== looking.tag
  ) {
    setUnfoldedFor(looking)
    const next = new Map(folded)
    for (const key of [...lookedAt([openId, selection?.setupId]), ...selectedGroups()]) {
      next.delete(key)
    }
    if (next.size !== folded.size) {
      setFolded(next)
    }
  }
  const partActive = current && openId === PART_ROW
  const hasPartActions = Boolean(partActions)

  // The rows as they are listed, for a Shift click's range: each folder, then — open — the rows of
  // its open feature groups and the folders inside it.
  const shownIn = (folderId: string, group: FeatureSectionView): Array<PlanFeatureRow> =>
    isOpen(groupKey(folderId, group.key)) ? listedRows(group).map((row) => row.feature) : []
  const listedIn = (folder: PlanSetupView): Array<RowKey> => [
    folderKey(folder.id),
    ...(isOpen(folder.id)
      ? [
          ...featureSections(rowsOf(folder))
            .flatMap((group) => shownIn(folder.id, group))
            .map((row) => featureKey(folder.id, row.tag)),
          ...folder.frames.flatMap(listedIn),
        ]
      : []),
  ]
  const listed: Array<RowKey> = isOpen(PART_ROW) ? setups.flatMap(listedIn) : []
  const anchor = useRef<RowKey | null>(null)
  /** The row the tree shows chosen: the selected feature's, else the open folder's; or none. */
  const chosenRow = (): RowKey | null => {
    if (!current) {
      return null
    }
    // A hole of a group is chosen on the group's row, keyed by the hole it is named for.
    const listedOn = selection ? lookUpRows(setups)(selection.setupId, selection.tag) : undefined
    if (selection && listedOn) {
      return featureKey(selection.setupId, listedOn.feature.tag)
    }
    return allViews(setups).some((folder) => folder.id === openId) ? folderKey(openId) : null
  }
  /** A click on a row: picked with a modifier, else the row is what the page follows. */
  const choose = (key: RowKey, click: PickClick, activate: () => void) => {
    if (edits && (click.metaKey || click.ctrlKey)) {
      const next = new Set(picked)
      // The first pick takes the row shown chosen along, as a list's selection does: a folder
      // clicked, then another Cmd-clicked, are both picked, carried and deleted together.
      const shown = picked.size === 0 ? chosenRow() : null
      if (shown && shown !== key) {
        next.add(shown)
      }
      if (!next.delete(key)) {
        next.add(key)
      }
      anchor.current = key
      onPick(next)
      return
    }
    if (edits && click.shiftKey) {
      // Never an unmodified click: with no usable anchor the row is picked alone, so a Shift click
      // cannot open a folder and bring its rows into the next range.
      const from = anchor.current ? listed.indexOf(anchor.current) : -1
      if (from < 0) {
        anchor.current = key
        onPick(new Set([key]))
        return
      }
      const to = listed.indexOf(key)
      onPick(new Set(listed.slice(Math.min(from, to), Math.max(from, to) + 1)))
      return
    }
    anchor.current = key
    if (picked.size > 0) {
      onPick(new Set())
    }
    activate()
  }

  /*
    Every folder by id, and the folders shown as one list — tree order, each at its depth — which
    is what a carried folder is sorted among. Its own folders go with it, so they leave the list.
  */
  const byId = new Map<string, PlanSetupView>()
  const index = (folder: PlanSetupView) => {
    byId.set(folder.id, folder)
    folder.frames.forEach(index)
  }
  setups.forEach(index)
  const shown = (carried: string | null) =>
    isOpen(PART_ROW) ? flattenFolders(setups, isOpen, carried) : []
  /** A folder's row as carried: every hole of a group of identical holes, named for the group. */
  const rowsCarried = (
    lookup: RowLookup,
    setupId: string,
    tag: string,
    name: string,
  ): Array<Carried> => {
    const listed = lookup(setupId, tag)
    return [...new Set(listed?.tags ?? [tag])].map((each) => ({
      kind: 'row',
      setupId,
      tag: each,
      name: listed?.feature.label ?? name,
    }))
  }
  /**
   * What a drag carries: the row taken alone (every hole of a hole group's row), or — taken from
   * among the rows picked together —
   * every one picked, folders first, in tree order. What is inside a picked folder goes with it.
   */
  const carriedWith = (taken: Carried): Array<Carried> => {
    const takenKey =
      taken.kind === 'folder' ? folderKey(taken.id) : featureKey(taken.setupId, taken.tag)
    const lookup = lookUpRows(setups)
    if (!picked.has(takenKey)) {
      return taken.kind === 'row'
        ? rowsCarried(lookup, taken.setupId, taken.tag, taken.name)
        : [taken]
    }
    const all = allViews(setups)
    const folders = all.filter((folder) => picked.has(folderKey(folder.id)))
    const going = new Set(allViews(folders).map((folder) => folder.id))
    return [
      ...folders
        .filter((folder) => !folder.parentId || !going.has(folder.parentId))
        .map((folder): Carried => ({ kind: 'folder', id: folder.id, name: folder.name })),
      ...all
        .filter((folder) => !going.has(folder.id))
        .flatMap((folder) =>
          rowsOf(folder)
            .filter((row) => picked.has(featureKey(folder.id, row.tag)))
            .flatMap((row) => rowsCarried(lookup, folder.id, row.tag, row.label)),
        ),
    ]
  }
  const list = useRef<HTMLUListElement>(null)
  const { drag, context } = useFolderDrag({
    itemsFor: shown,
    rowCentres: () =>
      [...(list.current?.querySelectorAll<HTMLElement>('[data-folder-row]') ?? [])].map((row) => {
        const rect = row.getBoundingClientRect()
        return {
          id: row.dataset.folderRow ?? '',
          centreY: rect.top + rect.height / 2,
          top: rect.top,
          bottom: rect.bottom,
        }
      }),
    bounds: () => list.current?.getBoundingClientRect() ?? null,
    maxDepth: TREE_DEPTH,
    onDrop: (carried, at) => edits?.onDrop(carriedWith(carried), at),
    // In an assembly's tree, another part's subtree takes nothing of this part's.
    strayed: (at) => overOtherPart(list.current, at),
    // A setup dropped on a 3+2 setup's row becomes its frames.
    takesInside: (carriedId, id) => {
      const target = byId.get(id)
      return carriedId !== id && target?.isFrame === false && target.process === '3+2'
    },
  })
  const carrying = drag ? carriedWith(drag.carried) : []
  const carriedId = drag?.carried.kind === 'folder' ? drag.carried.id : null
  const flat = shown(carriedId)
  /**
   * Where a carried folder's landing line is drawn: on the folder beside the gap it would land in,
   * indented to the depth it would take. None where it would land where it is.
   */
  const landingAt = (id: string): Landing | undefined =>
    drag?.over && drag.overId === id && drag.edge && drag.depth !== null
      ? { edge: drag.edge, depth: drag.depth }
      : undefined
  // What landing where it is would do: why it can't, or what it adds to a 3+2 setup.
  const check = drag?.strayed
    ? { refused: OTHER_PART }
    : drag?.over
      ? (edits?.dropCheck(carrying, drag.over) ?? null)
      : null
  const refusal = check && 'refused' in check ? check.refused : null
  /** Over another part, the pointer says no. */
  const carriedCursor = drag?.strayed ? 'cursor-not-allowed' : 'cursor-grabbing'
  // The ghost names what is carried, or counts it when several are.
  const carriedName = carrying.length === 1 ? carrying[0]!.name : `${carrying.length} rows`
  const rows: TreeRows = {
    openId,
    current,
    selection,
    colorOf,
    used: new Set(allViews(setups).flatMap((folder) => colorOf(folder) ?? [])),
    isOpen,
    toggle,
    onOpen,
    onSelect,
    picked,
    onChoose: choose,
    drag,
    refused: refusal !== null,
    refusal,
    joins: check && 'joins' in check ? check.joins : null,
    edits,
    lockedTip,
    analysisOf,
    failedOf,
    onHoverFolder,
    notes,
    summaries,
  }

  /*
    Up and down the rows from the keyboard, each one arrived at being the one the page follows —
    Home and End to the ends. Alt with an arrow moves a folder row itself, earlier or later among the
    folders beside it: the keyboard's way to do what a drag does. Only the rows' own
    buttons take part: a row's menus keep their keys.
  */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End', 'ArrowRight', 'ArrowLeft'].includes(event.key)) {
      return
    }
    // Kept now: React lets go of `currentTarget` once the key's handlers have run.
    const tree = event.currentTarget
    const rows = [...tree.querySelectorAll<HTMLElement>('[data-tree-row]')].filter(
      (row) => !(row as HTMLButtonElement).disabled,
    )
    const at = rows.findIndex((row) => row === document.activeElement)
    if (at < 0) {
      return
    }
    event.preventDefault()
    // → opens the row's list, or steps into it once open; ← closes it, or steps out to the row
    // it is listed under (arrow keys in every list).
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const row = rows[at]!
      const caret = caretOf(row)
      const open = caret?.getAttribute('aria-label')?.startsWith('Collapse ') ?? false
      if (event.key === 'ArrowRight') {
        if (caret && !open) {
          caret.click()
          requestAnimationFrame(() => row.focus())
        } else if (caret) {
          arrive(rows[at + 1])
        }
      } else if (caret && open) {
        caret.click()
        requestAnimationFrame(() => row.focus())
      } else {
        arrive(parentRowOf(row))
      }
      return
    }
    const folderId = rows[at]?.dataset.folderId
    if (event.altKey && edits && folderId && event.key !== 'Home' && event.key !== 'End') {
      edits.onMove(folderId, event.key === 'ArrowUp' ? -1 : 1)
      // The row is drawn again in its new place: keep it the one with the keys.
      requestAnimationFrame(() =>
        tree.querySelector<HTMLElement>(`[data-folder-id="${folderId}"]`)?.focus(),
      )
      return
    }
    const next =
      rows[
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? rows.length - 1
            : Math.max(0, Math.min(rows.length - 1, at + (event.key === 'ArrowUp' ? -1 : 1)))
      ]
    arrive(next)
  }

  return (
    <DndContext {...context}>
      {/* The rows' keys and the pointer leaving the tree, caught round the list, which keeps its role. */}
      <div
        role="presentation"
        onKeyDown={onKeyDown}
        onClick={focusPressedRow}
        // Out of the tree, no folder is pointed at — even one whose row went while the pointer was on it.
        onPointerLeave={() => onHoverFolder?.(null)}
      >
        <ul ref={list} data-plan-tree className="flex flex-col gap-0.5">
          <li>
            <DropRow
              id={PART_ROW}
              data-part-row
              className={cn(
                ROW,
                ROW_FOCUS,
                partActive ? ROW_ACTIVE : ROW_IDLE,
                drag?.over && isTopDrop(drag.over) && !refusal && 'border-blue-500/40',
              )}
            >
              <CaretButton
                open={isOpen(PART_ROW)}
                label={partName}
                onToggle={() => toggle(PART_ROW)}
              />
              <CubeIcon
                weight="duotone"
                className="size-4 shrink-0 text-gray dark:text-zinc-300"
                aria-hidden
              />
              <button
                type="button"
                data-tree-row
                onClick={() => {
                  anchor.current = null
                  onPick(new Set())
                  onOpenPart()
                }}
                aria-pressed={partActive}
                className="min-w-0 flex-1 truncate rounded text-left text-sm font-semibold text-gray-600 outline-none dark:text-zinc-100"
              >
                {partName}
              </button>
              {partSummary ? <Summary text={partSummary} /> : null}
              {partNote}
              {edits ? (
                hasPartActions || setups.length > 0 ? (
                  <Menu>
                    <RowMenuTrigger label={`Actions for ${partName}`}>
                      <DotsThreeIcon weight="bold" />
                    </RowMenuTrigger>
                    <Menu.Popover className="min-w-48">
                      {partActions}
                      {setups.length > 0 ? (
                        <>
                          {hasPartActions ? <Menu.Divider /> : null}
                          <Menu.Item onClick={edits.onRemoveAll}>
                            <span className="text-danger">Delete all setups</span>
                          </Menu.Item>
                        </>
                      ) : null}
                    </Menu.Popover>
                  </Menu>
                ) : null
              ) : (
                <DisabledAction label={`Actions for ${partName}`} tip={lockedTip}>
                  <DotsThreeIcon weight="bold" />
                </DisabledAction>
              )}
              <input
                type="radio"
                name="plan-active-folder"
                checked={partActive}
                onChange={onOpenPart}
                tabIndex={-1}
                aria-label={`Show all of ${partName}`}
                className={RADIO}
              />
            </DropRow>
            {/* The part folded folds all under it: its own lists with its folders. */}
            {isOpen(PART_ROW) ? (
              <ul className={NESTED}>
                {/* The part's own lists, on a tray of their own: the part's, and not folders. */}
                {groups.length > 0 ? (
                  <li>
                    <ul className={PART_TRAY}>
                      {groups.map((group) => (
                        <PartGroupBlock
                          key={group.kind}
                          group={group}
                          tray={tray}
                          open={isOpen(`group:${group.kind}`)}
                          onToggle={() => toggle(`group:${group.kind}`)}
                        />
                      ))}
                    </ul>
                  </li>
                ) : null}
                {/* Nothing slides under what is carried: a line says where it would land. */}
                <SortableContext items={flat.map((item) => item.id)} strategy={inPlace}>
                  {flat.flatMap((item) => {
                    const folder = byId.get(item.id)
                    if (!folder) {
                      return []
                    }
                    return [
                      <FolderBlock
                        key={folder.id}
                        folder={folder}
                        depth={item.depth}
                        landing={landingAt(item.id)}
                        // Setups move earlier or later; frames are read from their setup.
                        place={
                          folder.parentId
                            ? undefined
                            : {
                                first: setups[0]?.id === folder.id,
                                last: setups[setups.length - 1]?.id === folder.id,
                              }
                        }
                        tree={rows}
                      />,
                    ]
                  })}
                </SortableContext>
              </ul>
            ) : null}
          </li>
        </ul>
      </div>
      {/*
        Under the pointer, what is carried: a folder as its row, lifted, with how many folders go
        with it; a feature as its name. And why it can't land where it is, if it can't. A folder
        settles into its place when let go; a row only goes into a folder, so it simply goes.
      */}
      <DragOverlay dropAnimation={null}>
        {drag ? (
          drag.carried.kind === 'folder' ? (
            <FolderGhost
              name={carriedName}
              level={levelOf(byId.get(drag.carried.id) ?? { depth: 0 })}
              holds={carrying.reduce(
                (sum, each) => sum + (each.kind === 'folder' ? countFolders(byId.get(each.id)) : 0),
                0,
              )}
              refusal={refusal}
              cursor={carriedCursor}
            />
          ) : (
            <div
              aria-hidden
              className={cn(
                'w-fit max-w-64 select-none truncate rounded-md bg-gray-600 px-2 py-0.5 text-xs font-medium text-white shadow-md dark:bg-zinc-100 dark:text-zinc-900',
                carriedCursor,
              )}
            >
              {carriedName}
              {refusal ? (
                <span className="ml-1 text-xs font-normal opacity-70">— {refusal}</span>
              ) : null}
            </div>
          )
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}

/** A feature group's fold key: its folder's, and the group's own. */
export const groupKey = (folderId: string, key: string): string => `group-in:${folderId}:${key}`
const isGroupKey = (key: string): boolean => key.startsWith('group-in:')

/** A row as a folder lists it: the feature it is named for, and every tag it stands for. */
interface ListedRow {
  feature: PlanFeatureRow
  tags: ReadonlyArray<string>
}

const ownRow = (feature: PlanFeatureRow): ListedRow => ({ feature, tags: [feature.tag] })

/** Whether a bore's holes are identical, each one's shape read whole, and so listed as one row. */
const isHoleGroup = (bore: FeatureSectionView): boolean =>
  bore.rows.every((row) => row.bore?.hole !== undefined && isReadHole(row.bore.hole))

/** A bore's holes as listed: one row named for the group where they are identical, else each. */
const boreRows = (bore: FeatureSectionView): Array<ListedRow> => {
  const [first] = bore.rows
  if (!first || !isHoleGroup(bore)) {
    return bore.rows.map(ownRow)
  }
  const label = countedName(first.label, bore.tags.length, true)
  return [{ feature: { ...first, label }, tags: bore.tags }]
}

/**
 * A type section's rows as a folder lists them: each group of identical holes as one row (its
 * bores first, smallest first), then every row listed straight under it.
 */
export const listedRows = (section: FeatureSectionView): Array<ListedRow> => [
  ...section.sections.flatMap(boreRows),
  ...section.rows.map(ownRow),
]

/** The row a folder lists a feature on, by its folder and its tag in any case; undefined for none. */
type RowLookup = (setupId: string, tag: string) => ListedRow | undefined

/**
 * Looks rows up across the folders: each feature to the row it is listed on, a hole of a group to
 * the group's row. Each folder's rows are read once, on the first look in it.
 */
export const lookUpRows = (setups: ReadonlyArray<PlanSetupView>): RowLookup => {
  const folders = new Map(allViews(setups).map((folder) => [folder.id, folder]))
  const read = new Map<string, Map<string, ListedRow>>()
  const rowsIn = (setupId: string): Map<string, ListedRow> | undefined => {
    const folder = folders.get(setupId)
    if (!folder) {
      return undefined
    }
    const known = read.get(setupId)
    if (known) {
      return known
    }
    const byTag = new Map<string, ListedRow>()
    featureSections(rowsOf(folder))
      .flatMap(listedRows)
      .forEach((row) => row.tags.forEach((tag) => byTag.set(tagKey(tag), row)))
    read.set(setupId, byTag)
    return byTag
  }
  return (setupId, tag) => rowsIn(setupId)?.get(tagKey(tag))
}

/**
 * The tags a folder's row stands for: every hole of the group a tag is in, else the tag alone.
 * What its ✕, a drag, Delete and the paint of a pick all take.
 */
export const rowTagsIn = (lookup: RowLookup, setupId: string, tag: string): ReadonlyArray<string> =>
  lookup(setupId, tag)?.tags ?? [tag]

/** The fold keys of the feature groups a folder lists a tag under: its type's, and its bore's. */
const groupsHolding = (folder: PlanSetupView, tag: string): Array<string> => {
  const holding = (group: FeatureSectionView): Array<string> =>
    group.tags.includes(tag)
      ? [groupKey(folder.id, group.key), ...group.sections.flatMap(holding)]
      : []
  return featureSections(rowsOf(folder)).flatMap(holding)
}

/** No sliding aside: what is carried is lifted off the list, and a line shows where it goes. */
const inPlace: SortingStrategy = () => null

/** How many rows a row holds, all the way down: what goes with it when it is carried. */
const countFolders = (folder: PlanSetupView | undefined): number =>
  folder ? folder.frames.reduce((sum, child) => sum + 1 + countFolders(child), 0) : 0

/** Where a carried folder's landing line goes on the folder it is over. */
interface Landing {
  edge: 'before' | 'after'
  depth: number
}

/** What a drop would do, as the page checks it while carried (`PlanEdits.dropCheck`). */
export type DropCheck = { refused: string } | { joins: string }

/** What every folder row needs from the tree it is in. */
export interface TreeRows {
  openId: string
  /** The part is the one active: its open folder, selection and picks read as such. */
  current: boolean
  selection: PlanSelection | null
  colorOf: (folder: PlanSetupView) => number | null
  /** Every folder's colour: the picker marks those another direction is drawn in. */
  used: ReadonlySet<number>
  isOpen: (id: string) => boolean
  toggle: (id: string) => void
  onOpen: (setupId: string) => void
  onSelect: (selection: PlanSelection) => void
  picked: ReadonlySet<RowKey>
  onChoose: (key: RowKey, click: PickClick, activate: () => void) => void
  drag: FolderDrag | null
  /** The carried folder or row can't land where it is. */
  refused: boolean
  /** Why, or null where it can. */
  refusal: string | null
  /** What a setup carried onto a 3+2 setup's row adds to it (`PlanEdits.dropCheck`). */
  joins: string | null
  edits?: PlanEdits | undefined
  lockedTip: string
  analysisOf?: ((direction: PlanDirection) => DirectionAnalysis) | undefined
  failedOf?: ((direction: PlanDirection) => boolean) | undefined
  onHoverFolder?: ((setupId: string | null) => void) | undefined
  notes?: RowNotes | undefined
  summaries?: ReadonlyMap<string, string> | undefined
}

/** What the tree says of rows beyond their names. */
export interface RowNotes {
  /** The other folders holding any of a row's regions: multi-touch. */
  also: (folderId: string, tag: string) => ReadonlyArray<string>
  /** What a folder row says of its own features made on an older analysis, or null. */
  stale: (folderId: string) => string | null
  /** What the page changed in a folder by itself, until the next edit, or null. */
  changed?: ((folderId: string) => string | null) | undefined
  /** Whether a row is one of those: its regions are that analysis's, so it has no pencil. */
  staleRow: (tag: string) => boolean
  /** What a pin's row says where the plan can't state it, the part's report not having it; or null. */
  unstated: (folderId: string, tag: string) => string | null
  /**
   * Why Toolpath refused the plan spec at a folder (`tag` null) or a row of it, or null: the
   * row is outlined red, with why.
   */
  refused: (folderId: string, tag: string | null) => string | null
  /** A hole taken out of its group by hand: where from, for its split mark; null for none. */
  split?: ((tag: string) => string | null) | undefined
}

interface Props {
  folder: PlanSetupView
  depth: number
  /** A carried folder's landing line, drawn on this one: above or below it, at a depth. */
  landing?: Landing | undefined
  /** Its place among the folders beside it, for moving it earlier or later. */
  place?: { first: boolean; last: boolean } | undefined
  tree: TreeRows
}

/**
 * One row of the tree — a setup or a frame — with its features, as one block of the sorted
 * list: indented to its depth, with a guide for each level it is in. The rows inside it are blocks
 * of their own, after it.
 */
const FolderBlock: FC<Props> = ({ folder, depth, landing, place, tree }) => {
  const { selection, picked, onChoose, onSelect, colorOf, edits, lockedTip } = tree
  const [renaming, setRenaming] = useState(false)
  const key = folderKey(folder.id)
  const open = tree.isOpen(folder.id)
  const active = tree.current && tree.openId === folder.id
  const top = folder.depth === 0
  const openThis = (click: PickClick) => onChoose(key, click, () => tree.onOpen(folder.id))
  /** A row's click: picked with a modifier, else selected. */
  const chooseRow = (tag: string, click: PickClick) =>
    onChoose(featureKey(folder.id, tag), click, () => onSelect({ setupId: folder.id, tag }))
  const level = levelOf(folder)
  const FolderGlyph = LEVEL_ICONS[level]
  const word = LEVEL_WORDS[level]
  const summary = tree.summaries?.get(folder.id)
  const first = folder.orientations[0]
  // A frame of a tilt direction — a 3+2 setup's, none the part can be held along (`directionIndex`
  // -1) — is read from features in already: no analysis of its own to say.
  const analyzed = level === 'frame' && first?.directionIndex === -1 ? undefined : first
  const analysis = analyzed ? tree.analysisOf?.(analyzed.direction) : undefined
  const failed = analyzed ? tree.failedOf?.(analyzed.direction) === true : false
  const color = colorOf(folder)
  const rows = first?.features ?? []
  // A leaf has nothing under it to fold: no rows of its own, no features.
  const leaf = folder.frames.length === 0 && rows.length === 0
  const carried: Carried = { kind: 'folder', id: folder.id, name: folder.name }
  const refused = tree.notes?.refused(folder.id, null) ?? null
  const stale = tree.notes?.stale(folder.id) ?? null
  const changed = tree.notes?.changed?.(folder.id) ?? null
  // A refused row outlines its folder too, so a folded folder still shows it; why stays on the row.
  const rowRefused = rows.some((row) => tree.notes?.refused(folder.id, row.tag))
  // A setup moves and is renamed; a frame, read from its setup's features, does neither.
  const movable = edits !== undefined && top
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } =
    useSortable({ id: folder.id, data: carried, disabled: !movable })
  const nameLook = cn(
    'min-w-0 truncate rounded text-left text-sm outline-none',
    top ? 'font-medium' : 'font-normal',
    active ? 'text-gray-600 dark:text-zinc-50' : 'text-gray dark:text-zinc-200',
  )
  // A setup carried onto this 3+2 setup's row, to become its frames.
  const joining =
    tree.drag?.carried.kind === 'folder' &&
    tree.drag.over !== null &&
    'id' in tree.drag.over &&
    tree.drag.over.zone === 'inside' &&
    tree.drag.over.id === folder.id
  // What is carried would go into this folder: a row over it, or a folder dropped inside it.
  const into =
    !tree.refused &&
    (joining ||
      (tree.drag?.carried.kind === 'row' &&
        tree.drag.over !== null &&
        dropRowOf(tree.drag.over) === folder.id) ||
      (tree.drag?.carried.kind === 'folder' &&
        tree.drag.over !== null &&
        tree.drag.parentId === folder.id))

  return (
    <li
      ref={setNodeRef}
      data-setup-row={folder.id}
      className="relative"
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        paddingLeft: depth * INDENT_PX,
      }}
    >
      {landing ? (
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute right-0 z-10 h-0.5 rounded',
            landing.edge === 'before' ? '-top-[3px]' : '-bottom-[3px]',
            tree.refused ? 'bg-danger' : 'bg-info',
          )}
          style={{ left: landing.depth * INDENT_PX }}
        />
      ) : null}
      {/* The levels it is in, as the nested lists' borders were: one guide for each. */}
      {Array.from({ length: depth }, (_, level) => (
        <span
          key={level}
          aria-hidden
          className="pointer-events-none absolute -bottom-0.5 -top-0.5 w-px bg-gray-100 dark:bg-zinc-800"
          style={{ left: level * INDENT_PX + INDENT_PX - 9 }}
        />
      ))}
      <div
        ref={setActivatorNodeRef}
        data-folder-row={folder.id}
        // Not the sortable's attributes: they would make the row a button around its own controls.
        {...(movable ? listeners : {})}
        onPointerEnter={() => tree.onHoverFolder?.(folder.id)}
        onPointerLeave={() => tree.onHoverFolder?.(null)}
        className={cn(
          ROW,
          ROW_FOCUS,
          active ? ROW_ACTIVE : ROW_IDLE,
          tree.current && picked.has(key) && 'ring-1 ring-info/60',
          (Boolean(refused) || rowRefused) && 'ring-1 ring-danger',
          into && 'border-info/60 bg-info/10',
          // Carried, it stays where it was, faint, while its lifted copy follows the pointer.
          isDragging &&
            'border-dashed border-gray-200 bg-transparent opacity-40 dark:border-zinc-700',
        )}
      >
        {leaf ? (
          <span aria-hidden className="size-4 shrink-0 p-0.5" />
        ) : (
          <CaretButton open={open} label={folder.name} onToggle={() => tree.toggle(folder.id)} />
        )}
        {/* A setup's and a frame's colour, picked from its icon alike. */}
        {edits && color !== null ? (
          <FolderColorPicker
            folderName={folder.name}
            color={color}
            used={tree.used}
            onPick={(next) => edits.onRecolor(folder.id, next)}
          >
            <FolderGlyph
              className="size-4 shrink-0"
              style={{ color: cssColor(color) }}
              aria-hidden
            />
          </FolderColorPicker>
        ) : (
          <FolderGlyph
            className={cn('size-4 shrink-0', color === null && 'text-gray dark:text-zinc-300')}
            style={color !== null ? { color: cssColor(color) } : undefined}
            aria-hidden
          />
        )}
        {renaming && movable ? (
          // The kit's field, with its ⏎: Enter is what saves the name.
          <Input
            id={`folder-name-${folder.id}`}
            name="folderName"
            // The field opens only when the person chooses Rename: focus goes where they asked.
            ref={focusOnMount}
            variant="secondary"
            size="lg"
            icon={ReturnIcon}
            iconPosition="right"
            defaultValue={folder.name}
            aria-label={`Rename ${folder.name}`}
            maxLength={100}
            onBlur={(event) => {
              edits.onRename(folder.id, event.currentTarget.value)
              setRenaming(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.currentTarget.blur()
              }
              if (event.key === 'Escape') {
                // Put back, not saved: the blur that follows reads the name it started with.
                event.currentTarget.value = folder.name
                event.currentTarget.blur()
              }
            }}
            className="min-w-0 flex-1"
          />
        ) : (
          <button
            type="button"
            data-tree-row
            data-folder-id={folder.id}
            onClick={openThis}
            onDoubleClick={() => movable && setRenaming(true)}
            aria-pressed={active}
            className={nameLook}
          >
            {folder.name}
          </button>
        )}
        {failed ? (
          <WarningCircleIcon
            weight="fill"
            role="img"
            aria-label="Analysis failed"
            className="size-3.5 shrink-0 text-danger"
          />
        ) : null}
        {/* Shown on the row's hover, or with focus in it, so a list of folders is their names. */}
        {renaming || !top ? null : edits ? (
          <IconButton
            aria-label={`Rename ${folder.name}`}
            variant="muted"
            size="sm"
            onClick={() => setRenaming(true)}
            className={ON_ROW_HOVER}
          >
            <PencilSimpleIcon />
          </IconButton>
        ) : (
          <DisabledAction label={`Rename ${folder.name}`} tip={lockedTip} className={ON_ROW_HOVER}>
            <PencilSimpleIcon />
          </DisabledAction>
        )}
        {renaming ? null : (
          <span aria-hidden className="min-w-0 flex-1 self-stretch" onClick={openThis} />
        )}
        {renaming ? null : joining && tree.refusal ? (
          <span className="min-w-0 truncate text-xs font-normal text-danger">{tree.refusal}</span>
        ) : joining && tree.joins ? (
          <Summary text={tree.joins} whole />
        ) : summary ? (
          <Summary text={summary} />
        ) : null}
        {edits ? (
          <Menu>
            <RowMenuTrigger
              label={`Actions for ${folder.name}`}
              tip={top ? `Rename, reorder or delete this ${word}.` : `Delete this ${word}.`}
            >
              <DotsThreeIcon weight="bold" />
            </RowMenuTrigger>
            <Menu.Popover className="min-w-40">
              {place ? (
                <>
                  <Menu.Item disabled={place.first} onClick={() => edits.onMove(folder.id, -1)}>
                    <ItemTip tip={`Move it up: ${word}s are machined top to bottom.`}>
                      <span className="flex items-center gap-2">
                        <ArrowUpIcon className="size-3.5" aria-hidden />
                        Machine earlier
                      </span>
                    </ItemTip>
                  </Menu.Item>
                  <Menu.Item disabled={place.last} onClick={() => edits.onMove(folder.id, 1)}>
                    <ItemTip tip={`Move it down: ${word}s are machined top to bottom.`}>
                      <span className="flex items-center gap-2">
                        <ArrowDownIcon className="size-3.5" aria-hidden />
                        Machine later
                      </span>
                    </ItemTip>
                  </Menu.Item>
                  <Menu.Divider />
                </>
              ) : null}
              {top ? (
                <>
                  <Menu.Item onClick={() => setRenaming(true)}>
                    <span className="flex items-center gap-2">
                      <PencilSimpleIcon className="size-3.5" aria-hidden />
                      Rename
                    </span>
                  </Menu.Item>
                  <Menu.Divider />
                </>
              ) : null}
              <Menu.Item onClick={() => edits.onRemove(folder.id)}>
                <ItemTip tip={`Delete it with everything in it.`}>
                  <span className="text-danger">Delete {word}</span>
                </ItemTip>
              </Menu.Item>
            </Menu.Popover>
          </Menu>
        ) : (
          <DisabledAction label={`Actions for ${folder.name}`} tip={lockedTip}>
            <DotsThreeIcon weight="bold" />
          </DisabledAction>
        )}
        <input
          type="radio"
          name="plan-active-folder"
          checked={active}
          onChange={() => tree.onOpen(folder.id)}
          tabIndex={-1}
          aria-label={`Make ${folder.name} active`}
          className={RADIO}
        />
      </div>
      {stale ? (
        <p className="px-2 pb-1 text-xs font-semibold text-warning-darken dark:text-warning">
          {stale}
        </p>
      ) : null}
      {refused ? <p className="px-2 pb-1 text-xs font-semibold text-danger">{refused}</p> : null}
      {failed ? (
        <p className="px-2 pb-1 text-xs font-semibold text-danger-darken dark:text-danger">
          {edits
            ? `Toolpath could not analyze this direction. Open the ${word} to retry or delete it.`
            : 'Toolpath could not analyze this direction.'}
        </p>
      ) : null}
      {changed ? (
        <p data-changed-note className="px-2 pb-1 text-xs text-gray dark:text-zinc-300">
          {changed}
        </p>
      ) : null}
      {open ? (
        <ul className={NESTED}>
          {/*
            With folders inside, a folder has no region tools: nothing to click the part for.
            Its analysis, not in yet or failed, is the folder's box's to say.
          */}
          {rows.length === 0 &&
          folder.frames.length === 0 &&
          analysis !== 'analyzing' &&
          analysis !== 'unanalyzed' &&
          !failed ? (
            <li className="px-2 py-1.5 text-xs text-gray dark:text-zinc-400">Nothing here yet</li>
          ) : null}
          {featureSections(rows).map((group) => (
            <FeatureGroupBlock
              key={group.key}
              folderId={folder.id}
              group={group}
              tree={tree}
              renderRow={(feature, number, tags) => (
                <FeatureRow
                  key={feature.tag}
                  feature={feature}
                  number={number}
                  selected={
                    tree.current &&
                    selection?.setupId === folder.id &&
                    tags.some((tag) => tagKey(tag) === tagKey(selection.tag))
                  }
                  picked={tree.current && picked.has(featureKey(folder.id, feature.tag))}
                  onSelect={(click) => chooseRow(feature.tag, click)}
                  also={tree.notes?.also(folder.id, feature.tag) ?? []}
                  unstated={tree.notes?.unstated(folder.id, feature.tag) ?? null}
                  refused={tree.notes?.refused(folder.id, feature.tag) ?? null}
                  onTakeOut={edits ? () => edits.onTakeOut(folder.id, tags) : undefined}
                  onEdit={
                    tags.length > 1
                      ? edits?.onEditGroup && (() => edits.onEditGroup?.(folder.id, tags))
                      : edits?.onEditFeature && !tree.notes?.staleRow(feature.tag)
                        ? () => edits.onEditFeature?.(folder.id, feature.tag)
                        : undefined
                  }
                  editTip={tags.length > 1 ? GROUP_EDIT_TIP : undefined}
                  split={tree.notes?.split?.(feature.tag) ?? null}
                  drag={
                    edits && !isCustomKey(feature.tag)
                      ? {
                          id: `row:${folder.id}:${feature.tag}`,
                          carried: {
                            kind: 'row',
                            setupId: folder.id,
                            tag: feature.tag,
                            name: feature.label,
                          },
                        }
                      : undefined
                  }
                />
              )}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

/** The tray the part groups sit on: a step back from the folders, the work done in them. */
export const PART_TRAY =
  'mb-1.5 mt-0.5 flex flex-col gap-px rounded-lg border border-gray-100 bg-gray-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/60'
/** A part group's row on its tray: quieter than a folder's, and lifted off the tray to the pointer. */
const GROUP_IDLE = 'border-transparent hover:bg-white dark:hover:bg-zinc-900'
/** A feature's name in a part group, whether it opens anything or not. */
const GROUP_FEATURE = 'min-w-0 flex-1 truncate text-xs text-gray dark:text-zinc-200'

/** How a part group reads and what pressing it does, by the list it is. */
const partGroupLook = (
  { kind, rows, active, count, tip }: PartGroupView,
  tray: PartTray,
): {
  label: string
  icon: ReactNode
  onActivate?: (() => void) | undefined
  /** What pressing the row is for, where its name doesn't say. */
  tip?: string | undefined
  onShow?: ((row: PartGroupRow, index: number) => void) | undefined
  /** A row's ✕, taking it out of the list. */
  onRemove?: ((row: PartGroupRow) => void) | undefined
  clear?: { label: string; onClick: () => void } | undefined
  ref?: Ref<HTMLButtonElement> | undefined
} => {
  if (kind === 'notMachined') {
    // Its rows are reasons, roughed but not finished among them; its count what nothing machines.
    const listed = (rows?.length ?? 0) > 0
    const left = (count ?? rows?.length ?? 0) > 0
    return {
      label: 'Not machined by Toolpath',
      icon: left ? (
        <RuleMark color={NOT_MACHINED_COLOR} className="size-3.5" />
      ) : (
        <WarningOctagonIcon className="size-3.5 text-gray-300 dark:text-zinc-400" />
      ),
      // With nothing listed there is nothing to open, though an open list can still be closed.
      onActivate: listed || active ? tray.onToggleList : undefined,
      tip,
      onShow: tray.onShowNotMachined && ((_, index) => tray.onShowNotMachined?.(index)),
      ref: tray.listButton,
    }
  }
  /** A tray action on an Ignore row's region. */
  const ofRegion = (act?: (region: number) => void) =>
    act &&
    ((row: PartGroupRow) => {
      if (row.region !== undefined) {
        act(row.region)
      }
    })
  if (kind === 'holes') {
    return {
      label: 'Holes',
      icon: (
        <span
          className="size-3 shrink-0 rounded-full border-2 border-gray-400 dark:border-zinc-500"
          aria-hidden
        />
      ),
      onActivate: tray.onToggleHoles,
      tip: 'Every hole, one row per group of identical holes, with its frame and thread.',
      // A row selects its group.
      onShow: tray.onShowFeature && ((row) => row.tags && tray.onShowFeature?.(row.tags[0]!)),
    }
  }
  if (kind === 'open') {
    return {
      label: 'Toolpath Decides',
      icon: (
        <span className="size-3 rounded-sm border border-dashed border-gray-400 dark:border-zinc-500" />
      ),
      onActivate: tray.onToggleOpen,
      tip: 'Choose what to leave to Toolpath, out of every frame.',
      // A row of holes selects the first of them; a face's row, its region.
      onShow:
        tray.onShowIgnored || tray.onShowFeature
          ? (row) =>
              row.tags
                ? tray.onShowFeature?.(row.tags[0]!)
                : row.region !== undefined && tray.onShowIgnored?.(row.region)
          : undefined,
    }
  }
  return {
    label: 'Ignore',
    icon: <CheckSquareIcon className="size-3.5" style={{ color: cssColor(DONE_COLOR) }} />,
    onActivate: tray.onToggleIgnoring,
    // Review Plan's says its own: there it only shows what is ignored.
    tip: tip ?? 'Choose what is already at its final surface, so no setup cuts it.',
    onShow: ofRegion(tray.onShowIgnored),
    onRemove: ofRegion(tray.onUnignore),
    clear: tray.onClearIgnored
      ? { label: 'Clear ignored faces', onClick: tray.onClearIgnored }
      : undefined,
  }
}

export interface PartGroupBlockProps {
  group: PartGroupView
  tray: PartTray
  open: boolean
  onToggle: () => void
}

/** A part group: its row, quieter than a folder's, and — open — the features it lists. */
export const PartGroupBlock: FC<PartGroupBlockProps> = ({ group, tray, open, onToggle }) => {
  const { ref, onShow, onRemove, onActivate, label, icon, tip, clear } = partGroupLook(group, tray)
  const count = group.rows ? (group.count ?? group.rows.length) : null
  const childOn = (group.rows ?? []).some((row) => partRowShown(row, tray.shown))
  const activate = (
    <button
      ref={ref}
      type="button"
      // Arrived at from the keys, a tray only takes the focus: Enter opens what it shows.
      data-tree-row
      data-tree-move-only
      onClick={onActivate}
      disabled={!onActivate}
      aria-pressed={group.active}
      aria-label={count === null ? label : `${label}, ${count}`}
      className={cn(
        'flex min-w-0 flex-1 items-center gap-1.5 rounded text-left text-xs font-medium outline-none disabled:cursor-default',
        group.active ? 'text-gray-600 dark:text-zinc-50' : 'text-gray dark:text-zinc-300',
      )}
    >
      <span className="truncate">{label}</span>
      {/* A plain count: the icon is what says something is left to see to. */}
      {count === null ? null : (
        <span className="ml-auto shrink-0 pr-1 text-xs tabular-nums text-gray-300 dark:text-zinc-400">
          {count}
        </span>
      )}
    </button>
  )
  // The caret, the mark and the name together: the row's tip answers wherever on them the pointer
  // is, not on the words alone. The ⋯ menu keeps its own.
  const lead = (
    <span className="flex min-w-0 flex-1 items-center gap-1">
      <CaretButton open={open} label={label} onToggle={onToggle} />
      <span aria-hidden className="flex size-3.5 shrink-0 items-center justify-center">
        {icon}
      </span>
      {activate}
    </span>
  )
  return (
    <li data-part-group={group.kind}>
      {/* A tooltip wraps the row's lead in its own span, which takes the lead's room. */}
      <div
        className={cn(
          ROW,
          ROW_FOCUS,
          'py-0.5 [&>[data-trigger]]:flex [&>[data-trigger]]:min-w-0 [&>[data-trigger]]:flex-1',
          // Lit only while none of its rows is the one selected.
          group.active && !childOn ? ROW_ACTIVE : GROUP_IDLE,
        )}
      >
        {tip ? <Tooltip tip={tip}>{lead}</Tooltip> : lead}
        {clear ? (
          <Menu>
            <RowMenuTrigger label={`Actions for ${label}`} tip="Clear the ignored regions.">
              <DotsThreeIcon weight="bold" />
            </RowMenuTrigger>
            <Menu.Popover className="min-w-48">
              <Menu.Item onClick={clear.onClick}>
                <ItemTip tip="Stop ignoring every ignored region.">
                  <span className="text-danger">{clear.label}</span>
                </ItemTip>
              </Menu.Item>
            </Menu.Popover>
          </Menu>
        ) : null}
      </div>
      {open ? (
        <ul className={cn(NESTED, 'dark:border-zinc-700')}>
          {/* Not counted yet, it waits with the coverage bar, which says so. */}
          {group.rows?.length === 0 ? (
            <li className="px-2 py-1 text-xs text-gray dark:text-zinc-400">None.</li>
          ) : null}
          {(group.rows ?? []).map((row, index) => {
            const on = partRowShown(row, tray.shown)
            // The arrow keys walk the rows (data-tree-row); the row, not the name, shows the focus.
            const name = onShow ? (
              <button
                type="button"
                data-tree-row
                aria-pressed={on}
                onClick={() => onShow(row, index)}
                className={cn(GROUP_FEATURE, 'text-left outline-none')}
              >
                {row.label}
              </button>
            ) : (
              <span className={GROUP_FEATURE}>{row.label}</span>
            )
            return (
              <li
                key={row.key}
                className={cn(
                  'group flex select-none items-center gap-1.5 rounded border px-1.5 py-0.5',
                  ROW_FOCUS,
                  on ? ROW_ACTIVE : GROUP_IDLE,
                )}
              >
                {row.count === undefined ? (
                  <FeatureIcon
                    type={row.type}
                    className="size-3.5 text-gray-300 dark:text-zinc-400"
                  />
                ) : (
                  <RuleMark color={NOT_MACHINED_COLOR} className="size-3.5 opacity-70" />
                )}
                {row.features !== undefined && row.features.length > 0 ? (
                  // A tooltip wraps the name in its own span, which takes the name's room.
                  <span className="flex min-w-0 flex-1 [&>[data-trigger]]:flex [&>[data-trigger]]:min-w-0 [&>[data-trigger]]:flex-1">
                    <Tooltip tip={<FeaturesTip features={row.features} />}>{name}</Tooltip>
                  </span>
                ) : (
                  name
                )}
                <SplitMark split={row.split ?? null} />
                {row.count === undefined ? null : (
                  <span className="shrink-0 pr-1 text-xs tabular-nums text-gray-300 dark:text-zinc-400">
                    {row.count}
                  </span>
                )}
                {onRemove ? (
                  <Tooltip tip="Stop ignoring this region.">
                    <IconButton
                      aria-label={`Take ${row.label} out`}
                      variant="muted"
                      size="sm"
                      onClick={() => onRemove(row)}
                      className="opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <XIcon />
                    </IconButton>
                  </Tooltip>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
    </li>
  )
}

/** A hole group's pencil: its holes, not its regions. */
const GROUP_EDIT_TIP = 'Edit the group: take holes out of it.'

export interface SplitMarkProps {
  split: string | null
}

/** A hole taken out of its group by hand: the split mark, saying where from on hover. */
export const SplitMark: FC<SplitMarkProps> = ({ split }) =>
  split ? (
    <Tooltip tip={split}>
      <span className="flex shrink-0 cursor-default text-gray-400 dark:text-zinc-400">
        <ArrowsSplitIcon className="size-3.5" aria-label="Taken out of its group" />
      </span>
    </Tooltip>
  ) : null

/** The caret that opens or closes a tree row's list: in the row's own `li`, not a nested one. */
const caretOf = (row: HTMLElement): HTMLButtonElement | null => {
  const li = row.closest('li')
  if (!li) {
    return null
  }
  return (
    [
      ...li.querySelectorAll<HTMLButtonElement>(
        'button[aria-label^="Expand "], button[aria-label^="Collapse "]',
      ),
    ].find((button) => button.closest('li') === li) ?? null
  )
}

/** The row a tree row is listed under: its folder, group or tray, else none. */
const parentRowOf = (row: HTMLElement): HTMLElement | null => {
  const parent = row.closest('li')?.parentElement?.closest('li')
  if (!parent) {
    return null
  }
  return (
    [...parent.querySelectorAll<HTMLElement>('[data-tree-row]')].find(
      (each) => each.closest('li') === parent,
    ) ?? null
  )
}

/**
 * Arrive at a tree row from the keys: focused and kept in view, and the one the page follows (it is
 * clicked), unless it only opens and closes a list (`data-tree-move-only`).
 */
const arrive = (row: HTMLElement | null | undefined) => {
  if (!row) {
    return
  }
  row.focus()
  row.scrollIntoView?.({ block: 'nearest' })
  if (!row.hasAttribute('data-tree-move-only')) {
    row.click()
  }
}

export interface CaretButtonProps {
  open: boolean
  label: string
  onToggle: () => void
}

export const CaretButton: FC<CaretButtonProps> = ({ open, label, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    aria-label={open ? `Collapse ${label}` : `Expand ${label}`}
    className="shrink-0 rounded p-0.5 text-gray-300 hover:text-gray focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-info/75 dark:text-zinc-400 dark:hover:text-zinc-200"
  >
    {open ? (
      <CaretDownIcon className="size-3" aria-hidden />
    ) : (
      <CaretRightIcon className="size-3" aria-hidden />
    )}
  </button>
)
