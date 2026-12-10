import type { FC } from 'react'

/** The most names a reason's tooltip lists before it counts the rest. */
const TIP_NAMES = 8

export interface FeaturesTipProps {
  features: ReadonlyArray<string>
}

/**
 * A reason's features in its tooltip: each name once, with how many share it, most first; past
 * `TIP_NAMES` names, how many more features there are.
 */
export const FeaturesTip: FC<FeaturesTipProps> = ({ features }) => {
  const tally = new Map<string, number>()
  for (const name of features) {
    tally.set(name, (tally.get(name) ?? 0) + 1)
  }
  const names = [...tally].sort((a, b) => b[1] - a[1])
  const shown = names.slice(0, TIP_NAMES)
  const more = names.slice(TIP_NAMES).reduce((sum, [, count]) => sum + count, 0)
  return (
    <ul className="flex max-w-64 flex-col gap-0.5 text-xs">
      {shown.map(([name, count]) => (
        <li key={name} className="truncate">
          {name}
          {count > 1 ? <span className="tabular-nums opacity-70"> × {count}</span> : null}
        </li>
      ))}
      {more > 0 ? <li className="opacity-70">+{more} more</li> : null}
    </ul>
  )
}
