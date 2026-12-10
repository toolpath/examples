import {
  ChamferMillIcon,
  DrillIcon,
  EndmillIcon,
  FacemillIcon,
  type IconProps,
  TapIcon,
} from '@toolpath/icons'
import type { ToolKind } from '@toolpath/tool-support'

/*
  A tool's icon from @toolpath/icons, by the
  Engine's tool kind. The package draws five tools; every kind takes the nearest of them, and a
  kind it doesn't know (or none) the end mill, the commonest.
*/

const ICON_OF: Record<ToolKind, typeof EndmillIcon> = {
  FlatEndmill: EndmillIcon,
  RadiusEndmill: EndmillIcon,
  BallEndmill: EndmillIcon,
  TaperedEndmill: EndmillIcon,
  LollipopMill: EndmillIcon,
  CornerRoundingMill: EndmillIcon,
  KeyseatCutter: EndmillIcon,
  DovetailCutter: EndmillIcon,
  ThreadMill: EndmillIcon,
  CircleSegmentBarrel: EndmillIcon,
  CircleSegmentLens: EndmillIcon,
  CircleSegmentOval: EndmillIcon,
  CircleSegmentTaper: EndmillIcon,
  BoringBar: EndmillIcon,
  FaceEndmill: FacemillIcon,
  ChamferEndmill: ChamferMillIcon,
  Countersink: ChamferMillIcon,
  DrillBit: DrillIcon,
  SpotDrill: DrillIcon,
  CenterDrill: DrillIcon,
  Reamer: DrillIcon,
  Counterbore: DrillIcon,
  CuttingTap: TapIcon,
  FormingTap: TapIcon,
}

export const toolIconOf = (kind: string | null | undefined): typeof EndmillIcon =>
  (kind ? ICON_OF[kind as ToolKind] : undefined) ?? EndmillIcon

export interface ToolIconProps extends IconProps {
  kind: string | null | undefined
}

export const ToolIcon = ({ kind, ...props }: ToolIconProps) => {
  const Icon = toolIconOf(kind)
  return <Icon aria-hidden {...props} />
}
