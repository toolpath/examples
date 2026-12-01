import type { Units } from '@toolpath/tool-matching/format'
import {
  DirectionArrows,
  PartMesh,
  ViewCube,
  Viewer,
  directionColor,
  directionIndexOf,
  type PartModel,
} from '@toolpath/viewer'
import { loadPartMesh, normalizePartReport } from '@toolpath/viewer/engine'
import { useEffect, useState } from 'react'
import type { BufferGeometry } from 'three'
import type { Part } from './part'
import type { Library } from './tool-library'
import { ToolList } from './tool-list'

/**
 * The part, picked in two clicks: a face, then the direction to machine it from.
 *
 * A face often belongs to several features at once (a wall, the pocket it bounds, the profile
 * around it), each machined from its own direction. So clicking a face shows an arrow for each of
 * those directions, and clicking an arrow picks the features machined from there.
 */
export const PartView = ({
  part,
  library,
  units,
}: {
  part: Part
  library: Library | null
  units: Units
}) => {
  const mesh = usePartMesh(part)
  const [faceFeatures, setFaceFeatures] = useState<ReadonlyArray<string>>([])
  const [direction, setDirection] = useState<number | null>(null)

  if (!mesh) return <p className="m-auto text-gray-400">Loading the part…</p>

  const pickFace = (features: ReadonlyArray<string>) => {
    setFaceFeatures(features)
    setDirection(null)
  }

  // The face's features by direction: each direction's place in the part's candidate directions,
  // which is also its arrow's index and colour.
  const byDirection = groupByDirection(mesh.model, faceFeatures)
  const picked = direction === null ? [] : (byDirection.get(direction) ?? [])

  return (
    <>
      <section className="flex-1 bg-gray-50">
        <Viewer style={{ height: '100%' }} onPointerMissed={() => pickFace([])}>
          <PartMesh
            model={mesh.model}
            geometry={mesh.geometry}
            // The face's features, then the picked ones in their direction's colour.
            selection={direction === null ? faceFeatures : picked}
            theme={direction === null ? undefined : { highlight: directionColor(direction) }}
            onPick={(pick) => pickFace(pick.owners)}
          />
          <DirectionArrows
            directions={mesh.model.candidateDirections}
            shownDirection={byDirection.size > 0 ? [...byDirection.keys()] : -1}
            onPickDirection={setDirection}
          />
          <ViewCube />
        </Viewer>
      </section>

      <aside className="w-96 shrink-0 overflow-auto border-l border-gray-100 bg-gray-50 p-4">
        {faceFeatures.length === 0 ? (
          <p className="text-gray-400">1. Click a face on the part.</p>
        ) : direction === null ? (
          <p className="text-gray-400">2. Click an arrow to pick the direction to machine from.</p>
        ) : !library ? (
          <p className="text-gray-400">Upload a tool library to see the tools for this feature.</p>
        ) : (
          <ToolList part={part} features={picked} library={library} units={units} />
        )}
      </aside>
    </>
  )
}

/** The feature tags, grouped by the index of their machining direction. */
const groupByDirection = (model: PartModel, tags: ReadonlyArray<string>) => {
  const groups = new Map<number, Array<string>>()
  for (const feature of model.features) {
    if (!tags.includes(feature.tag)) continue
    const index = directionIndexOf(model, feature.machiningDirection)
    groups.set(index, [...(groups.get(index) ?? []), feature.tag])
  }
  return groups
}

/** The viewer's model of the part, and its mesh, loaded from the URL the report gives. */
const usePartMesh = (part: Part) => {
  const [mesh, setMesh] = useState<{ model: PartModel; geometry: BufferGeometry } | null>(null)
  useEffect(() => {
    const model = normalizePartReport(part.json, { withoutFeatures: part.invalid })
    void loadPartMesh(model.mesh).then((geometry) => setMesh({ model, geometry }))
  }, [part])
  return mesh
}
