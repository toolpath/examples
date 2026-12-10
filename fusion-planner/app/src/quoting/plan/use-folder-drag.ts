import {
  closestCenter,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Active,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type MouseSensorOptions,
  type Over,
  type TouchSensorOptions,
} from '@dnd-kit/core'
import { useEffect, useRef, useState, type MouseEvent, type TouchEvent } from 'react'
import { getEventCoordinates } from '@dnd-kit/utilities'
import { type DropAt, type FlatGroup, projectGroup } from '@toolpath/plan'
import { depthDraggedTo, gapAt } from './drag-list'
import { dropRowOf, PART_ROW } from './tree-rows'

/** What is being carried: a folder, with everything in it, or a feature's row in its folder. */
export type Carried =
  | { kind: 'folder'; id: string; name: string }
  | { kind: 'row'; setupId: string; tag: string; name: string }

/** A drag under way: what is carried, where it would land, and — a folder — at what depth. */
export interface FolderDrag {
  carried: Carried
  over: DropAt | null
  /** The depth a carried folder would land at; null for a row. */
  depth: number | null
  /** The folder whose row a carried folder's landing line is drawn against, and on which side. */
  overId: string | null
  edge: 'before' | 'after' | null
  /** The folder a carried folder would go into, lit while it is carried; null at the top. */
  parentId: string | null
  /** Carried over another part of the assembly, where nothing of this part's can land. */
  strayed: boolean
}

/** How long a touch is held, or how far a mouse moves, before it is a drag rather than a click. */
const HOLD_MS = 150
const SLOP_PX = 6

/** A row's own controls — rename, fill, its menu, the radio — are for pressing, not dragging. */
const onControl = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('input, button:not([data-tree-row])') !== null

/** The kit's mouse sensor, not taking a press on a row's own control. */
class TreeMouseSensor extends MouseSensor {
  static activators = [
    {
      eventName: 'onMouseDown' as const,
      handler: ({ nativeEvent: event }: MouseEvent, { onActivation }: MouseSensorOptions) => {
        if (event.button !== 0 || onControl(event.target)) {
          return false
        }
        onActivation?.({ event })
        return true
      },
    },
  ]
}

/** The kit's touch sensor, likewise: one finger, and not on a control. */
class TreeTouchSensor extends TouchSensor {
  static activators = [
    {
      eventName: 'onTouchStart' as const,
      handler: ({ nativeEvent: event }: TouchEvent, { onActivation }: TouchSensorOptions) => {
        if (event.touches.length > 1 || onControl(event.target)) {
          return false
        }
        onActivation?.({ event })
        return true
      },
    },
  ]
}

/** Each droppable row says which it is: a folder's id, or the part. */
interface DropData {
  id: string
}

/** How far right a level of folders sits: a nested list's margin, border and padding. */
export const INDENT_PX = 25

/*
  A folder is sorted among the folders, nearest centre first, and nothing else: the part's row is
  no place for one in a sorted list. A feature's row lands in whatever folder is under the pointer.
*/
const collisionDetection: CollisionDetection = (args) =>
  (args.active.data.current as Carried | undefined)?.kind === 'folder'
    ? closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter(
          (container) => container.data.current?.sortable !== undefined,
        ),
      })
    : pointerWithin(args)

/** What is carried, as the tree said it: a sortable folder's data also carries its place. */
const carriedOf = (active: Active): Carried => {
  const data = active.data.current as Carried
  return data.kind === 'folder'
    ? { kind: 'folder', id: data.id, name: data.name }
    : { kind: 'row', setupId: data.setupId, tag: data.tag, name: data.name }
}

/** A drag landing nowhere yet: what is carried aside. */
const NOWHERE: Omit<FolderDrag, 'carried'> = {
  over: null,
  depth: null,
  overId: null,
  edge: null,
  parentId: null,
  strayed: false,
}

const sameDrag = (a: FolderDrag, b: FolderDrag) =>
  (a.over && dropRowOf(a.over)) === (b.over && dropRowOf(b.over)) &&
  a.over?.zone === b.over?.zone &&
  a.depth === b.depth &&
  a.overId === b.overId &&
  a.edge === b.edge &&
  a.strayed === b.strayed

/**
 * Dragging in the tree: a mouse moved a few pixels, or a touch held a moment, picks a folder or a
 * row up, and Escape puts it back. The click that ends a drag is swallowed by the sensors, so
 * dropping does not also open what it landed on.
 *
 * A folder is lifted and carried as dnd-kit carries a tree's: nothing moves under it, a line says
 * where it would land, and how far it is dragged sideways is how deep it goes (`depthDraggedTo`),
 * as far as the plan allows (`projectGroup`). A feature's row drops into the folder under the
 * pointer. Either way the landing is said as the tree's drop (`DropAt`), so what can land where
 * stays the plan's to decide.
 */
export const useFolderDrag = ({
  itemsFor,
  rowCentres,
  bounds,
  maxDepth,
  onDrop,
  strayed = () => false,
}: {
  /**
   * The folders shown, flattened, with a carried folder's own left out (`flattenFolders`, in
   * `./drag-list`).
   */
  itemsFor: (carriedId: string | null) => ReadonlyArray<FlatGroup>
  /** Where each folder's row is, down the window, as it is drawn now: the gaps between them. */
  rowCentres: () => ReadonlyArray<{ id: string; centreY: number }>
  /** Where the tree is, in the window: a folder let go outside it lands nowhere. */
  bounds: () => DOMRect | null
  maxDepth: number
  onDrop: (carried: Carried, at: DropAt) => void
  /** Whether a point in the window is over another part's tree: nothing lands there. */
  strayed?: (at: { x: number; y: number }) => boolean
}) => {
  const [drag, setDrag] = useState<FolderDrag | null>(null)
  const latest = useRef({ itemsFor, rowCentres, bounds, maxDepth, strayed })
  latest.current = { itemsFor, rowCentres, bounds, maxDepth, strayed }
  /**
   * Where the pointer is, in the window, read from the pointer itself while a drag is under way —
   * not the drag's travel, which counts the tree scrolling under it as well — and the listeners
   * that keep it, put away when the drag ends.
   */
  const pointer = useRef<{ x: number; y: number } | null>(null)
  /** Where the press began: how far the pointer has gone sideways since is how deep it goes. */
  const origin = useRef<{ x: number; y: number } | null>(null)
  const stopListening = useRef<(() => void) | null>(null)
  useEffect(() => () => stopListening.current?.(), [])

  const listen = (from: { x: number; y: number }) => {
    stopListening.current?.()
    pointer.current = from
    origin.current = from
    const onMouse = (event: globalThis.MouseEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY }
    }
    const onTouch = (event: globalThis.TouchEvent) => {
      const touch = event.touches[0]
      if (touch) {
        pointer.current = { x: touch.clientX, y: touch.clientY }
      }
    }
    // Escape cancels the drag, and only the drag: taken here, in the capture, before the page's own
    // Escape — which would close what is open — sees it. dnd-kit still hears it, and cancels.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
      }
    }
    document.addEventListener('mousemove', onMouse, true)
    document.addEventListener('touchmove', onTouch, true)
    window.addEventListener('keydown', onKey, true)
    stopListening.current = () => {
      document.removeEventListener('mousemove', onMouse, true)
      document.removeEventListener('touchmove', onTouch, true)
      window.removeEventListener('keydown', onKey, true)
      stopListening.current = null
      pointer.current = null
    }
  }
  const sensors = useSensors(
    useSensor(TreeMouseSensor, { activationConstraint: { distance: SLOP_PX } }),
    useSensor(TreeTouchSensor, { activationConstraint: { delay: HOLD_MS, tolerance: SLOP_PX } }),
  )

  /** Where what is carried would land, from what it is over and how far it has come. */
  /** Where a carried folder in gap `gap`, dragged `offsetX` sideways, can land. */
  const projectFolder = (carriedId: string, gap: number, offsetX: number) => {
    const items = latest.current.itemsFor(carriedId)
    return projectGroup(items, {
      activeId: carriedId,
      gap,
      wantedDepth: depthDraggedTo(items, carriedId, offsetX, INDENT_PX),
      maxDepth: latest.current.maxDepth,
    })
  }

  const landing = (active: Active, over: Over | null): FolderDrag => {
    const carried = carriedOf(active)
    // Over another part's tree, nothing of this part's lands: refused there, put back if let go.
    if (pointer.current && latest.current.strayed(pointer.current)) {
      return { ...NOWHERE, carried, strayed: true }
    }
    if (carried.kind === 'folder') {
      // The gap between rows the pointer is in, not the nearest folder's middle: a folder's block
      // runs on through its features, and its middle is no guide to where a person is pointing.
      const centres = latest.current.rowCentres()
      const at = pointer.current
      const tree = latest.current.bounds()
      // Off the tree — over the model, say — it would land nowhere: letting go there puts it back.
      const onTree =
        at !== null &&
        tree !== null &&
        at.x >= tree.left &&
        at.x <= tree.right &&
        at.y >= tree.top - SLOP_PX &&
        at.y <= tree.bottom + SLOP_PX
      const gap = at && onTree ? gapAt(centres, carried.id, at.y) : null
      const offsetX = at && origin.current ? at.x - origin.current.x : 0
      const projection = gap === null ? null : projectFolder(carried.id, gap, offsetX)
      const rest = centres.filter((row) => row.id !== carried.id)
      // The line is drawn against a row beside the gap: below the one above it, else above the
      // first.
      const beside = gap === null ? null : gap > 0 ? rest[gap - 1] : rest[0]
      return {
        carried,
        over: projection?.at ?? null,
        depth: projection?.depth ?? null,
        overId: projection?.at && beside ? beside.id : null,
        edge: gap !== null && gap > 0 ? 'after' : 'before',
        parentId: projection?.parentId ?? null,
        strayed: false,
      }
    }
    const id = over ? ((over.data.current as DropData | undefined)?.id ?? String(over.id)) : null
    return {
      ...NOWHERE,
      carried,
      over: id === null ? null : id === PART_ROW ? { zone: 'first' } : { id, zone: 'inside' },
    }
  }

  const onDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    const from = getEventCoordinates(activatorEvent)
    if (from) {
      listen(from)
    }
    setDrag({ ...NOWHERE, carried: carriedOf(active) })
  }
  const onDragMove = ({ active, over }: DragMoveEvent) => {
    const next = landing(active, over)
    // Only when the landing changes: a move within one place re-renders nothing.
    setDrag((current) => (current && sameDrag(current, next) ? current : next))
  }
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const { carried, over: at } = landing(active, over)
    stopListening.current?.()
    setDrag(null)
    if (at) {
      onDrop(carried, at)
    }
  }
  const onDragCancel = () => {
    stopListening.current?.()
    setDrag(null)
  }

  return {
    drag,
    /** For the tree's `DndContext`. */
    context: { sensors, collisionDetection, onDragStart, onDragMove, onDragEnd, onDragCancel },
  }
}

/** A feature's row, to be picked up: absent where the plan cannot be edited. */
export const useTreeDraggable = (id: string, carried: Carried | undefined) => {
  const { setNodeRef, listeners } = useDraggable({ id, data: carried, disabled: !carried })
  // Not the draggable's attributes: they would make the row a button around its own controls.
  return { setNodeRef, listeners: carried ? listeners : undefined }
}

/** A row something can be dropped on: a folder's, or the part's. */
export const useTreeDropTarget = (id: string) =>
  useDroppable({ id: `drop:${id}`, data: { id } satisfies DropData }).setNodeRef
