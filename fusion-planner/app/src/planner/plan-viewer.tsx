import { CircleNotchIcon } from '@phosphor-icons/react'
import { useFrame, useThree } from '@react-three/fiber'
import { type PartPick, type RegionHighlight, Viewer, type ViewerTheme } from '@toolpath/viewer'
import { EnginePart } from '@toolpath/viewer/engine'
import { Box3, type Object3D, Vector3 } from 'three'
import {
  type FC,
  memo,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import { onMac, swipeFor } from './fusion-mouse'
import { backend } from '../backend/backend'
import { SnapshotHook } from '../backend/snapshot'
import { Toolpaths } from './toolpath-overlay'
import type { Navigation } from '../backend/types'
import type { ActionToolpath } from '../quoting/api'
import type { DirectionColor } from '../quoting/common/direction-colors'
import { contentCentre, fixtureRotation } from '../quoting/estimate/fixture-rotation'
import type { RegionFrameRequest } from '../quoting/estimate/part-viewer'
import type { Direction } from '../quoting/estimate/setup-direction'
import { type Look, PartHidden, PartSeeThrough } from '../quoting/viewer/part-look'
import type { FaceGraph } from '../quoting/plan/face-path'
import { RegionHatch, type RegionHatchInput } from '../quoting/viewer/region-hatch'
import type { TiltReach } from '../quoting/viewer/tilt-reach'
import { TiltReachView } from '../quoting/viewer/tilt-reach-view'
import { FusionMouse } from './plan-viewer-fusion-mouse'
import { TrackpadSwipe } from './trackpad-swipe'
import { FaceGraphReport } from './face-graph-report'
import { PlanArrows } from './plan-arrows'
import { RegionFrame } from './region-frame'
import { MeasureContent } from './measure-content'
import { PlanViewerBoundary } from './plan-viewer-boundary'

/*
  The Plan page's 3D view: the part as the Engine read it, painted face by face by the page, its
  direction arrows and hatches, moved the way the user moves the view in Fusion (its Preferences'
  pan/zoom/orbit scheme, orbit and zoom direction). A slim stand-in for quoting's PartViewer and
  ViewerCanvas: no stock, measuring or explode here. Review (View program) adds what quoting's
  canvas draws for it: the toolpaths, the part's
  look (shown, see-through, hidden) and the part turned to face the selection's setup.
*/

/** Until Fusion answers: its own scheme, as it ships. */
const FUSION_DEFAULT: Navigation = {
  controls: 'fusion',
  freeOrbit: true,
  zoomReversed: false,
}

/**
 * How the user moves the view in Fusion, read again whenever the pointer comes into the view — so a
 * change in Fusion's Preferences is followed the next time they reach for the part.
 */
const useFusionNavigation = (): {
  navigation: Navigation
  reread: () => void
} => {
  const [navigation, setNavigation] = useState<Navigation>(FUSION_DEFAULT)
  const reread = useCallback(() => {
    backend.navigation().then(
      (answer) =>
        setNavigation((was) =>
          was.controls === answer.navigation.controls &&
          was.freeOrbit === answer.navigation.freeOrbit &&
          was.zoomReversed === answer.navigation.zoomReversed
            ? was
            : answer.navigation,
        ),
      () => undefined,
    )
  }, [])
  useEffect(reread, [reread])
  return { navigation, reread }
}

/** Wheel events made here, turned round, which the listener lets through. */
const turned = new WeakSet<Event>()

/**
 * Makes the wheel zoom inside `element` the way it does in Fusion. The view zooms in as the wheel
 * turns forward; Fusion zooms out, unless "Reverse zoom direction" is on. So where it is off, each
 * zooming wheel event is stopped before the view hears it and sent again with its travel negated.
 * A pinch (a wheel event with ctrl) is left as it is, and so is the wheel under Fusion's and
 * Inventor's schemes, where the view pans by it rather than zooming.
 */
const useFusionZoom = (element: HTMLElement | null, navigation: Navigation) => {
  useEffect(() => {
    const wheelZooms = navigation.controls !== 'fusion' && navigation.controls !== 'inventor'
    if (!element || navigation.zoomReversed || !wheelZooms) {
      return
    }
    const mac = onMac()
    const onWheel = (event: WheelEvent) => {
      // A swipe that orbits or pans (`TrackpadSwipe`) is no zoom to turn round.
      if (
        turned.has(event) ||
        event.ctrlKey ||
        !event.target ||
        swipeFor(navigation.controls, event, mac)
      ) {
        return
      }
      event.stopPropagation()
      event.preventDefault()
      const again = new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        clientX: event.clientX,
        clientY: event.clientY,
        screenX: event.screenX,
        screenY: event.screenY,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
        buttons: event.buttons,
        deltaMode: event.deltaMode,
        deltaX: event.deltaX,
        deltaY: -event.deltaY,
        deltaZ: event.deltaZ,
      })
      turned.add(again)
      event.target.dispatchEvent(again)
    }
    element.addEventListener('wheel', onWheel, {
      capture: true,
      passive: false,
    })
    return () => element.removeEventListener('wheel', onWheel, { capture: true })
  }, [element, navigation])
}

/** How briskly the part turns. Roughly a third of a second to settle, which reads as a move. */
const TURN_RATE = 9
const SETTLED_RADIANS = 0.001
/** Where the part is held while its centre is not measured yet: as drawn. */
const ORIGIN: [number, number, number] = [0, 0, 0]
const MAX_STEP_SECONDS = 1 / 30

interface Props {
  direction: Direction | null
  /** Turned at once rather than eased. */
  instant?: boolean
  /** What is turned: changed, the centre is measured again. */
  contentKey?: string | null
  children: ReactNode
}

/**
 * The part turned so the selection's setup direction faces up, about its own centre, the camera
 * left where the user put it: quoting's `FixturedPart` (viewer/viewer-canvas.tsx), unchanged. Until its centre is measured the part is held as
 * drawn; another `contentKey` measures it again.
 */
const FixturedPart = ({ direction, instant = false, contentKey, children }: Props) => {
  const pivot = useRef<Object3D>(null)
  const inner = useRef<Object3D>(null)
  const invalidate = useThree((state) => state.invalidate)
  const [measured, setMeasured] = useState<{ of: string | null; centre: Vector3 } | null>(null)
  const centre = measured && measured.of === (contentKey ?? null) ? measured.centre : null
  const onBox = useCallback(
    (box: Box3) => setMeasured({ of: contentKey ?? null, centre: contentCentre(box) }),
    [contentKey],
  )
  const target = useMemo(() => fixtureRotation(direction), [direction])
  useEffect(() => invalidate(), [target, invalidate])
  useFrame((_, delta) => {
    const group = pivot.current
    if (group && !centre) {
      group.quaternion.identity()
      return
    }
    if (!group || instant || group.quaternion.angleTo(target) < SETTLED_RADIANS) {
      group?.quaternion.copy(target)
      return
    }
    // Demand rendering reports the whole idle period in its first delta. Clamp that step so
    // exponential easing still animates instead of snapping after a long rest.
    const step = Math.min(delta, MAX_STEP_SECONDS)
    group.quaternion.slerp(target, 1 - Math.exp(-step * TURN_RATE))
    invalidate()
  })
  return (
    <group position={centre ?? ORIGIN}>
      <group ref={pivot}>
        <group ref={inner} position={centre ? [-centre.x, -centre.y, -centre.z] : ORIGIN}>
          {children}
        </group>
      </group>
      <MeasureContent key={contentKey ?? undefined} frame={inner} onBox={onBox} />
    </group>
  )
}

export interface PlanViewerProps {
  report: Record<string, unknown>
  /**
   * The features left out of the part, by lower-cased tag: its tilt directions', which only a 3+2
   * setup's Adopt offers (`PartInputs.viewerWithout`).
   */
  withoutFeatures?: ReadonlyArray<string>
  regionHighlights: ReadonlyArray<RegionHighlight>
  regionHatches: ReadonlyArray<RegionHatchInput>
  pickedRegions?: ReadonlyArray<number>
  selection?: ReadonlyArray<string>
  hoveredFeatures?: ReadonlyArray<string>
  activeDirection: number | null
  arrows: ReadonlyArray<number>
  /** Each direction's arrow colour: the row facing it's (`arrowColors`). */
  arrowColors?: ReadonlyArray<DirectionColor>
  /** A 3+2 setup's reach, drawn round the part (`TiltReachView`); null for none. */
  tiltReach?: TiltReach | null
  theme?: Partial<ViewerTheme>
  onPick?: (pick: PartPick) => void
  onHover?: (pick: PartPick | null) => void
  onMiss?: () => void
  onFaceGraph?: (graph: FaceGraph) => void
  /** Faces to zoom to, asked afresh by a new object. */
  frame?: RegionFrameRequest | null
  /** Faces drawn alone, the rest of the part hidden; null for the whole part. */
  isolated?: ReadonlyArray<number> | null
  /** Toolpaths drawn over the part (`toolpath-overlay.tsx`): Review's, of what is selected. */
  toolpaths?: ReadonlyArray<ActionToolpath>
  /** The part shown, seen through or hidden (Review's scene button). */
  partLook?: Look
  /**
   * The setup direction turned to face up (Review: the selection's), null for the part as drawn.
   * Left out, the part is never turned (Plan).
   */
  viewDirection?: Direction | null
}

const PlanViewerBase: FC<PlanViewerProps> = ({
  report,
  withoutFeatures,
  regionHighlights,
  regionHatches,
  pickedRegions,
  selection,
  hoveredFeatures,
  activeDirection,
  arrows,
  arrowColors,
  tiltReach,
  theme,
  onPick,
  onHover,
  onMiss,
  onFaceGraph,
  frame,
  isolated,
  toolpaths,
  partLook = 'on',
  viewDirection,
}) => {
  const focus = useMemo(
    () => (isolated ? { opacity: 0, regions: [...isolated] } : undefined),
    [isolated],
  )
  const { navigation, reread } = useFusionNavigation()
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  useFusionZoom(element, navigation)
  const content = (
    <>
      <EnginePart
        report={report}
        withoutFeatures={withoutFeatures}
        selection={selection}
        activeDirection={activeDirection ?? undefined}
        pickedRegions={pickedRegions}
        regionHighlights={regionHighlights}
        hoveredFeatureIds={hoveredFeatures}
        theme={theme}
        focus={focus}
        onPick={onPick}
        onHover={onHover}
      >
        {onFaceGraph ? <FaceGraphReport onGraph={onFaceGraph} /> : null}
        {partLook === 'off' ? (
          <PartHidden />
        ) : partLook === 'see-through' ? (
          <PartSeeThrough />
        ) : null}
      </EnginePart>
      {regionHatches.length > 0 ? (
        <Suspense fallback={null}>
          <RegionHatch report={report} hatches={regionHatches} />
        </Suspense>
      ) : null}
      <PlanArrows report={report} shown={arrows} colors={arrowColors} />
      {tiltReach ? <TiltReachView reach={tiltReach} /> : null}
      {frame ? <RegionFrame report={report} request={frame} /> : null}
      <Toolpaths toolpaths={toolpaths} />
    </>
  )
  return (
    <div ref={setElement} className="h-full" onPointerEnter={reread}>
      <PlanViewerBoundary>
        <Suspense
          fallback={
            <div
              role="status"
              className="flex h-full items-center justify-center gap-2 text-sm text-gray-500 dark:text-zinc-400"
            >
              <CircleNotchIcon
                weight="bold"
                className="size-4 animate-spin text-info"
                aria-hidden
              />
              Loading the part…
            </div>
          }
        >
          <Viewer
            controls={navigation.controls}
            freeOrbit={navigation.freeOrbit}
            style={{ height: '100%' }}
            onPointerMissed={onMiss}
          >
            <FusionMouse scheme={navigation.controls} />
            <TrackpadSwipe scheme={navigation.controls} />
            {/* Re-fixture the part, not the camera; paths and hatches turn in the same frame. */}
            {viewDirection === undefined ? (
              content
            ) : (
              <FixturedPart direction={viewDirection}>{content}</FixturedPart>
            )}
            <SnapshotHook />
          </Viewer>
        </Suspense>
      </PlanViewerBoundary>
    </div>
  )
}

/** Drawn again only when a prop changes: the page hands down stable lists and callbacks. */
export const PlanViewer = memo(PlanViewerBase)
