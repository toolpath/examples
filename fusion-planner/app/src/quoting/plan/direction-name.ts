import type { PlanDirection } from '@toolpath/plan'

const AXES = ['X', 'Y', 'Z'] as const

/** An axis with its sign: `+X`, `−Z`. */
const signed = (axis: (typeof AXES)[number], value: number): string =>
  `${value > 0 ? '+' : '−'}${axis}`

/**
 * A direction as a person reads it. Along an axis it is `+Z`, as the viewer's `directionLabel`
 * says; any other way it is named from the axis it is nearest, tilted toward each of the others it
 * leans to, so no two directions read alike: `+X tilted 22° toward +Z`, or `+X tilted 18° toward +Y
 * and 18° toward −Z`, rather than the viewer's raw `0.927, 0, 0.374`. Within half a degree is none.
 */
export const directionName = (direction: PlanDirection): string => {
  const values = [direction.x, direction.y, direction.z]
  const ranked = AXES.map((axis, index) => ({ axis, value: values[index]! })).sort(
    (a, b) => Math.abs(b.value) - Math.abs(a.value),
  )
  const [nearest, ...others] = ranked
  const tilts = others
    .map((other) => ({
      other,
      degrees: Math.round(
        (Math.atan(Math.abs(other.value) / Math.abs(nearest!.value)) * 180) / Math.PI,
      ),
    }))
    .filter(({ degrees }) => degrees > 0)
    .map(({ other, degrees }) => `${degrees}° toward ${signed(other.axis, other.value)}`)
  const axis = signed(nearest!.axis, nearest!.value)
  return tilts.length === 0 ? axis : `${axis} tilted ${tilts.join(' and ')}`
}
