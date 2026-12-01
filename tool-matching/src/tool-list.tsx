import { ChamferMillIcon, DrillIcon, EndmillIcon, FacemillIcon, TapIcon } from '@toolpath/icons'
import type { Units } from '@toolpath/tool-matching/format'
import type { Way } from '@toolpath/tool-matching/feature-map'
import { describe, featureName, gapText } from '@toolpath/tool-matching/text'
import type { Tool } from '@toolpath/tool-support'
import { Card } from '@toolpath/ui'
import type { Part } from './part'
import type { Library } from './tool-library'
import { toolsForFeature } from './tools-for-feature'

const WAY_NAMES: Record<Way, string> = {
  drill: 'Drill',
  helical: 'Helical mill',
  mill: 'Mill',
  finish: 'Finish',
  chamfer: 'Chamfer',
  'tap-drill': 'Tap drill',
  'tap-mill': 'Mill the tap hole',
  tap: 'Tap',
}

/** The icon for a kind of tool. */
const iconFor = (kind: Tool['kind']) => {
  if (kind === 'DrillBit' || kind === 'SpotDrill') return DrillIcon
  if (kind.endsWith('Tap')) return TapIcon
  if (kind.startsWith('Chamfer')) return ChamferMillIcon
  if (kind.startsWith('Face')) return FacemillIcon
  return EndmillIcon
}

/** Every tool in the library that machines the picked features, for each way of making them. */
export const ToolList = ({
  part,
  features,
  library,
  units,
}: {
  part: Part
  features: ReadonlyArray<string>
  library: Library
  units: Units
}) => (
  <div className="flex flex-col gap-6">
    {part.report.features
      .filter((feature) => features.includes(feature.featureTag))
      .map((feature) => {
        const { reading, ways } = toolsForFeature(feature, part.report, library.matching)
        return (
          <section key={feature.featureTag} className="flex flex-col gap-4">
            <h2 className="m-0 text-sm font-semibold">{featureName(reading, units)}</h2>

            {ways.length === 0 ? (
              <p className="m-0 text-xs text-danger">
                {reading.unsupported ?? reading.refused ?? 'No way to machine this feature.'}
              </p>
            ) : null}

            {ways.map(({ way, tools, gap }) => (
              <div key={way} className="flex flex-col gap-2">
                <h3 className="m-0 text-xs font-semibold text-gray-500">
                  {WAY_NAMES[way]}: {tools.length} {tools.length === 1 ? 'tool' : 'tools'}
                </h3>
                {gap && tools.length === 0 ? (
                  <p className="m-0 text-xs text-danger">{gapText(gap, units).title}</p>
                ) : null}
                {tools.map(({ tool, holder }) => {
                  const { name, spec } = describe(tool, units)
                  const Icon = iconFor(tool.kind)
                  return (
                    <Card key={tool.guid ?? name} className="flex gap-3 p-3">
                      <Icon size={24} className="shrink-0 text-gray-500" />
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="font-semibold">{name}</span>
                        <span className="text-xs text-gray-500">{spec}</span>
                        <span className="text-xs text-gray-400">
                          {tool.productId ?? tool.name} in{' '}
                          {holder.name ?? describe(holder, units).name}
                        </span>
                      </div>
                    </Card>
                  )
                })}
              </div>
            ))}
          </section>
        )
      })}
  </div>
)
