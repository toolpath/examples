import { describe, expect, it } from 'vitest'
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { hidePart } from './part-look'

/** A part as the viewer draws it: a group holding its mesh, in front of the camera. */
const part = () => {
  const group = new Group()
  group.add(new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()))
  group.updateMatrixWorld(true)
  return group
}
const hits = (object: Group) =>
  new Raycaster(new Vector3(0, 0, 5), new Vector3(0, 0, -1)).intersectObject(object, true).length

describe('the part hidden in View program', () => {
  it('is out of sight and out of reach: no press or hover lands on it', () => {
    const shown = part()
    expect(hits(shown)).toBeGreaterThan(0)
    hidePart(shown)
    expect(shown.visible).toBe(false)
    expect(hits(shown)).toBe(0)
  })

  it('is shown again as it was, hit as before', () => {
    const shown = part()
    hidePart(shown)()
    expect(shown.visible).toBe(true)
    expect(hits(shown)).toBeGreaterThan(0)
  })
})
