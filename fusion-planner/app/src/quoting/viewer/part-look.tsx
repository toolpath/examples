import { useFrame, useThree } from '@react-three/fiber'
import { usePartContext } from '@toolpath/viewer'
import { useCallback, useEffect, useRef } from 'react'
import { Material, Mesh, type BufferGeometry, type Object3D } from 'three'

/*
  How the part is drawn in View program, as the Kennametal Tool Finder draws it: shown, see-through
  — the tool and its path in view behind its walls — or hidden. Ported from its viewer
  (`part-see-through.tsx`, `part-hidden.tsx`): the viewer's part takes no prop for either, so each
  is mounted among the part's children and finds the part's own object beside it.
*/

/** How the part, or the tool on it, is drawn: its button steps through these. */
export type Look = 'on' | 'see-through' | 'off'

/** How see-through a see-through part or holder is drawn. */
const SEE_THROUGH = 0.3

/** Whether an object draws this geometry, itself or below it. */
const draws = (object: Object3D, geometry: BufferGeometry) => {
  let found = false
  object.traverse((child) => {
    if (child instanceof Mesh && child.geometry === geometry) {
      found = true
    }
  })
  return found
}

/** What a mesh is hit by instead: nothing, as a hidden part must take no press or hover. */
const NO_HIT: Mesh['raycast'] = () => {}

/**
 * Hides a part: out of sight, and out of reach — the viewer's events raycast invisible meshes as
 * readily as visible ones, so a hidden part still took presses and the hover card. Gives back how
 * to show it again as it was.
 */
export const hidePart = (part: Object3D): (() => void) => {
  const meshes: Array<{ mesh: Mesh; raycast: Mesh['raycast'] }> = []
  part.traverse((o) => {
    if (o instanceof Mesh) {
      meshes.push({ mesh: o, raycast: o.raycast })
      o.raycast = NO_HIT
    }
  })
  part.visible = false
  return () => {
    part.visible = true
    for (const { mesh, raycast } of meshes) {
      mesh.raycast = raycast
    }
  }
}

/**
 * Hides the part, leaving what is drawn on it — the toolpaths and the tool — in view. Held each
 * frame it draws, so a part object the viewer builds anew (isolating, the stock changing) is hidden
 * as well, not only the one found first.
 */
export const PartHidden = () => {
  const { geometry } = usePartContext()
  const anchor = useRef<Object3D>(null)
  const held = useRef<{ part: Object3D; show: () => void } | null>(null)
  const release = useCallback(() => {
    held.current?.show()
    held.current = null
  }, [])
  useFrame(() => {
    const self = anchor.current
    const part = self?.parent?.children.find((o) => o !== self && draws(o, geometry))
    if (held.current?.part === part) {
      return
    }
    release()
    if (part) {
      held.current = { part, show: hidePart(part) }
    }
  })
  useEffect(() => release, [release])
  return <group ref={anchor} />
}

/**
 * Draws the part see-through. The viewer resets the material's blending each time the selection's
 * focus changes, so this holds it every frame it draws, and puts it back as the viewer keeps it.
 */
export const PartSeeThrough = () => {
  const { geometry } = usePartContext()
  const invalidate = useThree((s) => s.invalidate)
  const anchor = useRef<Object3D>(null)
  const target = useRef<Material | null>(null)
  useEffect(() => {
    const self = anchor.current
    const part = self?.parent?.children.find((o) => o !== self && draws(o, geometry))
    const meshes: Array<Mesh> = []
    part?.traverse((o) => {
      if (o instanceof Mesh && o.geometry === geometry) {
        meshes.push(o)
      }
    })
    const main = meshes.find((m) => m.raycast === Mesh.prototype.raycast)
    if (!main || Array.isArray(main.material)) {
      return
    }
    const material = main.material as Material
    target.current = material
    invalidate()
    return () => {
      target.current = null
      // Back as the viewer keeps it: blended only while its isolate pass is drawn.
      const blended = meshes.find((m) => m !== main)?.visible ?? false
      material.opacity = 1
      material.transparent = blended
      material.depthWrite = !blended
      material.needsUpdate = true
      invalidate()
    }
  }, [geometry, invalidate])
  useFrame(() => {
    const material = target.current
    if (!material) {
      return
    }
    if (material.opacity !== SEE_THROUGH || !material.transparent || material.depthWrite) {
      material.opacity = SEE_THROUGH
      material.transparent = true
      material.depthWrite = false
      material.needsUpdate = true
    }
  })
  return <group ref={anchor} />
}

export interface PartSeeThroughIconProps {
  className?: string
}
