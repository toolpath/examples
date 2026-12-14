import type { FC } from 'react'

export interface MillingToolIconProps {
  className?: string
  faintHolder?: boolean
}

/** A milling tool in its holder over a block: tools, where Phosphor has no mark for them. */
export const MillingToolIcon: FC<MillingToolIconProps> = ({ className, faintHolder = false }) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.1"
    strokeLinejoin="round"
    className={className}
    aria-hidden
  >
    {/* The holder, faint where the tool is seen through it. */}
    <path d="M4.5 1.5h7L9.5 5.5h-3z" strokeOpacity={faintHolder ? 0.4 : 1} />
    <path d="M6.5 5.5h3v1.5h-3z" />
    <path d="M7.3 7v4.2M8.7 7v4.2" />
    <path d="M2 11.5h12l-1 2H3z" />
  </svg>
)
