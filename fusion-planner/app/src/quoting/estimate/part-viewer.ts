// Not quoting's estimate/part-viewer.tsx: only the type the ported lists name, from where quoting's
// own comes (viewer/viewer-canvas.tsx). The add-in's viewer is
// src/planner/plan-viewer.tsx, which takes it as `frame`.

/** Faces to zoom the camera to. A fresh object asks again, even for the same faces. */
export interface RegionFrameRequest {
  regions: ReadonlyArray<number>
  /** The side to look from (a unit vector from the part toward the camera), tipped a little. */
  look?: { x: number; y: number; z: number }
}
